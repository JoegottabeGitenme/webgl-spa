import { describe, it, expect } from 'vitest';
import { TileCache, type CachedTile } from './TileCache';
import { parseTileKey, tileKey, type TileCoord } from './tile-utils';

// WX-150 (F-CLIENT-15): getMatchingTiles and clearParameter matched substrings
// of the whole key, so parameter "RH" matched any key with "RH" anywhere in it
// (another parameter, or the collection name).

const tile = (): CachedTile => ({
  grayscaleData: new Uint8ClampedArray(4),
  width: 1,
  height: 1,
  bbox: [0, 0, 1, 1],
  dataMin: 0,
  dataMax: 1,
  units: '%',
  fetchedAt: 0,
  lastAccess: 0,
});

const COORD: TileCoord = { z: 5, x: 6, y: 12 };
const T1 = '2026-12-27T12:00:00Z';
const T2 = '2026-12-27T13:00:00Z';

function filledCache(): TileCache {
  const cache = new TileCache(100);
  cache.setByCoord(COORD, 'gfs-height-agl', 'RH', T1, tile());
  cache.setByCoord(COORD, 'gfs-height-agl', 'RH', T2, tile());
  cache.setByCoord(COORD, 'gfs-height-agl', 'RH', undefined, tile());
  cache.setByCoord(COORD, 'gfs-height-agl', 'RHUM', T1, tile());
  cache.setByCoord(COORD, 'gfs-height-agl', 'MAXRH', T1, tile());
  cache.setByCoord(COORD, 'gfs-height-agl', 'TMP', T1, tile());
  cache.setByCoord(COORD, 'gfs-isobaric', 'RH', T1, tile());
  cache.setByCoord(COORD, 'nbm-RH-test', 'TMP', T1, tile());
  cache.setByCoord(COORD, 'hrrr-height-agl', 'TMP', T1, tile());
  cache.setByCoord({ z: 15, x: 6, y: 12 }, 'gfs-height-agl', 'TMP', T1, tile());
  return cache;
}

const keysOf = (m: Map<string, CachedTile>) => Array.from(m.keys()).sort();

describe('WX-150 parseTileKey', () => {
  it('is the inverse of tileKey', () => {
    expect(parseTileKey(tileKey(COORD, T1, 'RH', 'gfs-height-agl'))).toEqual({
      z: 5, x: 6, y: 12, collection: 'gfs-height-agl', parameter: 'RH', datetime: T1,
    });
    expect(parseTileKey(tileKey(COORD, undefined, 'RH', 'gfs-height-agl'))).toEqual({
      z: 5, x: 6, y: 12, collection: 'gfs-height-agl', parameter: 'RH', datetime: undefined,
    });
  });

  it('rejects strings that are not tile keys', () => {
    expect(parseTileKey('')).toBeNull();
    expect(parseTileKey('gfs/RH')).toBeNull();
    expect(parseTileKey('a/b/c/gfs/RH')).toBeNull();
  });
});

describe('WX-150 getMatchingTiles matches whole key components', () => {
  it('parameter "RH" matches only RH tiles', () => {
    const matched = keysOf(filledCache().getMatchingTiles({ parameter: 'RH' }));
    expect(matched).toEqual([
      '5/6/12/gfs-height-agl/RH',
      `5/6/12/gfs-height-agl/RH/${T1}`,
      `5/6/12/gfs-height-agl/RH/${T2}`,
      `5/6/12/gfs-isobaric/RH/${T1}`,
    ].sort());
    // was also: RHUM, MAXRH, and the TMP tile of collection "nbm-RH-test"
  });

  it('collection must be the whole collection id', () => {
    const cache = filledCache();
    expect(cache.getMatchingTiles({ collection: 'gfs' }).size).toBe(0);
    expect(cache.getMatchingTiles({ collection: 'height-agl' }).size).toBe(0);
    expect(cache.getMatchingTiles({ collection: 'gfs-isobaric' }).size).toBe(1);
    expect(cache.getMatchingTiles({ collection: 'gfs-height-agl' }).size).toBe(7);
  });

  it('a parameter filter does not match a collection of the same name', () => {
    const cache = new TileCache(10);
    cache.setByCoord(COORD, 'TMP', 'RH', T1, tile());
    expect(cache.getMatchingTiles({ parameter: 'TMP' }).size).toBe(0);
    expect(cache.getMatchingTiles({ collection: 'TMP' }).size).toBe(1);
  });

  it('datetime must be the whole instant', () => {
    const cache = filledCache();
    expect(cache.getMatchingTiles({ parameter: 'RH', datetime: T2 }).size).toBe(1);
    expect(cache.getMatchingTiles({ datetime: '2026-12-27' }).size).toBe(0);
  });

  it('z is the tile zoom, compared as a number', () => {
    const cache = filledCache();
    expect(cache.getMatchingTiles({ z: 15 }).size).toBe(1);
    expect(cache.getMatchingTiles({ z: 5 }).size).toBe(9);
    expect(cache.getMatchingTiles({ z: 1 }).size).toBe(0);
  });

  it('combines the fields', () => {
    const matched = keysOf(
      filledCache().getMatchingTiles({ collection: 'gfs-height-agl', parameter: 'RH', datetime: T1, z: 5 })
    );
    expect(matched).toEqual([`5/6/12/gfs-height-agl/RH/${T1}`]);
  });

  it('an empty filter matches everything', () => {
    expect(filledCache().getMatchingTiles({}).size).toBe(10);
  });
});

describe('WX-150 clearParameter clears exactly one parameter', () => {
  it('removes RH tiles of every collection and time, and nothing else', () => {
    const cache = filledCache();
    cache.clearParameter('RH');
    expect(cache.getStats().keys.sort()).toEqual([
      `15/6/12/gfs-height-agl/TMP/${T1}`,
      `5/6/12/gfs-height-agl/MAXRH/${T1}`,
      `5/6/12/gfs-height-agl/RHUM/${T1}`,
      `5/6/12/gfs-height-agl/TMP/${T1}`,
      `5/6/12/hrrr-height-agl/TMP/${T1}`,
      `5/6/12/nbm-RH-test/TMP/${T1}`,
    ].sort());
  });

  it('does not clear a collection that is named like the parameter', () => {
    const cache = new TileCache(10);
    cache.setByCoord(COORD, 'RH', 'TMP', T1, tile()); // old code: key contains "/RH/"
    cache.setByCoord(COORD, 'gfs-height-agl', 'RH', T1, tile());
    cache.clearParameter('RH');
    expect(cache.getStats().keys).toEqual([`5/6/12/RH/TMP/${T1}`]);
  });

  it('does not treat a tile index as a parameter', () => {
    const cache = new TileCache(10);
    cache.setByCoord(COORD, 'gfs-height-agl', 'RH', T1, tile());
    cache.clearParameter('12');
    cache.clearParameter('6');
    expect(cache.getStats().size).toBe(1);
  });
});
