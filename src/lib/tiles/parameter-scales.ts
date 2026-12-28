/**
 * Global Fixed Scales for Weather Parameters
 * 
 * These scales ensure consistent coloring across tiles and animation frames.
 * Values are based on typical meteorological ranges.
 */

export interface ParameterScale {
  /** Minimum value in native units */
  min: number;
  /** Maximum value in native units */
  max: number;
  /** Unit string */
  unit: string;
  /** Human-readable parameter name */
  name: string;
}

/**
 * Global fixed scales for each weather parameter.
 * Keys match EDR parameter names (e.g., TMP, RH, APCP).
 *
 * Ranges are the server's `valid_range` for the parameter (weather-wms
 * config/edr/*.yaml, units from config/models/*.yaml), taken as the union over
 * every collection that serves it, so no value the server can encode is
 * clipped. A scale narrower than the server range silently saturates real data
 * (e.g. an 80 m/s jet on a +/-50 m/s scale); keep them in step with the server.
 * Parameters without an entry fall back to the tile's own server range, see
 * resolveParameterScale().
 */
export const PARAMETER_SCALES: Record<string, ParameterScale> = {
  // Temperature (Kelvin). gfs-isobaric 150..350, hrrr/nbm 180..340.
  TMP: {
    min: 150,
    max: 350,
    unit: 'K',
    name: 'Temperature',
  },
  
  // Relative Humidity (percent)
  RH: {
    min: 0,
    max: 100,
    unit: '%',
    name: 'Relative Humidity',
  },
  
  // Accumulated Precipitation (mm or kg/m²)
  APCP: {
    min: 0,
    max: 1000,  // gfs 0..1000, hrrr 0..500 (run-total accumulation)
    unit: 'mm',
    name: 'Accumulated Precipitation',
  },
  
  // Precipitation Rate, displayed in mm/hr.
  // The server serves PRATE in kg/m^2/s (numerically mm/s) with valid_range
  // 0..0.05 (config/models/hrrr.yaml, config/edr/hrrr.yaml), i.e. 0..180 mm/hr.
  // Tile values are converted with unitConversionFactor() before they are
  // mapped onto this scale (see renormalizeToGlobalScale).
  PRATE: {
    min: 0,
    max: 180,   // 0.05 kg/m^2/s * 3600 s/hr
    unit: 'mm/hr',
    name: 'Precipitation Rate',
  },
  
  // Composite Reflectivity (dBZ)
  REFC: {
    min: -30,   // gfs -30..80, hrrr -10..80
    max: 80,
    unit: 'dBZ',
    name: 'Composite Reflectivity',
  },
  
  // U-component of wind (m/s). gfs +/-200, hrrr +/-150, nbm/gfswave +/-100.
  UGRD: {
    min: -200,
    max: 200,
    unit: 'm/s',
    name: 'U-Wind Component',
  },
  
  // V-component of wind (m/s)
  VGRD: {
    min: -200,
    max: 200,
    unit: 'm/s',
    name: 'V-Wind Component',
  },
  
  // Wind Speed (m/s). nbm/nldas 0..100, gfswave 0..80.
  WIND: {
    min: 0,
    max: 100,
    unit: 'm/s',
    name: 'Wind Speed',
  },

  // Wind Speed (NDFD name)
  WSPD: {
    min: 0,
    max: 100,
    unit: 'm/s',
    name: 'Wind Speed',
  },

  // Wind Gust (m/s). gfs/nbm 0..150, hrrr 0..100.
  GUST: {
    min: 0,
    max: 150,
    unit: 'm/s',
    name: 'Wind Gust',
  },

  // Wind Direction (degrees)
  WDIR: {
    min: 0,
    max: 360,
    unit: 'degrees',
    name: 'Wind Direction',
  },
  
  // Geopotential Height (gpm). gfs -500..35000, hrrr -500..20000
  // (1000 hPa heights go negative under deep lows).
  HGT: {
    min: -500,
    max: 35000,
    unit: 'gpm',
    name: 'Geopotential Height',
  },
  
  // Dew Point Temperature (Kelvin). gfs 150..330, hrrr/nbm 180..320.
  DPT: {
    min: 150,
    max: 330,
    unit: 'K',
    name: 'Dew Point Temperature',
  },
  
  // Surface Pressure (Pa). hrrr/nldas 50000..110000 (high terrain is ~550 hPa).
  PRES: {
    min: 50000,
    max: 110000,
    unit: 'Pa',
    name: 'Surface Pressure',
  },
  
  // Mean Sea Level Pressure (Pa). gfs 85000..110000.
  PRMSL: {
    min: 85000,
    max: 110000,
    unit: 'Pa',
    name: 'Mean Sea Level Pressure',
  },

  // MSLP alias (some models use this instead of PRMSL)
  MSLP: {
    min: 85000,
    max: 110000,
    unit: 'Pa',
    name: 'Mean Sea Level Pressure',
  },

  // MSLET - Mean Sea Level Pressure (ETA model reduction)
  MSLET: {
    min: 85000,
    max: 110000,
    unit: 'Pa',
    name: 'Mean Sea Level Pressure (ETA)',
  },

  // MSLMA - Mean Sea Level Pressure (MAPS reduction), hrrr-mean-sea-level
  MSLMA: {
    min: 85000,
    max: 110000,
    unit: 'Pa',
    name: 'Mean Sea Level Pressure (MAPS)',
  },
  
  // Cloud Cover (percent)
  TCDC: {
    min: 0,
    max: 100,
    unit: '%',
    name: 'Total Cloud Cover',
  },
  
  // Visibility (meters)
  VIS: {
    min: 0,
    max: 100000, // gfs 0..100000, hrrr/nbm 0..50000
    unit: 'm',
    name: 'Visibility',
  },
  
  // Convective Available Potential Energy (J/kg). Server 0..10000.
  CAPE: {
    min: 0,
    max: 10000,
    unit: 'J/kg',
    name: 'CAPE',
  },
  
  // Convective Inhibition (J/kg). hrrr/nbm -2000..0, gfs -1000..0.
  CIN: {
    min: -2000,
    max: 0,
    unit: 'J/kg',
    name: 'CIN',
  },

  // --- Parameters the server serves that previously had no scale -----------
  // (they fell back to 0..255, which saturates or flattens the layer)

  LCDC: { min: 0, max: 100, unit: '%', name: 'Low Cloud Cover' },
  MCDC: { min: 0, max: 100, unit: '%', name: 'Middle Cloud Cover' },
  HCDC: { min: 0, max: 100, unit: '%', name: 'High Cloud Cover' },
  SKY: { min: 0, max: 100, unit: '%', name: 'Sky Cover' },
  MAXRH: { min: 0, max: 100, unit: '%', name: 'Maximum Relative Humidity' },
  MINRH: { min: 0, max: 100, unit: '%', name: 'Minimum Relative Humidity' },
  POP01: { min: 0, max: 100, unit: '%', name: 'Probability of Precipitation (1 h)' },
  POP06: { min: 0, max: 100, unit: '%', name: 'Probability of Precipitation (6 h)' },
  POP12: { min: 0, max: 100, unit: '%', name: 'Probability of Precipitation (12 h)' },

  TMAX: { min: 180, max: 350, unit: 'K', name: 'Maximum Temperature' },
  TMIN: { min: 180, max: 340, unit: 'K', name: 'Minimum Temperature' },
  APTMP: { min: 180, max: 350, unit: 'K', name: 'Apparent Temperature' },
  TSOIL: { min: 200, max: 350, unit: 'K', name: 'Soil Temperature' },

  // Snow depth (m), hrrr 0..20
  SNOD: { min: 0, max: 20, unit: 'm', name: 'Snow Depth' },
  // Water equivalent of accumulated snow depth (kg/m^2), hrrr 0..2000
  WEASD: { min: 0, max: 2000, unit: 'kg/m^2', name: 'Snow Water Equivalent' },
  // Snow accumulation (m), nbm 0..3
  ASNOW06: { min: 0, max: 3, unit: 'm', name: 'Snow Accumulation (6 h)' },
  // Precipitable water (kg/m^2 = mm), 0..100
  PWAT: { min: 0, max: 100, unit: 'mm', name: 'Precipitable Water' },
  // NBM accumulations (kg/m^2 = mm): APCP01 0..300, APCP06 0..600
  APCP01: { min: 0, max: 300, unit: 'mm', name: 'Precipitation (1 h)' },
  APCP06: { min: 0, max: 600, unit: 'mm', name: 'Precipitation (6 h)' },
  // Volumetric soil moisture (fraction), hrrr 0..1
  SOILW: { min: 0, max: 1, unit: '1', name: 'Soil Moisture' },

  // Radiation fluxes (W/m^2)
  DSWRF: { min: 0, max: 1500, unit: 'W/m^2', name: 'Downward Shortwave Radiation' },
  DLWRF: { min: 0, max: 700, unit: 'W/m^2', name: 'Downward Longwave Radiation' },

  // Cloud ceiling (m), nbm 0..20000
  CEIL: { min: 0, max: 20000, unit: 'm', name: 'Cloud Ceiling' },

  // MRMS
  REFL: { min: -30, max: 80, unit: 'dBZ', name: 'Reflectivity' },
  PRECIP_RATE: { min: 0, max: 500, unit: 'mm/hr', name: 'Precipitation Rate' },
  QPE_01H: { min: 0, max: 200, unit: 'mm', name: 'QPE (1 h)' },
  QPE_24H: { min: 0, max: 500, unit: 'mm', name: 'QPE (24 h)' },
  QPE_72H: { min: 0, max: 1000, unit: 'mm', name: 'QPE (72 h)' },

  // GFS-Wave
  HTSGW: { min: 0, max: 25, unit: 'm', name: 'Significant Wave Height' },
  WVHGT: { min: 0, max: 20, unit: 'm', name: 'Wind Wave Height' },
};

