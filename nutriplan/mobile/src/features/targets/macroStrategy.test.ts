import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MACRO_STRATEGIES, explainMacroStrategy, macroStrategyOf } from './macroStrategy.ts';

test('the carbs and fat setting defaults to protein first and explains each choice', () => {
  assert.equal(macroStrategyOf(undefined), 'ProteinFirst');
  assert.equal(macroStrategyOf('Bogus' as never), 'ProteinFirst');
  assert.equal(macroStrategyOf('LowCarb'), 'LowCarb');
  assert.deepEqual(MACRO_STRATEGIES.map((m) => m.value), ['ProteinFirst', 'AllMacros', 'LowCarb']);
  assert.match(explainMacroStrategy('LowCarb'), /limit/);
  assert.match(explainMacroStrategy(null), /not chased/);
});
