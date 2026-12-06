import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rowsFromPieces } from './rows.ts';

const at = (text: string, top: number, left: number, height = 20, width = 100) => ({ text, frame: { top, left, width, height } });

test('pieces on one label row come back as one line, left to right, rows top to bottom', () => {
  const text = rowsFromPieces([
    at('10%', 101, 300, 18),          // the %DV column, recognised separately and slightly lower
    at('Total Fat 8g', 100, 10),
    at('Calories 230', 60, 10, 30),
    at('Sodium 160mg', 140, 10),
    at('7%', 142, 300, 18),
  ]);
  assert.equal(text, 'Calories 230\nTotal Fat 8g 10%\nSodium 160mg 7%');
});

test('without positions the recogniser order is kept', () => {
  assert.equal(rowsFromPieces([{ text: 'Calories 230' }, { text: ' Protein 3g ' }, { text: '' }]), 'Calories 230\nProtein 3g');
});
