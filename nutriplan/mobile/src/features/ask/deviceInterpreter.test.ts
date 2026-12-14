import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseOnDevice, todayLine, usable, type DeviceModel } from './deviceInterpreter.ts';

const good = JSON.stringify({ intent: 'LogFood', items: [{ foodQuery: 'egg', amount: 2, unit: 'large' }], meal: null, date: null });
const fake = (status: string, parse: () => Promise<string>): DeviceModel => ({ status: async () => status, parse });

test('uses the phone model when it is ready and the parse is usable', async () => {
  const p = await parseOnDevice(fake('ready', async () => good), '2 eggs', '2026-12-14');
  assert.equal(p?.intent, 'LogFood');
});

test('gives null (cloud takes over) when unavailable, downloading, missing, or not downloaded', async () => {
  for (const s of ['unavailable', 'downloadable', 'downloading']) {
    let called = false;
    assert.equal(await parseOnDevice(fake(s, async () => { called = true; return good; }), 'x', '2026-12-14'), null);
    assert.equal(called, false);
  }
  assert.equal(await parseOnDevice(null, 'x', '2026-12-14'), null);
});

test('gives null for bad JSON, Unknown, empty items, slow answers and thrown errors', async () => {
  const run = (parse: () => Promise<string>, ms = 50) => parseOnDevice(fake('ready', parse), 'x', '2026-12-14', ms);
  assert.equal(await run(async () => 'sorry, I cannot'), null);
  assert.equal(await run(async () => JSON.stringify({ intent: 'Unknown', items: [] })), null);
  assert.equal(await run(async () => JSON.stringify({ intent: 'LogFood', items: [] })), null);
  assert.equal(await run(() => new Promise<string>((r) => setTimeout(() => r(good), 500))), null);
  assert.equal(await run(async () => { throw new Error('boom'); }), null);
  assert.equal(await parseOnDevice({ status: async () => { throw new Error('x'); }, parse: async () => good }, 'x', '2026-12-14'), null);
});

test('the prompt carries the real date and weekday', async () => {
  let seen = '';
  await parseOnDevice(fake('ready', async () => { return good; }), 'x', '2026-12-14');
  const model = fake('ready', async () => good);
  model.parse = async (t) => { seen = t; return good; };
  await parseOnDevice(model, '2 eggs', '2026-12-14');
  assert.match(seen, /Today is Monday 2026-12-14/);
  assert.equal(todayLine('2026-12-09'), 'Wednesday 2026-12-09');
});

test('recipe and nutrition intents need what they need', () => {
  assert.equal(usable({ intent: 'FindRecipes', items: [], recipeQuery: 'soup' }), true);
  assert.equal(usable({ intent: 'FindRecipes', items: [], recipeQuery: ' ' }), false);
  assert.equal(usable({ intent: 'FillGaps', items: [] }), true);
  assert.equal(usable({ intent: 'Dance', items: [{ foodQuery: 'egg' }] }), false);
});
