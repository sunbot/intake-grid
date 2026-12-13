import type { Day, DayTargets } from '@/api/types';

export type PreviewScope = { accountId: string; server: string; date: string };
export type Preview = PreviewScope & {
  savedAt: number;
  totals: Pick<Day['totals'], 'calories' | 'protein' | 'carbs' | 'fat'>;
  targets: DayTargets;
};

// Explicitly select fields. A full Day contains names, notes, identifiers and nutrient history.
export function makePreview(scope: PreviewScope, day: Day, targets: DayTargets, savedAt: number): Preview {
  const { calories, protein, carbs, fat } = day.totals;
  return {
    ...scope, savedAt, totals: { calories, protein, carbs, fat },
    targets: { calories: targets.calories, proteinGrams: targets.proteinGrams, carbGrams: targets.carbGrams, fatGrams: targets.fatGrams },
  };
}

export function readPreview(raw: string | null, scope: PreviewScope, now: number): Preview | null {
  if (!raw) return null;
  try {
    const value: Preview = JSON.parse(raw);
    if (value.accountId !== scope.accountId || value.server !== scope.server || value.date !== scope.date ||
        !Number.isFinite(value.savedAt) || value.savedAt > now || now - value.savedAt >= 24 * 60 * 60_000) return null;
    const { totals, targets } = value;
    return [totals.calories, totals.protein, totals.carbs, totals.fat, targets.calories,
      targets.proteinGrams, targets.carbGrams, targets.fatGrams].every(Number.isFinite) ? value : null;
  } catch {
    return null;
  }
}
