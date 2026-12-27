import { describe, it, expect } from 'vitest';
import { AREA_PNG_CROP, buildAreaQueryParams } from './area-request';
import { TileCompositor } from '../tiles/TileCompositor';
import type { CachedTile } from '../tiles/TileCache';
import { tileKey, tileToBboxWGS84, type TileCoord } from '../tiles/tile-utils';

// WX-146: the SPA never sent crop=true, so a projected grid (HRRR) answered
// every tile polygon with the whole model domain. It now asks for the cropped
// image, and each image is placed by the box the server returns (X-EDR-BBox).

const BBOX = { west: -112.5, south: 31.95, east: -101.25, north: 40.98 };

describe('WX-146 area request', () => {
  it('sends crop=true on a tile request', () => {
    const params = buildAreaQueryParams({ parameter: 'TMP', bbox: BBOX, crs: 'CRS:84', width: 512, height: 512 });
    expect(AREA_PNG_CROP).toBe(true);
    expect(params.get('crop')).toBe('true');
    expect(params.get('f')).toBe('png');
    expect(params.get('width')).toBe('512');
    expect(params.get('height')).toBe('512');
  });

  it('sends crop=true on a native-resolution (no width/height) request too', () => {
    const params = buildAreaQueryParams({ parameter: 'REFC', bbox: BBOX, crs: 'CRS:84' });
    expect(params.get('crop')).toBe('true');
    expect(params.has('width')).toBe(false);
    expect(params.has('height')).toBe(false);
  });

  it('keeps the rest of the query as it was', () => {
    const params = buildAreaQueryParams(
      { parameter: 'TMP', bbox: BBOX, crs: 'CRS:84', datetime: '2026-12-27T12:00:00Z', z: 850 },
      '8'
    );
    expect(params.get('coords')).toBe(
      'POLYGON((-112.5 31.95,-101.25 31.95,-101.25 40.98,-112.5 40.98,-112.5 31.95))'
    );
    expect(params.get('parameter-name')).toBe('TMP');
    expect(params.get('crs')).toBe('CRS:84');
    expect(params.get('datetime')).toBe('2026-12-27T12:00:00Z');
    expect(params.get('z')).toBe('850');
    expect(params.get('depth')).toBe('8');
    expect(buildAreaQueryParams({ parameter: 'TMP', bbox: BBOX, crs: 'CRS:84' }).has('depth')).toBe(false);
  });
});

const COLLECTION = 'hrrr-height-agl';
const PARAMETER = 'TMP';

function uniformTile(gray: number, bbox: [number, number, number, number], size = 4): CachedTile {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = gray;
    data[i * 4 + 1] = gray;
    data[i * 4 + 2] = gray;
    data[i * 4 + 3] = 255;
  }
  return { grayscaleData: data, width: size, height: size, bbox, dataMin: 0, dataMax: 255, units: 'K', fetchedAt: 0, lastAccess: 0 };
}

function composite(tiles: Array<{ coord: TileCoord; tile: CachedTile }>) {
  const map = new Map<string, CachedTile>();
  for (const { coord, tile } of tiles) map.set(tileKey(coord, undefined, PARAMETER, COLLECTION), tile);
  const result = new TileCompositor({}).composite(map, tiles.map(t => t.coord), COLLECTION, PARAMETER);
  if (!result) throw new Error('composite returned null');
  return result;
}

const grayAt = (r: { data: Uint8ClampedArray; width: number }, x: number, y: number) => r.data[(y * r.width + x) * 4];

describe('WX-146 cropped tiles are placed by the bbox the server returned', () => {
  it('puts two cropped tiles side by side, each under its own X-EDR-BBox', () => {
    const left: TileCoord = { x: 6, y: 12, z: 5 };
    const right: TileCoord = { x: 7, y: 12, z: 5 };
    const lb = tileToBboxWGS84(left);
    const rb = tileToBboxWGS84(right);

    const result = composite([
      { coord: left, tile: uniformTile(40, [lb.west, lb.south, lb.east, lb.north]) },
      { coord: right, tile: uniformTile(200, [rb.west, rb.south, rb.east, rb.north]) },
    ]);

    expect(result.bbox.west).toBeCloseTo(lb.west, 6);
    expect(result.bbox.east).toBeCloseTo(rb.east, 6);
    expect(result.width).toBe(8);
    expect(grayAt(result, 0, 1)).toBe(40);
    expect(grayAt(result, result.width - 1, 1)).toBe(200);
  });

  it('follows the returned bbox, not the tile coordinate that was requested', () => {
    // The server's boxes are deliberately the other way round from the tile x order
    const first: TileCoord = { x: 6, y: 12, z: 5 };
    const second: TileCoord = { x: 7, y: 12, z: 5 };

    const result = composite([
      { coord: first, tile: uniformTile(40, [-90, 30, -80, 40]) },
      { coord: second, tile: uniformTile(200, [-100, 30, -90, 40]) },
    ]);

    expect(result.bbox).toEqual({ west: -100, south: 30, east: -80, north: 40 });
    expect(grayAt(result, 0, 1)).toBe(200);
    expect(grayAt(result, result.width - 1, 1)).toBe(40);
  });

  it('without crop every tile carried the whole-domain bbox and the composite was one domain image', () => {
    const domain: [number, number, number, number] = [-134.1, 21.1, -60.9, 52.6];
    const result = composite([
      { coord: { x: 6, y: 12, z: 5 }, tile: uniformTile(40, domain) },
      { coord: { x: 7, y: 12, z: 5 }, tile: uniformTile(40, domain) },
    ]);
    // Two requests, no more pixels than one of them: this is what crop=true avoids
    expect(result.width).toBe(4);
    expect(result.bbox).toEqual({ west: -134.1, south: 21.1, east: -60.9, north: 52.6 });
  });
});
