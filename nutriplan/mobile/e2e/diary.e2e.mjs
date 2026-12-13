// Today's diary rows: tap to edit, swipe to reveal Delete (never deletes by itself), Delete + Undo, and the macro summary.
// Regressions covered: taps on a swiped row not arriving (couldn't edit/delete), a swipe deleting by itself, a scroll or
// short drag opening a row, a macro bar that looked stuck once over target.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { browser, day, drag, isOpen, mockApi, N, phone, serve, swipeLeft, TARGETS, today, visible } from './helpers.mjs';

let server, b;
before(async () => { server = await serve(); b = await browser(); });
after(async () => { await b?.close(); await server?.close(); });

const almondsEntry = { id: 'e1', date: today(), meal: 'Breakfast', item: { kind: 'Food', foodId: 'f1', name: 'Nuts, almonds', quantity: 28, unit: 'g', grams: 28, nutrition: { ...N(162, 5.9, 6.1, 14, 3.5), nutrients: { 1008: 162, 1003: 5.9, 1103: 0, 1162: 1.234 } } } };
const yogurtEntry = { id: 'e2', date: today(), meal: 'Breakfast', item: { kind: 'Food', foodId: 'f2', name: 'Yogurt, Greek, plain, nonfat', quantity: 1, unit: 'container', grams: 170, nutrition: N(100, 17, 6, 0.7) } };
const almonds = { id: 'f1', name: 'Nuts, almonds', source: 'UsdaSrLegacy', quality: 'Standard', per100g: N(579, 21, 22, 50, 12.5), portions: [], baseUnit: 'g',
  measures: [{ unit: 'almond', label: 'almond', plural: 'almonds', base: 1.2, kind: 'Count', source: 'almond', countable: true }, { unit: 'cup', label: 'cup', plural: 'cups', base: 143, kind: 'Volume', source: 'cup, whole', countable: false },
    { unit: 'g', label: 'g', plural: 'g', base: 1, kind: 'Mass', source: null, countable: false }, { unit: 'oz', label: 'oz', plural: 'oz', base: 28.349523, kind: 'Mass', source: null, countable: false }] };

/** Milliseconds the nutrient list takes to arrive (0 = at once). */
let catalogDelay = 0;

async function openToday(totals, food = almonds, clear = () => [204], initialEntries = [almondsEntry, yogurtEntry], moveStatus = 200, deleteMany = () => [204]) {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  let currentEntries = initialEntries.map((e) => ({ ...e }));
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const calls = await mockApi(p, {
    'GET /api/diary/quick-log': () => [],
    'GET /api/diary/': (c) => day(currentEntries.filter((e) => !e.date || c.path.endsWith(e.date)), totals),
    'GET /api/targets': () => ({ ...TARGETS, nutrients: [{ nutrientId: 1003, name: 'Protein', unit: 'g', group: 'Macronutrient', kind: 'Goal', target: 50, isCustom: false, isFocus: true }] }),
    'GET /api/foods/f1': () => food,
    'GET /api/nutrients': async () => { if (catalogDelay) await new Promise((r) => setTimeout(r, catalogDelay)); return [200, [
      { id: 1008, name: 'Energy', unit: 'kcal', group: 'Energy', displayOrder: 0 },
      { id: 1003, name: 'Protein', unit: 'g', group: 'Macronutrient', displayOrder: 10 },
      { id: 1103, name: 'Selenium', unit: 'µg', group: 'Mineral', displayOrder: 68 },
      { id: 1162, name: 'Vitamin C', unit: 'mg', group: 'Vitamin', displayOrder: 71 },
      { id: 1114, name: 'Vitamin D', unit: 'µg', group: 'Vitamin', displayOrder: 72 },
    ]]; },
    'PATCH /api/diary/e1': (c) => { const body = JSON.parse(c.body); return { ...almondsEntry, item: { ...almondsEntry.item, quantity: body.amount, unit: body.unit } }; },
    'POST /api/diary/move': (c) => {
      if (moveStatus !== 200) return [moveStatus, { title: 'Could not move entries' }];
      const request = JSON.parse(c.body);
      currentEntries = currentEntries.map((e) => request.entryIds.includes(e.id) ? { ...e, meal: request.meal, date: request.toDate ?? e.date } : e);
      return [200, currentEntries.filter((e) => request.entryIds.includes(e.id))];
    },
    'DELETE /api/diary/': () => [204],
    'POST /api/diary/clear-meal': clear,
    'POST /api/diary/copy': (c) => {
      const r = JSON.parse(c.body);
      const made = currentEntries.filter((e) => e.meal === r.meal).map((e, i) => ({ ...e, id: `copy${i + 1}`, date: r.to, meal: r.toMeal ?? e.meal }));
      currentEntries = [...currentEntries, ...made];
      return [200, made];
    },
    'POST /api/diary/delete': deleteMany,
  });
  await p.goto(server.url + '/');
  const row = p.getByRole('button', { name: /^Almonds, 28 g/ }).first();
  await row.waitFor({ timeout: 15000 });
  return { ctx, p, calls, row, errors, getEntries: () => currentEntries };
}
/** Press and hold a diary row (does nothing special any more: selection was removed at the owner's request). */
const holdRow = (p, name) => p.getByRole('button', { name }).first().click({ delay: 800 });
/** Clear is in the meal's "…" menu, not next to Add. */
const chooseClear = async (p) => {
  await p.getByRole('button', { name: 'Breakfast actions' }).click();
  await p.getByRole('button', { name: /^Clear breakfast/ }).click();
};
const deletes = (calls) => calls.filter((c) => c.method === 'DELETE').length;

