import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DiaryEntry } from '../../api/types';
import type { Meal } from '../../lib/format';
import { dayChoices, defaultDestination, isNoOpMove, mealInSentence } from './bulkMove.ts';

const e = (id: string, meal: Meal): DiaryEntry => ({ id, date: '2026-11-23', meal, item: { kind: 'Food', name: id, quantity: 1, unit: 'g', nutrition: { calories: 1, protein: 0, carbs: 0, fat: 0, fiber: 0, nutrients: {} } } });

test('the default destination never moves everything to where it already is', () => {
  assert.equal(defaultDestination([e('a', 'Breakfast')], 'Lunch'), 'Lunch');            // time of day, when that's a real move
  assert.equal(defaultDestination([e('a', 'Breakfast')], 'Breakfast'), 'Lunch');        // all already there: next meal
  assert.equal(defaultDestination([e('a', 'Breakfast'), e('b', 'Lunch')], 'Breakfast'), 'Breakfast'); // mixed: Breakfast moves b
  assert.ok(isNoOpMove([e('a', 'Dinner'), e('b', 'Dinner')], 'Dinner'));
  assert.ok(!isNoOpMove([e('a', 'Dinner'), e('b', 'Lunch')], 'Dinner'));
});

test('meals read naturally in a sentence', () => {
  assert.equal(mealInSentence('Snack'), 'snacks');
  assert.equal(mealInSentence('Dinner'), 'dinner');
});

test('moving to another day is never a no-op; the same meal on the same day is', () => {
  const sel = [e('a', 'Dinner'), e('b', 'Dinner')];
  assert.equal(isNoOpMove(sel, 'Dinner', '2026-11-24', '2026-11-24'), true);
  assert.equal(isNoOpMove(sel, 'Dinner', '2026-11-25', '2026-11-24'), false);
  assert.equal(isNoOpMove(sel, 'Lunch', '2026-11-24', '2026-11-24'), false);
});

test('day choices sit around the viewed day', () => {
  const add = (d: string, n: number) => `${d}${n >= 0 ? '+' : ''}${n}`;
  assert.deepEqual(dayChoices('D', add).map((c) => c.label), ['Yesterday', 'Same day', 'Tomorrow']);
});
