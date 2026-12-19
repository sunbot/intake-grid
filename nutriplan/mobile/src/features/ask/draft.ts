/**
 * The review draft behind Ask's "Log all": one entry per food the assistant found, each with the chosen USDA match
 * and amount. Pure functions only (no React, no network) so the rules are easy to test.
 *
 * Nutrition shown here is a preview: the per-100 g values USDA provides × the chosen grams. The server works out the
 * saved numbers itself from the food id and grams when you log, so the preview never becomes the source of truth.
 */
import type { AssistantResponse, Food, FoodAmount, FoodMatch, FoodMatchGroup, Measure, Portion, QuantityStatus, RecipeAmount, RecipeSummary } from '@/api/types';

export type DraftStatus = QuantityStatus | 'Edited';

export type DraftItem = {
  key: string;
  group: FoodMatchGroup;
  /** Index into group.matches; -1 when nothing matched. */
  matchIndex: number;
  /** Chosen weight in grams; null means an amount still has to be chosen. */
  grams: number | null;
  /** How the amount reads, e.g. "2 large", "150 g". */
  amountLabel: string | null;
  /** When chosen in one of the food's measures: the amount and measure, sent as-is so the entry reads "12 almonds". */
  amount?: { count: number; unit: string } | null;
  status: DraftStatus;
  included: boolean;
  /** Your saved recipe named like what was said, with the servings to log; `assumed` when no serving count was said. */
  recipe?: { summary: RecipeSummary; servings: number; assumed: boolean } | null;
  /** The recipe is chosen (the default when there is one) instead of a database food. */
  useRecipe?: boolean;
  /** Came from your latest follow-up ("and an apple"), so the row says "Just added". */
  added?: boolean;
};

/** This item logs your recipe rather than a database food. */
export const isRecipe = (item: DraftItem): item is DraftItem & { recipe: NonNullable<DraftItem['recipe']> } => !!item.useRecipe && !!item.recipe;

export type Preview = { calories: number; protein: number; carbs: number; fat: number };

/** Matches below this confidence are highlighted for a second look. */
export const LOW_CONFIDENCE = 0.5;

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const fmtNumber = (n: number) => (Number.isInteger(n) ? String(n) : String(round(n, 2)));

export function selectedMatch(item: DraftItem): FoodMatch | undefined {
  return item.matchIndex >= 0 ? item.group.matches[item.matchIndex] : undefined;
}

