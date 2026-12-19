import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AssistantResponse } from '@/api/types';
import type { DraftItem } from './draft';
import { addCard, change, emptySession, live, markSaved, openCard, record, redo, startOverMessage, undo, unsaved, type Card, type Snapshot } from './session.ts';

const item = (key: string, grams: number, label: string, included = true): DraftItem => ({
  key, group: { text: key, amount: null, unit: null, foodQuery: key, matches: [] }, matchIndex: -1, grams, amountLabel: label, status: 'Given', included,
});
const snap = (items: DraftItem[], meal: Snapshot['meal'] = 'Lunch'): Snapshot => ({ items, meal, date: '2026-12-19', mealChosen: false });
const card = (id: number, items: DraftItem[]): Card => ({ id, response: {} as AssistantResponse, planning: false, draft: snap(items), anchor: id, submitKey: 'k', saved: null });

test('the brief’s butter sequence: voice, typing and touch share one history', () => {
  const tbsp = item('butter', 14, '1 tbsp');
  const tsp = { ...tbsp, grams: 5, amountLabel: '1 tsp' };
  let s = addCard(emptySession, card(1, [tbsp]), 'adding butter');                  // "Add a tablespoon of butter"
  s = change(s, 1, snap([tsp]), 'changing butter to 1 tsp', 2);                       // "Actually, make that a teaspoon"
  s = change(s, 1, snap([{ ...tsp, included: false }]), 'excluding butter');          // unchecks it
  s = undo(s)!.session;                                                               // "Scratch that"
  assert.deepEqual([s.cards[1].draft.items[0].included, s.cards[1].draft.items[0].amountLabel], [true, '1 tsp']);
  s = undo(s)!.session;                                                               // taps Undo
  assert.equal(s.cards[1].draft.items[0].amountLabel, '1 tbsp');
  const r = undo(s)!;                                                                 // "Undo that"
  assert.equal(r.step.label, 'adding butter');
  s = r.session;
  assert.equal(s.cards[1].draft.items.length, 0, 'butter removed');
  s = redo(s)!.session;                                                               // "Redo"
  assert.equal(s.cards[1].draft.items[0].amountLabel, '1 tbsp');
});

test('a new change clears redo; nothing to undo returns null', () => {
  let s = addCard(emptySession, card(1, [item('fish', 14, '½ oz')]), 'adding fish');
  s = undo(s)!.session;
  assert.ok(redo(s));
  s = change(s, 1, snap([item('apple', 182, '1 medium')]), 'adding apple');
  assert.equal(redo(s), null);
  assert.equal(undo(undo(s)!.session), null);
});

test('one request is one step, a no-op is none, and sheet edits are recorded once', () => {
  let s = addCard(emptySession, card(1, [item('eggs', 100, '2 large'), item('toast', 30, '1 slice')]), 'adding eggs and toast');
  assert.equal(s.past.length, 1);
  assert.equal(change(s, 1, snap([...s.cards[1].draft.items]), 'nothing'), s, 'same draft: no step');
  const before = s.cards[1].draft;
  for (const g of [10, 20, 30]) s = live(s, 1, snap([{ ...before.items[0], grams: g, amountLabel: `${g} g` }, before.items[1]]));
  assert.equal(s.past.length, 1, 'typing is not a step');
  s = record(s, 1, before, 'changing eggs');
  assert.equal(s.past.length, 2);
  assert.equal(undo(s)!.session.cards[1].draft.items[0].grams, 100);
  assert.equal(record(s, 1, s.cards[1].draft, 'x'), s, 'closing without a change: no step');
});

test('logging ends the draft’s history and folds its turns; a follow-up goes to a new draft', () => {
  let s = addCard(emptySession, card(1, [item('fish', 28, '1 oz')]), 'adding fish');
  s = { ...s, turns: [{ id: 1, text: 'fish', card: 1 }, { id: 2, text: 'what can I make?' }] };
  s = markSaved(s, 1, { ids: ['e1'], calories: 30, foods: 1, meal: 'Lunch', date: '2026-12-19' });
  assert.equal(undo(s), null, 'saved food can’t come back through undo');
  assert.equal(openCard(s), null);
  assert.deepEqual(s.turns.map((t) => !!t.folded), [true, false], 'unrelated answers stay');
  assert.equal(change(s, 1, snap([]), 'x'), s, 'a saved draft can’t change');
});

test('undo goes to the draft that changed last; Start over counts unticked foods', () => {
  let s = addCard(emptySession, card(1, [item('fish', 28, '1 oz')]), 'adding fish');
  s = addCard(s, card(2, [item('apple', 182, '1 medium', false)]), 'adding apple');
  assert.equal(undo(s)!.step.card, 2);
  assert.deepEqual(unsaved(s, ''), { foods: 2, pending: false, typed: false });
  assert.equal(startOverMessage(unsaved(s, '')), 'This will clear the conversation and discard 2 unlogged foods. Logged meals won’t change.');
  assert.equal(startOverMessage({ foods: 1, pending: true, typed: true }),
    'This will clear the conversation and discard 1 unlogged food, the request still being answered and what you’ve typed. Logged meals won’t change.');
});
