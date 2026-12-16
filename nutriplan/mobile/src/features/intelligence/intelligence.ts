import type { IntelligenceWeek, MarkerStatus, MarkerSummary } from '../../api/types';

/**
 * Words for the draft plant-variety and omega-3 view. Pure, so the honesty rules are unit-tested: a count with
 * unclassified foods is "at least", a total with unknown values is "at least", copied values are never added in,
 * and nothing here names a target or a health effect (the mapping hasn't been reviewed by a nutrition professional).
 */

export const CATEGORY_LABELS: Record<string, string> = {
  vegetable: 'Vegetables', fruit: 'Fruit', legume: 'Beans, peas & lentils', nut: 'Nuts', seed: 'Seeds',
  wholeGrain: 'Whole grains', herb: 'Herbs', spice: 'Spices', fungus: 'Mushrooms', alga: 'Seaweed',
};

export const CATEGORY_ORDER = ['vegetable', 'fruit', 'legume', 'wholeGrain', 'nut', 'seed', 'herb', 'spice'];

export const categoryLabel = (c: string) => CATEGORY_LABELS[c] ?? c;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "At least 5 different plants" when something logged couldn't be classified, otherwise the exact count. */
export function plantHeadline(w: Pick<IntelligenceWeek, 'plantCount' | 'isMinimum' | 'daysLogged'>): string {
  if (w.daysLogged === 0) return 'Nothing logged in these 7 days';
  if (w.plantCount === 0) return w.isMinimum ? 'No plants identified yet' : 'No plants counted';
  return `${w.isMinimum ? 'At least ' : ''}${plural(w.plantCount, 'different plant', 'different plants')}`;
}

/**
 * Plain-language reason a count is a minimum, or null when it is exact. The server lists distinct names (a food logged on
 * three days appears once), so this counts different foods or ingredients, not log entries.
 */
export function minimumReason(w: Pick<IntelligenceWeek, 'unclassified' | 'isMinimum'>): string | null {
  if (!w.isMinimum) return null;
  const n = new Set(w.unclassified).size;
  if (n === 0) return 'Some of what you logged couldn’t be checked for plants, so the real number may be higher.';
  return `${plural(n, 'food or ingredient', 'different foods or ingredients')} couldn’t be checked for plants (your own foods, branded foods, mixed foods or recipe lines without a match), so the real number may be higher.`;
}

/** Category rows in a stable order, only those with something counted. */
export function categoryRows(byCategory: Record<string, number>): { id: string; label: string; count: number }[] {
  return CATEGORY_ORDER.filter((c) => (byCategory[c] ?? 0) > 0).map((c) => ({ id: c, label: categoryLabel(c), count: byCategory[c] }));
}

const isMg = (unit: string) => unit === 'mg' || unit === 'µg';

/** Largest number with `digits` decimals that is not above v. */
const floorTo = (v: number, digits: number) => {
  const f = 10 ** digits;
  return Math.floor(v * f + 1e-9) / f;   // the epsilon absorbs binary noise such as 0.29 * 100 = 28.999…
};

/**
 * Rounds for display without inventing precision or hiding a value: mg as whole numbers from 1 mg (one decimal below),
 * g to 0.1 (0.01 below 1). A positive amount never shows as 0: below the last digit it reads "<0.1 mg" / "<0.01 g".
 * With `minimum`, the amount is a lower bound, so it is rounded down (732.7 → "732 mg", never "733 mg"); a tiny positive
 * minimum keeps its first significant digit instead ("0.00005 g").
 */
export function amountText(value: number, unit: string, opts: { minimum?: boolean } = {}): string {
  if (!Number.isFinite(value) || value === 0) return `0 ${unit}`;
  const digits = isMg(unit) ? (Math.abs(value) >= 1 ? 0 : 1) : (Math.abs(value) >= 1 ? 1 : 2);
  const shown = opts.minimum ? floorTo(value, digits) : Number(value.toFixed(digits));
  if (shown === 0) {
    if (!opts.minimum) return `<${(10 ** -digits).toFixed(digits)} ${unit}`;
    if (value < 1e-9) return `a trace (under 0.000000001 ${unit})`;   // fixed-point would print a row of zeros (review of #108)
    const e = Math.floor(Math.log10(value));
    const first = Math.floor(value / 10 ** e + 1e-9) * 10 ** e;
    return `${first.toFixed(Math.min(20, -e))} ${unit}`;   // e < 0 here: the value is below the last shown digit
  }
  return `${shown.toLocaleString('en-US', { maximumFractionDigits: digits })} ${unit}`;
}

