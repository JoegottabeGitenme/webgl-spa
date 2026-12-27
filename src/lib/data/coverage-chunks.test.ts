import { describe, it, expect } from 'vitest';
import {
  mergeCoverageJSONResponses,
  splitTimeRangeIntoChunks,
  type CoverageJSONResponse,
} from './coverage-chunks';

// WX-150 (F-CLIENT-15): adjacent chunks share their boundary instant and the
// server answers both ends of a range, so the merged t and values arrays held
// every 6 h boundary twice.

/** What the server answers for one chunk: every `stepMinutes` instant from start to end, both inclusive. */
function serverAnswer(start: string, end: string, stepMinutes: number, params: string[]): CoverageJSONResponse {
  const t: string[] = [];
  for (let ms = Date.parse(start); ms <= Date.parse(end); ms += stepMinutes * 60_000) {
    t.push(new Date(ms).toISOString());
  }
  const ranges: CoverageJSONResponse['ranges'] = {};
  params.forEach((name, p) => {
    // value = minutes since epoch (+ offset per parameter), so a value identifies its instant
    const values = t.map(iso => Date.parse(iso) / 60_000 + p * 0.5);
    ranges![name] = { type: 'NdArray', dataType: 'float', shape: [values.length], values };
  });
  return { type: 'Coverage', domain: { type: 'Domain', axes: { t: { values: t } } }, ranges };
}

const START = '2026-12-27T00:00:00.000Z';
const END = '2026-12-27T18:00:00.000Z';

describe('WX-150 splitTimeRangeIntoChunks', () => {
  it('covers the range with contiguous 6 h chunks', () => {
    expect(splitTimeRangeIntoChunks(START, END, 6)).toEqual([
      ['2026-12-27T00:00:00.000Z', '2026-12-27T06:00:00.000Z'],
      ['2026-12-27T06:00:00.000Z', '2026-12-27T12:00:00.000Z'],
      ['2026-12-27T12:00:00.000Z', '2026-12-27T18:00:00.000Z'],
    ]);
  });

  it('ends the last chunk at the end of the range', () => {
    const chunks = splitTimeRangeIntoChunks(START, '2026-12-27T08:30:00.000Z', 6);
    expect(chunks).toHaveLength(2);
    expect(chunks[1]).toEqual(['2026-12-27T06:00:00.000Z', '2026-12-27T08:30:00.000Z']);
  });

  it('is one chunk for a range no longer than a chunk, none for an empty one', () => {
    expect(splitTimeRangeIntoChunks(START, '2026-12-27T06:00:00.000Z', 6)).toHaveLength(1);
    expect(splitTimeRangeIntoChunks(START, START, 6)).toHaveLength(0);
  });
});

describe('WX-150 merged chunks hold each instant once', () => {
  const chunks = splitTimeRangeIntoChunks(START, END, 6);
  const merged = mergeCoverageJSONResponses(
    chunks.map(([s, e]) => serverAnswer(s, e, 10, ['TMP', 'RH']))
  );
  const t = merged.domain!.axes!.t!.values!;

  it('has no duplicated boundary instant', () => {
    expect(new Set(t).size).toBe(t.length);
    expect(t.filter(v => v === '2026-12-27T06:00:00.000Z')).toHaveLength(1);
    expect(t.filter(v => v === '2026-12-27T12:00:00.000Z')).toHaveLength(1);
  });

  it('is the same series one unchunked request would return', () => {
    const whole = serverAnswer(START, END, 10, ['TMP', 'RH']);
    expect(t).toHaveLength(18 * 6 + 1); // was 111: two boundaries doubled
    expect(t).toEqual(whole.domain!.axes!.t!.values!);
    expect(merged.ranges!.TMP.values).toEqual(whole.ranges!.TMP.values);
    expect(merged.ranges!.RH.values).toEqual(whole.ranges!.RH.values);
  });

  it('keeps values aligned with t and updates the shape', () => {
    expect(merged.ranges!.TMP.values).toHaveLength(t.length);
    expect(merged.ranges!.RH.values).toHaveLength(t.length);
    expect(merged.ranges!.TMP.shape).toEqual([t.length]);
    t.forEach((iso, i) => {
      if (merged.ranges!.TMP.values![i] !== Date.parse(iso) / 60_000) throw new Error(`TMP misaligned at ${iso}`);
    });
  });

  it('is strictly increasing in time', () => {
    for (let i = 1; i < t.length; i++) {
      expect(Date.parse(t[i])).toBeGreaterThan(Date.parse(t[i - 1]));
    }
  });
});

describe('WX-150 mergeCoverageJSONResponses edge cases', () => {
  it('recognizes the same instant written two ways', () => {
    const a: CoverageJSONResponse = {
      domain: { axes: { t: { values: ['2026-12-27T00:00:00Z', '2026-12-27T06:00:00Z'] } } },
      ranges: { TMP: { values: [1, 2] } },
    };
    const b: CoverageJSONResponse = {
      domain: { axes: { t: { values: ['2026-12-27T06:00:00.000Z', '2026-12-27T12:00:00.000Z'] } } },
      ranges: { TMP: { values: [2, 3] } },
    };
    const merged = mergeCoverageJSONResponses([a, b]);
    expect(merged.domain!.axes!.t!.values).toEqual([
      '2026-12-27T00:00:00Z',
      '2026-12-27T06:00:00Z',
      '2026-12-27T12:00:00.000Z',
    ]);
    expect(merged.ranges!.TMP.values).toEqual([1, 2, 3]);
  });

  it('keeps everything when chunks do not overlap', () => {
    const a = serverAnswer('2026-12-27T00:00:00Z', '2026-12-27T02:00:00Z', 60, ['TMP']);
    const b = serverAnswer('2026-12-27T03:00:00Z', '2026-12-27T05:00:00Z', 60, ['TMP']);
    const merged = mergeCoverageJSONResponses([a, b]);
    expect(merged.domain!.axes!.t!.values).toHaveLength(6);
    expect(merged.ranges!.TMP.values).toHaveLength(6);
  });

  it('keeps nulls (missing values) in place while dropping the repeated instant', () => {
    const a: CoverageJSONResponse = {
      domain: { axes: { t: { values: ['2026-12-27T00:00:00Z', '2026-12-27T06:00:00Z'] } } },
      ranges: { APCP: { values: [0, null as unknown as number] } },
    };
    const b: CoverageJSONResponse = {
      domain: { axes: { t: { values: ['2026-12-27T06:00:00Z', '2026-12-27T12:00:00Z'] } } },
      ranges: { APCP: { values: [null as unknown as number, 4] } },
    };
    expect(mergeCoverageJSONResponses([a, b]).ranges!.APCP.values).toEqual([0, null, 4]);
  });

  it('survives a chunk that came back empty', () => {
    const a = serverAnswer('2026-12-27T00:00:00Z', '2026-12-27T06:00:00Z', 60, ['TMP']);
    const merged = mergeCoverageJSONResponses([a, {}, { domain: { axes: { t: { values: [] } } }, ranges: { TMP: { values: [] } } }]);
    expect(merged.domain!.axes!.t!.values).toHaveLength(7);
    expect(merged.ranges!.TMP.values).toHaveLength(7);
  });

  it('returns a single response untouched and {} for none', () => {
    const a = serverAnswer('2026-12-27T00:00:00Z', '2026-12-27T06:00:00Z', 60, ['TMP']);
    expect(mergeCoverageJSONResponses([a])).toBe(a);
    expect(mergeCoverageJSONResponses([])).toEqual({});
  });
});