/** True when the parameter has an entry in PARAMETER_SCALES. */
export function hasParameterScale(parameter: string): boolean {
  return Object.prototype.hasOwnProperty.call(PARAMETER_SCALES, parameter);
}

/** The range and units the server reported for a tile (X-EDR-Min/Max/Units). */
export interface ServerTileRange {
  dataMin: number;
  dataMax: number;
  units: string;
}

/**
 * Scale to use for a parameter: its PARAMETER_SCALES entry, or - for a
 * parameter without one - the range the server encoded the tile with.
 *
 * The server encodes every tile of a collection with the parameter's
 * configured `valid_range`, so that range is already consistent across tiles
 * and frames and is the correct scale for an unlisted parameter. (The old
 * behaviour, a fixed 0..255 scale, saturated e.g. a pressure field to white.)
 */
export function resolveParameterScale(
  parameter: string,
  serverRange?: ServerTileRange | null
): ParameterScale {
  if (hasParameterScale(parameter)) {
    return PARAMETER_SCALES[parameter];
  }
  if (
    serverRange &&
    Number.isFinite(serverRange.dataMin) &&
    Number.isFinite(serverRange.dataMax) &&
    serverRange.dataMax > serverRange.dataMin
  ) {
    return {
      min: serverRange.dataMin,
      max: serverRange.dataMax,
      unit: serverRange.units,
      name: parameter,
    };
  }
  return getParameterScale(parameter);
}

