// Phase 3: the "From label" form. Label text fills the form, doubtful values are marked with the reason, editing a value
// clears its mark, and nothing is saved until Save food (with only the values filled in).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { browser, mockApi, N, phone, serve } from './helpers.mjs';

let server, b;
before(async () => { server = await serve(); b = await browser(); });
after(async () => { await b?.close(); await server?.close(); });

const reading = {
  servingText: '2/3 cup (55g)', servingGrams: 55, servingMl: null, servingsPerContainer: 8,
  warnings: ["Calories don't match protein, carbs and fat. Check those numbers against the label."],
  values: [
    { nutrientId: 1008, amount: 230, unit: 'kcal', percentDailyValue: null, line: 'Calories 230', check: 'Protein, carbs and fat add up to about 330 kcal, not 230.' },
    { nutrientId: 1093, amount: 1600, unit: 'mg', percentDailyValue: 7, line: 'Sodium 1600mg 7%', check: '1600 mg would be about 70% DV, but 7% was read. One of them may be misread.' },
    { nutrientId: 1003, amount: 30, unit: 'g', percentDailyValue: null, line: 'Protein 30g', check: null },
  ],
};

test('label text fills the form with checks; nothing is saved until Save food, and only filled values are sent', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const calls = await mockApi(p, {
    'POST /api/foods/label/read': () => reading,
    'POST /api/foods': () => ({ id: 'f9', name: 'Granola', source: 'User', quality: 'Standard', per100g: N(418), portions: [], measures: [], baseUnit: 'g' }),
    'GET /api/foods/f9': () => ({ id: 'f9', name: 'Granola', source: 'User', quality: 'Standard', per100g: N(418), portions: [], measures: [], baseUnit: 'g' }),
  });
  await p.goto(`${server.url}/custom-food`);
  await p.getByRole('button', { name: 'Paste label text' }).click({ timeout: 15000 });
  await p.getByRole('textbox', { name: 'Label text' }).fill('Serving size 2/3 cup (55g)\nCalories 230\nSodium 1600mg 7%\nProtein 30g');
  await p.getByRole('button', { name: 'Fill in from this text' }).click();
  await p.getByText('2 values to check against the label').waitFor({ timeout: 10000 });
  assert.equal(await p.getByRole('textbox', { name: 'Serving size (g)' }).inputValue(), '55');
  assert.equal(await p.getByRole('textbox', { name: 'Serving (e.g. 2/3 cup)' }).inputValue(), '2/3 cup');
  assert.equal(await p.getByRole('textbox', { name: 'Sodium' }).inputValue(), '1600');
  await p.getByText(/would be about 70% DV/).waitFor();
  assert.equal(calls.filter((c) => c.method === 'POST' && c.path === '/api/foods').length, 0, 'reading saves nothing');

  await p.getByRole('textbox', { name: 'Sodium' }).fill('160');                 // checked against the label: fixed
  await p.getByText('1 value to check against the label').waitFor();
  await p.getByRole('button', { name: 'Save food' }).click();
  await p.getByText('Enter a name.').waitFor();                                 // still nothing saved
  await p.getByRole('textbox', { name: 'Name' }).fill('Granola');
  await p.getByRole('button', { name: 'Save food' }).click();
  await p.waitForURL(/\/food\/f9/, { timeout: 15000 });
  const save = JSON.parse(calls.find((c) => c.method === 'POST' && c.path === '/api/foods').body);
  assert.deepEqual(save, { name: 'Granola', servingGrams: 55, servingDescription: '2/3 cup', nutrientsPerServing: { 1003: 30, 1008: 230, 1093: 160 }, from: 'text' });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a drink labelled in mL fills the serving in mL, is saved by volume, and its page says it was read from the label', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const drink = { id: 'd1', name: 'Sparkling juice', source: 'User', quality: 'Standard', per100g: N(2.5), portions: [{ description: '1 Can', grams: 355 }], measures: [], baseUnit: 'ml', enteredFrom: 'text' };
  const calls = await mockApi(p, {
    'POST /api/foods/label/read': () => ({ servingText: '1 Can (355mL)', servingGrams: null, servingMl: 355, servingsPerContainer: null, warnings: [],
      values: [{ nutrientId: 1008, amount: 9, unit: 'kcal', percentDailyValue: null, line: 'Calories 9', check: null }] }),
    'POST /api/foods': () => drink,
    'GET /api/foods/d1': () => drink,
  });
  await p.goto(`${server.url}/custom-food`);
  await p.getByRole('button', { name: 'Paste label text' }).click({ timeout: 15000 });
  await p.getByRole('textbox', { name: 'Label text' }).fill('Serving size 1 Can (355mL)\nCalories 9');
  await p.getByRole('button', { name: 'Fill in from this text' }).click();
  await p.getByRole('textbox', { name: 'Serving size (mL)' }).waitFor({ timeout: 10000 });
  assert.equal(await p.getByRole('textbox', { name: 'Serving size (mL)' }).inputValue(), '355');
  await p.getByRole('textbox', { name: 'Name' }).fill('Sparkling juice');
  await p.getByRole('button', { name: 'Save food' }).click();
  await p.waitForURL(/\/food\/d1/, { timeout: 15000 });
  const save = JSON.parse(calls.find((c) => c.method === 'POST' && c.path === '/api/foods').body);
  assert.equal(save.servingUnit, 'ml');
  assert.equal(save.servingGrams, 355);
  assert.equal(save.servingDescription, '1 Can');
  await p.getByText('Read from pasted label text and checked by you.').waitFor({ timeout: 10000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});
