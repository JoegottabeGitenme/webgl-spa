import { describe, it, expect } from 'vitest';
import { TileCompositor } from './TileCompositor';
import type { CachedTile } from './TileCache';
import { tileKey, type TileCoord } from './tile-utils';
import { blendValidBilinear, isNodataPixel, maskNodata } from './nodata';
import { renormalizeToGlobalScale } from './parameter-scales';

const COLLECTION = 'hrrr-height-agl';
const PARAMETER = 'TMP';

/** Build a CachedTile from rows of gray values; null is nodata (gray 0, alpha 0) like the server writes. */
function makeTile(rows: Array<Array<number | null>>, bbox: [number, number, number, number]): CachedTile {
  const height = rows.length;
  const width = rows[0].length;
  const data = new Uint8ClampedArray(width * height * 4);
  rows.forEach((row, y) =>
    row.forEach((v, x) => {
      const i = (y * width + x) * 4;
      const g = v ?? 0;
      data[i] = g;
      data[i + 1] = g;
      data[i + 2] = g;
      data[i + 3] = v === null ? 0 : 255;
    })
  );
  return { grayscaleData: data, width, height, bbox, dataMin: 0, dataMax: 255, units: 'K', fetchedAt: 0, lastAccess: 0 };
}

function compositeTiles(tiles: CachedTile[], maxDimension?: number) {
  const coords: TileCoord[] = tiles.map((_, i) => ({ x: i, y: 0, z: 5 }));
  const map = new Map<string, CachedTile>();
  tiles.forEach((t, i) => map.set(tileKey(coords[i], undefined, PARAMETER, COLLECTION), t));
  const result = new TileCompositor({ maxDimension }).composite(map, coords, COLLECTION, PARAMETER);
  if (!result) throw new Error('composite returned null');
  return result;
}

const filled = (w: number, h: number, v: number | null) =>
  Array.from({ length: h }, () => Array.from({ length: w }, () => v));

describe('WX-145 compositor nodata edges', () => {
  // Tile A (8x8, fully valid) fixes the output resolution; tile B (4x4) is
  // upscaled 2x, so half of its output pixels fall between source pixels.
  // B is valid (gray 200) in its west half and nodata in its east half.
  const tileA = makeTile(filled(8, 8, 200), [0, 0, 1, 1]);
  const tileB = makeTile(
    Array.from({ length: 4 }, () => [200, 200, null, null]),
    [1, 0, 2, 1]
  );

  it('never invents a value between a real value and nodata', () => {
    const out = compositeTiles([tileA, tileB]);
    expect(out.width).toBe(16);
    expect(out.height).toBe(8);

    const seen = new Set<string>();
    for (let i = 0; i < out.data.length; i += 4) {
      seen.add(`${out.data[i]}/${out.data[i + 3]}`);
    }
    // Before the fix the edge column held gray 100 with alpha 128: a value
    // (half-way to the scale minimum) that exists nowhere in the data.
    expect([...seen].sort()).toEqual(['0/0', '200/255']);
  });

  it('keeps the coverage edge where the source puts it', () => {
    const out = compositeTiles([tileA, tileB]);
    const row = 3;
    const alphaAt = (x: number) => out.data[(row * out.width + x) * 4 + 3];
    const grayAt = (x: number) => out.data[(row * out.width + x) * 4];
    // B occupies x 8..15; its valid half is source columns 0..1 = output 8..11
    for (let x = 0; x <= 11; x++) {
      expect(alphaAt(x)).toBe(255);
      expect(grayAt(x)).toBe(200);
    }
    for (let x = 12; x <= 15; x++) {
      expect(alphaAt(x)).toBe(0);
      expect(grayAt(x)).toBe(0);
    }
  });

  it('interpolates normally between two valid pixels', () => {
    const a = makeTile(filled(8, 8, 50), [0, 0, 1, 1]);
    const b = makeTile(Array.from({ length: 4 }, () => [100, 200, 200, 200]), [1, 0, 2, 1]);
    const out = compositeTiles([a, b]);
    // output x=9 maps to source x=0.5 of tile B: half-way between 100 and 200
    expect(out.data[(0 * out.width + 9) * 4]).toBe(150);
    expect(out.data[(0 * out.width + 9) * 4 + 3]).toBe(255);
  });

  it('copies a tile exactly when no resampling is needed, nodata included', () => {
    const t = makeTile(
      [
        [10, null, 30],
        [null, 50, 60],
      ],
      [0, 0, 3, 2]
    );
    const out = compositeTiles([t]);
    expect(Array.from(out.data)).toEqual(Array.from(t.grayscaleData));
  });

  it('a nodata area of one tile does not erase data another tile already wrote', () => {
    const data = makeTile(filled(4, 4, 120), [0, 0, 1, 1]);
    const empty = makeTile(filled(4, 4, null), [0, 0, 1, 1]);
    const coords: TileCoord[] = [{ x: 0, y: 0, z: 5 }, { x: 1, y: 0, z: 5 }];
    const map = new Map<string, CachedTile>([
      [tileKey(coords[0], undefined, PARAMETER, COLLECTION), data],
      [tileKey(coords[1], undefined, PARAMETER, COLLECTION), empty],
    ]);
    const out = new TileCompositor().composite(map, coords, COLLECTION, PARAMETER)!;
    for (let i = 0; i < out.data.length; i += 4) {
      expect(out.data[i]).toBe(120);
      expect(out.data[i + 3]).toBe(255);
    }
  });
});