/**
 * Get the global fixed scale for a parameter.
 * Returns a default scale if parameter is unknown.
 */
export function getParameterScale(parameter: string): ParameterScale {
  if (hasParameterScale(parameter)) {
    return PARAMETER_SCALES[parameter];
  }
  
  // Default scale for unknown parameters (0-255 for grayscale range)
  console.warn(`Unknown parameter "${parameter}", using default scale`);
  return {
    min: 0,
    max: 255,
    unit: '',
    name: parameter,
  };
}

/**
 * Normalize a data value to 0-1 range using the global fixed scale.
 */
export function normalizeValue(value: number, parameter: string): number {
  const scale = getParameterScale(parameter);
  return (value - scale.min) / (scale.max - scale.min);
}

/**
 * Denormalize a 0-1 value back to the parameter's native range.
 */
export function denormalizeValue(normalized: number, parameter: string): number {
  const scale = getParameterScale(parameter);
  return normalized * (scale.max - scale.min) + scale.min;
}

/**
 * Convert a grayscale byte (0-255) to the actual data value using
 * the tile's metadata (from server headers).
 */
export function grayscaleToDataValue(
  grayscale: number,
  tileMin: number,
  tileMax: number
): number {
  return tileMin + (grayscale / 255) * (tileMax - tileMin);
}

