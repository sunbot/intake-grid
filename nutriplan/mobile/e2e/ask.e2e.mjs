// Ask review: an excluded unresolved row must not block logging, and adding a food requires an explicit measure.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { browser, mockApi, N, phone, serve, today } from './helpers.mjs';

let server, b;
before(async () => { server = await serve(); b = await browser(); });
after(async () => { await b?.close(); await server?.close(); });

const food = (id, name, calories, measures, portions = []) => ({
  id, name, source: 'UsdaSrLegacy', quality: 'Standard', per100g: N(calories, 10, 20, 5), portions, baseUnit: 'g', measures,
});
const egg = food('egg', 'Egg, whole, raw, fresh', 143,
  [{ unit: 'large', label: 'large', plural: 'large', base: 50, kind: 'Count', source: 'large', countable: true }, { unit: 'g', label: 'g', plural: 'g', base: 1, kind: 'Mass', source: null, countable: false }],
  [{ description: 'large', grams: 50 }]);
const toast = food('toast', 'Bread, white, toasted', 293,
  [{ unit: 'slice', label: 'slice', plural: 'slices', base: 25, kind: 'Count', source: 'slice', countable: true }, { unit: 'g', label: 'g', plural: 'g', base: 1, kind: 'Mass', source: null, countable: false }],
  [{ description: 'slice', grams: 25 }]);
const oats = food('oats', 'Oats', 379,
  [{ unit: 'cup', label: 'cup', plural: 'cups', base: 81, kind: 'Volume', source: 'USDA portion', countable: false }, { unit: 'g', label: 'g', plural: 'g', base: 1, kind: 'Mass', source: null, countable: false }]);

const match = (f, grams, status, explanation) => ({
  food: f, score: 60, confidence: 0.9, nutrition: null,
  quantity: { grams, method: 'DefaultPortion', explanation, status },
});
const response = {
  intent: 'LogMeal', reply: 'Review these foods.', usedLanguageModel: false, meal: 'Breakfast', date: today(),
  foodMatches: [
    { text: 'egg', amount: 1, unit: null, foodQuery: 'egg', matches: [match(egg, 50, 'Given', '1 × large (50 g each)')] },
    { text: 'toast', amount: 1, unit: null, foodQuery: 'toast', matches: [match(toast, 25, 'Assumed', '1 × slice (25 g each)')] },
    { text: 'mystery item', amount: null, unit: null, foodQuery: 'mystery item', matches: [] },
  ],
  savedRecipes: [], recipeIdeas: [], cookable: [],
};

