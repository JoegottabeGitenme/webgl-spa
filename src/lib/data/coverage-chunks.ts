/**
 * Splitting a long time range into several /position requests and merging the
 * CoverageJSON answers back into one series.
 */

/**
 * CoverageJSON response type for EDR API.
 * Used for type-safe access to weather data responses.
 */
export interface CoverageJSONResponse {
  type?: string;
  domain?: {
    type?: string;
    domainType?: string;
    axes?: {
      t?: { values?: string[] };
      x?: { values?: number[] };
      y?: { values?: number[] };
    };
  };
  ranges?: Record<string, {
    type?: string;
    dataType?: string;
    values?: number[];
    shape?: number[];
  }>;
}

/**
 * Split a time range into chunks to avoid exceeding API time step limits.
 * The API has a limit of 350 time steps per request. With 10-minute intervals,
 * that's about 58 hours. We use 6-hour chunks to be safe.
 *
 * Adjacent chunks share their boundary instant ([00,06], [06,12], ...) and the
 * server treats both ends of a range as inclusive, so each boundary instant is
 * answered twice. The chunks are left contiguous on purpose - the step of the
 * series is not known here, so a chunk cannot safely start "one step later" -
 * and mergeCoverageJSONResponses drops the repeated instant instead.
 *
 * @param startTime - ISO 8601 start time
 * @param endTime - ISO 8601 end time
 * @param chunkHours - Hours per chunk
 * @returns Array of [chunkStart, chunkEnd] tuples
 */
export function splitTimeRangeIntoChunks(
  startTime: string,
  endTime: string,
  chunkHours: number
): [string, string][] {
  const chunks: [string, string][] = [];
  const start = new Date(startTime);
  const end = new Date(endTime);
  const chunkMs = chunkHours * 60 * 60 * 1000;

  let chunkStart = start;
  while (chunkStart < end) {
    const chunkEnd = new Date(Math.min(chunkStart.getTime() + chunkMs, end.getTime()));
    chunks.push([chunkStart.toISOString(), chunkEnd.toISOString()]);
    chunkStart = chunkEnd;
  }

  return chunks;
}

/**
 * How many leading instants of `next` are already covered by the series so
 * far, i.e. are not later than its last instant. For chunks made by
 * splitTimeRangeIntoChunks this is 1 (the shared boundary) or 0.
 */
function countOverlappingInstants(lastMerged: string | undefined, next: string[]): number {
  if (lastMerged === undefined) return 0;
  const lastMs = Date.parse(lastMerged);
  if (Number.isNaN(lastMs)) return 0;

  let overlap = 0;
  while (overlap < next.length) {
    const ms = Date.parse(next[overlap]);
    if (Number.isNaN(ms) || ms > lastMs) break;
    overlap++;
  }
  return overlap;
}

/**
 * Merge CoverageJSON responses from multiple chunks, in time order.
 * Concatenates timestamp arrays and value arrays from each chunk; an instant a
 * chunk repeats from the one before it (the shared chunk boundary) is kept
 * once, with the earlier chunk's value.
 *
 * @param responses - Array of CoverageJSON response objects
 * @returns Merged response with all timestamps and values
 */
export function mergeCoverageJSONResponses(responses: CoverageJSONResponse[]): CoverageJSONResponse {
  if (responses.length === 0) return {};
  if (responses.length === 1) return responses[0];

  // Start with a deep copy of the first response structure
  const merged: CoverageJSONResponse = JSON.parse(JSON.stringify(responses[0]));
  const mergedT = merged.domain?.axes?.t;

  for (let i = 1; i < responses.length; i++) {
    const respT = responses[i].domain?.axes?.t?.values;

    // Leading instants of this chunk the series already has
    const overlap = mergedT?.values && respT
      ? countOverlappingInstants(mergedT.values[mergedT.values.length - 1], respT)
      : 0;

    // Merge timestamps
    if (mergedT?.values && respT) {
      mergedT.values = mergedT.values.concat(respT.slice(overlap));
    }

    // Merge range values for each parameter
    if (merged.ranges) {
      for (const paramName of Object.keys(merged.ranges)) {
        const param = merged.ranges[paramName];
        const respValues = responses[i].ranges?.[paramName]?.values;
        if (!param?.values || !respValues) continue;

        // Values per instant in this chunk (1 for a point series; time is the first axis)
        const perInstant = respT && respT.length > 0 && respValues.length % respT.length === 0
          ? respValues.length / respT.length
          : 1;
        param.values = param.values.concat(respValues.slice(overlap * perInstant));
      }
    }
  }

  // Update shape if present
  if (merged.ranges) {
    for (const param of Object.values(merged.ranges)) {
      if (param?.values && param.shape) {
        param.shape = [param.values.length];
      }
    }
  }

  return merged;
}