/** "1 × medium (118 g each)" → "1 medium"; "2 cup ≈ 316 g (…)" → "2 cup"; otherwise "118 g". */
function labelFor(group: FoodMatchGroup, match: FoodMatch): string | null {
  const grams = match.quantity.grams;
  if (grams == null) return null;
  // "2 × large (50 g each)": the USDA portion name says more than a bare "2".
  const portion = /^([\d.]+) × (.+?) \(/.exec(match.quantity.explanation);
  if (match.quantity.status === 'Given' && group.amount != null && group.unit) return `${fmtNumber(group.amount)} ${group.unit}`;
  if (portion) return `${portion[1]} ${portion[2]}`;
  if (match.quantity.status === 'Given' && group.amount != null) return fmtNumber(group.amount);
  return `${Math.round(grams)} g`;
}

function fromMatch(group: FoodMatchGroup, matchIndex: number): Pick<DraftItem, 'grams' | 'amountLabel' | 'status'> {
  const m = group.matches[matchIndex];
  if (!m) return { grams: null, amountLabel: null, status: 'NeedsAmount' };
  return { grams: m.quantity.grams ?? null, amountLabel: labelFor(group, m), status: m.quantity.status ?? (m.quantity.grams == null ? 'NeedsAmount' : 'Given') };
}

/** One draft item per food the assistant found, each starting on its best match. */
export function draftFrom(groups: FoodMatchGroup[], keyPrefix = ''): DraftItem[] {
  return groups.map((group, i) => ({
    key: `${keyPrefix}${i}:${group.text}`,
    group,
    matchIndex: group.matches.length ? 0 : -1,
    included: true,
    ...fromMatch(group, group.matches.length ? 0 : -1),
    ...(group.recipe ? {
      recipe: { summary: group.recipe, servings: group.recipeServings && group.recipeServings > 0 ? group.recipeServings : 1, assumed: group.recipeServingsAssumed ?? !group.recipeServings },
      useRecipe: true,
    } : {}),
  }));
}

/** Use your recipe for this item (it stays offered after you pick a database food instead). */
export const chooseRecipe = (item: DraftItem): DraftItem => (item.recipe ? { ...item, useRecipe: true } : item);

/** Servings of the recipe, set by you (so no longer assumed). Not a positive number: unchanged. */
export function setRecipeServings(item: DraftItem, servings: number): DraftItem {
  if (!item.recipe || !(servings > 0)) return item;
  return { ...item, recipe: { ...item.recipe, servings, assumed: false } };
}

/**
 * Switch to another match. Each match already carries the server's conversion of what you said for *that* food,
 * so its own grams are used — unless you had set the amount yourself, which is kept.
 */
export function selectMatch(item: DraftItem, matchIndex: number): DraftItem {
  if (!item.group.matches[matchIndex]) return item;
  if (item.useRecipe) item = { ...item, useRecipe: false };   // a database food instead of your recipe
  if (matchIndex === item.matchIndex) return item;
  // An amount you set is kept as its weight: a measure of the previous food ("12 almonds") doesn't carry over to another food.
  if (item.status === 'Edited' && item.grams != null)
    return { ...item, matchIndex, amount: null, amountLabel: item.amount ? `${fmtNumber(round(item.grams, 1))} g` : item.amountLabel };
  return { ...item, matchIndex, ...fromMatch(item.group, matchIndex) };
}

/** Set the amount explicitly: a count of a USDA portion (or grams/ounces). */
export function setAmount(item: DraftItem, count: number, option: AmountOption): DraftItem {
  if (!(count > 0)) return item;
  const grams = round(count * option.grams);
  const label = option.label === 'g' ? `${fmtNumber(round(count, 1))} g` : `${fmtNumber(round(count, 2))} ${option.label}`;
  return { ...item, grams, amountLabel: label, status: 'Edited', amount: option.unit ? { count, unit: option.unit } : null };
}

export const setIncluded = (item: DraftItem, included: boolean): DraftItem =>
  item.included === included ? item : { ...item, included };

/** The amount was cleared or isn't a number: the food needs an amount again before it can be logged. */
export const clearAmount = (item: DraftItem): DraftItem => ({ ...item, grams: null, amountLabel: null, amount: null, status: 'NeedsAmount' });

export function replaceItem(items: DraftItem[], next: DraftItem): DraftItem[] {
  return items.map((i) => (i.key === next.key ? next : i));
}

/** `unit` is set when the option is one of the server's measures for the food (then the amount is logged in it). */
export type AmountOption = { label: string; grams: number; unit?: string };

/** Ways to say an amount for this food: its USDA portions first, then grams and ounces. */
export function amountOptions(portions: Portion[]): AmountOption[] {
  const seen = new Set<string>();
  const out: AmountOption[] = [];
  for (const p of portions) {
    const key = p.description.trim().toLowerCase();
    if (!key || seen.has(key) || !(p.grams > 0)) continue;
    seen.add(key);
    out.push({ label: p.description.trim(), grams: p.grams });
  }
  out.push({ label: 'g', grams: 1 }, { label: 'oz', grams: 28.3495 });
  return out;
}

export function preview(item: DraftItem): Preview | null {
  if (isRecipe(item)) {
    const { perServing: n } = item.recipe.summary;
    const k = item.recipe.servings;
    return { calories: n.calories * k, protein: n.protein * k, carbs: n.carbs * k, fat: n.fat * k };
  }
  const m = selectedMatch(item);
  if (!m || item.grams == null) return null;
  const f = item.grams / 100;
  const n = m.food.per100g;
  return { calories: n.calories * f, protein: n.protein * f, carbs: n.carbs * f, fat: n.fat * f };
}

/** Index of this food's other raw/cooked version among its matches, or -1 when it isn't offered. */
export function otherPreparationIndex(item: DraftItem): number {
  const other = selectedMatch(item)?.preparation?.otherFoodId;
  return other ? item.group.matches.findIndex((m) => m.food.id === other) : -1;
}

export const active = (items: DraftItem[]) => items.filter((i) => i.included);

export function totals(items: DraftItem[]): Preview {
  return active(items).reduce<Preview>((sum, i) => {
    const p = preview(i);
    return p ? { calories: sum.calories + p.calories, protein: sum.protein + p.protein, carbs: sum.carbs + p.carbs, fat: sum.fat + p.fat } : sum;
  }, { calories: 0, protein: 0, carbs: 0, fat: 0 });
}

/** True when this item deserves a second look: an uncertain match or an assumed amount. */
export function needsLook(item: DraftItem): boolean {
  if (isRecipe(item)) return item.recipe.assumed;
  const m = selectedMatch(item);
  return !!m && (m.confidence < LOW_CONFIDENCE || item.status === 'Assumed');
}

/** Items that must be fixed (or removed) before anything can be logged: no match, or no amount. */
export function blockers(items: DraftItem[]): DraftItem[] {
  return active(items).filter((i) => !isRecipe(i) && (!selectedMatch(i) || i.grams == null));
}

/**
 * What the main button says. When something blocks it, it says what to do instead of promising to log foods that can't be
 * logged yet: "Choose food", "Set amount", "Fix 2 foods". Short, so it fits beside Add food on a phone without being cut
 * off; the row itself says what's missing.
 */
export function commitLabel(items: DraftItem[], planning: boolean): string {
  const blocked = blockers(items);
  if (blocked.length === 1) return !selectedMatch(blocked[0]) ? 'Choose food' : 'Set amount';
  if (blocked.length > 1) return `Fix ${blocked.length} foods`;
  const n = active(items).length;
  return `${planning ? 'Plan' : 'Log'} ${n} ${n === 1 ? 'food' : 'foods'}`;
}

/**
 * A spoken amount correction ("make that one ounce", "make it two") applied to one row, in a measure the server says the
 * food has. `unit` null, or a word naming the food ("two apples"), keeps the row's current measure. Returns null when the
 * food has no such measure, so nothing is guessed. `find` is `matchMeasure` (passed in to keep this module import-free).
 */
export function sayAmount(item: DraftItem, amount: number, unit: string | null,
  find: (measures: Measure[], unit: string | null | undefined) => Measure | undefined): DraftItem | null {
  if (!(amount > 0)) return null;
  if (isRecipe(item)) return !unit || /^servings?$/.test(unit) ? setRecipeServings(item, amount) : null;
  const m = selectedMatch(item);
  if (!m) return null;
  const measures = m.food.measures ?? [];
  const unitWords = (unit ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const namesFood = unitWords.length > 0 && unitWords.every((w) => {
    const stem = w.replace(/(es|s)$/, '');
    return `${m.food.name} ${item.group.foodQuery}`.toLowerCase().includes(stem);
  });
  const said = unit && !namesFood ? find(measures, unit) ?? find(measures, unit.replace(/s$/, '')) : undefined;
  if (unit && !namesFood && !said) return null;
  const current = said
    ?? (item.amount ? find(measures, item.amount.unit) : undefined)
    ?? find(measures, (item.amountLabel ?? '').replace(/^[\d.,/ ]+\s*/, ''))
    ?? (namesFood || !unit ? measures.find((x) => x.kind === 'Count') : undefined);
  if (!current) return null;
  return setAmount(item, amount, { label: Math.abs(amount - 1) < 1e-9 ? current.label : current.plural, grams: current.base, unit: current.unit });
}

/**
 * The request body for /diary/foods or /plan/foods. An amount chosen in one of the food's measures is sent as that
 * measure (the server converts it the same way); otherwise grams. The server computes the nutrition snapshot either way.
 */
export function toRequest(items: DraftItem[]): FoodAmount[] {
  if (blockers(items).length) throw new Error('Some foods still need a match or an amount.');
  return active(items).filter((i) => !isRecipe(i)).map((i) => i.amount
    ? { foodId: selectedMatch(i)!.food.id, amount: i.amount.count, unit: i.amount.unit }
    : { foodId: selectedMatch(i)!.food.id, grams: i.grams! });
}

/** Your recipes to log with the foods (same request, saved together). */
export function recipesToLog(items: DraftItem[]): RecipeAmount[] {
  return active(items).filter(isRecipe).map((i) => ({ recipeId: i.recipe.summary.id, servings: i.recipe.servings }));
}

/**
 * A food found by searching joins this item's choices. There is no conversion of what you said for it yet, so the
 * amount must be chosen (unless you had already set it in grams yourself).
 */
export function withPickedFood(item: DraftItem, food: Food): DraftItem {
  const existing = item.group.matches.findIndex((m) => m.food.id === food.id);
  if (existing >= 0) return selectMatch(item, existing);
  const matches = [...item.group.matches, {
    food, score: 0, confidence: 1, nutrition: null,
    quantity: { grams: null, method: 'Unresolved', explanation: 'Chosen by you. Choose how much.', status: 'NeedsAmount' as const },
  }];
  const keepGrams = item.status === 'Edited' && /\bg$/.test(item.amountLabel ?? '');
  return { ...item, useRecipe: false, group: { ...item.group, matches }, matchIndex: matches.length - 1,
    grams: keepGrams ? item.grams : null, amountLabel: keepGrams ? item.amountLabel : null, status: keepGrams ? 'Edited' : 'NeedsAmount' };
}

/** Add a separate, unresolved draft row for a searched food; its amount must be confirmed before saving. */
export function addFood(items: DraftItem[], food: Food): DraftItem[] {
  const baseKey = `added:${food.id}`;
  let key = baseKey;
  let suffix = 2;
  while (items.some((item) => item.key === key)) key = `${baseKey}:${suffix++}`;

  const group: FoodMatchGroup = {
    text: food.name,
    amount: null,
    unit: null,
    foodQuery: food.name,
    matches: [{
      food,
      score: 0,
      confidence: 1,
      nutrition: null,
      quantity: { grams: null, method: 'Unresolved', explanation: 'Chosen by you. Choose how much.', status: 'NeedsAmount' },
    }],
  };
  return [...items, {
    key,
    group,
    matchIndex: 0,
    grams: null,
    amountLabel: null,
    status: 'NeedsAmount',
    included: true,
  }];
}

/**
 * Follow-ups add to the review that's still open ("half an ounce of fish", then "and an apple") instead of starting a
 * second card, when they are the same kind of request (log or plan) for the same day, name no other meal, and found
 * only foods. Anything else (another day, "for lunch" when the card is on snacks, a recipe search, a change to a
 * logged entry) gets its own answer.
 */
export function canJoin(open: { planning: boolean; date: string; meal: string; saved: boolean }, next: AssistantResponse): boolean {
  if (open.saved || !next.foodMatches.length) return false;
  // "I had…" is LogFood, a bare "and an apple" is often FindFood: both show the same review card. PlanMeal only joins a plan.
  if ((next.intent === 'PlanMeal') !== open.planning || !['LogFood', 'FindFood', 'PlanMeal'].includes(next.intent)) return false;
  if (next.date !== open.date || (next.meal != null && next.meal !== open.meal)) return false;
  return !next.savedRecipes.length && !next.recipeIdeas.length && !next.cookable.length && !next.gaps && !next.entryEdits?.length;
}

/** The open review plus a follow-up's foods: the new rows are marked "Just added" (earlier ones no longer are). */
export function appendGroups(items: DraftItem[], groups: FoodMatchGroup[], keyPrefix: string): DraftItem[] {
  return [...items.map((i) => (i.added ? { ...i, added: false } : i)), ...draftFrom(groups, keyPrefix).map((i) => ({ ...i, added: true }))];
}