test('exclude an unmatched row, add a searched food with a measure, and log only the selected foods', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const calls = await mockApi(p, {
    'POST /api/assistant': () => response,
    'GET /api/foods/search': () => [200, [oats]],
    'POST /api/diary/foods': (c) => {
      const { items } = JSON.parse(c.body);
      return [200, items.map((_, i) => ({ id: `entry-${i + 1}` }))];
    },
  });

  await p.goto(`${server.url}/assistant`);
  await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('egg and toast');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('3 selected', { exact: true }).waitFor({ timeout: 15000 });

  await p.getByRole('checkbox', { name: 'Include mystery item' }).click();
  await p.getByRole('button', { name: 'Log 2 selected' }).waitFor();

  await p.getByRole('button', { name: 'Add a food' }).click();
  await p.getByRole('textbox', { name: 'Search foods to add' }).fill('oats');
  await p.getByRole('button', { name: 'Add Oats' }).click();
  await p.getByText('Replace this match').waitFor();
  await p.getByRole('button', { name: 'Search for another food' }).waitFor();
  const amount = p.getByRole('textbox', { name: 'Amount' });
  await amount.waitFor();
  await p.getByRole('button', { name: 'Measure: cups' }).waitFor();
  const blocked = p.getByRole('button', { name: 'Choose an amount to log' });
  await blocked.waitFor();
  assert.equal(await blocked.isEnabled(), false, 'unresolved added foods cannot be logged');
  await amount.fill('1');
  await p.getByRole('button', { name: 'Done' }).click();
  const save = p.getByRole('button', { name: 'Log 3 selected' });
  await save.waitFor();
  assert.equal(await save.isEnabled(), true, 'choosing a supported amount clears the blocker');
  await save.click();

  const request = calls.find((c) => c.method === 'POST' && c.path === '/api/diary/foods');
  assert.ok(request, 'the selected foods are submitted in one batch');
  const payload = JSON.parse(request.body);
  assert.deepEqual(payload.items, [
    { foodId: 'egg', grams: 50 },
    { foodId: 'toast', grams: 25 },
    { foodId: 'oats', amount: 1, unit: 'cup' },
  ]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a recipe idea shows each line as matched before saving; lines to check open straight in Review after saving', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const line = (position, rawText, over) => ({ position, rawText, foodText: rawText, status: 'AutoMatched', matchConfidence: 1, ...over });
  const lines = [
    line(0, '1 cup red lentils', { foodId: 'l', foodName: 'Lentils, pink or red, raw', grams: 192, nutrition: N(687, 46, 121, 4), foodSource: 'UsdaSrLegacy' }),
    line(1, '1 can (13.5 oz) coconut milk', { foodId: 'c', foodName: 'Nuts, coconut milk, canned', grams: 383, nutrition: N(754, 8, 11, 82), foodSource: 'UsdaSrLegacy' }),
    line(2, '1 can light coconut milk', { status: 'Unmatched', matchConfidence: 0, note: 'USDA has no light coconut milk. Choose a food (e.g. a product with a label) or enter it yourself.' }),
  ];
  const idea = { name: 'Lentil curry', description: 'Quick', servings: 4, ingredients: lines.map((l) => l.rawText), directions: 'Simmer.', perServing: N(360, 13, 33, 21), coverage: 0.67, warnings: [], lines };
  const saved = { summary: { id: 'curry', name: 'Lentil curry', servings: 4, origin: 'Assistant', categories: [], isFavorite: false, hasPhoto: false, perServing: N(360, 13, 33, 21), coverage: 0.67 },
    ingredients: lines, warnings: [], measures: [{ unit: 'serving', label: 'serving', plural: 'servings', base: 1, kind: 'Count', source: '1 of 4 servings', countable: true }], usedIn: [] };
  const calls = await mockApi(p, {
    'POST /api/assistant': () => ({ ...response, intent: 'FindRecipes', reply: '1 new idea.', foodMatches: [], recipeIdeas: [idea] }),
    'POST /api/recipes': () => saved,
    'GET /api/recipes/curry': () => saved,
    'GET /api/recipes': () => [200, []],
  });
  await p.goto(`${server.url}/assistant`);
  await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('lentil curry recipe');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('Lentil curry', { exact: true }).waitFor({ timeout: 15000 });
  await p.getByRole('button', { name: 'Ingredients' }).click();
  await p.getByText(/→ Coconut milk, canned · 383 g · 754 kcal|→ .*coconut milk.*383 g · 754 kcal/i).waitFor();
  await p.getByText(/→ USDA has no light coconut milk/).waitFor();
  await p.getByText(/Ingredients counted: 2 of 3/).waitFor();
  assert.equal(calls.filter((c) => c.method === 'POST' && c.path === '/api/recipes').length, 0, 'nothing saved by looking');
  await p.getByRole('button', { name: 'Save and review (1)' }).click();
  await p.waitForURL(/\/recipe\/curry/, { timeout: 15000 });
  await p.getByText('No USDA food matched').last().waitFor();                     // Review opened on the unmatched line
  await p.getByText('1 can light coconut milk', { exact: true }).last().waitFor();
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('asking to log your recipe offers it first and logs it with the foods in one request (Phase 5)', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const chili = { id: 'r-chili', name: 'Turkey chili', servings: 6, origin: 'Manual', categories: [], isFavorite: false, imageUrl: null, hasPhoto: false,
    totalTime: null, perServing: N(420, 35, 30, 14), coverage: 1, rating: null };
  const dbChili = food('chili-db', 'Chili con carne with beans', 105, [{ unit: 'g', label: 'g', plural: 'g', base: 1, kind: 'Mass', source: null, countable: false }]);
  const calls = await mockApi(p, {
    'POST /api/assistant': () => ({ ...response, meal: 'Lunch', reply: 'Found 2 items, including 1 of your recipes.', foodMatches: [
      { text: 'my turkey chili', amount: null, unit: null, foodQuery: 'my turkey chili', recipe: chili, recipeServings: 1, recipeServingsAssumed: true,
        matches: [{ ...match(dbChili, null, 'NeedsAmount', 'Choose how much.'), confidence: 0.6 }] },
      response.foodMatches[1],
    ] }),
    'POST /api/diary/foods': (c) => { const { items, recipes } = JSON.parse(c.body); return [200, [...items, ...(recipes ?? [])].map((_, i) => ({ id: `entry-${i + 1}` }))]; },
  });
  await p.goto(`${server.url}/assistant`);
  await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('my turkey chili and toast for lunch');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('2 selected', { exact: true }).waitFor({ timeout: 15000 });
  await p.getByText('Your recipe', { exact: true }).waitFor();
  await p.getByText('Check servings').waitFor();                           // no count was said: 1 serving, flagged
  const save = p.getByRole('button', { name: 'Log 2 selected' });
  assert.equal(await save.isEnabled(), true, 'the database chili needs an amount, but the recipe is chosen');

  await p.getByRole('button', { name: /^Turkey chili, your recipe/ }).click();
  await p.getByRole('radio', { name: /^Your recipe Turkey chili/ }).waitFor();
  await p.getByRole('textbox', { name: 'Amount' }).fill('1.5');
  await p.getByRole('button', { name: 'Done' }).click();
  assert.equal(await p.getByText('Check servings').count(), 0, 'servings you set are no longer flagged');
  await save.click();
  await p.getByText(/Logged to lunch/).waitFor();

  const request = calls.find((c) => c.method === 'POST' && c.path === '/api/diary/foods');
  const payload = JSON.parse(request.body);
  assert.deepEqual(payload.items, [{ foodId: 'toast', grams: 25 }]);
  assert.deepEqual(payload.recipes, [{ recipeId: 'r-chili', servings: 1.5 }]);
  assert.equal(payload.meal, 'Lunch');
  assert.equal(calls.filter((c) => c.method === 'POST' && c.path.startsWith('/api/diary')).length, 1, 'one request: all or nothing');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('asking to plan your recipe reviews it with its servings and plans it with the foods in one request (Phase 5)', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const chili = { id: 'r-chili', name: 'Turkey chili', servings: 6, origin: 'Manual', categories: [], isFavorite: false, imageUrl: null, hasPhoto: false,
    totalTime: null, perServing: N(420, 35, 30, 14), coverage: 1, rating: null };
  const calls = await mockApi(p, {
    'POST /api/assistant': () => ({ ...response, intent: 'PlanMeal', meal: 'Dinner', date: '2099-01-02', reply: 'Found your recipe. Check the servings, then add it to your plan for Friday, Jan 2, dinner. It goes on your plan, not your diary.',
      foodMatches: [{ text: '2 servings of turkey chili', amount: 2, unit: 'servings', foodQuery: 'turkey chili', recipe: chili, recipeServings: 2, recipeServingsAssumed: false, matches: [] }] }),
    'POST /api/plan/foods': (c) => { const { items, recipes } = JSON.parse(c.body); return [200, [...items, ...(recipes ?? [])].map((_, i) => ({ id: `plan-${i + 1}` }))]; },
  });
  await p.goto(`${server.url}/assistant`);
  await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('plan 2 servings of turkey chili for Friday dinner');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('Your recipe', { exact: true }).waitFor({ timeout: 15000 });
  assert.equal(await p.getByText('Check servings').count(), 0, 'servings were said: not flagged');
  const save = p.getByRole('button', { name: 'Plan 1 selected' });
  assert.equal(await save.isEnabled(), true);
  assert.equal(await p.getByRole('button', { name: /^Plan for/ }).count(), 0, 'no separate one-tap Plan card for the same recipe');
  await save.click();
  await p.getByText(/Planned for/).waitFor();

  const request = calls.find((c) => c.method === 'POST' && c.path === '/api/plan/foods');
  const payload = JSON.parse(request.body);
  assert.deepEqual(payload.recipes, [{ recipeId: 'r-chili', servings: 2 }]);
  assert.deepEqual(payload.items, []);
  assert.equal(payload.meal, 'Dinner');
  assert.equal(payload.date, '2099-01-02');
  assert.equal(calls.filter((c) => c.path.startsWith('/api/diary')).length, 0, 'planned, never logged as eaten');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a food with no match says so, and the button never offers to log it', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const calls = await mockApi(p, {
    'POST /api/assistant': () => ({ ...response, reply: 'I couldn\u2019t find "zzfood" in the food database. Search for it below, or leave it out. Nothing has been logged.',
      foodMatches: [{ text: 'zzfood', amount: null, unit: null, foodQuery: 'zzfood', matches: [] }] }),
  });
  await p.goto(`${server.url}/assistant`);
  await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('log some zzfood');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('No food found. Tap to search.').waitFor({ timeout: 15000 });
  const blocked = p.getByRole('button', { name: 'Choose a food to log' });
  await blocked.waitFor();
  assert.equal(await blocked.isEnabled(), false);
  assert.equal(await p.getByText(/I logged/).count(), 0);
  assert.equal(calls.filter((c) => c.path.startsWith('/api/diary')).length, 0, 'nothing is logged');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// "remove the cookie" / "change my rice to 1 cup": Ask shows what it found and changes nothing until you tap.
const loggedItem = (name, quantity, unit, calories) => ({ kind: 'Food', foodId: 'f', recipeId: null, name, quantity, unit, grams: null, nutrition: N(calories, 2, 20, 1) });
const editResponse = (edits, reply) => ({
  intent: 'RemoveEntry', reply, usedLanguageModel: false, meal: null, date: today(),
  foodMatches: [], savedRecipes: [], recipeIdeas: [], cookable: [], entryEdits: edits,
});

test('removing a logged food by asking waits for a tap and keeps an Undo window', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const cookie = { id: 'c1', date: today(), meal: 'Snack', item: loggedItem('Cookies, chocolate chip', 1, 'cookie', 146) };
  const cookie2 = { id: 'c2', date: today(), meal: 'Dinner', item: loggedItem('Cookies, oatmeal', 2, 'cookie', 220) };
  const calls = await mockApi(p, {
    'POST /api/assistant': () => editResponse([{ text: 'cookie', action: 'Remove', amount: null, unit: null, candidates: [{ entry: cookie, after: null, problem: null }, { entry: cookie2, after: null, problem: null }] }], 'Remove this? Nothing changes until you confirm.'),
    'DELETE /api/diary/': () => [204],
  });
  await p.goto(`${server.url}/assistant`);
  await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('remove the cookie');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('2 entries match “cookie”. Pick the one you mean.').waitFor({ timeout: 15000 });
  await p.getByText('1 cookie · 146 kcal').waitFor();
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, 0, 'asking deletes nothing');

  await p.getByRole('button', { name: 'Remove' }).first().click();
  await p.getByText('Removed Cookies, chocolate chip').first().waitFor();
  assert.equal(await p.getByText('Cookies, oatmeal').count(), 0, 'the other match is put away once you pick one');
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.getByRole('button', { name: 'Remove' }).nth(1).waitFor();
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, 0, 'Undo before the window closes deletes nothing');

  await p.getByRole('button', { name: 'Remove' }).nth(1).click();
  await p.waitForTimeout(5600);
  const deletes = calls.filter((c) => c.method === 'DELETE');
  assert.deepEqual(deletes.map((c) => c.path), ['/api/diary/c2']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('changing a logged amount by asking shows before and after, then can be undone', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const rice = { id: 'r1', date: today(), meal: 'Lunch', item: loggedItem('Rice, white, cooked', 0.5, 'cup', 103) };
  const calls = await mockApi(p, {
    'POST /api/assistant': () => editResponse([{ text: 'rice', action: 'Change', amount: 1, unit: 'cup', candidates: [{ entry: rice, after: loggedItem('Rice, white, cooked', 1, 'cup', 206), problem: null }] }], 'Change this? Nothing changes until you confirm.'),
    'PATCH /api/diary/r1': (c) => { const body = JSON.parse(c.body); return { ...rice, item: { ...rice.item, quantity: body.amount, unit: body.unit } }; },
  });
  await p.goto(`${server.url}/assistant`);
  await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('change my lunch rice to 1 cup');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('1 cup · 206 kcal').waitFor({ timeout: 15000 });
  await p.getByText('0.5 cups · 103 kcal').waitFor();
  assert.equal(calls.filter((c) => c.method === 'PATCH').length, 0, 'asking changes nothing');

  await p.getByRole('button', { name: 'Change to 1 cup' }).click();
  await p.getByText('Changed Rice, white, cooked to 1 cup').first().waitFor();
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.getByRole('button', { name: 'Change to 1 cup' }).waitFor();
  const patches = calls.filter((c) => c.method === 'PATCH').map((c) => JSON.parse(c.body));
  assert.deepEqual(patches, [{ amount: 1, unit: 'cup' }, { amount: 0.5, unit: 'cup' }], 'Undo puts the old amount back');
  await ctx.close();
});

test('a failed Log action displays the save error without automatically repeating the write', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const calls = await mockApi(p, {
    'POST /api/assistant': () => ({ ...response, foodMatches: response.foodMatches.slice(0, 2) }),
    'POST /api/diary/foods': () => [503, { title: 'Save unavailable' }],
  });
  await p.goto(`${server.url}/assistant`);
  await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('egg and toast');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByRole('button', { name: 'Log 2 selected' }).click();
  await p.getByText('Save unavailable').waitFor({ timeout: 5000 });
  assert.equal(calls.filter((c) => c.path === '/api/diary/foods').length, 1);
  await ctx.close();
});

