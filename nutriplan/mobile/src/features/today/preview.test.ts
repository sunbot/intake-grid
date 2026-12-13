import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makePreview, readPreview } from './preview.ts';

const scope = { accountId: 'a', server: 'https://test.example', date: '2026-12-13' };
const now = 1_800_000_000_000;
const totals = { calories: 400, protein: 12, carbs: 20, fat: 16 };
const targets = { calories: 1850, proteinGrams: 100, carbGrams: 200, fatGrams: 60 };
const value = makePreview(scope, {
  totals: { ...totals, nutrients: { 42: 99 } },
  meals: [{ entries: [{ note: 'private' }] }],
}, { ...targets, nutrients: [{ name: 'private' }] }, now);
const stored = JSON.stringify(value);

test('the snapshot only persists the four display totals, goals, timestamp and scope', () => {
  assert.deepEqual(readPreview(stored, scope, now), { ...scope, totals, targets, savedAt: now });
});

test('another account, server, or calendar day cannot open a saved summary', () => {
  for (const diff of [{ accountId: 'b' }, { server: 'https://other.example' }, { date: '2026-12-14' }]) {
    assert.equal(readPreview(stored, { ...scope, ...diff }, now), null);
  }
});

test('unknown, invalid, future and expired summaries fail closed', () => {
  for (const raw of [null, 'broken', '{}', JSON.stringify({ ...value, totals: { calories: 0 } })]) {
    assert.equal(readPreview(raw, scope, now), null);
  }
  assert.equal(readPreview(stored, scope, now - 1), null);
  assert.equal(readPreview(stored, scope, now + 86_400_000), null);
});
