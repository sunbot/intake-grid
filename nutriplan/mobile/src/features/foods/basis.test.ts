/** A restaurant item reads per item ("615 kcal / burger"); other foods per 100 g or 100 ml, as before. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Food } from '../../api/types.ts';
import { caloriesText, enteredFromText, isRestaurantItem, referenceLabel, referenceNutrients, servingName, shortDate, usdaRestaurantShort, usdaRestaurantText } from './basis.ts';

const N = (calories: number, nutrients: Record<string, number> = {}) => ({ calories, protein: 0, carbs: 0, fat: 0, fiber: 0, nutrients });

const burger = {
  baseUnit: 'serving', portions: [{ description: 'burger', grams: 1 }],
  per100g: N(61500, { 1008: 61500, 1003: 2700 }),
  enteredFrom: 'restaurant', sourceSite: 'fiveguys.com', enteredAt: new Date(2026, 11, 9, 20, 0).toISOString(),
} as unknown as Food;
const almonds = { baseUnit: 'g', portions: [{ description: 'almond', grams: 1.2 }], per100g: N(579, { 1008: 579 }) } as unknown as Food;
const shake = { baseUnit: 'ml', portions: [], per100g: N(48, { 1008: 48 }) } as unknown as Food;

test('a restaurant item is shown per item, never per 100', () => {
  assert.equal(isRestaurantItem(burger), true);
  assert.equal(referenceLabel(burger), 'Per burger');
  assert.equal(caloriesText(burger), '615 kcal / burger');
  assert.deepEqual(referenceNutrients(burger), { 1008: 615, 1003: 27 });
});

test('other foods are unchanged: per 100 g, or per 100 ml for a drink', () => {
  assert.equal(referenceLabel(almonds), 'Per 100 g');
  assert.equal(caloriesText(almonds), '579 kcal / 100 g');
  assert.deepEqual(referenceNutrients(almonds), { 1008: 579 });
  assert.equal(referenceLabel(shake), 'Per 100 ml');
  assert.equal(caloriesText(shake), '48 kcal / 100 ml');
  assert.equal(referenceLabel({ ...almonds, baseUnit: undefined } as Food), 'Per 100 g');
});

test('an item with no named serving is counted in servings', () => {
  assert.equal(servingName({ portions: [] } as unknown as Food), 'serving');
  assert.equal(caloriesText({ ...burger, portions: [] } as Food), '615 kcal / serving');
});

test('where the numbers came from: restaurant site and date, or the label', () => {
  assert.equal(enteredFromText(burger), 'Restaurant item you entered from fiveguys.com on Dec 9, 2026, per burger as the restaurant lists it. Menus change: recheck it now and then.');
  assert.equal(enteredFromText({ ...burger, sourceSite: null, enteredAt: null } as Food), 'Restaurant item you entered, per burger as the restaurant lists it. Menus change: recheck it now and then.');
  assert.equal(enteredFromText({ enteredFrom: 'photo', portions: [] } as unknown as Food), 'Read from a label photo and checked by you.');
  assert.equal(enteredFromText({ enteredFrom: null, portions: [] } as unknown as Food), null);
  assert.equal(shortDate('not a date'), null);
});

test('USDA restaurant data says how old or how general it is (R2)', () => {
  const bigMac = { enteredFrom: null, portions: [], usdaRestaurant: 'chain', chain: "McDonald's" } as unknown as Food;
  assert.equal(enteredFromText(bigMac), "USDA data for this McDonald's item, from 2018 or earlier. The menu may have changed since: check the restaurant\u2019s own nutrition page, or add it as a restaurant item.");
  assert.equal(usdaRestaurantShort(bigMac), 'USDA chain item, 2018 or earlier');
  const estimate = { enteredFrom: null, portions: [], usdaRestaurant: 'estimate', chain: null } as unknown as Food;
  assert.equal(enteredFromText(estimate), 'USDA estimate for a typical restaurant or fast-food item, not any one restaurant\u2019s.');
  assert.equal(usdaRestaurantShort(estimate), 'USDA estimate');
  // Older servers send neither field: nothing is claimed.
  assert.equal(usdaRestaurantText({} as Food), null);
  assert.equal(usdaRestaurantShort({} as Food), null);
});