test('asking for new ideas after a saved search is explicit and uses the original request', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const calls = await mockApi(p, {
    'POST /api/assistant': (c) => {
      const direct = JSON.parse(c.body).generateIdeas;
      return { ...response, intent: 'FindRecipes', foodMatches: [], canGenerateIdeas: !direct,
        reply: direct ? 'Generated ideas' : 'Saved matches' };
    },
  });
  await p.goto(server.url + '/assistant');
  await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('lentil recipes');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByRole('button', { name: 'Generate 2 new ideas' }).click();
  await p.getByText('Generated ideas').waitFor();
  const requests = calls.filter(c => c.method === 'POST').map(c => JSON.parse(c.body));
  assert.equal(requests.length, 2);
  assert.ok(!requests[0].generateIdeas);
  assert.equal(requests[1].generateIdeas, true);
  assert.equal(requests[1].text, 'lentil recipes');
  await ctx.close();
});

test('the benchmark works on an older server with no native module and makes no paid calls', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const calls = await mockApi(p, {});
  await p.goto(server.url + '/settings');
  await p.getByRole('button', { name: 'AI benchmark' }).click();
  await p.getByText('Requires the Android test build.').waitFor({ timeout: 10000 });
  await p.getByText(/Rules · \d+\/150 matched/).waitFor();
  await p.getByRole('button', { name: 'Review missed examples' }).click();
  await p.getByText('Expected', { exact: true }).waitFor();
  await p.getByRole('button', { name: 'Next missed example' }).click();
  assert.equal(await p.getByText('Check available models').count(), 0);
  assert.equal(calls.filter(c => c.method === 'POST' || c.path.includes('ai-benchmark')).length, 0);
  await ctx.close();
});

