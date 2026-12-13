// Free hosting sleeps when idle: reads wait and retry with a "waking the server" banner, and typing doesn't fire a search per key.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { browser, mockApi, N, phone, serve, today } from './helpers.mjs';

let server, b;
before(async () => { server = await serve(); b = await browser(); });
after(async () => { await b?.close(); await server?.close(); });

const rice = { id: 'rice', name: 'Rice, white, cooked', source: 'UsdaSrLegacy', quality: 'Standard', per100g: N(130, 2.7, 28, 0.3), portions: [], baseUnit: 'g',
  measures: [{ unit: 'g', label: 'g', plural: 'g', base: 1, kind: 'Mass', source: null, countable: false }] };

test('while the server wakes up, a search says so, retries by itself, and then shows results', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  let attempts = 0;
  const calls = await mockApi(p, {
    'GET /api/foods/search': () => (++attempts <= 2 ? [503, { title: 'starting' }] : [200, [rice]]),
    'GET /api/foods/branded': () => ({ results: [], failure: null }),
    'GET /api/recipes': () => [],
  });
  await p.goto(`${server.url}/food/search?date=${today()}&meal=Lunch`);
  await p.getByRole('textbox').first().pressSequentially('rice', { delay: 40 });

  await p.getByText('Waking the server up…').waitFor({ timeout: 12000 });   // after ~5 s of waiting: not at the first hiccup
  await p.getByText(/Rice, white/).first().waitFor({ timeout: 15000 });      // third attempt answers
  await p.getByText('Waking the server up…').waitFor({ state: 'detached', timeout: 5000 });
  assert.equal(attempts, 3);

  // Typing "rice" quickly searched once for the whole word, not once per key.
  const queries = new Set(calls.filter((c) => c.path === '/api/foods/search').map((c) => c.query.get('q')));
  assert.deepEqual([...queries], ['rice']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('saving is not retried behind your back when the server is down', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const calls = await mockApi(p, { 'POST /api/diary/foods': () => [503, { title: 'starting' }], 'GET /api/': () => [] });
  await p.goto(`${server.url}/`);
  const saved = await p.evaluate(async () => {
    const r = await fetch('/api/diary/foods', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    return r.status;
  });
  assert.equal(saved, 503);
  assert.equal(calls.filter((c) => c.method === 'POST').length, 1);
  await ctx.close();
});