/**
 * The server decides a marker's status from exact grams. A response without it comes from a server older than this app,
 * whose amounts may include values with no stated method as estimates: the app can't tell, so it shows no total for it
 * ("legacy") rather than reconstruct one from rounded fields (review of #108).
 */
export function markerStatus(m: MarkerSummary): MarkerStatus | 'legacy' {
  return m.status ?? 'legacy';
}

/**
 * The headline amount for a marker: measured plus USDA-calculated values. "At least" (rounded down) when part of the food
 * had no reliable value or no gram weight; "Not known" when nothing logged has a reliable value. Copied (imputed) values
 * and values with no stated method are shown separately, never added in.
 */
export function markerHeadline(m: MarkerSummary): string {
  switch (markerStatus(m)) {
    case 'legacy': return 'Not shown: the server needs an update for this total';
    case 'nothingLogged': return 'Nothing logged';
    case 'unknown':
      return m.weighedGrams === 0 && m.reasons?.includes('not-weighed')
        ? 'Not known: nothing logged had a gram weight'
        : 'Not known: USDA has no reliable value for what you logged';
    case 'partial':
      return m.lowerBound > 0 ? `At least ${amountText(m.lowerBound, m.unit, { minimum: true })}` : 'Not known: only part of it has a value, and that part has none';
    default: return amountText(m.lowerBound, m.unit);
  }
}

/** A share as a whole percent that never claims 0% or 100% unless it is exactly that. */
export function percentText(share: number): string {
  if (share <= 0) return '0%';
  if (share >= 1) return '100%';
  if (share < 0.01) return 'less than 1%';
  if (share > 0.99) return 'more than 99%';
  return `${Math.round(share * 100)}%`;
}

/** What share of the weighed food had a measured or USDA-calculated value. */
export function coverageText(m: MarkerSummary): string | null {
  if (m.coverage == null || markerStatus(m) === 'legacy') return null;
  return `USDA has a measured or calculated value for ${percentText(m.coverage)} of the weighed food.`;
}

/** Extra lines: copied values, values with no stated method, assumed zeros, unknowns, and USDA estimates inside the headline. */
export function markerNotes(m: MarkerSummary): string[] {
  if (markerStatus(m) === 'legacy') return [];
  const notes: string[] = [];
  const share = (code: string) => {
    const w = m.warnings.find((x) => x.code === code);
    return w && w.grams > 0 && m.weighedGrams > 0 ? percentText(w.grams / m.weighedGrams) : null;
  };
  if (m.estimated > 0) notes.push(`${amountText(m.estimated, m.unit)} of that is USDA’s calculation rather than a lab measurement.`);
  // Excluded values are named from their grams, so a copied or unstated zero is still disclosed (review of #108).
  const copied = share('imputed');
  if (m.imputed > 0) notes.push(`Another ${amountText(m.imputed, m.unit)} comes from values USDA copied from similar foods; not added to the total.`);
  else if (copied) notes.push(`${copied} of the weighed food has only a value USDA copied from a similar food (zero); not added to the total.`);
  const unstated = share('unspecified');
  if ((m.unspecified ?? 0) > 0) notes.push(`Another ${amountText(m.unspecified!, m.unit)} is listed by USDA without saying how it was obtained; not added to the total.`);
  else if (unstated) notes.push(`${unstated} of the weighed food has only a value USDA lists without saying how it was obtained (zero); not added to the total.`);
  const assumed = share('assumed-zero');
  if (assumed) notes.push(`${assumed} of the weighed food carries a zero USDA assumed rather than measured.`);
  const unknown = share('unknown');
  if (unknown) notes.push(`${unknown} of the weighed food has no value for this at all (counted as unknown, not zero).`);
  return notes;
}

/** "Mon 9 Dec – Sun 15 Dec" for the window. */
export function windowText(from: string, to: string): string {
  const f = (iso: string) => {
    const [y, mo, d] = iso.split('-').map(Number);
    return new Date(y, mo - 1, d).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
  };
  return `${f(from)} – ${f(to)}`;
}
