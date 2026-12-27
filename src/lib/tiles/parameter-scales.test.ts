import { describe, it, expect } from 'vitest';
import {
  PARAMETER_SCALES,
  normalizeUnitString,
  renormalizeToGlobalScale,
  unitConversionFactor,
} from './parameter-scales';

/** Build an RGBA tile from [gray, alpha] pairs. */
function tile(pixels: Array<[number, number]>): Uint8ClampedArray {
  const out = new Uint8ClampedArray(pixels.length * 4);
  pixels.forEach(([g, a], i) => {
    out[i * 4] = g;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = g;
    out[i * 4 + 3] = a;
  });
  return out;
}

// WX-143: the server serves PRATE in kg/m^2/s with valid_range 0..0.05
// (weather-wms config/models/hrrr.yaml, config/edr/hrrr.yaml). The scale is in
// mm/hr, so tiles must be unit-converted or every pixel rounds to 0.
describe('WX-143 PRATE unit conversion', () => {
  const SERVER_MIN = 0;
  const SERVER_MAX = 0.05; // kg/m^2/s
  const SERVER_UNITS = 'kg/m^2/s';

  /** 8-bit level the server writes for a rate in kg/m^2/s. */
  const serverGray = (rate: number) => Math.round((rate / SERVER_MAX) * 255);
  /** mm/hr the client reads back from a renormalized gray level. */
  const readMmPerHr = (gray: number) =>
    PARAMETER_SCALES.PRATE.min + (gray / 255) * (PARAMETER_SCALES.PRATE.max - PARAMETER_SCALES.PRATE.min);

  it('knows the kg/m^2/s -> mm/hr factor in every spelling the configs use', () => {
    expect(unitConversionFactor('kg/m^2/s', 'mm/hr')).toBe(3600);
    expect(unitConversionFactor('kg m-2 s-1', 'mm/hr')).toBe(3600);
    expect(unitConversionFactor('kg/m²/s', 'mm/hr')).toBe(3600);
    expect(unitConversionFactor('mm/hr', 'mm/hr')).toBe(1);
    expect(unitConversionFactor('mm/h', 'mm/hr')).toBe(1);
    expect(unitConversionFactor(undefined, 'mm/hr')).toBe(1);
    expect(unitConversionFactor('K', 'K')).toBe(1);
    expect(normalizeUnitString(' kg m-2 s-1 ')).toBe('kg/m2/s');
  });

  it('a heavy rain cell (0.01 kg/m^2/s = 36 mm/hr) is not rendered as zero', () => {
    const src = tile([[serverGray(0.01), 255]]);
    const out = renormalizeToGlobalScale(src, SERVER_MIN, SERVER_MAX, 'PRATE', SERVER_UNITS);
    expect(out[0]).toBeGreaterThan(0);
    expect(readMmPerHr(out[0])).toBeCloseTo(36, 0);
  });

  it('reads back the true rate across the whole server range', () => {
    const step = (PARAMETER_SCALES.PRATE.max - PARAMETER_SCALES.PRATE.min) / 255;
    for (const rate of [0, 0.0005, 0.002, 0.01, 0.025, 0.05]) {
      const src = tile([[serverGray(rate), 255]]);
      const out = renormalizeToGlobalScale(src, SERVER_MIN, SERVER_MAX, 'PRATE', SERVER_UNITS);
      // within one quantization step of the scale
      expect(Math.abs(readMmPerHr(out[0]) - rate * 3600)).toBeLessThanOrEqual(step);
    }
  });

  it('distinct server levels stay distinct (the layer is not flat)', () => {
    const src = tile([[1, 255], [2, 255], [50, 255], [255, 255]]);
    const out = renormalizeToGlobalScale(src, SERVER_MIN, SERVER_MAX, 'PRATE', SERVER_UNITS);
    expect([out[0], out[4], out[8], out[12]]).toEqual([1, 2, 50, 255]);
  });

  it('the scale covers the server valid range, expressed in mm/hr', () => {
    expect(PARAMETER_SCALES.PRATE.unit).toBe('mm/hr');
    expect(PARAMETER_SCALES.PRATE.min).toBe(0);
    expect(PARAMETER_SCALES.PRATE.max).toBeGreaterThanOrEqual(SERVER_MAX * 3600);
  });

  it('leaves parameters whose units already match untouched', () => {
    const src = tile([[128, 255]]);
    const withUnits = renormalizeToGlobalScale(src, 0, 100, 'RH', '%');
    const without = renormalizeToGlobalScale(src, 0, 100, 'RH');
    expect(withUnits[0]).toBe(128);
    expect(without[0]).toBe(128);
  });
});
