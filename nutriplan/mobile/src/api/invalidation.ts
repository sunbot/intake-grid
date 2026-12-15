/** Query families that summarise what was eaten or planned. A change to either must refresh all of them. */
export const NUTRITION_KEYS = ['day', 'week', 'quickLog', 'gaps', 'heatmap', 'intelligence', 'grocery', 'rebalance'] as const;

/**
 * Query families a recipe change affects. Diary and plan totals use their own snapshots and don't follow recipe edits, but
 * the plant-variety view expands logged recipes through their current ingredients, so it must refresh with the recipe.
 */
export const RECIPE_KEYS = ['recipes', 'recipe', 'intelligence'] as const;

type Invalidator = { invalidateQueries: (filters: { queryKey: readonly unknown[] }) => Promise<unknown> };

/** Every recipe mutation's onSuccess: refreshes the recipe lists, open recipes and the plant-variety view. */
export const invalidateAfterRecipeChange = (qc: Invalidator) =>
  Promise.all(RECIPE_KEYS.map((k) => qc.invalidateQueries({ queryKey: [k] })));