test('clear meal confirms the count, supports cancel and undo, and sends only confirmed entries', async () => {
  const { ctx, p, calls } = await openToday();
  assert.equal(await p.getByRole('button', { name: /^Clear breakfast/ }).count(), 0, 'no inline Clear next to Add');
  await chooseClear(p);
  await p.getByText(`Remove 2 logged entries from Breakfast on ${today()}? Planned items are not removed.`).waitFor();
  await p.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(calls.filter((c) => c.path.includes('clear-meal')).length, 0);
  await chooseClear(p);
  await p.getByRole('button', { name: 'Clear entries' }).click();
  await p.getByRole('button', { name: 'Undo' }).click();
  assert.equal(await visible(p.getByRole('button', { name: /^Almonds, 28 g/ }).first()), true);
  assert.equal(calls.filter((c) => c.path.includes('clear-meal')).length, 0);
  await chooseClear(p);
  await p.getByRole('button', { name: 'Clear entries' }).click();
  await p.waitForTimeout(6000);
  const request = calls.find((c) => c.path.includes('clear-meal'));
  assert.deepEqual(JSON.parse(request.body), { date: today(), meal: 'Breakfast', entryIds: ['e1', 'e2'] });
  await ctx.close();
});

test('clear failure restores entries and shows an error', async () => {
  const { ctx, p } = await openToday(undefined, almonds, () => [500, { detail: 'Clear failed' }]);
  await chooseClear(p);
  await p.getByRole('button', { name: 'Clear entries' }).click();
  await p.getByText('Clear failed').waitFor({ timeout: 10000 });
  assert.equal(await visible(p.getByRole('button', { name: /^Almonds, 28 g/ }).first()), true);
  await ctx.close();
});

