/**
 * Weather models the mowing / painting forecasts can be built from, and which
 * of them the UI offers.
 */

// Weather model identifier
export type WeatherModel = 'hrrr' | 'gfs' | 'nbm' | 'ndfd';

// Model metadata for UI display
export interface ModelInfo {
  id: WeatherModel;
  name: string;
  resolution: string;
  description: string;
  color: string;
  maxHoursAhead: number;
}

/**
 * Whether NDFD is offered in the UI and fetched (WX-148).
 *
 * The server disabled its NDFD collections on 2026-11-08 (`ndfd-surface`,
 * `ndfd-2m` and `ndfd-wind-2m-10m` are a 404), so the option is hidden and no
 * request is sent for it. The NDFD code path (fetchNDFDMowingData,
 * fetchNDFDPaintingData, the `ndfd` slot of the multi-model results) is kept:
 * set this to true to bring the option back when the collections return.
 */
export const NDFD_OPTION_ENABLED: boolean = false;

/** Every model the client knows, hidden ones included. Use for lookups by id. */
export const ALL_WEATHER_MODELS: Record<WeatherModel, ModelInfo> = {
  hrrr: {
    id: 'hrrr',
    name: 'HRRR',
    resolution: '3km',
    description: 'High-Resolution Rapid Refresh',
    color: '#3b82f6', // Blue
    maxHoursAhead: 18,
  },
  gfs: {
    id: 'gfs',
    name: 'GFS',
    resolution: '22km',
    description: 'Global Forecast System',
    color: '#22c55e', // Green
    maxHoursAhead: 120,
  },
  nbm: {
    id: 'nbm',
    name: 'NBM',
    resolution: '2.5km',
    description: 'National Blend of Models',
    color: '#8b5cf6', // Purple
    maxHoursAhead: 72,
  },
  ndfd: {
    id: 'ndfd',
    name: 'NDFD',
    resolution: '2.5km',
    description: 'National Digital Forecast Database (Official NWS)',
    color: '#f97316', // Orange
    maxHoursAhead: 168,
  },
};

/** Whether a model is offered in the UI. */
export function isWeatherModelOffered(id: WeatherModel, ndfdEnabled: boolean = NDFD_OPTION_ENABLED): boolean {
  return id !== 'ndfd' || ndfdEnabled;
}

/** The models to offer, as a table keyed by id: ALL_WEATHER_MODELS without the hidden ones. */
export function offeredWeatherModels(
  ndfdEnabled: boolean = NDFD_OPTION_ENABLED
): Partial<Record<WeatherModel, ModelInfo>> {
  const offered: Partial<Record<WeatherModel, ModelInfo>> = {};
  for (const model of Object.values(ALL_WEATHER_MODELS)) {
    if (isWeatherModelOffered(model.id, ndfdEnabled)) offered[model.id] = model;
  }
  return offered;
}

/**
 * Model configuration for the UI: what a selector or legend lists. NDFD is
 * absent while NDFD_OPTION_ENABLED is false.
 */
export const WEATHER_MODELS: Partial<Record<WeatherModel, ModelInfo>> = offeredWeatherModels();

/**
 * Run an NDFD fetch only while the option is enabled; otherwise answer with no
 * data and send nothing (the collections are a 404).
 */
export function fetchIfNdfdEnabled<T>(
  fetchNdfd: () => Promise<T[]>,
  ndfdEnabled: boolean = NDFD_OPTION_ENABLED
): Promise<T[]> {
  return ndfdEnabled ? fetchNdfd() : Promise.resolve([]);
}
