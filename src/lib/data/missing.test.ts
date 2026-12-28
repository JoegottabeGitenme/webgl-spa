import { describe, it, expect } from 'vitest';
import {
  hasValue,
  interpolateSeriesAt,
  mapMissing,
  resolveStepInputs,
  valueAt,
  type StepSeries,
} from './missing';

// WX-149: the server returns null in CoverageJSON `values` past a model's
// horizon and in nodata cells. Those nulls used to become 0 degC, 50 % RH,
// calm wind, 1.5x gust and 0 mm; they must stay missing.

describe('WX-149 valueAt', () => {
  it('returns real values, including zero', () => {
    expect(valueAt([273.15, 0, -5], 0)).toBe(273.15);
    expect(valueAt([273.15, 0, -5], 1)).toBe(0);
    expect(valueAt([273.15, 0, -5], 2)).toBe(-5);
  });

  it('returns null for null, undefined, out of range, NaN and absent series', () => {
    expect(valueAt([1, null, undefined, NaN], 1)).toBeNull();
    expect(valueAt([1, null, undefined, NaN], 2)).toBeNull();
    expect(valueAt([1, null, undefined, NaN], 3)).toBeNull();
    expect(valueAt([1], 5)).toBeNull();
    expect(valueAt([], 0)).toBeNull();
    expect(valueAt(null, 0)).toBeNull();
    expect(valueAt(undefined, 0)).toBeNull();
  });

  it('mapMissing converts values and keeps null', () => {
    expect(mapMissing(273.15, k => k - 273.15)).toBe(0);
    expect(mapMissing(null, k => k - 273.15)).toBeNull();
  });
});

describe('WX-149 resolveStepInputs', () => {
  // step 0 complete, step 1 past the horizon (all null)
  const full: StepSeries = {
    tmpValues: [290, null],
    rhValues: [60, null],
    dptValues: [282, null],
    ugrdValues: [3, null],
    vgrdValues: [4, null],
    gustValues: [9, null],
    apcpValues: [0.2, null],
    popValues: null,
  };

  it('passes real values through unchanged', () => {
    expect(resolveStepInputs(full, 0)).toEqual({
      tmpK: 290,
      rh: 60,
      dptK: 282,
      windSpeedMs: 5,
      gustMs: 9,
      precipMm: 0.2,
      precipProbability: null,
    });
  });

  it('a step past the model horizon is missing, not 15 degC / 50 % / calm / dry', () => {
    expect(resolveStepInputs(full, 1)).toBeNull();
    expect(resolveStepInputs(full, 7)).toBeNull();
  });

  const missingOne = (key: keyof StepSeries) => ({ ...full, [key]: [null, null] }) as StepSeries;

  it('each missing input makes the step missing (no per-field default)', () => {
    expect(resolveStepInputs(missingOne('tmpValues'), 0)).toBeNull(); // was 288 K
    expect(resolveStepInputs(missingOne('rhValues'), 0)).toBeNull(); // was 50 %
    expect(resolveStepInputs(missingOne('dptValues'), 0)).toBeNull(); // was T - 5 K
    expect(resolveStepInputs(missingOne('ugrdValues'), 0)).toBeNull(); // was 0 m/s
    expect(resolveStepInputs(missingOne('vgrdValues'), 0)).toBeNull(); // was 0 m/s
    expect(resolveStepInputs(missingOne('gustValues'), 0)).toBeNull(); // was 1.5 x wind
    expect(resolveStepInputs(missingOne('apcpValues'), 0)).toBeNull(); // was 0 mm
  });

  it('an empty series (parameter absent from the response) is missing too', () => {
    expect(resolveStepInputs({ ...full, apcpValues: [] }, 0)).toBeNull();
    expect(resolveStepInputs({ ...full, gustValues: [] }, 0)).toBeNull();
  });

  it('true zeros are data: calm, dry air is not "missing"', () => {
    const calm: StepSeries = { ...full, ugrdValues: [0], vgrdValues: [0], gustValues: [0], apcpValues: [0] };
    const r = resolveStepInputs(calm, 0);
    expect(r).not.toBeNull();
    expect(r!.windSpeedMs).toBe(0);
    expect(r!.gustMs).toBe(0);
    expect(r!.precipMm).toBe(0);
  });

  it('gust-only models derive sustained wind from a real gust, never from a default', () => {
    const nbm: StepSeries = { ...full, ugrdValues: null, vgrdValues: null };
    expect(resolveStepInputs(nbm, 0)!.windSpeedMs).toBeCloseTo(5.4, 10);
    expect(resolveStepInputs(nbm, 1)).toBeNull(); // gust null: was 5 m/s
  });

  it('POP-only models need a real POP', () => {
    const ndfd: StepSeries = { ...full, ugrdValues: null, vgrdValues: null, apcpValues: null, popValues: [80, null] };
    const r = resolveStepInputs(ndfd, 0)!;
    expect(r.precipProbability).toBe(80);
    expect(r.precipMm).toBeCloseTo(1.6, 10);
    expect(resolveStepInputs({ ...ndfd, tmpValues: [290, 290], rhValues: [60, 60], dptValues: [282, 282], gustValues: [9, 9] }, 1)).toBeNull(); // POP null: was 0 %
  });

  it('a model that provides neither APCP nor POP has unknown precipitation', () => {
    expect(resolveStepInputs({ ...full, apcpValues: null, popValues: null }, 0)).toBeNull(); // was 0 mm
  });
});

describe('WX-149 interpolateSeriesAt (marker readout)', () => {
  const t = (h: number) => `2026-12-27T${String(h).padStart(2, '0')}:00:00Z`;
  const series = [
    { timestamp: t(0), value: 280 },
    { timestamp: t(1), value: 282 },
    { timestamp: t(2), value: null },
    { timestamp: t(3), value: null },
    { timestamp: t(4), value: 290 },
  ];

  it('interpolates between two real points', () => {
    expect(interpolateSeriesAt(series, '2026-12-27T00:30:00Z')).toBeCloseTo(281, 10);
    expect(interpolateSeriesAt(series, t(1))).toBe(282);
  });

  it('a null point reads as missing, not as 0', () => {
    expect(interpolateSeriesAt(series, t(2))).toBeNull();
  });

  it('does not interpolate toward a null neighbour (was 282 -> 0 K)', () => {
    expect(interpolateSeriesAt(series, '2026-12-27T01:30:00Z')).toBeNull();
    expect(interpolateSeriesAt(series, '2026-12-27T03:30:00Z')).toBeNull();
    expect(interpolateSeriesAt(series, '2026-12-27T02:30:00Z')).toBeNull();
  });

  it('outside the series uses the nearest point, which may be missing', () => {
    expect(interpolateSeriesAt(series, '2026-12-26T12:00:00Z')).toBe(280);
    expect(interpolateSeriesAt(series, '2026-12-28T12:00:00Z')).toBe(290);
    const tail = [{ timestamp: t(0), value: 280 }, { timestamp: t(1), value: null }];
    expect(interpolateSeriesAt(tail, t(5))).toBeNull();
    expect(interpolateSeriesAt([], t(0))).toBeNull();
  });

  it('hasValue keeps zeros and drops nulls', () => {
    const pts = [{ timestamp: t(0), value: 0 }, { timestamp: t(1), value: null }];
    expect(pts.filter(hasValue)).toEqual([{ timestamp: t(0), value: 0 }]);
  });
});
