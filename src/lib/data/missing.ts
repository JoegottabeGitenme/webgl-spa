/**
 * Missing-data handling for EDR point (CoverageJSON) responses.
 *
 * Past a model's horizon, or in nodata cells, the server returns `null`
 * entries in `ranges.<PARAM>.values`. A null is "no data": it must never be
 * replaced by a plausible default (0 degC, 50 % RH, calm, no rain), because
 * the readout and every score derived from it would then be invented.
 */

/** A CoverageJSON value series as it arrives: numbers with null gaps. */
export type ValueSeries = ReadonlyArray<number | null | undefined>;

/**
 * The value at index `i`, or null when it is missing (null, undefined, out of
 * range, or not a finite number).
 */
export function valueAt(series: ValueSeries | null | undefined, i: number): number | null {
  if (!series) return null;
  const v = series[i];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Apply `fn` to a value, keeping null as null. */
export function mapMissing<T>(value: number | null, fn: (v: number) => T): T | null {
  return value === null ? null : fn(value);
}

/** A point of a time series whose value may be missing. */
export interface NullableTimeSeriesPoint {
  timestamp: string;
  value: number | null;
}

/** Type guard: the point carries a real value. */
export function hasValue<P extends NullableTimeSeriesPoint>(point: P): point is P & { value: number } {
  return typeof point.value === 'number' && Number.isFinite(point.value);
}

/**
 * Value of a time series at `targetTimestamp`, linearly interpolated between
 * the two surrounding points (the nearest point is used outside the series).
 *
 * Missing stays missing: if a point needed for the answer has no value the
 * result is null. A gap is not bridged from more distant points and a null is
 * never treated as 0.
 */
export function interpolateSeriesAt(
  data: ReadonlyArray<NullableTimeSeriesPoint>,
  targetTimestamp: string
): number | null {
  if (data.length === 0) return null;

  const targetTime = new Date(targetTimestamp).getTime();
  if (Number.isNaN(targetTime)) return null;

  let before: NullableTimeSeriesPoint | null = null;
  let after: NullableTimeSeriesPoint | null = null;

  for (let i = 0; i < data.length; i++) {
    const pointTime = new Date(data[i].timestamp).getTime();
    if (pointTime <= targetTime) {
      before = data[i];
    }
    if (pointTime >= targetTime && !after) {
      after = data[i];
      break;
    }
  }

  const value = (p: NullableTimeSeriesPoint) => (hasValue(p) ? p.value : null);

  if (before && after) {
    const beforeTime = new Date(before.timestamp).getTime();
    const afterTime = new Date(after.timestamp).getTime();
    if (beforeTime === afterTime) return value(before); // exact match
    const b = value(before);
    const a = value(after);
    if (b === null || a === null) return null;
    const ratio = (targetTime - beforeTime) / (afterTime - beforeTime);
    return b + ratio * (a - b);
  }
  if (after) return value(after);   // target is before all points
  if (before) return value(before); // target is after all points
  return null;
}

/**
 * Raw per-parameter series for one model, as used by the mowing / painting
 * condition builders. A series that is `null` means "this model does not
 * provide the parameter" (a documented derivation is used instead); a series
 * that is present but has a null at a step means the value is missing there.
 */
export interface StepSeries {
  tmpValues: ValueSeries;
  rhValues: ValueSeries;
  dptValues: ValueSeries;
  /** null when the model has no U/V wind (sustained wind is derived from gust) */
  ugrdValues: ValueSeries | null;
  vgrdValues: ValueSeries | null;
  gustValues: ValueSeries;
  /** null when the model has no accumulated precipitation (POP is used) */
  apcpValues: ValueSeries | null;
  /** null when the model has no probability of precipitation */
  popValues: ValueSeries | null;
}

/** The complete set of inputs of one time step, all real values. */
export interface StepInputs {
  tmpK: number;
  rh: number;
  dptK: number;
  windSpeedMs: number;
  gustMs: number;
  precipMm: number;
  /** POP in percent when the model provides it, otherwise null */
  precipProbability: number | null;
}

/** Sustained wind as a share of gust, for models that only provide gust. */
export const SUSTAINED_FROM_GUST = 0.6;

/**
 * Collect the inputs of time step `i`. Returns null when any input the model
 * is supposed to provide is missing at that step, so the caller can leave the
 * step out instead of scoring made-up weather.
 */
export function resolveStepInputs(series: StepSeries, i: number): StepInputs | null {
  const tmpK = valueAt(series.tmpValues, i);
  const rh = valueAt(series.rhValues, i);
  const dptK = valueAt(series.dptValues, i);
  const gustMs = valueAt(series.gustValues, i);
  if (tmpK === null || rh === null || dptK === null || gustMs === null) return null;

  let windSpeedMs: number;
  if (series.ugrdValues && series.vgrdValues) {
    const u = valueAt(series.ugrdValues, i);
    const v = valueAt(series.vgrdValues, i);
    if (u === null || v === null) return null;
    windSpeedMs = Math.sqrt(u * u + v * v);
  } else {
    windSpeedMs = gustMs * SUSTAINED_FROM_GUST;
  }

  let precipProbability: number | null = null;
  if (series.popValues) {
    precipProbability = valueAt(series.popValues, i);
    if (precipProbability === null) return null;
  }

  let precipMm: number;
  if (series.apcpValues) {
    const apcp = valueAt(series.apcpValues, i);
    if (apcp === null) return null;
    precipMm = apcp;
  } else if (precipProbability !== null) {
    // POP-only models: rough amount estimate from the probability
    precipMm = precipProbability > 50 ? (precipProbability / 100) * 2 : 0;
  } else {
    return null; // the model says nothing about precipitation
  }

  return { tmpK, rh, dptK, windSpeedMs, gustMs, precipMm, precipProbability };
}