test('a log for another day says which day, and sends that date (Phase 5 date references)', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const t = new Date();
  t.setDate(t.getDate() - 1);
  const yesterday = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const lastNight = { ...response, intent: 'LogFood', meal: 'Dinner', date: yesterday, foodMatches: response.foodMatches.slice(0, 1) };
  const calls = await mockApi(p, {
    'POST /api/assistant': () => lastNight,
    'POST /api/diary/foods': (c) => [200, JSON.parse(c.body).items.map((_, i) => ({ id: `entry-${i + 1}` }))],
  });

  await p.goto(`${server.url}/assistant`);
  await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('I had an egg last night');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('Logging to yesterday, not today').waitFor({ timeout: 15000 });
  await p.getByRole('button', { name: /^Meal: Dinner on yesterday/i }).waitFor();
  await p.getByRole('button', { name: 'Log 1 selected' }).click();
  await p.getByText(/Logged to dinner on yesterday/).first().waitFor();

  const request = calls.find((c) => c.method === 'POST' && c.path === '/api/diary/foods');
  assert.equal(JSON.parse(request.body).date, yesterday, 'the entry goes to the day that was said');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a log for today shows no day banner', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await mockApi(p, { 'POST /api/assistant': () => ({ ...response, foodMatches: response.foodMatches.slice(0, 1) }) });
  await p.goto(`${server.url}/assistant`);
  await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('an egg');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('1 selected', { exact: true }).waitFor({ timeout: 15000 });
  assert.equal(await p.getByText(/Logging to/).count(), 0);
  await ctx.close();
});

