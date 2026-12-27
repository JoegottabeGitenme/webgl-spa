/**
 * Vertical extent of an EDR collection (`extent.vertical`).
 *
 * Two server contracts are in the wild and both are read here:
 *
 *  - current (EDR schema, 19-086r6 C.8): `interval` and `values` are arrays of
 *    STRINGS ("850", "2"), `vrs` is always present and is a WKT description of
 *    the vertical reference system, and `unit` carries the plain unit symbol
 *    ("hPa", "m").
 *  - old: `interval` and `values` are numbers, there is no `unit`, and `vrs` is
 *    the bare unit symbol ("hPa" / "m") or absent.
 *
 * The unit is never guessed: a collection that does not say what its levels
 * are measured in gets no unit (a height-above-ground collection must not be
 * labelled "hPa").
 */

export interface VerticalExtent {
  values: number[];  // Available vertical levels, in `units`
  vrs?: string;      // Vertical reference system as the server sent it (WKT, or the old bare unit symbol)
  units?: string;    // Unit symbol of the levels ("hPa", "m"); undefined when the server does not say
}

/** EPSG codes very old servers put in `vrs`. */
const LEGACY_VRS_UNITS: Record<string, string> = {
  'EPSG:5801': 'hPa',
  'EPSG:5703': 'm',
};

/** A bare unit symbol such as "hPa" or "m": letters only, so never a WKT string, a URI or a CRS code. */
const BARE_UNIT_SYMBOL = /^[A-Za-z\u00b5\u00b0%]{1,8}$/;

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Unit symbol of a collection's vertical levels: `unit` when the server sends
 * it, else a `vrs` that is itself a bare unit symbol (old contract), else
 * undefined. A WKT `vrs` is a reference system, not a unit, and is not parsed.
 */
export function verticalUnitSymbol(vertical: unknown): string | undefined {
  if (!vertical || typeof vertical !== 'object') return undefined;
  const v = vertical as { unit?: unknown; vrs?: unknown };

  const unit = nonEmptyString(v.unit);
  if (unit) return unit;

  const vrs = nonEmptyString(v.vrs);
  if (!vrs) return undefined;
  if (LEGACY_VRS_UNITS[vrs]) return LEGACY_VRS_UNITS[vrs];
  return BARE_UNIT_SYMBOL.test(vrs) ? vrs : undefined;
}

/** A level as a number: the server sends "850" (current) or 850 (old). */
function levelToNumber(level: unknown): number {
  if (typeof level === 'number') return level;
  if (typeof level === 'string' && level.trim() !== '') return Number(level);
  return NaN;
}

/**
 * Read `extent.vertical` of a collection. Returns undefined when the
 * collection has no usable levels.
 */
export function parseVerticalExtent(vertical: unknown): VerticalExtent | undefined {
  if (!vertical || typeof vertical !== 'object') return undefined;
  const v = vertical as { values?: unknown; vrs?: unknown };
  if (!Array.isArray(v.values)) return undefined;

  const values = v.values.map(levelToNumber).filter(n => Number.isFinite(n));
  if (values.length === 0) return undefined;

  return {
    values,
    vrs: nonEmptyString(v.vrs),
    units: verticalUnitSymbol(vertical),
  };
}

/** "850 hPa", "2 m", or just "850" when the unit is unknown. */
export function formatVerticalLevel(level: number, units: string | undefined): string {
  return units ? `${level} ${units}` : `${level}`;
}
