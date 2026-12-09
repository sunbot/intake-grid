/**
 * What a food's numbers are per, in words. Most foods are per 100 g (or 100 ml for a drink labelled by volume); a
 * restaurant item is per item as the restaurant publishes it, with no weight. The server keeps a restaurant item per 100
 * servings so the same arithmetic works for all three; these helpers turn that back into "per burger". Pure, so tested.
 */
import type { Food } from '../../api/types';

type FoodLike = Pick<Food, 'baseUnit' | 'portions' | 'per100g'>;

export const isRestaurantItem = (f: Pick<Food, 'baseUnit'>) => f.baseUnit === 'serving';

/** How one restaurant item is counted ("burger"), from its own serving; "serving" when it has none. */
export const servingName = (f: Pick<Food, 'portions'>) => f.portions[0]?.description || 'serving';

/** The amount the food's own numbers are shown for: "Per burger", "Per 100 g", "Per 100 ml". */
export function referenceLabel(f: FoodLike): string {
  return isRestaurantItem(f) ? `Per ${servingName(f)}` : `Per 100 ${f.baseUnit ?? 'g'}`;
}

/** The factor from the stored per-100 numbers to the reference amount: 1, or 1/100 for a restaurant item. */
export const referenceFactor = (f: Pick<Food, 'baseUnit'>) => (isRestaurantItem(f) ? 0.01 : 1);

/** Nutrients (by id) for the reference amount. */
export function referenceNutrients(f: FoodLike): Record<string, number> {
  const k = referenceFactor(f);
  return Object.fromEntries(Object.entries(f.per100g.nutrients ?? {}).map(([id, v]) => [id, v * k]));
}

/** "615 kcal / burger", "250 kcal / 100 g", "48 kcal / 100 ml". */
export function caloriesText(f: FoodLike): string {
  const kcal = Math.round(f.per100g.calories * referenceFactor(f));
  return isRestaurantItem(f) ? `${kcal} kcal / ${servingName(f)}` : `${kcal} kcal / 100 ${f.baseUnit ?? 'g'}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 9, 2026", in the device's time zone. */
export function shortDate(iso: string): string | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** Where a food's numbers came from, for foods you entered yourself; null for everything else. */
export function enteredFromText(f: Pick<Food, 'enteredFrom' | 'sourceSite' | 'enteredAt' | 'portions'>): string | null {
  switch (f.enteredFrom) {
    case 'photo': return 'Read from a label photo and checked by you.';
    case 'text': return 'Read from pasted label text and checked by you.';
    case 'restaurant': {
      const date = f.enteredAt ? shortDate(f.enteredAt) : null;
      const from = f.sourceSite ? ` from ${f.sourceSite}` : '';
      return `Restaurant item you entered${from}${date ? ` on ${date}` : ''}, per ${servingName(f)} as the restaurant lists it. Menus change: recheck it now and then.`;
    }
    default: return null;
  }
}

