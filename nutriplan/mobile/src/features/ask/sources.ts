import type { AssistantResponse } from '@/api/types';

/**
 * Where an Ask answer's nutrition numbers come from, for the one footer under it ("Nutrition from USDA ⓘ") and the ⓘ
 * sheet. Only sources actually in the answer are named, so "USDA" is never claimed for your own foods or recipes.
 * Pure (type imports only) so it's unit-tested.
 */
export type NutritionSource = 'USDA' | 'your own foods' | 'Open Food Facts' | 'your recipes';

const USDA = new Set(['UsdaFoundation', 'UsdaSrLegacy', 'UsdaSurvey', 'UsdaBranded']);

export function nutritionSources(r: AssistantResponse): NutritionSource[] {
  const out = new Set<NutritionSource>();
  for (const g of r.foodMatches) {
    if (g.recipe) out.add('your recipes');
    const top = g.matches[0]?.food;
    if (g.recipe || !top) continue; // the card starts on your recipe; its database matches are only alternatives
    out.add(USDA.has(top.source) ? 'USDA' : top.source === 'OpenFoodFacts' ? 'Open Food Facts' : top.source === 'Recipe' ? 'your recipes' : 'your own foods');
  }
  if (r.savedRecipes.length) out.add('your recipes');
  // New ideas are worked out from USDA foods matched to their ingredient lines (unmatched lines count as nothing).
  if (r.recipeIdeas.some((i) => (i.lines ?? []).some((l) => l.foodId) || i.coverage > 0)) out.add('USDA');
  const order: NutritionSource[] = ['USDA', 'your own foods', 'Open Food Facts', 'your recipes'];
  return order.filter((s) => out.has(s));
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** "Nutrition from USDA", "Nutrition from USDA and your recipes"; null when the answer has no nutrition numbers. */
export function sourceLine(sources: NutritionSource[]): string | null {
  return sources.length ? `Nutrition from ${list(sources)}` : null;
}

/** Who understood the request, in plain words. */
export function interpreterLine(r: AssistantResponse): string {
  return r.interpreter === 'RecipeGeneration' ? 'Recipe ideas were requested directly'
    : r.interpreter === 'Claude' || (!r.interpreter && r.usedLanguageModel) ? 'Understood by Claude'
    : r.interpreter === 'RulesFallback' ? 'Claude was unavailable, so built-in rules were used'
    : 'Understood by built-in rules (no AI)';
}
