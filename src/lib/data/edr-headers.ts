/**
 * Metadata the EDR server sends in the headers of a PNG /area response.
 */

import type { TileMetadata } from './edr-client';

/**
 * Convert Web Mercator (EPSG:3857) coordinates in meters to lat/lng
 */
export function mercatorToLngLat(x: number, y: number): [number, number] {
  const lng = x * 180 / 20037508.34;
  const lat = Math.atan(Math.exp(y * Math.PI / 20037508.34)) * 360 / Math.PI - 90;
  return [lng, lat];
}

/**
 * Parse EDR-specific headers from response
 *
 * - `datetime` is the valid time of the data, from `X-EDR-Valid-Time` (the
 *   instant the server actually answered with, which is the nearest step or
 *   scan and not always the one requested). `X-EDR-Datetime` is the name older
 *   servers used and is read as a fallback.
 * - `X-EDR-CRS` is optional: it cannot be read cross-origin unless the server
 *   lists it in Access-Control-Expose-Headers, and the SPA only requests
 *   CRS:84, so a missing header means CRS:84.
 */
export function parseEdrHeaders(headers: Pick<Headers, 'get'>): TileMetadata {
  const getHeader = (name: string): string => {
    const value = headers.get(name);
    if (!value) {
      throw new Error(`Missing required header: ${name}`);
    }
    return value;
  };

  const getNumericHeader = (name: string): number => {
    const value = parseFloat(getHeader(name));
    if (isNaN(value)) {
      throw new Error(`Invalid numeric header: ${name}`);
    }
    return value;
  };

  const bboxStr = getHeader("x-edr-bbox");
  const bboxParts = bboxStr.split(",").map(Number);
  if (bboxParts.length !== 4 || bboxParts.some(isNaN)) {
    throw new Error(`Invalid bbox header: ${bboxStr}`);
  }

  const responseCrs = headers.get("x-edr-crs")?.trim() || "CRS:84";

  // Parse bbox - server appears to always return [west, south, east, north] in degrees
  // regardless of requested CRS (CRS only affects image projection)
  let [west, south, east, north] = bboxParts;

  // Check if values look like meters (EPSG:3857) - if any coordinate > 360, it's meters
  const looksLikeMeters = bboxParts.some(v => Math.abs(v) > 360);
  if (looksLikeMeters) {
    // Convert from meters to degrees
    const [minX, minY, maxX, maxY] = bboxParts;
    [west, south] = mercatorToLngLat(minX, minY);
    [east, north] = mercatorToLngLat(maxX, maxY);
    console.log(`Converted bbox from meters: [${minX}, ${minY}, ${maxX}, ${maxY}] -> [${west}, ${south}, ${east}, ${north}]`);
  }

  // Normalize longitudes from 0-360 to -180 to 180 range for web map compatibility
  if (west > 180) west -= 360;
  if (east > 180) east -= 360;

  const validTime =
    headers.get("x-edr-valid-time")?.trim() ||
    headers.get("x-edr-datetime")?.trim() ||
    undefined;

  return {
    encoding: getHeader("x-edr-encoding"),
    min: getNumericHeader("x-edr-min"),
    max: getNumericHeader("x-edr-max"),
    units: getHeader("x-edr-units"),
    bbox: [west, south, east, north] as [number, number, number, number],
    width: getNumericHeader("x-edr-width"),
    height: getNumericHeader("x-edr-height"),
    parameter: getHeader("x-edr-parameter"),
    crs: responseCrs,
    datetime: validTime,
  };
}
