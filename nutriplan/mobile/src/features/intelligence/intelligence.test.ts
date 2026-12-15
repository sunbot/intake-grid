import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MarkerSummary } from '../../api/types';
import { amountText, categoryRows, coverageText, markerHeadline, markerNotes, minimumReason, plantHeadline } from './intelligence.ts';

const marker = (over: Partial<MarkerSummary> = {}): MarkerSummary => ({
  id: 'epa', name: 'EPA (omega-3)', unit: 'mg', measured: 732.7, estimated: 0, imputed: 0, lowerBound: 732.7,
  coverage: 1, lowConfidenceShare: 0, unknownShare: 0, weighedGrams: 85, warnings: [], sources: ['SR'], ...over,
});

test('the plant count says "at least" only when something could not be classified', () => {
  assert.equal(plantHeadline({ plantCount: 5, isMinimum: false, daysLogged: 3 }), '5 different plants');
  assert.equal(plantHeadline({ plantCount: 1, isMinimum: false, daysLogged: 1 }), '1 different plant');
  assert.equal(plantHeadline({ plantCount: 5, isMinimum: true, daysLogged: 3 }), 'At least 5 different plants');
  assert.equal(plantHeadline({ plantCount: 0, isMinimum: true, daysLogged: 2 }), 'No plants identified yet');
  assert.equal(plantHeadline({ plantCount: 0, isMinimum: false, daysLogged: 0 }), 'Nothing logged in these 7 days');
  assert.equal(minimumReason({ isMinimum: false, unclassified: [] }), null);
  assert.match(minimumReason({ isMinimum: true, unclassified: ['a', 'b'] })!, /^2 logged items couldn’t be checked/);
});

test('categories come in a fixed order and empty ones are left out', () => {
  assert.deepEqual(categoryRows({ fruit: 2, vegetable: 3, nut: 0, wholeGrain: 1 }).map((r) => r.label), ['Vegetables', 'Fruit', 'Whole grains']);
});

test('marker totals are minimums when values or gram weights are missing, never padded with copied values', () => {
  assert.equal(markerHeadline(marker(), 0), '733 mg');
  assert.equal(markerHeadline(marker({ unknownShare: 0.39 }), 0), 'At least 733 mg');
  assert.equal(markerHeadline(marker(), 1), 'At least 733 mg');
  assert.equal(markerHeadline(marker({ weighedGrams: 0, coverage: null }), 2), 'Not known: nothing logged had a gram weight');
  const withCopies = marker({ imputed: 50, lowerBound: 100, measured: 100 });
  assert.equal(markerHeadline(withCopies, 0), '100 mg');
  assert.ok(markerNotes(withCopies).some((n) => n.includes('50 mg') && n.includes('not added')));
});

test('notes turn warnings into shares of the weighed food, and say unknown is not zero', () => {
  const m = marker({ weighedGrams: 200, unknownShare: 0.25, coverage: 0.5,
    warnings: [{ code: 'unknown', message: '', grams: 50 }, { code: 'assumed-zero', message: '', grams: 50 }] });
  const notes = markerNotes(m);
  assert.ok(notes.some((n) => n.startsWith('25% of the weighed food has no value') && n.includes('not zero')));
  assert.ok(notes.some((n) => n.startsWith('25% of the weighed food carries a zero USDA assumed')));
  assert.equal(coverageText(m), 'USDA has a measured or calculated value for 50% of the weighed food.');
  assert.equal(coverageText(marker({ coverage: null })), null);
});

test('amounts are rounded without false precision', () => {
  assert.equal(amountText(732.7, 'mg'), '733 mg');
  assert.equal(amountText(1234.4, 'mg'), '1,234 mg');
  assert.equal(amountText(0.14, 'g'), '0.14 g');
  assert.equal(amountText(2.345, 'g'), '2.3 g');
  assert.equal(amountText(0, 'g'), '0 g');
});
