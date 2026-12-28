import { describe, it, expect } from 'vitest';
import {
  ALL_WEATHER_MODELS,
  NDFD_OPTION_ENABLED,
  WEATHER_MODELS,
  fetchIfNdfdEnabled,
  isWeatherModelOffered,
  offeredWeatherModels,
} from './weather-models';

// WX-148: the server's NDFD collections are disabled (404), but the SPA still
// offered NDFD and fetched it. The option is hidden behind NDFD_OPTION_ENABLED;
// the code path stays.

describe('WX-148 NDFD option', () => {
  it('is off', () => {
    expect(NDFD_OPTION_ENABLED).toBe(false);
  });

  it('is not in the model table the UI lists', () => {
    expect(Object.keys(WEATHER_MODELS)).toEqual(['hrrr', 'gfs', 'nbm']);
    expect(WEATHER_MODELS.ndfd).toBeUndefined();
    expect(Object.values(WEATHER_MODELS).map(m => m!.name)).not.toContain('NDFD');
    expect(isWeatherModelOffered('ndfd')).toBe(false);
  });

  it('keeps the other models offered', () => {
    expect(isWeatherModelOffered('hrrr')).toBe(true);
    expect(isWeatherModelOffered('gfs')).toBe(true);
    expect(isWeatherModelOffered('nbm')).toBe(true);
    expect(WEATHER_MODELS.hrrr).toEqual(ALL_WEATHER_MODELS.hrrr);
  });

  it('keeps the NDFD definition for the code path', () => {
    expect(ALL_WEATHER_MODELS.ndfd.id).toBe('ndfd');
    expect(ALL_WEATHER_MODELS.ndfd.maxHoursAhead).toBe(168);
  });

  it('comes back, in its place, when the constant is switched on', () => {
    expect(Object.keys(offeredWeatherModels(true))).toEqual(['hrrr', 'gfs', 'nbm', 'ndfd']);
    expect(isWeatherModelOffered('ndfd', true)).toBe(true);
  });

  it('sends no NDFD request while the option is off', () => {
    let calls = 0;
    const fetchNdfd = () => {
      calls++;
      return Promise.resolve([1, 2, 3]);
    };
    fetchIfNdfdEnabled(fetchNdfd);
    expect(calls).toBe(0);
    fetchIfNdfdEnabled(fetchNdfd, true);
    expect(calls).toBe(1);
  });
});