describe('WX-145 validity-weighted interpolation', () => {
  // four source pixels: [valid 200] [nodata] / [valid 100] [nodata]
  const src = new Uint8ClampedArray([200, 200, 200, 255, 0, 0, 0, 0, 100, 100, 100, 255, 0, 0, 0, 0]);

  it('weights by validity: nodata contributes nothing to the value', () => {
    const dst = new Uint8ClampedArray(4);
    // 40% of the way toward the nodata column, half-way down
    expect(blendValidBilinear(src, 0, 4, 8, 12, 0.4, 0.5, dst, 0)).toBe(true);
    expect(Array.from(dst)).toEqual([150, 150, 150, 255]); // mean of 200 and 100, not pulled toward 0
  });

  it('returns nodata (and leaves dst alone) when most of the footprint is nodata', () => {
    const dst = new Uint8ClampedArray([7, 7, 7, 255]);
    expect(blendValidBilinear(src, 0, 4, 8, 12, 0.6, 0.5, dst, 0)).toBe(false);
    expect(Array.from(dst)).toEqual([7, 7, 7, 255]);
  });

  it('is plain bilinear interpolation when everything is valid', () => {
    const full = new Uint8ClampedArray([0, 0, 0, 255, 100, 100, 100, 255, 200, 200, 200, 255, 60, 60, 60, 255]);
    const dst = new Uint8ClampedArray(4);
    blendValidBilinear(full, 0, 4, 8, 12, 0.25, 0.5, dst, 0);
    // top: 25, bottom: 165 -> 95
    expect(Array.from(dst)).toEqual([95, 95, 95, 255]);
  });
});

describe('WX-145 nodata survives renormalization and colouring', () => {
  it('renormalizeToGlobalScale keeps nodata as gray 0 / alpha 0', () => {
    // TMP tile encoded 180..340 K; pixel 0 nodata, pixel 1 = 180 K (gray 0, valid)
    const src = new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 255]);
    const out = renormalizeToGlobalScale(src, 180, 340, 'TMP', 'K');
    expect(Array.from(out.slice(0, 4))).toEqual([0, 0, 0, 0]);
    expect(out[4]).toBeGreaterThan(0); // 180 K on the 150..350 scale
    expect(out[7]).toBe(255);
  });

  it('maskNodata makes nodata transparent and leaves data alone', () => {
    const source = new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 255]);
    const colored = new Uint8ClampedArray([10, 20, 30, 200, 10, 20, 30, 200]);
    maskNodata(colored, source);
    expect(Array.from(colored)).toEqual([10, 20, 30, 0, 10, 20, 30, 200]);
    expect(isNodataPixel(source, 0)).toBe(true);
    expect(isNodataPixel(source, 4)).toBe(false);
  });
});
