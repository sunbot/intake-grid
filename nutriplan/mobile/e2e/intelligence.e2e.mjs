// Plant variety & omega-3 (draft): labelled as a draft, counts shown as minimums when something couldn't be checked,
// omega-3 totals as "at least" when values or weights are missing, and a clear message when the server lacks the feature.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { browser, mockApi, phone, serve, today } from './helpers.mjs';

let server, b;
before(async () => { server = await serve(); b = await browser(); });
after(async () => { await b?.close(); await server?.close(); });

// The response shape of servers before the PR #107 fixes: no marker status, the app works it out.
const WEEK = {
  from: '2026-12-09', to: '2026-12-15', status: 'DRAFT - not reviewed by a qualified nutrition professional', rulesVersion: 'draft-1 (2026-12-15)',
  datasets: { foundation: 'Foundation 2026-04', sr_legacy: 'SR Legacy 2018-04', survey: 'FNDDS 2024-10' },
  plantCount: 3, isMinimum: true,
  plants: [
    { id: 'spinach', name: 'spinach', category: 'vegetable', from: ['Spinach, raw'], days: ['2026-12-14'] },
    { id: 'kale', name: 'kale', category: 'vegetable', from: ['Kale, raw'], days: ['2026-12-12'] },
    { id: 'oat', name: 'oat', category: 'wholeGrain', from: ['Oats'], days: ['2026-12-15'] },
  ],
  fungiAndAlgae: [{ id: 'mushroom-shiitake', name: 'mushroom (shiitake)', category: 'fungus', from: ['Shiitake'], days: ['2026-12-13'] }],
  byCategory: { vegetable: 2, wholeGrain: 1 }, unclassified: ["Grandma's granola"], belowThreshold: [], daysLogged: 4,
  markers: [
    { id: 'epa', name: 'EPA (omega-3)', unit: 'mg', measured: 732.7, estimated: 0, imputed: 0, lowerBound: 732.7, coverage: 0.6097, lowConfidenceShare: 0, unknownShare: 0.3903, weighedGrams: 743, warnings: [{ code: 'unknown', message: '', grams: 290 }], sources: ['SR'] },
    { id: 'dha', name: 'DHA (omega-3)', unit: 'mg', measured: 938.4, estimated: 0, imputed: 0, lowerBound: 938.4, coverage: 1, lowConfidenceShare: 0, unknownShare: 0, weighedGrams: 743, warnings: [], sources: ['SR'] },
    { id: 'ala', name: 'ALA (plant omega-3)', unit: 'g', measured: 0.14, estimated: 0, imputed: 0.05, lowerBound: 0.14, coverage: 0.149, lowConfidenceShare: 0.1, unknownShare: 0.751, weighedGrams: 743, warnings: [{ code: 'imputed', message: '', grams: 74 }], sources: ['SR'] },
  ],
  notWeighed: ['Kale, raw'],
};

