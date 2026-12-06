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

// The same label rows photographed turned a quarter clockwise: each row runs down the picture, and later rows sit further
// left. Corner points are in reading order (top-left, top-right, bottom-right, bottom-left of the text itself).
const quarterTurned = (text: string, rowY: number, x: number, w = 100, h = 20) => {
  // upright box (x..x+w, rowY..rowY+h) turned 90° clockwise about the origin: (x, y) → (-y, x)
  const turn = ({ x: px, y: py }: { x: number; y: number }) => ({ x: 1000 - py, y: px });
  const c = [{ x, y: rowY }, { x: x + w, y: rowY }, { x: x + w, y: rowY + h }, { x, y: rowY + h }].map(turn);
  const xs = c.map((p) => p.x), ys = c.map((p) => p.y);
  return { text, cornerPoints: c, frame: { left: Math.min(...xs), top: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) } };
};

test('a label photographed sideways still comes back row by row', () => {
  const text = rowsFromPieces([
    quarterTurned('9', 60, 400, 20, 30),
    quarterTurned('Total Fat 0g', 100, 10),
    quarterTurned('Calories', 60, 10, 120, 30),
    quarterTurned('0%', 101, 380, 30, 18),
    quarterTurned('Serving size', 20, 10),
    quarterTurned('1 Can (355mL)', 21, 300, 110),
  ]);
  assert.equal(text, 'Serving size 1 Can (355mL)\nCalories 9\nTotal Fat 0g 0%');
});

test('a slight tilt is levelled too', () => {
  const tilt = (text: string, y: number, x: number, w = 100) => {
    const a = 0.08, r = ({ x: px, y: py }: { x: number; y: number }) => ({ x: px * Math.cos(a) - py * Math.sin(a), y: px * Math.sin(a) + py * Math.cos(a) });
    return { text, cornerPoints: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + 20 }, { x, y: y + 20 }].map(r) };
  };
  // Upright frames alone would put "10%" (far right, so pushed ~30 px down by the tilt) on the Sodium row.
  assert.equal(rowsFromPieces([tilt('Total Fat 8g', 100, 10), tilt('10%', 100, 400, 40), tilt('Sodium 160mg', 130, 10), tilt('7%', 130, 400, 40)]),
    'Total Fat 8g 10%\nSodium 160mg 7%');
});
