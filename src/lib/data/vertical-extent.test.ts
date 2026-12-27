import { describe, it, expect } from 'vitest';
import { formatVerticalLevel, parseVerticalExtent, verticalUnitSymbol } from './vertical-extent';

// WX-147 / WX-069 (client half): `extent.vertical` changes from numbers with a
// bare-unit `vrs` ("hPa" / "m" or absent) to strings, a WKT `vrs` and a
// separate `unit`. The old client only knew 'EPSG:5801' / 'EPSG:5703', so the
// unit was always undefined and the UI fell back to "hPa", also for
// height-above-ground collections (z = 2, 10 m).

const PRESSURE_WKT =
  'PARAMETRICCRS["WMO standard atmosphere",PDATUM["Mean Sea Level"],CS[parametric,1],AXIS["pressure (hPa)",unspecified],PARAMETRICUNIT["hPa",100]]';
const HEIGHT_WKT =
  'VERTCRS["Height above ground",VDATUM["Ground surface"],CS[vertical,1],AXIS["height (h)",up],LENGTHUNIT["metre",1]]';

describe('WX-147 new contract (strings, WKT vrs, unit)', () => {
  it('reads string levels as numbers and the unit from `unit`', () => {
    const extent = parseVerticalExtent({
      interval: [['500', '850']],
      values: ['850', '700', '500'],
      vrs: PRESSURE_WKT,
      unit: 'hPa',
    })!;
    expect(extent.values).toEqual([850, 700, 500]);
    expect(extent.units).toBe('hPa');
    expect(extent.vrs).toBe(PRESSURE_WKT);
  });

  it('labels a height-above-ground collection "m", not "hPa"', () => {
    const extent = parseVerticalExtent({
      interval: [['2', '10']],
      values: ['2', '10'],
      vrs: HEIGHT_WKT,
      unit: 'm',
    })!;
    expect(extent.values).toEqual([2, 10]);
    expect(extent.units).toBe('m');
  });

  it('does not read a unit out of a WKT vrs when `unit` is missing', () => {
    const extent = parseVerticalExtent({ values: ['2', '10'], vrs: HEIGHT_WKT })!;
    expect(extent.units).toBeUndefined();
    expect(verticalUnitSymbol({ vrs: PRESSURE_WKT })).toBeUndefined();
  });

  it('prefers `unit` over a bare-symbol vrs', () => {
    expect(verticalUnitSymbol({ vrs: 'hPa', unit: 'm' })).toBe('m');
  });

  it('keeps decimal string levels', () => {
    expect(parseVerticalExtent({ values: ['1829.0', '3658.5'], unit: 'm' })!.values).toEqual([1829, 3658.5]);
  });
});

describe('WX-147 old contract (numbers, vrs = bare unit or absent)', () => {
  it('takes the unit from a bare-symbol vrs', () => {
    const pressure = parseVerticalExtent({ interval: [[500, 850]], values: [500, 850], vrs: 'hPa' })!;
    expect(pressure.values).toEqual([500, 850]);
    expect(pressure.units).toBe('hPa');

    const height = parseVerticalExtent({ interval: [[2, 10]], values: [2, 10], vrs: 'm' })!;
    expect(height.values).toEqual([2, 10]);
    expect(height.units).toBe('m');
  });

  it('has no unit when vrs is absent (never a default "hPa")', () => {
    const extent = parseVerticalExtent({ values: [2, 10] })!;
    expect(extent.units).toBeUndefined();
    expect(extent.vrs).toBeUndefined();
  });

  it('still maps the EPSG codes the client used to expect', () => {
    expect(verticalUnitSymbol({ vrs: 'EPSG:5801' })).toBe('hPa');
    expect(verticalUnitSymbol({ vrs: 'EPSG:5703' })).toBe('m');
  });
});

describe('WX-147 edge cases', () => {
  it('returns undefined when there are no usable levels', () => {
    expect(parseVerticalExtent(undefined)).toBeUndefined();
    expect(parseVerticalExtent(null)).toBeUndefined();
    expect(parseVerticalExtent({})).toBeUndefined();
    expect(parseVerticalExtent({ values: [] })).toBeUndefined();
    expect(parseVerticalExtent({ values: ['', 'surface', null] })).toBeUndefined();
  });

  it('drops levels that are not numbers and keeps the rest', () => {
    expect(parseVerticalExtent({ values: ['850', 'n/a', 500], unit: 'hPa' })!.values).toEqual([850, 500]);
  });

  it('ignores an empty or non-string unit / vrs', () => {
    expect(verticalUnitSymbol({ unit: '', vrs: ' ' })).toBeUndefined();
    expect(verticalUnitSymbol({ unit: 5, vrs: 7 })).toBeUndefined();
    expect(verticalUnitSymbol({ unit: '  ', vrs: 'm' })).toBe('m');
  });

  it('formats a level with its unit, and without one when it is unknown', () => {
    expect(formatVerticalLevel(850, 'hPa')).toBe('850 hPa');
    expect(formatVerticalLevel(2, 'm')).toBe('2 m');
    expect(formatVerticalLevel(2, undefined)).toBe('2');
  });
});
