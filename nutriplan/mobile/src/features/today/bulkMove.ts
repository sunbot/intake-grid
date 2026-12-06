/**
 * Rules for moving several diary entries to another meal (pure, tested). The server moves them in one save; these decide
 * what the app offers: which entries are really selected, where to move by default, when a move would do nothing, and how
 * to undo it (each entry back to the meal it came from).
 */
import type { DiaryEntry } from '../../api/types';
import type { Meal } from '../../lib/format';

const ORDER: Meal[] = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

/**
 * Where the move sheet starts: the preferred meal (the time of day), unless every selected entry is already there; then the
 * first meal they aren't all in, so the main button never offers a move that changes nothing.
 */
export function defaultDestination(selected: DiaryEntry[], preferred: Meal): Meal {
  if (!isNoOpMove(selected, preferred)) return preferred;
  return ORDER.find((m) => !isNoOpMove(selected, m)) ?? preferred;
}

/** True when every selected entry is already in that meal on that day (or nothing is selected). Another day is always a move. */
export const isNoOpMove = (selected: DiaryEntry[], to: Meal, toDate?: string, fromDate?: string) =>
  (toDate === undefined || toDate === fromDate) && selected.every((e) => e.meal === to);

/** "breakfast", "snacks": how a meal reads inside a sentence. */
export const mealInSentence = (m: Meal) => (m === 'Snack' ? 'snacks' : m.toLowerCase());

/** Day choices in the move sheet, relative to the day being viewed. */
export function dayChoices(viewed: string, addDays: (d: string, n: number) => string): { label: string; date: string }[] {
  return [
    { label: 'Yesterday', date: addDays(viewed, -1) }, { label: 'Same day', date: viewed }, { label: 'Tomorrow', date: addDays(viewed, 1) },
  ];
}
