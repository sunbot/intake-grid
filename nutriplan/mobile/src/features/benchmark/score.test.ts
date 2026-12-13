import assert from 'node:assert/strict';
import { test } from 'node:test';
import cases from './cases.json' with { type: 'json' };
import rules from './rules.json' with { type: 'json' };
import { check, prompt, readParse, summarize } from './score.ts';

test('150 distinct labeled messages stay aligned with the C# reference and appear without labels in prompts', () => {
  assert.equal(cases.length, 150);
  assert.equal(new Set(cases.map(c => c.text)).size, 150);
  assert.deepEqual(cases.map(c => c.text), rules.map(r => r.text));
  for (const c of cases) {
    assert.ok(readParse(JSON.stringify(c.expected)));
    assert.ok(Object.values(check(c.expected, c.expected)).every(Boolean));
    assert.equal(prompt(c.text).split('Message: ').at(-1), c.text);
    assert.ok(!prompt(c.text).includes(JSON.stringify(c.expected)));
  }
});

test('rejects invalid output including string quantities, but accepts fenced JSON', () => {
  const raw = JSON.stringify(cases[0].expected);
  assert.deepEqual(readParse('```json\n' + raw + '\n```'), cases[0].expected);
  for (const bad of ['nonsense', '{}', 'null', raw.replace('2', '"2"'), raw + ' trailing text']) assert.equal(readParse(bad), null);
});

test('fields distinguish raw, cooked, quantity, units, brand, date, count, and omissions', () => {
  const sample = cases[1].expected;
  const changed = check(sample, { ...sample, items: [{ foodQuery: 'chicken breast', amount: 76, unit: 'ml', cookedState: 'raw', brand: 'Made up' }], date: '2026-01-01' });
  for (const key of ['Amount', 'Unit', 'Brand', 'Raw/cooked', 'Date']) assert.equal(changed[key], false);
  assert.equal(changed.Food, true);
  assert.equal(check(cases[2].expected, cases[0].expected)['Item count'], false);
  assert.equal(check(cases[0].expected, { intent: 'log_food', items: [{ foodQuery: 'eggs' }] }).Amount, false);
  assert.equal(check(sample, rules[1].parsed).Food, true);
});

test('invalid output counts against the same prefix as rules and cannot inflate unrelated field scores', () => {
  const r = summarize(cases, [ { model: 'test', ms: 6, parsed: rules[0].parsed }, { model: 'test', ms: 50, parsed: null } ]);
  assert.deepEqual([r.total, r.hits, r.invalid, r.p50, r.p95], [2, 1, 1, 6, 50]);
  assert.deepEqual(r.fields['Raw/cooked'], { hits: 0, total: 1 });
  assert.equal(r.fields.Brand, undefined);
  assert.equal(r.misses[0].index, 1);
});
