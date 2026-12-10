// Restaurant items (R1): from food search, "Ate out?" opens the form in restaurant mode; it asks for the restaurant and the
// item instead of a serving weight, sends no weight, and the saved item reads and logs per item ("615 kcal / burger").
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { browser, mockApi, N, phone, serve, today } from './helpers.mjs';

let server, b;
before(async () => { server = await serve(); b = await browser(); });
after(async () => { await b?.close(); await server?.close(); });

const per100Servings = { ...N(61500, 2700, 3900, 3200), nutrients: { 1008: 61500, 1003: 2700, 1005: 3900, 1004: 3200 } };
const burger = {
  id: 'r1', name: 'Little Cheeseburger', brand: 'Five Guys', source: 'User', quality: 'Standard', per100g: per100Servings,
  portions: [{ description: 'burger', grams: 1 }], baseUnit: 'serving',
  measures: [{ unit: 'burger', label: 'burger', plural: 'burgers', base: 1, kind: 'Count', source: 'burger', countable: true }],
  enteredFrom: 'restaurant', sourceSite: 'fiveguys.com', enteredAt: new Date().toISOString(),
};

test('a restaurant item is entered per item, with no weight, and logs as burgers', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const calls = await mockApi(p, {
    'GET /api/foods/search': () => [200, []],
    'GET /api/foods/r1': () => burger,
    'POST /api/foods': () => burger,
    'POST /api/diary': () => [200, { id: 'e1' }],
  });
  await p.goto(`${server.url}/food/search?date=${today()}&meal=Dinner&mode=log`);
  await p.getByRole('button', { name: 'Ate out? Add a restaurant item' }).click({ timeout: 15000 });
  await p.getByRole('textbox', { name: 'Restaurant (e.g. Five Guys)' }).waitFor({ timeout: 10000 });
  assert.equal(await p.getByRole('textbox', { name: 'Serving size (g)' }).count(), 0, 'no weight is asked for');

  await p.getByRole('textbox', { name: 'Item (e.g. Little Cheeseburger)' }).fill('Little Cheeseburger');
  await p.getByRole('textbox', { name: 'Calories' }).fill('615');
  await p.getByRole('button', { name: 'Save restaurant item' }).click();
  await p.getByText('Enter the restaurant’s name.').waitFor();
  assert.equal(calls.filter((c) => c.method === 'POST' && c.path === '/api/foods').length, 0, 'nothing saved yet');

  await p.getByRole('textbox', { name: 'Restaurant (e.g. Five Guys)' }).fill('Five Guys');
  await p.getByRole('textbox', { name: 'Counted as (e.g. burger, order; optional)' }).fill('burger');
  await p.getByRole('textbox', { name: 'Nutrition page address (optional)' }).fill('fiveguys.com/nutrition');
  await p.getByRole('textbox', { name: 'Protein' }).fill('27');
  await p.getByRole('button', { name: 'Save restaurant item' }).click();
  await p.waitForURL(/\/food\/r1/, { timeout: 15000 });
  const save = JSON.parse(calls.find((c) => c.method === 'POST' && c.path === '/api/foods').body);
  assert.deepEqual(save, {
    name: 'Little Cheeseburger', brand: 'Five Guys', servingGrams: 1, servingDescription: 'burger',
    nutrientsPerServing: { 1003: 27, 1008: 615 }, servingUnit: 'restaurant', sourceUrl: 'fiveguys.com/nutrition',
  });

  // The item's page: per burger, where it came from, and logging in burgers.
  await p.getByText('Per burger', { exact: true }).waitFor({ timeout: 10000 });
  await p.getByText(/Restaurant item you entered from fiveguys\.com on /).waitFor();
  await p.getByRole('button', { name: 'Add · 615 kcal' }).waitFor();
  assert.equal(await p.getByText('Per 100', { exact: false }).count(), 0, 'never shown per 100');
  await Promise.all([
    p.waitForRequest((r) => r.method() === 'POST' && new URL(r.url()).pathname.startsWith('/api/diary'), { timeout: 10000 }),
    p.getByRole('button', { name: 'Add · 615 kcal' }).click(),
  ]);
  const log = calls.find((c) => c.method === 'POST' && c.path.startsWith('/api/diary'));
  assert.ok(log, 'logged');
  const body = JSON.parse(log.body);
  const item = body.items?.[0] ?? body;
  assert.equal(item.foodId, 'r1');
  assert.equal(item.amount, 1);
  assert.equal(item.unit, 'burger');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('restaurant items are not offered when picking a recipe ingredient', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await mockApi(p, { 'GET /api/foods/search': () => [200, []] });
  await p.goto(`${server.url}/food/search?mode=ingredient&recipeId=pasta&position=1`);
  await p.getByRole('button', { name: 'From label' }).waitFor({ timeout: 15000 });
  assert.equal(await p.getByRole('button', { name: 'Ate out? Add a restaurant item' }).count(), 0);
  await ctx.close();
});

test('USDA chain items say they are from 2018 or earlier, in search and on their page (R2)', async () => {
  const bigMac = {
    id: 'bm', name: "McDONALD'S, BIG MAC", source: 'UsdaSrLegacy', quality: 'Verified', per100g: N(257, 11.8, 20.1, 14.9),
    portions: [{ description: 'item', grams: 219 }], baseUnit: 'g',
    measures: [{ unit: 'item', label: 'item', plural: 'items', base: 219, kind: 'Count', source: 'item', countable: true }],
    usdaRestaurant: 'chain', chain: "McDonald's",
  };
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await mockApi(p, {
    'GET /api/foods/search': () => [200, [bigMac]],
    'GET /api/foods/branded': () => [200, { foods: [] }],
    'GET /api/foods/bm': () => bigMac,
  });
  await p.goto(`${server.url}/food/search?date=${today()}&meal=Lunch&mode=log`);
  await p.getByRole('textbox', { name: 'Search foods and recipes' }).fill('big mac', { timeout: 15000 });
  const row = p.getByRole('button', { name: /^McDONALD'S, BIG MAC\..*USDA chain item · 2018 or earlier\.$/ });
  await row.waitFor({ timeout: 15000 });
  await row.click();
  await p.waitForURL(/\/food\/bm/, { timeout: 15000 });
  await p.getByText("USDA data for this McDonald's item, from 2018 or earlier. The menu may have changed since", { exact: false }).waitFor({ timeout: 10000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});