test('nutrition view shows the saved snapshot, preserves a quantity draft and never saves it', async () => {
  const { ctx, p, calls, row, errors } = await openToday();
  await row.tap();
  const amount = p.getByRole('textbox', { name: 'Amount' });
  await amount.fill('56');
  await p.getByRole('button', { name: 'View nutrition' }).click();
  await p.getByText('Saved nutrition snapshot').waitFor();
  await p.getByText('1.2 mg').waitFor();
  assert.equal(await visible(p.getByText('Saved for 28 g. Unsaved quantity changes are not included.')), true);
  assert.equal(await visible(p.getByText('162 kcal')), true);
  assert.equal(await visible(p.getByText('1.2 mg')), true);
  assert.equal(await visible(p.getByText('Your focus')), true);
  assert.equal(await visible(p.getByText('12% of daily goal')), true);
  assert.equal(await visible(p.getByText('0 µg')), true);
  assert.equal(await visible(p.getByText('Not reported')), true);
  assert.equal(calls.filter((c) => c.method === 'PATCH').length, 0);
  await p.getByRole('button', { name: 'Back to editor' }).click();
  assert.equal(await amount.inputValue(), '56');
  assert.equal(calls.filter((c) => c.method === 'PATCH').length, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the nutrition view fills the sheet on the very first open, even when the nutrient list is slow to arrive (owner report)', async () => {
  catalogDelay = 1500;
  try {
    const { ctx, p, row, errors } = await openToday();
    await row.tap();
    await p.getByRole('textbox', { name: 'Amount' }).waitFor();
    await p.getByRole('button', { name: 'View nutrition' }).click();
    await p.getByText('Loading nutrients…').waitFor();
    const sheet = p.getByTestId('bottom-sheet').first();
    await p.waitForTimeout(400);
    const loading = (await sheet.boundingBox()).height;
    await p.getByText('Not reported').waitFor({ timeout: 10000 });
    await p.waitForTimeout(300);
    const box = await sheet.boundingBox();
    assert.ok(box.height > loading + 60, `the sheet grows to its content (${Math.round(loading)} -> ${Math.round(box.height)} px) instead of staying at the loading height`);
    const last = await p.getByText('Not reported').boundingBox();
    assert.ok(last.y + last.height <= box.y + box.height + 1, 'the last nutrient row is inside the sheet, not cut off');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { catalogDelay = 0; }
});

test('tapping a logged food opens the editor, and saving sends the new amount in the chosen measure', async () => {
  const { ctx, p, calls, row, errors } = await openToday();
  await row.tap();
  const amount = p.getByRole('textbox', { name: 'Amount' });
  await amount.waitFor({ timeout: 5000 });
  assert.equal(await amount.inputValue(), '28');
  await p.getByRole('button', { name: /Measure: g/ }).click();
  await p.getByRole('radio', { name: /^almond/i }).click();
  await amount.fill('12');
  await p.getByRole('button', { name: 'Save changes' }).click();
  await p.waitForTimeout(800);
  const patch = calls.find((c) => c.method === 'PATCH');
  assert.ok(patch, 'Save sends the change');
  assert.deepEqual(JSON.parse(patch.body), { amount: 12, unit: 'almond' });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('choosing a measure never moves the editor: a long list opens and scrolls in its own sheet (#52, #73)', async () => {
  const manyMeasures = [...almonds.measures, ...Array.from({ length: 20 }, (_, i) => ({
    unit: `portion${i}`, label: `portion ${i}`, plural: `portions ${i}`, base: 2, kind: 'Count', source: null, countable: true,
  }))];
  const { ctx, p, row, errors } = await openToday(undefined, { ...almonds, measures: manyMeasures });
  await row.tap();
  const header = p.getByRole('heading', { name: 'Almonds' });
  const editor = p.getByTestId('bottom-sheet').first();
  const amount = p.getByRole('textbox', { name: 'Amount' });
  await amount.waitFor();
  await p.waitForTimeout(500); // the opening slide
  const start = await editor.boundingBox();
  const top = (await header.boundingBox()).y;
  const steady = async (what) => {
    assert.ok(Math.abs((await header.boundingBox()).y - top) < 1, `editor header stays in place (${what})`);
    assert.ok(Math.abs((await editor.boundingBox()).height - start.height) < 1, `editor keeps its height (${what})`);
  };

  await p.getByRole('button', { name: /Measure: g/ }).click();
  await p.getByRole('heading', { name: 'Choose a measure' }).waitFor();
  await p.waitForTimeout(500);
  await steady('measure sheet open');
  // The options are in their own sheet above the editor, scrolling within it (never under the editor's buttons).
  const list = await p.getByRole('radiogroup').evaluate((el) => {
    let n = el; while (n && n.scrollHeight <= n.clientHeight) n = n.parentElement;
    return n ? { height: n.clientHeight, content: n.scrollHeight } : null;
  });
  assert.ok(list && list.content > list.height, 'the long list scrolls inside the measure sheet');
  await p.getByRole('radio', { name: /^portion 19/ }).click();
  await p.waitForTimeout(500);
  await steady('measure picked');
  assert.equal(await amount.inputValue(), '14', '28 g is 14 portions of 2 g');
  await p.getByRole('button', { name: /Measure: portions 19/ }).click();
  await p.getByRole('radio', { name: 'g', exact: true }).click();
  await p.waitForTimeout(500);
  await steady('switched back');
  assert.equal(await amount.inputValue(), '28', 'switching back keeps the exact amount');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a swipe reveals Delete but never deletes by itself; tapping away closes it without opening the editor', async () => {
  const { ctx, p, calls, row } = await openToday();
  await swipeLeft(p, await row.boundingBox());
  assert.equal(await isOpen(row), true, 'swipe reveals Delete');
  assert.equal(await visible(row), true, 'the food is still there');
  await p.waitForTimeout(5500);
  assert.equal(deletes(calls), 0, 'nothing deleted by swiping');
  await p.getByRole('button', { name: /^Yogurt/ }).first().tap();
  await p.waitForTimeout(500);
  assert.equal(await isOpen(row), false, 'tapping another row closes the open one');
  assert.equal(await visible(p.getByRole('textbox', { name: 'Amount' })), false, 'and does not open the editor');
  await ctx.close();
});

test('Delete hides the food with Undo; Undo restores it; the server delete happens only after the Undo window', async () => {
  const { ctx, p, calls, row } = await openToday();
  await swipeLeft(p, await row.boundingBox());
  await p.getByRole('button', { name: 'Delete Almonds' }).tap();
  await p.waitForTimeout(400);
  assert.equal(await visible(p.getByRole('button', { name: /^Almonds, 28 g/ }).first()), false, 'hidden at once');
  await p.getByRole('button', { name: 'Undo' }).tap();
  await p.waitForTimeout(400);
  assert.equal(await visible(p.getByRole('button', { name: /^Almonds, 28 g/ }).first()), true, 'Undo brings it back');
  assert.equal(deletes(calls), 0, 'Undo means no server delete');

  await swipeLeft(p, await p.getByRole('button', { name: /^Almonds, 28 g/ }).first().boundingBox());
  await p.getByRole('button', { name: 'Delete Almonds' }).tap();
  await p.waitForTimeout(6000);
  assert.equal(deletes(calls), 1, 'deleted once the Undo window passes');
  await ctx.close();
});

test('a short drag or a vertical scroll never opens a row', async () => {
  const { ctx, p, row } = await openToday();
  const box = await row.boundingBox();
  const y = box.y + box.height / 2, x0 = box.x + box.width - 30;
  await drag(p, Array.from({ length: 6 }, (_, i) => ({ x: x0 - i * 5, y })));
  assert.equal(await isOpen(row), false, 'short drag snaps back');
  await drag(p, Array.from({ length: 12 }, (_, i) => ({ x: x0, y: y - i * 8 })));
  assert.equal(await isOpen(row), false, 'vertical scroll');
  await drag(p, Array.from({ length: 12 }, (_, i) => ({ x: x0 - i * 3, y: y - i * 8 })));
  assert.equal(await isOpen(row), false, 'mostly vertical diagonal');
  await ctx.close();
});

test('over a macro target the summary says how far over (the bar itself stops at full)', async () => {
  const { ctx, p } = await openToday(N(1262, 23, 12, 95));
  await p.getByText('25 g over').waitFor({ timeout: 5000 });
  assert.equal(await p.getByText(/g over/).count(), 1, 'only fat is over');
  assert.equal(await p.getByLabel(/^Fat: 95 of 70 grams, 25 grams over target/).count(), 1, 'screen readers hear it too');
  await ctx.close();
});

const tomorrowIso = () => { const d = new Date(Date.now() + 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const openMoveCopy = async (p, meal = 'Breakfast') => {
  await p.getByRole('button', { name: `${meal} actions` }).click();
  await p.getByRole('button', { name: 'Move or copy…' }).click();
};

test('press and hold no longer selects: no checkboxes, and the meal menu offers Move or copy and Clear', async () => {
  const { ctx, p, errors } = await openToday();
  await holdRow(p, /^Almonds/);                                          // a hold is just a tap now: it opens the editor
  await p.getByRole('textbox', { name: 'Amount' }).waitFor();
  assert.equal(await p.getByRole('checkbox').count(), 0);
  assert.equal(await p.getByText(/selected$/).count(), 0);
  await p.getByRole('button', { name: 'Close' }).last().click();
  await p.waitForTimeout(500);
  await p.getByRole('button', { name: 'Breakfast actions' }).click();
  await p.getByRole('button', { name: 'Move or copy…' }).waitFor();
  await p.getByRole('button', { name: /^Clear breakfast/ }).waitFor();
  assert.equal(await p.getByRole('button', { name: 'Select entries' }).count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Move or copy: moving the whole meal to lunch sends every entry, never starts on a no-op, and Undo puts it back', async () => {
  const { ctx, p, calls, errors } = await openToday();
  await openMoveCopy(p);
  const go = p.getByRole('button', { name: 'Move 2 entries' });
  await p.getByRole('radio', { name: 'Breakfast' }).click();                 // same meal, same day: nothing to move
  assert.equal(await go.isDisabled(), true);
  await p.getByText(/already in breakfast that day/).waitFor();
  await p.getByRole('radio', { name: 'Lunch' }).click();
  await go.click();
  await p.getByText('Moved 2 entries to lunch').waitFor({ timeout: 10000 });
  const move = JSON.parse(calls.find((c) => c.path === '/api/diary/move').body);
  assert.deepEqual(move, { date: today(), entryIds: ['e1', 'e2'], meal: 'Lunch' });
  await p.getByRole('button', { name: 'Undo' }).click();
  for (let i = 0; i < 40 && calls.filter((c) => c.path === '/api/diary/move').length < 2; i++) await p.waitForTimeout(100);
  const back = JSON.parse(calls.filter((c) => c.path === '/api/diary/move')[1].body);
  assert.deepEqual(back, { date: today(), entryIds: ['e1', 'e2'], meal: 'Breakfast' });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Move or copy: copying breakfast to tomorrow keeps today, and Undo removes only the copies', async () => {
  const { ctx, p, calls, errors } = await openToday();
  await openMoveCopy(p);
  await p.getByRole('button', { name: 'Copy', exact: true }).click();
  await p.getByRole('button', { name: 'Tomorrow' }).click();
  await p.getByRole('radio', { name: 'Breakfast' }).click();                 // copying to the same meal is fine
  await p.getByRole('button', { name: 'Copy 2 entries' }).click();
  await p.getByText(/^Copied 2 entries to breakfast on /).waitFor({ timeout: 10000 });
  const copy = JSON.parse(calls.find((c) => c.path === '/api/diary/copy').body);
  assert.deepEqual(copy, { from: today(), to: tomorrowIso(), meal: 'Breakfast', toMeal: 'Breakfast' });
  await p.getByRole('button', { name: /^Almonds, 28 g/ }).first().waitFor();  // today's breakfast stays
  await p.getByRole('button', { name: 'Undo' }).click();
  for (let i = 0; i < 40 && !calls.some((c) => c.path === '/api/diary/delete'); i++) await p.waitForTimeout(100);
  assert.deepEqual(JSON.parse(calls.find((c) => c.path === '/api/diary/delete').body), { date: tomorrowIso(), entryIds: ['copy1', 'copy2'] });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Move or copy: a failed move keeps the sheet open with the error', async () => {
  const { ctx, p } = await openToday(undefined, almonds, () => [204], undefined, 500);
  await openMoveCopy(p);
  await p.getByRole('radio', { name: 'Dinner' }).click();
  await p.getByRole('button', { name: 'Move 2 entries' }).click();
  await p.getByText(/Could not move entries|Couldn.t move that meal/).waitFor({ timeout: 10000 });
  await p.getByRole('button', { name: 'Move 2 entries' }).waitFor();
  await ctx.close();
});


test('Save as recipe: names the meal, sends it, opens the new recipe, and the diary is untouched', async () => {
  const saved = { summary: { id: 'r9', name: 'Usual breakfast', servings: 1, origin: 'Manual', categories: [], isFavorite: false, hasPhoto: false, perServing: N(262, 22.9, 12.1, 14.7), coverage: 1 },
    ingredients: [], warnings: [], measures: [], usedIn: [] };
  const { ctx, p, calls, errors } = await openToday(undefined, almonds, () => [204], undefined, 200);
  await p.route('**/api/recipes/from-meal', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(saved) }));
  await p.route('**/api/recipes/r9', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(saved) }));
  await p.getByRole('button', { name: 'Breakfast actions' }).click();
  await p.getByRole('button', { name: 'Save as recipe…' }).click();
  const box = p.getByRole('textbox', { name: 'Recipe name' });
  assert.match(await box.inputValue(), /^Breakfast, /);
  await p.getByText(/2 foods become the recipe/).waitFor();
  await box.fill('Usual breakfast');
  const [req] = await Promise.all([p.waitForRequest('**/api/recipes/from-meal'), p.getByRole('button', { name: 'Save recipe' }).click()]);
  assert.deepEqual(JSON.parse(req.postData()), { date: today(), meal: 'Breakfast', name: 'Usual breakfast' });
  await p.waitForURL(/\/recipe\/r9/, { timeout: 15000 });
  assert.equal(calls.filter((c) => c.method === 'DELETE' || c.path === '/api/diary/move').length, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a logged recipe shows its ingredients for the servings eaten and can be logged as separate foods', async () => {
  const porridge = { id: 'e9', date: today(), meal: 'Breakfast', item: { kind: 'Recipe', recipeId: 'r1', name: 'Porridge', quantity: 2, unit: 'servings', servings: 2, nutrition: N(457, 18, 70, 12) } };
  const breakdown = { entryId: 'e9', recipeName: 'Porridge', servings: 2, logged: N(457, 18, 70, 12), total: N(485, 19, 72, 13),
    lines: [
      { rawText: '160 g oats', name: 'Oats', grams: 80, counted: true, nutrition: N(304, 10, 54, 6) },
      { rawText: '1000 g milk', name: 'Milk, whole', grams: 500, counted: true, nutrition: N(181, 9, 18, 7) },
      { rawText: 'a pinch of magic', counted: false, note: 'No confident match — pick a food' },
    ] };
  const { ctx, p, calls, errors } = await openToday(undefined, almonds, () => [204], [almondsEntry, porridge]);
  await p.route('**/api/recipes/r1', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ summary: { id: 'r1', name: 'Porridge', servings: 4, origin: 'Manual', categories: [], isFavorite: false, hasPhoto: false, perServing: N(228, 9, 35, 6), coverage: 0.67 }, ingredients: [], warnings: [], measures: [{ unit: 'serving', label: 'serving', plural: 'servings', base: 1, kind: 'Count', source: '1 of 4 servings', countable: true }], usedIn: [] }) }));
  await p.route('**/api/diary/e9/ingredients', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(breakdown) }));
  let split = 0;
  await p.route('**/api/diary/e9/split', (r) => { split++; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 'n1' }, { id: 'n2' }]) }); });
  await p.getByRole('button', { name: /^Porridge/ }).first().click();
  await p.getByRole('button', { name: 'Show ingredients' }).click();
  await p.getByText('For the 2 servings you logged', { exact: false }).waitFor({ timeout: 10000 });
  await p.getByText('80 g').waitFor();
  await p.getByText('a pinch of magic').waitFor();
  await p.getByText(/Logged as 457 kcal; the ingredients now add up to 485 kcal/).waitFor();
  await p.getByRole('button', { name: 'Log as separate foods' }).click();
  assert.equal(split, 0, 'the first tap only asks to confirm');
  await p.getByRole('button', { name: 'Tap again to replace it' }).click();
  await p.getByText('Logged 2 foods instead of Porridge').waitFor({ timeout: 10000 });
  assert.equal(split, 1);
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, 0, 'the server replaces the entry; nothing else is deleted');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Today uses one selected-day request plus Quick Log, without downloading a week or the target catalog', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const calls = await mockApi(p, {
    'GET /api/diary/quick-log': () => [],
    'GET /api/diary/': () => ({
      ...day([almondsEntry]), targets: TARGETS,
      planned: [{ ...yogurtEntry, status: 'Planned' }],
    }),
  });
  const quick = p.waitForRequest((r) => r.url().includes('/api/diary/quick-log'));
  await p.goto(server.url + '/');
  await p.getByRole('button', { name: 'Breakfast, 162 calories, 1 planned' }).waitFor();
  await quick;
  assert.deepEqual(calls.map((c) => c.path), ['/api/diary/' + today(), '/api/diary/quick-log']);
  assert.equal(calls[0].query.get('includeToday'), 'true');
  await ctx.close();
});

test('an older API still shows planned items via the week fallback', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const calls = await mockApi(p, {
    'GET /api/diary/quick-log': () => [],
    'GET /api/diary/': () => day([almondsEntry]),
    'GET /api/targets': () => TARGETS,
    'GET /api/plan/week': () => ({ days: [{ date: today(), planned: [
      { ...yogurtEntry, status: 'Planned' }, { ...almondsEntry, status: 'Eaten' },
    ] }] }),
  });
  await p.goto(server.url + '/');
  await p.getByRole('button', { name: 'Breakfast, 162 calories, 1 planned' }).waitFor();
  assert.equal(calls.filter((c) => c.path === '/api/plan/week').length, 1);
  await ctx.close();
});
