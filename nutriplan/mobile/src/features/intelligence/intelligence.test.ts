import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MarkerSummary } from '../../api/types';
import { amountText, categoryRows, coverageText, markerHeadline, markerNotes, markerStatus, minimumReason, percentText, plantHeadline } from './intelligence.ts';

const marker = (over: Partial<MarkerSummary> = {}): MarkerSummary => ({
  id: 'epa', name: 'EPA (omega-3)', unit: 'mg', measured: 732.7, estimated: 0, imputed: 0, lowerBound: 732.7,
  coverage: 1, lowConfidenceShare: 0, unknownShare: 0, weighedGrams: 85, warnings: [], sources: ['SR'], status: 'complete', ...over,
});

test('the plant count says "at least" only when something could not be classified', () => {
  assert.equal(plantHeadline({ plantCount: 5, isMinimum: false, daysLogged: 3 }), '5 different plants');
  assert.equal(plantHeadline({ plantCount: 1, isMinimum: false, daysLogged: 1 }), '1 different plant');
  assert.equal(plantHeadline({ plantCount: 5, isMinimum: true, daysLogged: 3 }), 'At least 5 different plants');
  assert.equal(plantHeadline({ plantCount: 0, isMinimum: true, daysLogged: 2 }), 'No plants identified yet');
  assert.equal(plantHeadline({ plantCount: 0, isMinimum: false, daysLogged: 0 }), 'Nothing logged in these 7 days');
  assert.equal(minimumReason({ isMinimum: false, unclassified: [] }), null);
  assert.match(minimumReason({ isMinimum: true, unclassified: ['a', 'b'] })!, /^2 different foods or ingredients couldn’t be checked/);
  assert.match(minimumReason({ isMinimum: true, unclassified: ['Pound cake'] })!, /^1 food or ingredient couldn’t/);
});

test('categories come in a fixed order and empty ones are left out', () => {
  assert.deepEqual(categoryRows({ fruit: 2, vegetable: 3, nut: 0, wholeGrain: 1 }).map((r) => r.label), ['Vegetables', 'Fruit', 'Whole grains']);
});

test('an older server without marker status gets no total, notes or coverage: the app never rebuilds one (review of #108)', () => {
  // 3,000 g salmon + 0.1 g unknown: an old payload rounds coverage to 1 while its warning still holds 0.1 g. Showing
  // "25,860 mg" and "100%" would contradict it, and old amounts may count values with no stated method as estimates.
  const old = marker({ status: undefined, lowerBound: 25860, measured: 25860, coverage: 1, unknownShare: 0, weighedGrams: 3000.1,
    warnings: [{ code: 'unknown', message: '', grams: 0.1 }] });
  assert.equal(markerStatus(old), 'legacy');
  assert.equal(markerHeadline(old), 'Not shown: the server needs an update for this total');
  assert.equal(coverageText(old), null);
  assert.deepEqual(markerNotes(old), []);
  // The #107 server's 21 mg of "estimated" DHA with no stated method: not shown as complete.
  assert.doesNotMatch(markerHeadline(marker({ status: undefined, id: 'dha', lowerBound: 21, estimated: 21, measured: 0 })), /21 mg/);
});

