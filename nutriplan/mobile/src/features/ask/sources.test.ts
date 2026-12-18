import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AssistantResponse, FoodMatchGroup } from '../../api/types';
import { interpreterLine, nutritionSources, sourceLine } from './sources.ts';

const food = (source: string): FoodMatchGroup => ({
  text: 'x', amount: null, unit: null, foodQuery: 'x',
  matches: [{ food: { id: source, name: 'X', source, quality: 'Standard', per100g: { calories: 1, protein: 0, carbs: 0, fat: 0, fiber: 0, nutrients: {} }, portions: [] }, score: 1, confidence: 1, nutrition: null, quantity: { grams: 10, method: 'Given', explanation: '', status: 'Given' } }],
});
const r = (over: Partial<AssistantResponse>): AssistantResponse => ({ intent: 'LogFood', reply: '', usedLanguageModel: false, date: '2026-12-18', foodMatches: [], savedRecipes: [], recipeIdeas: [], cookable: [], ...over });

test('the footer names only the sources in the answer', () => {
  assert.equal(sourceLine(nutritionSources(r({ foodMatches: [food('UsdaSurvey'), food('UsdaFoundation')] }))), 'Nutrition from USDA');
  assert.equal(sourceLine(nutritionSources(r({ foodMatches: [food('UsdaSurvey'), food('User')] }))), 'Nutrition from USDA and your own foods');
  assert.equal(sourceLine(nutritionSources(r({ foodMatches: [food('OpenFoodFacts')] }))), 'Nutrition from Open Food Facts', 'never claims USDA for a scanned product');
  assert.equal(sourceLine(nutritionSources(r({}))), null, 'no numbers, no nutrition footer');
});

test('recipes are your recipes, and ideas count as USDA only when an ingredient matched', () => {
  const summary = { id: 'r', name: 'Chili', servings: 4, perServing: { calories: 1, protein: 0, carbs: 0, fat: 0, fiber: 0, nutrients: {} } } as unknown as AssistantResponse['savedRecipes'][number];
  assert.deepEqual(nutritionSources(r({ savedRecipes: [summary] })), ['your recipes']);
  const idea = (coverage: number) => ({ name: 'Bowl', description: '', servings: 2, ingredients: [], directions: '', perServing: summary.perServing, coverage, warnings: [] });
  assert.deepEqual(nutritionSources(r({ recipeIdeas: [idea(0)] })), []);
  assert.deepEqual(nutritionSources(r({ recipeIdeas: [idea(0.8)] })), ['USDA']);
});

test('who understood the request is said plainly', () => {
  assert.equal(interpreterLine(r({ interpreter: 'Claude' })), 'Understood by Claude');
  assert.match(interpreterLine(r({ interpreter: 'RulesFallback' })), /unavailable/);
  assert.match(interpreterLine(r({ interpreter: 'Rules' })), /built-in rules/);
});
