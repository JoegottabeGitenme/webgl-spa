/**
 * Query string of an EDR /area request for a PNG data image.
 *
 * `crop=true` (WX-146): without it the server answers a projected grid (HRRR,
 * NBM) with the WHOLE model domain whatever polygon is sent - every tile of a
 * view is the same domain-wide image, resampled to the tile size. With it the
 * image covers exactly the polygon's bounding box at the requested size (the
 * grid's own cell spacing when no size is sent), pixels outside the model
 * domain are no-data (alpha 0), and a polygon entirely outside the domain is a
 * 400. A lat/lon grid (GFS, MRMS) is always cut to the polygon, so the
 * parameter changes nothing there.
 *
 * Either way the image must be placed by the box the server reports in
 * `X-EDR-BBox` (TileMetadata.bbox), never by the polygon that was requested.
 */

/** Ask the server to cut PNG area images to the requested polygon's box. */
export const AREA_PNG_CROP = true;

export interface AreaRequestOptions {
  parameter: string;
  bbox: { west: number; south: number; east: number; north: number };
  crs: string;
  width?: number;   // If omitted, server returns native grid resolution
  height?: number;  // If omitted, server returns native grid resolution
  datetime?: string;
  z?: number;
}

/**
 * Build the query parameters of a PNG /area request.
 * Note: The server expects coordinates in lng/lat degrees regardless of output CRS.
 * The CRS parameter only affects the output projection of the returned image.
 *
 * @param depth - PNG bit depth ("8" / "16"), or null to leave it to the server
 */
export function buildAreaQueryParams(options: AreaRequestOptions, depth: string | null = null): URLSearchParams {
  const { parameter, width, height, bbox, crs, datetime, z } = options;

  // Always use lng/lat order (CRS:84 style) - server expects degrees for input
  const polygon = `POLYGON((${bbox.west} ${bbox.south},${bbox.east} ${bbox.south},${bbox.east} ${bbox.north},${bbox.west} ${bbox.north},${bbox.west} ${bbox.south}))`;

  const params = new URLSearchParams({
    coords: polygon,
    "parameter-name": parameter,
    f: "png",
    crs: crs,
  });

  // Cut a projected grid to the polygon instead of getting the whole domain
  if (AREA_PNG_CROP) {
    params.append("crop", "true");
  }

  // Add depth parameter if configured (some servers don't support it)
  if (depth !== null) {
    params.append("depth", depth);
  }

  // Only include width/height if specified - otherwise server returns native grid resolution
  if (width !== undefined) {
    params.append("width", width.toString());
  }
  if (height !== undefined) {
    params.append("height", height.toString());
  }

  // Add datetime if specified
  if (datetime) {
    params.append("datetime", datetime);
  }

  // Add vertical level if specified (e.g., pressure in hPa for isobaric data)
  if (z !== undefined) {
    params.append("z", z.toString());
  }

  return params;
}
