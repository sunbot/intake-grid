import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EntryEdit, EntryEditCandidate, Item } from '../../api/types';
import { changeBody, entryLines, undoBody } from './entryEdits.ts';

const fmt = (q: number, u: string) => `${q} ${u}`;
const item = (quantity: number, unit: string, calories: number): Item =>
  ({ kind: 'Food', name: 'Rice, white, cooked', quantity, unit, nutrition: { calories, protein: 2, carbs: 22, fat: 0, fiber: 0, nutrients: {} } }) as unknown as Item;
const cand = (after: Item | null, problem: string | null = null): EntryEditCandidate =>
  ({ entry: { id: 'e1', date: '2026-11-18', meal: 'Lunch', item: item(0.5, 'cup', 102.7) }, after, problem });

test('a removal shows what is logged and needs no preview', () => {
  const edit: EntryEdit = { text: 'rice', action: 'Remove', candidates: [] };
  const l = entryLines(edit, cand(null), fmt);
  assert.deepEqual([l.now, l.after, l.action, l.canAct], ['0.5 cup · 103 kcal', null, 'Remove', true]);
});

test('a change shows before and after and puts the entry back on undo', () => {
  const edit: EntryEdit = { text: 'rice', action: 'Change', amount: 1, unit: 'cup', candidates: [] };
  const c = cand(item(1, 'cup', 205.4));
  const l = entryLines(edit, c, fmt);
  assert.deepEqual([l.now, l.after, l.action, l.canAct], ['0.5 cup · 103 kcal', '1 cup · 205 kcal', 'Change to 1 cup', true]);
  assert.deepEqual(changeBody(c), { id: 'e1', amount: 1, unit: 'cup' });
  assert.deepEqual(undoBody(c), { id: 'e1', amount: 0.5, unit: 'cup' });
});

test('a change that could not be previewed says why and offers no button', () => {
  const edit: EntryEdit = { text: 'rice', action: 'Change', amount: 2, unit: 'slice', candidates: [] };
  const l = entryLines(edit, cand(null, '"slice" isn\'t a measure of this food.'), fmt);
  assert.equal(l.canAct, false);
  assert.match(l.problem!, /slice/);
  assert.equal(changeBody(cand(null)), null);
});
