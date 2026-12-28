import { describe, it, expect } from 'vitest';
import { parseEdrHeaders } from './edr-headers';

// WX-150 (F-CLIENT-05): the client read the valid time from X-EDR-Datetime,
// which the server never sends (it sends X-EDR-Valid-Time), and X-EDR-CRS is
// not readable cross-origin until the server exposes it.

const BASE: Record<string, string> = {
  'x-edr-parameter': 'TMP',
  'x-edr-units': 'K',
  'x-edr-min': '250.5',
  'x-edr-max': '310',
  'x-edr-encoding': 'uint16-rg',
  'x-edr-bbox': '-112.5,31.95,-101.25,40.98',
  'x-edr-width': '512',
  'x-edr-height': '512',
};

/** What a browser hands the client: only the headers the server exposes, names case-insensitive. */
function headers(extra: Record<string, string> = {}, omit: string[] = []) {
  const all: Record<string, string> = { ...BASE, ...extra };
  for (const name of omit) delete all[name];
  return { get: (name: string) => all[name.toLowerCase()] ?? null };
}

describe('WX-150 valid time header', () => {
  it('reads the valid time from x-edr-valid-time', () => {
    const meta = parseEdrHeaders(headers({ 'x-edr-valid-time': '2026-12-27T12:00:00Z' }));
    expect(meta.datetime).toBe('2026-12-27T12:00:00Z');
  });

  it('falls back to the old x-edr-datetime name', () => {
    const meta = parseEdrHeaders(headers({ 'x-edr-datetime': '2026-12-27T06:00:00Z' }));
    expect(meta.datetime).toBe('2026-12-27T06:00:00Z');
  });

  it('prefers x-edr-valid-time when both are sent', () => {
    const meta = parseEdrHeaders(
      headers({ 'x-edr-valid-time': '2026-12-27T12:00:00Z', 'x-edr-datetime': '2026-12-27T06:00:00Z' })
    );
    expect(meta.datetime).toBe('2026-12-27T12:00:00Z');
  });

  it('is undefined when neither is sent', () => {
    expect(parseEdrHeaders(headers()).datetime).toBeUndefined();
  });

  it('does not take the model run (x-edr-reference-time) for the valid time', () => {
    expect(parseEdrHeaders(headers({ 'x-edr-reference-time': '2026-12-27T00:00:00Z' })).datetime).toBeUndefined();
  });
});

describe('WX-150 x-edr-crs', () => {
  it('tolerates a missing x-edr-crs (not exposed over CORS) and assumes CRS:84', () => {
    const meta = parseEdrHeaders(headers());
    expect(meta.crs).toBe('CRS:84');
    expect(meta.bbox).toEqual([-112.5, 31.95, -101.25, 40.98]);
  });

  it('assumes CRS:84 for an empty x-edr-crs', () => {
    expect(parseEdrHeaders(headers({ 'x-edr-crs': '' })).crs).toBe('CRS:84');
  });

  it('uses x-edr-crs when the server exposes it', () => {
    expect(parseEdrHeaders(headers({ 'x-edr-crs': 'EPSG:3857' })).crs).toBe('EPSG:3857');
  });
});

describe('WX-150 the rest of the headers are read as before', () => {
  it('parses the numeric and text headers', () => {
    const meta = parseEdrHeaders(headers());
    expect(meta.parameter).toBe('TMP');
    expect(meta.units).toBe('K');
    expect(meta.min).toBe(250.5);
    expect(meta.max).toBe(310);
    expect(meta.encoding).toBe('uint16-rg');
    expect(meta.width).toBe(512);
    expect(meta.height).toBe(512);
  });

  it('still requires the headers a tile cannot be drawn without', () => {
    let message = '';
    try {
      parseEdrHeaders(headers({}, ['x-edr-bbox']));
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toBe('Missing required header: x-edr-bbox');
  });

  it('normalizes 0-360 longitudes of the returned bbox', () => {
    const meta = parseEdrHeaders(headers({ 'x-edr-bbox': '225.9,21.1,299.1,52.6' }));
    expect(meta.bbox[0]).toBeCloseTo(-134.1, 6);
    expect(meta.bbox[2]).toBeCloseTo(-60.9, 6);
  });
});
