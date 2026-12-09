import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyReading, editValue, emptyForm, toRequest, type LabelReading } from './labelForm.ts';

const reading: LabelReading = {
  servingText: '2/3 cup (55g)', servingGrams: 55, servingsPerContainer: 8, warnings: ['Calories don’t match protein, carbs and fat.'],
  values: [
    { nutrientId: 1008, amount: 230, unit: 'kcal', line: 'Calories 230' },
    { nutrientId: 1093, amount: 1600, unit: 'mg', percentDailyValue: 7, line: 'Sodium 1600mg 7%', check: '1600 mg would be about 70% DV, but 7% was read.' },
    { nutrientId: 1003, amount: 3, unit: 'g', line: 'Protein 3g' },
  ],
};

test('a reading fills the serving, the values and the reasons to check, keeping your name', () => {
  const f = applyReading({ ...emptyForm(), name: 'Granola' }, reading);
  assert.equal(f.name, 'Granola');
  assert.equal(f.serving, '55');
  assert.equal(f.servingText, '2/3 cup');
  assert.deepEqual(f.values, { 1008: '230', 1093: '1600', 1003: '3' });
  assert.match(f.checks[1093], /70% DV/);
  assert.deepEqual(f.fromLabel, [1008, 1093, 1003]);
  assert.equal(f.warnings.length, 1);
});

test('editing a flagged field clears its flag', () => {
  const f = editValue(applyReading(emptyForm(), reading), 1093, '160');
  assert.equal(f.values[1093], '160');
  assert.equal(f.checks[1093], undefined);
});

test('saving needs a name, serving grams and calories, and sends only filled values (nothing assumed zero)', () => {
  const f = applyReading({ ...emptyForm(), name: ' Granola ' }, reading);
  const r = toRequest({ ...f, values: { ...f.values, 1004: '' } }, '0123');
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.request, { name: 'Granola', brand: undefined, barcode: '0123', servingGrams: 55, servingDescription: '2/3 cup', nutrientsPerServing: { 1008: 230, 1093: 1600, 1003: 3 }, from: undefined });
  const fromPhoto = toRequest(f, undefined, 'photo');
  assert.equal(fromPhoto.ok && fromPhoto.request.from, 'photo');
  assert.deepEqual(toRequest(emptyForm()), { ok: false, error: 'Enter a name.' });
  assert.equal(toRequest({ ...f, serving: '' }).ok, false);
  assert.equal(toRequest({ ...f, values: { 1003: '3' } }).ok, false);
  assert.match((toRequest({ ...f, values: { ...f.values, 1093: 'abc' } }) as { error: string }).error, /Sodium/);
});

test('a drink labelled only in mL fills the serving in mL and is saved by volume; grams win when the label gives both', () => {
  const drink = applyReading({ ...emptyForm(), name: 'Sparkling juice' }, { servingText: '1 Can (355mL)', servingMl: 355, values: [{ nutrientId: 1008, amount: 9, unit: 'kcal', line: 'Calories 9' }], warnings: [] });
  assert.equal(drink.serving, '355');
  assert.equal(drink.servingUnit, 'ml');
  assert.equal(drink.servingText, '1 Can');
  const r = toRequest(drink, undefined, 'photo');
  assert.equal(r.ok && r.request.servingUnit, 'ml');
  assert.equal(r.ok && r.request.servingGrams, 355);
  assert.match((toRequest({ ...drink, serving: '' }) as { error: string }).error, /mL/);
  const solid = applyReading(drink, { servingGrams: 40, values: [], warnings: [] });
  assert.equal(solid.servingUnit, 'g');
  const g = toRequest({ ...solid, values: { 1008: '9' } });
  assert.equal(g.ok && 'servingUnit' in g.request, false);
});

test('a restaurant item needs the item, the restaurant and calories, and sends no weight', () => {
  const blank = emptyForm('restaurant');
  assert.equal(blank.servingUnit, 'restaurant');
  assert.deepEqual(toRequest(blank), { ok: false, error: 'Enter the item’s name.' });
  const named = { ...blank, name: 'Little Cheeseburger' };
  assert.deepEqual(toRequest(named), { ok: false, error: 'Enter the restaurant’s name.' });
  const filled = { ...named, brand: 'Five Guys', servingText: 'burger', sourceUrl: ' fiveguys.com ', values: { 1008: '615', 1003: '27', 1079: '' } };
  const r = toRequest(filled, '0123456789012', 'photo');
  assert.ok(r.ok);
  assert.deepEqual(r.request, {
    name: 'Little Cheeseburger', brand: 'Five Guys', barcode: undefined, servingGrams: 1, servingDescription: 'burger',
    nutrientsPerServing: { 1008: 615, 1003: 27 }, from: 'photo', servingUnit: 'restaurant', sourceUrl: 'fiveguys.com',
  });
  assert.deepEqual(toRequest({ ...filled, values: { 1003: '27' } }), { ok: false, error: 'Enter the calories.' });
});

test('reading a photo of a restaurant page fills the values but keeps it a restaurant item', () => {
  const form = applyReading({ ...emptyForm('restaurant'), servingText: 'burger' }, reading);
  assert.equal(form.servingUnit, 'restaurant');
  assert.equal(form.serving, '');
  assert.equal(form.servingText, 'burger');
  assert.equal(form.values[1008], '230');
  assert.ok(form.checks[1093]);
});