/**
 * Convert an actual data value to a grayscale byte (0-255) using
 * the global fixed scale for consistent coloring across tiles.
 */
export function dataValueToGrayscale(value: number, parameter: string): number {
  const scale = getParameterScale(parameter);
  const normalized = (value - scale.min) / (scale.max - scale.min);
  const clamped = Math.max(0, Math.min(1, normalized));
  return Math.round(clamped * 255);
}

/**
 * Canonical spelling of a unit string, so that "kg/m^2/s", "kg m-2 s-1" and
 * "kg/m²/s" compare equal.
 */
export function normalizeUnitString(units: string): string {
  return units
    .trim()
    .toLowerCase()
    .replace(/²/g, '2')
    .replace(/\^|\*\*/g, '')
    .replace(/\s+/g, '')
    .replace(/kgm-2s-1/g, 'kg/m2/s')
    .replace(/\/h(ou)?r?$/, '/hr');
}

/**
 * Multiplicative conversions from a unit the server sends (X-EDR-Units,
 * normalized with normalizeUnitString) to the unit a scale is defined in.
 */
const UNIT_FACTORS: Record<string, Record<string, number>> = {
  'mm/hr': {
    'kg/m2/s': 3600, // 1 kg/m^2 of water = 1 mm depth
    'mm/s': 3600,
    'kg/m2/hr': 1,
  },
};

/**
 * Factor that converts a value in `sourceUnits` (as reported by the server)
 * into `scaleUnit`. Returns 1 when the units already match, or when no
 * conversion is known (the value is then assumed to be in the scale's unit).
 */
export function unitConversionFactor(sourceUnits: string | undefined | null, scaleUnit: string): number {
  if (!sourceUnits) return 1;
  const source = normalizeUnitString(sourceUnits);
  const target = normalizeUnitString(scaleUnit);
  if (source === target) return 1;
  return UNIT_FACTORS[target]?.[source] ?? 1;
}

/**
 * Renormalize tile grayscale data from tile-local range to global fixed scale.
 * This ensures consistent coloring across tiles with different min/max values.
 *
 * `tileMin`/`tileMax` are in the server's units (`tileUnits`, the X-EDR-Units
 * header); they are converted to the scale's unit first, so a server that
 * serves PRATE in kg/m^2/s lands correctly on the mm/hr scale.
 */
export function renormalizeToGlobalScale(
  grayscaleData: Uint8ClampedArray,
  tileMin: number,
  tileMax: number,
  parameter: string,
  tileUnits?: string
): Uint8ClampedArray {
  // No fixed scale for this parameter: keep the server's own encoding (its
  // valid_range), which resolveParameterScale() reports as the scale.
  if (!hasParameterScale(parameter)) {
    return new Uint8ClampedArray(grayscaleData);
  }

  const result = new Uint8ClampedArray(grayscaleData.length);
  const scale = getParameterScale(parameter);
  const factor = unitConversionFactor(tileUnits, scale.unit);
  tileMin *= factor;
  tileMax *= factor;
  
  for (let i = 0; i < grayscaleData.length; i += 4) {
    // Nodata (alpha 0) stays nodata: gray 0 / alpha 0. Renormalizing its gray
    // would give missing pixels a plausible-looking value on the global scale.
    if (grayscaleData[i + 3] === 0) {
      continue; // result is zero-initialized
    }

    // Get grayscale value (assuming R=G=B)
    const localGrayscale = grayscaleData[i];
    
    // Convert to actual data value (in the scale's unit) using tile's local range
    const dataValue = tileMin + (localGrayscale / 255) * (tileMax - tileMin);
    
    // Convert to grayscale using global fixed scale
    const globalNormalized = (dataValue - scale.min) / (scale.max - scale.min);
    const globalGrayscale = Math.round(Math.max(0, Math.min(1, globalNormalized)) * 255);
    
    // Write to result (grayscale = R=G=B)
    result[i] = globalGrayscale;     // R
    result[i + 1] = globalGrayscale; // G
    result[i + 2] = globalGrayscale; // B
    result[i + 3] = grayscaleData[i + 3]; // Preserve alpha
  }
  
  return result;
}