// "Save and review (2)" ran off the right edge of the idea card on a phone: the two buttons were in a row that couldn't wrap.
for (const width of [320, 360]) {
  test(`a recipe idea's buttons stay inside the card at ${width} px`, async () => {
    const ctx = await b.newContext({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    const lines = [0, 1].map((position) => ({ position, rawText: `line ${position}`, foodText: `line ${position}`, status: 'Unmatched', matchConfidence: 0 }));
    const idea = { name: 'Teriyaki filet mignon bowls', description: 'Quick', servings: 4, ingredients: ['line 0', 'line 1'], directions: 'Cook.', perServing: N(400, 30, 40, 12), coverage: 0.5, warnings: [], lines };
    await mockApi(p, {
      'POST /api/assistant': () => ({ ...response, intent: 'FindRecipes', reply: '1 new idea.', foodMatches: [], recipeIdeas: [idea] }),
      'GET /api/recipes': () => [200, []],
    });
    await p.goto(`${server.url}/assistant`);
    await p.getByRole('textbox', { name: 'Describe what you ate or ask a question' }).fill('teriyaki filet mignon');
    await p.getByRole('button', { name: 'Send' }).click();
    const save = p.getByRole('button', { name: 'Save and review (2)' });
    await save.waitFor({ timeout: 15000 });
    const row = await p.getByTestId('idea-actions').boundingBox();
    for (const name of ['Ingredients', 'Save and review (2)']) {
      const box = await p.getByRole('button', { name }).boundingBox();
      assert.ok(box.x >= row.x - 0.5 && box.x + box.width <= row.x + row.width + 0.5, `${name} spans ${box.x}–${box.x + box.width}, its row ${row.x}–${row.x + row.width}`);
      assert.ok(box.x + box.width <= width, `${name} ends at ${box.x + box.width}, screen is ${width}`);
    }
    await ctx.close();
  });
}

test('a follow-up adds its foods to the open card, and the meal is a one-line picker', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const first = { ...response, intent: 'LogFood', meal: null, foodMatches: [response.foodMatches[0]] };   // egg, no meal named
  const second = { ...response, intent: 'FindFood', meal: null, reply: 'Found 1 food.', foodMatches: [{ ...response.foodMatches[1], text: 'and toast' }] };
  let n = 0;
  const calls = await mockApi(p, {
    'POST /api/assistant': () => (n++ === 0 ? first : second),
    'POST /api/diary/foods': (c) => [200, JSON.parse(c.body).items.map((_, i) => ({ id: `e${i}` }))],
  });
  await p.goto(`${server.url}/assistant`);
  const box = p.getByRole('textbox', { name: 'Describe what you ate or ask a question' });
  await box.fill('an egg');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('1 selected', { exact: true }).waitFor({ timeout: 15000 });
  await p.getByText('from the time of day').waitFor();

  await box.fill('and toast');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText(/Added to the list above \(1 food/).waitFor({ timeout: 15000 });
  await p.getByText('2 selected', { exact: true }).waitFor();
  assert.equal(await p.getByText(/^\d+ selected$/).count(), 1, 'still one review card');
  await p.getByText('Just added', { exact: true }).waitFor();
  assert.equal(await p.getByText('Found 1 food.').count(), 0, 'the follow-up’s own reply isn’t shown');

  await p.getByRole('button', { name: /^Meal: .*chosen from the time of day/ }).click();
  await p.getByRole('radio', { name: 'Dinner' }).or(p.getByRole('button', { name: 'Dinner', exact: true })).last().click();
  await p.getByRole('button', { name: 'Meal: Dinner' }).waitFor();
  assert.equal(await p.getByText('from the time of day').count(), 0, 'chosen now, so no hint');
  await p.getByRole('button', { name: 'Log 2 selected' }).click();
  await p.waitForFunction(() => true);
  const request = calls.find((c) => c.method === 'POST' && c.path === '/api/diary/foods');
  assert.ok(request, 'logged');
  const body = JSON.parse(request.body);
  assert.equal(body.meal, 'Dinner');
  assert.deepEqual(body.items, [{ foodId: 'egg', grams: 50 }, { foodId: 'toast', grams: 25 }]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a follow-up for another meal gets its own card', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  let n = 0;
  await mockApi(p, {
    'POST /api/assistant': () => (n++ === 0 ? { ...response, intent: 'LogFood', foodMatches: [response.foodMatches[0]] } : { ...response, intent: 'LogFood', meal: 'Lunch', foodMatches: [response.foodMatches[1]] }),
  });
  await p.goto(`${server.url}/assistant`);
  const box = p.getByRole('textbox', { name: 'Describe what you ate or ask a question' });
  await box.fill('an egg for breakfast');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('1 selected', { exact: true }).waitFor({ timeout: 15000 });
  await box.fill('toast for lunch');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByRole('button', { name: 'Meal: Lunch' }).waitFor({ timeout: 15000 });
  assert.equal(await p.getByText('1 selected', { exact: true }).count(), 2, 'two cards');
  assert.equal(await p.getByText('Just added', { exact: true }).count(), 0);
  await ctx.close();
});
