import type { IntelligenceWeek, MarkerSummary } from '../../api/types';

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

/** Plain-language reason a count is a minimum, or null when it is exact. */
export function minimumReason(w: Pick<IntelligenceWeek, 'unclassified' | 'isMinimum'>): string | null {
  if (!w.isMinimum) return null;
  const n = w.unclassified.length;
  return `${plural(n, 'logged item', 'logged items')} couldn’t be checked for plants (your own foods, branded foods, mixed foods or recipe lines without a match), so the real number may be higher.`;
}

/** Category rows in a stable order, only those with something counted. */
export function categoryRows(byCategory: Record<string, number>): { id: string; label: string; count: number }[] {
  return CATEGORY_ORDER.filter((c) => (byCategory[c] ?? 0) > 0).map((c) => ({ id: c, label: categoryLabel(c), count: byCategory[c] }));
}

/** Rounds for display without inventing precision: mg as whole numbers, g to 0.1 (0.01 below 1). */
export function amountText(value: number, unit: string): string {
  if (unit === 'mg' || unit === 'µg') return `${Math.round(value).toLocaleString('en-US')} ${unit}`;
  const digits = value !== 0 && Math.abs(value) < 1 ? 2 : 1;
  return `${Number(value.toFixed(digits))} ${unit}`;
}

/**
 * The headline amount for a marker: measured plus USDA-calculated values. "At least" when part of the weighed food had no
 * value, or when entries had no gram weight. Copied (imputed) values are shown separately, never added in.
 */
export function markerHeadline(m: MarkerSummary, notWeighed: number): string {
  if (m.weighedGrams === 0) return notWeighed > 0 ? 'Not known: nothing logged had a gram weight' : 'Nothing logged';
  const partial = (m.unknownShare ?? 0) > 0 || notWeighed > 0;
  return `${partial ? 'At least ' : ''}${amountText(m.lowerBound, m.unit)}`;
}

/** What share of the weighed food had a measured or USDA-calculated value. */
export function coverageText(m: MarkerSummary): string | null {
  if (m.coverage == null) return null;
  const pct = Math.round(m.coverage * 100);
  return `USDA has a measured or calculated value for ${pct}% of the weighed food.`;
}

/** Extra lines: copied values, assumed zeros, unknowns, and USDA estimates inside the headline. */
export function markerNotes(m: MarkerSummary): string[] {
  const notes: string[] = [];
  if (m.estimated > 0) notes.push(`${amountText(m.estimated, m.unit)} of that is USDA’s calculation rather than a lab measurement.`);
  if (m.imputed > 0) notes.push(`Another ${amountText(m.imputed, m.unit)} comes from values USDA copied from similar foods; not added to the total.`);
  const share = (code: string) => {
    const w = m.warnings.find((x) => x.code === code);
    return w && m.weighedGrams > 0 ? Math.round((w.grams / m.weighedGrams) * 100) : 0;
  };
  const assumed = share('assumed-zero');
  if (assumed > 0) notes.push(`${assumed}% of the weighed food carries a zero USDA assumed rather than measured.`);
  const unknown = share('unknown');
  if (unknown > 0) notes.push(`${unknown}% of the weighed food has no value for this at all (counted as unknown, not zero).`);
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
