import { describe, it, expect } from 'vitest';
import {
  PARAMETER_SCALES,
  dataValueToGrayscale,
  hasParameterScale,
  normalizeUnitString,
  renormalizeToGlobalScale,
  resolveParameterScale,
  unitConversionFactor,
} from './parameter-scales';

// WX-144: server valid ranges, from weather-wms config/edr/*.yaml (units from
// config/models/*.yaml). [parameter, min, max] is the widest range any
// collection serves the parameter with.
const SERVER_VALID_RANGES: Array<[string, number, number]> = [
  ['TMP', 150, 350],
  ['DPT', 150, 330],
  ['RH', 0, 100],
  ['UGRD', -200, 200],
  ['VGRD', -200, 200],
  ['WIND', 0, 100],
  ['GUST', 0, 150],
  ['HGT', -500, 35000],
  ['PRES', 50000, 110000],
  ['PRMSL', 85000, 110000],
  ['MSLMA', 85000, 110000],
  ['APCP', 0, 1000],
  ['REFC', -30, 80],
  ['VIS', 0, 100000],
  ['CAPE', 0, 10000],
  ['CIN', -2000, 0],
  ['TCDC', 0, 100],
  ['SNOD', 0, 20],
  ['WEASD', 0, 2000],
  ['DSWRF', 0, 1500],
  ['DLWRF', 0, 700],
  ['PWAT', 0, 100],
  ['TSOIL', 200, 350],
  ['TMAX', 180, 350],
  ['TMIN', 180, 340],
  ['PRECIP_RATE', 0, 500],
  ['REFL', -30, 80],
];

describe('WX-144 scales cover the server valid ranges', () => {
  for (const [parameter, min, max] of SERVER_VALID_RANGES) {
    it(`${parameter} has a scale that does not clip ${min}..${max}`, () => {
      expect(hasParameterScale(parameter)).toBe(true);
      const scale = PARAMETER_SCALES[parameter];
      expect(scale.min).toBeLessThanOrEqual(min);
      expect(scale.max).toBeGreaterThanOrEqual(max);
    });
  }

  it('an 80 m/s jet and a 100 m/s jet are distinguishable (not both clipped)', () => {
    const g80 = dataValueToGrayscale(80, 'UGRD');
    const g100 = dataValueToGrayscale(100, 'UGRD');
    expect(g80).toBeLessThan(255);
    expect(g100).toBeGreaterThan(g80);
    expect(dataValueToGrayscale(-80, 'VGRD')).toBeGreaterThan(0);
  });

  it('30 hPa geopotential height (~24 km) is not clipped', () => {
    expect(dataValueToGrayscale(24000, 'HGT')).toBeLessThan(255);
    expect(dataValueToGrayscale(-100, 'HGT')).toBeGreaterThan(0);
  });

  it('MSLMA no longer saturates: 1000 hPa and 1030 hPa map to different mid-scale grays', () => {
    const src = new Uint8ClampedArray([153, 153, 153, 255, 184, 184, 184, 255]);
    // server encodes with valid_range 85000..110000 Pa
    const out = renormalizeToGlobalScale(src, 85000, 110000, 'MSLMA', 'Pa');
    expect(out[0]).toBe(153);
    expect(out[4]).toBe(184);
  });

  it('an unlisted parameter keeps the server encoding and reports the server range', () => {
    expect(hasParameterScale('CMI_C13')).toBe(false);
    const src = new Uint8ClampedArray([10, 10, 10, 255, 200, 200, 200, 255]);
    const out = renormalizeToGlobalScale(src, 180, 350, 'CMI_C13', 'K');
    expect(Array.from(out)).toEqual(Array.from(src));
    const scale = resolveParameterScale('CMI_C13', { dataMin: 180, dataMax: 350, units: 'K' });
    expect(scale.min).toBe(180);
    expect(scale.max).toBe(350);
    expect(scale.unit).toBe('K');
    // value read back with that scale is the value the server encoded
    expect(scale.min + (200 / 255) * (scale.max - scale.min)).toBeCloseTo(180 + (200 / 255) * 170, 6);
  });

  it('a listed parameter ignores the tile range and uses the fixed scale', () => {
    const scale = resolveParameterScale('TMP', { dataMin: 180, dataMax: 340, units: 'K' });
    expect(scale).toBe(PARAMETER_SCALES.TMP);
  });

  it('falls back to the default scale when there is no usable server range', () => {
    const scale = resolveParameterScale('NOPE', { dataMin: 5, dataMax: 5, units: '' });
    expect(scale.min).toBe(0);
    expect(scale.max).toBe(255);
  });
});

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