test('the server status wins over anything worked out from rounded fields (new server shape)', () => {
  const s = (over: Partial<MarkerSummary>) => markerHeadline(marker(over));
  assert.equal(s({ status: 'nothingLogged', weighedGrams: 0, lowerBound: 0, coverage: null }), 'Nothing logged');
  assert.equal(s({ status: 'unknown', reasons: ['not-weighed'], weighedGrams: 0, lowerBound: 0, coverage: null }), 'Not known: nothing logged had a gram weight');
  assert.equal(s({ status: 'unknown', reasons: ['assumed-zero'], lowerBound: 0, measured: 0, coverage: 0, weighedGrams: 100 }),
    'Not known: USDA has no reliable value for what you logged');
  assert.equal(s({ status: 'unknown', reasons: ['unknown'], lowerBound: 0, measured: 0, coverage: 0 }), 'Not known: USDA has no reliable value for what you logged');
  assert.equal(s({ status: 'complete', lowerBound: 0, measured: 0 }), '0 mg');                      // a genuine measured zero
  assert.equal(s({ status: 'partial', reasons: ['imputed'], coverage: 85 / 185, imputed: 500 }), 'At least 732 mg');
  // Copied values: kept apart and named, with the amount when positive and from their grams when zero (FDC 167540).
  const withCopies = marker({ status: 'partial', measured: 100, lowerBound: 100, imputed: 50, weighedGrams: 185, coverage: 85 / 185,
    lowConfidenceShare: 100 / 185, warnings: [{ code: 'imputed', message: '', grams: 100 }] });
  assert.equal(markerHeadline(withCopies), 'At least 100 mg');
  assert.ok(markerNotes(withCopies).some((n) => n.includes('50 mg') && n.includes('not added')));
  const copiedZero = marker({ status: 'unknown', measured: 0, lowerBound: 0, imputed: 0, weighedGrams: 100, coverage: 0,
    lowConfidenceShare: 1, warnings: [{ code: 'imputed', message: '', grams: 100 }] });
  assert.ok(markerNotes(copiedZero).some((n) => n.startsWith('100% of the weighed food has only a value USDA copied') && n.includes('not added')));
  const unstatedZero = marker({ status: 'unknown', measured: 0, lowerBound: 0, weighedGrams: 100, coverage: 0, unspecified: 0,
    warnings: [{ code: 'unspecified', message: '', grams: 100 }] });
  assert.ok(markerNotes(unstatedZero).some((n) => n.includes('without saying how it was obtained (zero)')));
  assert.equal(s({ status: 'partial', coverage: 1 }), 'At least 732 mg');                           // rounded coverage of 1, still partial
  // Server says complete although the rounded coverage looks short: trust the server's exact grams.
  assert.equal(s({ status: 'complete', coverage: 0.999999 }), '733 mg');
  const unspecified = marker({ status: 'unknown', lowerBound: 0, measured: 0, coverage: 0, unspecified: 21 });
  assert.ok(markerNotes(unspecified).some((n) => n.startsWith('Another 21 mg is listed by USDA without saying how') && n.includes('not added')));
});

test('notes turn warnings into shares of the weighed food, and say unknown is not zero', () => {
  const m = marker({ status: 'partial', weighedGrams: 200, unknownShare: 0.25, coverage: 0.5,
    warnings: [{ code: 'unknown', message: '', grams: 50 }, { code: 'assumed-zero', message: '', grams: 50 }] });
  const notes = markerNotes(m);
  assert.ok(notes.some((n) => n.startsWith('25% of the weighed food has no value') && n.includes('not zero')));
  assert.ok(notes.some((n) => n.startsWith('25% of the weighed food carries a zero USDA assumed')));
  assert.equal(coverageText(m), 'USDA has a measured or calculated value for 50% of the weighed food.');
  assert.equal(coverageText(marker({ coverage: null })), null);
});

test('amounts are rounded without false precision, and a positive amount never shows as zero', () => {
  assert.equal(amountText(732.7, 'mg'), '733 mg');
  assert.equal(amountText(732.7, 'mg', { minimum: true }), '732 mg');
  assert.equal(amountText(1234.4, 'mg'), '1,234 mg');
  assert.equal(amountText(0.14, 'g'), '0.14 g');
  assert.equal(amountText(2.345, 'g'), '2.3 g');
  assert.equal(amountText(0, 'g'), '0 g');
  assert.equal(amountText(0.2, 'mg'), '0.2 mg');                     // 10 g of FDC 167527
  assert.equal(amountText(0.2, 'mg', { minimum: true }), '0.2 mg');
  assert.equal(amountText(0.04, 'mg'), '<0.1 mg');
  assert.equal(amountText(0.00005, 'g'), '<0.01 g');
  assert.equal(amountText(0.00005, 'g', { minimum: true }), '0.00005 g');
  assert.equal(amountText(0.29, 'g', { minimum: true }), '0.29 g');   // no binary-noise floor to 0.28
  assert.equal(amountText(0.999, 'g', { minimum: true }), '0.99 g');
  assert.equal(amountText(0.0000005, 'g', { minimum: true }), '0.0000005 g');   // the exact lower bound the API now returns
  assert.equal(amountText(1e-21, 'g', { minimum: true }), 'a trace (under 0.000000001 g)');
});

test('percentages never claim 0% or 100% unless exact', () => {
  assert.equal(percentText(0), '0%');
  assert.equal(percentText(1), '100%');
  assert.equal(percentText(0.000033), 'less than 1%');                // 0.1 g unknown in 3,000 g
  assert.equal(percentText(0.999967), 'more than 99%');
  assert.equal(percentText(0.5), '50%');
  assert.equal(coverageText(marker({ coverage: 0.999967 })), 'USDA has a measured or calculated value for more than 99% of the weighed food.');
});
