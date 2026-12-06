import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NutrientDefinition, NutrientTarget, Nutrition } from '../../api/types.ts';
import { fmtNutrient, snapshotNutrition } from './snapshotNutrition.ts';

const catalog: NutrientDefinition[] = [
  { id: 1008, name: 'Energy', unit: 'kcal', group: 'Energy', displayOrder: 0 },
  { id: 1003, name: 'Protein', unit: 'g', group: 'Macronutrient', displayOrder: 10 },
  { id: 1103, name: 'Selenium', unit: 'µg', group: 'Mineral', displayOrder: 68 },
  { id: 1162, name: 'Vitamin C', unit: 'mg', group: 'Vitamin', displayOrder: 71 },
  { id: 1114, name: 'Vitamin D', unit: 'µg', group: 'Vitamin', displayOrder: 72 },
];
const nutrition: Nutrition = { calories: 100, protein: 0, carbs: 0, fat: 0, fiber: 0, nutrients: { 1008: 100, 1103: 0, 1162: 1.234, 9999: 5 } };

test('snapshot uses catalog names, groups and units; missing is not zero', () => {
  const sections = snapshotNutrition(nutrition, catalog);
  assert.deepEqual(sections, [
    { title: 'Calories and macros', rows: [
      { id: '1008', name: 'Energy', value: '100 kcal' },
      { id: '1003', name: 'Protein', value: 'Not reported' },
    ] },
    { title: 'Vitamins', rows: [
      { id: '1162', name: 'Vitamin C', value: '1.2 mg' },
      { id: '1114', name: 'Vitamin D', value: 'Not reported' },
    ] },
    { title: 'Minerals', rows: [{ id: '1103', name: 'Selenium', value: '0 µg' }] },
    { title: 'Other reported nutrients', rows: [{ id: '9999', name: 'Nutrient 9999', value: '5 (unit unavailable)' }] },
  ]);
});

test('quick entries do not turn unreported macros into zero', () => {
  const quick = { ...nutrition, nutrients: { 1008: 100, 1003: 0 } };
  const rows = snapshotNutrition(quick, catalog)[0].rows;
  assert.equal(rows[1].value, '0 g');
  assert.equal(snapshotNutrition({ ...quick, nutrients: { 1008: 100 } }, catalog)[0].rows[1].value, 'Not reported');
});

test('amounts drop decimals they do not need', () => {
  assert.deepEqual([1234.567, 63.04, 10, 9.96, 4.25, 1, 0.456, 0.4, 0.05, 0.004, 0].map(fmtNutrient),
    ['1235', '63', '10', '10', '4.3', '1', '0.46', '0.4', '0.05', '<0.01', '0']);
});

test('focus nutrients come first with their share of the goal; big shares of a limit are flagged', () => {
  const withSodium: NutrientDefinition[] = [...catalog, { id: 1093, name: 'Sodium', unit: 'mg', group: 'Mineral', displayOrder: 66 }];
  const targets: NutrientTarget[] = [
    { nutrientId: 1003, name: 'Protein', unit: 'g', group: 'Macronutrient', kind: 'Goal', target: 50, isCustom: false, isFocus: true },
    { nutrientId: 1162, name: 'Vitamin C', unit: 'mg', group: 'Vitamin', kind: 'Goal', target: 90, isCustom: false, isFocus: true },
    { nutrientId: 1093, name: 'Sodium', unit: 'mg', group: 'Mineral', kind: 'Limit', target: 2300, isCustom: false, isFocus: false },
  ];
  const sections = snapshotNutrition({ ...nutrition, nutrients: { 1008: 100, 1003: 12.34, 1093: 800 } }, withSodium, targets);
  assert.deepEqual(sections[0], { title: 'Your focus', rows: [
    { id: '1003', name: 'Protein', value: '12 g', mark: { kind: 'focus', note: '25% of daily goal' } },
    { id: '1162', name: 'Vitamin C', value: 'Not reported', mark: { kind: 'focus', note: undefined } },
  ] });
  assert.deepEqual(sections.map((s) => s.title), ['Your focus', 'Calories and macros', 'Vitamins', 'Minerals']);
  assert.deepEqual(sections[3].rows.find((r) => r.id === '1093'), { id: '1093', name: 'Sodium', value: '800 mg', mark: { kind: 'limit', note: '35% of daily limit' } });
  const small = snapshotNutrition({ ...nutrition, nutrients: { 1093: 200 } }, withSodium, targets);
  assert.equal(small.at(-1)!.rows.find((r) => r.id === '1093')!.mark, undefined);
});