test('the draft view shows minimum counts, category details and honest omega-3 totals (older server shape)', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const calls = await mockApi(p, { 'GET /api/insights/intelligence': () => WEEK });
  await p.goto(server.url + '/intelligence');
  await p.getByTestId('plant-headline').waitFor({ timeout: 10000 });
  assert.equal(await p.getByTestId('plant-headline').innerText(), 'At least 3 different plants');
  assert.match(await p.getByTestId('draft-notice').innerText(), /Not yet reviewed by a nutrition professional/);
  assert.match(await p.getByTestId('plant-minimum').innerText(), /1 food or ingredient couldn’t be checked/);
  const call = calls.find((c) => c.path === '/api/insights/intelligence');
  assert.equal(call.query.get('today'), today());

  const veg = p.getByRole('button', { name: /Vegetables: 2/ });
  // Expanded state must reach the browser's accessibility tree, not only React Native's (web: aria-expanded).
  assert.equal(await veg.getAttribute('aria-expanded'), 'false');
  const box = await veg.boundingBox();
  assert.ok(box && box.height >= 48, `category row is ${box?.height}px tall`);
  await veg.click();
  await p.getByText('From Spinach, raw').waitFor();
  assert.equal(await veg.getAttribute('aria-expanded'), 'true');
  const notWeighedToggle = p.getByRole('button', { name: /No gram weight, not included/ });
  assert.equal(await notWeighedToggle.getAttribute('aria-expanded'), 'false');
  await p.getByText(/counted apart from plants: mushroom \(shiitake\)/).waitFor();

  assert.match(await p.getByTestId('marker-epa').innerText(), /At least 732 mg/);
  assert.match(await p.getByTestId('marker-epa').innerText(), /39% of the weighed food has no value/);
  const ala = await p.getByTestId('marker-ala').innerText();
  assert.match(ala, /At least 0\.14 g/);
  assert.match(ala, /0\.05 g comes from values USDA copied/);
  await p.getByRole('button', { name: /No gram weight, not included \(1\)/ }).waitFor();
  const body = await p.locator('body').innerText();
  assert.doesNotMatch(body, /\b(goal|target|healthy|recommended|score)\b/i);
  await ctx.close();
});

// The current shape: the server decides each marker's status from exact grams and sends values with no stated method apart.
const WEEK_V2 = {
  ...WEEK,
  markers: [
    { id: 'epa', name: 'EPA (omega-3)', unit: 'mg', measured: 0, estimated: 0, imputed: 0, lowerBound: 0, coverage: 0, lowConfidenceShare: 1,
      unknownShare: 0, weighedGrams: 100, warnings: [{ code: 'unspecified', message: '', grams: 100 }], sources: ['SR'],
      status: 'unknown', reasons: ['unspecified'], unspecified: 21, reliableGrams: 0 },
    { id: 'dha', name: 'DHA (omega-3)', unit: 'mg', measured: 0, estimated: 0, imputed: 0, lowerBound: 0, coverage: 1, lowConfidenceShare: 0,
      unknownShare: 0, weighedGrams: 100, warnings: [], sources: ['SR'], status: 'complete', reasons: [], unspecified: 0, reliableGrams: 100 },
    { id: 'ala', name: 'ALA (plant omega-3)', unit: 'g', measured: 0.00005, estimated: 0, imputed: 0, lowerBound: 0.00005, coverage: 0.999967,
      lowConfidenceShare: 0, unknownShare: 0.000033, weighedGrams: 3000.1, warnings: [{ code: 'unknown', message: '', grams: 0.1 }], sources: ['SR'],
      status: 'partial', reasons: ['unknown'], unspecified: 0, reliableGrams: 3000 },
  ],
  notWeighed: [],
};

test('the server status decides: unknown is never "at least 0", a measured zero is 0, a tiny gap is never 100%', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await mockApi(p, { 'GET /api/insights/intelligence': () => WEEK_V2 });
  await p.goto(server.url + '/intelligence');
  await p.getByTestId('marker-epa').waitFor({ timeout: 10000 });
  const epa = await p.getByTestId('marker-epa').innerText();
  assert.match(epa, /Not known: USDA has no reliable value/);
  assert.doesNotMatch(epa, /At least 0/);
  assert.match(epa, /21 mg is listed by USDA without saying how it was obtained; not added/);
  assert.match(await p.getByTestId('marker-dha').innerText(), /^DHA[\s\S]*\b0 mg\b/);
  const ala = await p.getByTestId('marker-ala').innerText();
  assert.match(ala, /At least 0\.00005 g/);
  assert.match(ala, /more than 99% of the weighed food/);
  assert.doesNotMatch(ala, /100%/);
  await ctx.close();
});

test('an older server without the feature gets a clear message, not an error code', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await mockApi(p, {});   // everything 404s
  await p.goto(server.url + '/intelligence');
  await p.getByText('Not on this server yet').waitFor({ timeout: 10000 });
  assert.equal(await p.getByText(/Request failed/).count(), 0);
  await ctx.close();
});
