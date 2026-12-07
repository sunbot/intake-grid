import type { MacroStrategy } from '@/api/types';

/** The carbs-and-fat choices for Fill the Gaps, in the order shown. Calories are always the budget; protein always a goal. */
export const MACRO_STRATEGIES: { value: MacroStrategy; label: string; explain: string }[] = [
  {
    value: 'ProteinFirst',
    label: 'Protein first',
    explain: 'Carbs and fat are shown but not chased: being under them isn’t a shortfall, it’s just how your calories split. Ideas go after protein, fiber and the nutrients you star.',
  },
  {
    value: 'AllMacros',
    label: 'Hit all three',
    explain: 'Carbs and fat count as goals too, after protein and fiber. Ideas match the protein, carbs and fat you have left, and one that adds carbs or fat you’ve already reached ranks lower.',
  },
  {
    value: 'LowCarb',
    label: 'Low-carb',
    explain: 'Your carb target is a limit: an idea never takes carbs past it. Fat is shown but not chased.',
  },
];

/** The saved choice, defaulting to protein first (older servers don't send one). */
export const macroStrategyOf = (s: MacroStrategy | null | undefined): MacroStrategy =>
  MACRO_STRATEGIES.some((m) => m.value === s) ? (s as MacroStrategy) : 'ProteinFirst';

export const explainMacroStrategy = (s: MacroStrategy | null | undefined) =>
  MACRO_STRATEGIES.find((m) => m.value === macroStrategyOf(s))!.explain;
