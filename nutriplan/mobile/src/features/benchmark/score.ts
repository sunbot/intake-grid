// The reference date is pinned in the app, the rules snapshot and the server.
export function prompt(text: string, today = 'Wednesday 2026-12-09') {
  return `Today is ${today}. Parse the food message below. Return only one JSON object.
Intent must be LogFood (ate or drank), FindFood (lookup), PlanMeal (future), ChangeEntry, RemoveEntry, FindRecipes, WhatCanIMake (from ingredients), FillGaps (nutrition targets), or Unknown.
Use this shape: {"intent":"LogFood","items":[{"foodQuery":"carrot","amount":3,"unit":"oz","cookedState":null,"brand":null}],"meal":"lunch","date":null,"recipeQuery":null,"recipeCount":null}
Keep separate foods separate and dishes together. Use a generic food name. Use numbers for amounts and g, oz, lb, ml, fl oz, cup, tbsp, tsp or named sizes. For meat, fish, grains, pasta, beans and potatoes include raw or cooked when known. Include only explicit meals and dates (YYYY-MM-DD). Use null for missing fields. Use [] for non-food requests and recipe searches. Never give nutrition values.
Message: ${text}`;
}

type Item = {
  foodQuery: string;
  amount?: number | null;
  unit?: string | null;
  brand?: string | null;
  cookedState?: string | null;
};
export type Parse = {
  intent: string;
  items: Item[];
  meal?: string | null;
  date?: string | null;
  recipeQuery?: string | null;
  recipeCount?: number | null;
};
export type Example = { text: string; group: string; expected: Parse };
export type Result = { model: string; ms: number; parsed: Parse | null };

function nullableString(v: unknown) { return v == null || typeof v === 'string'; }
function nullableNumber(v: unknown) { return v == null || typeof v === 'number' && Number.isFinite(v); }

export function readParse(raw: string): Parse | null {
  try {
    const p = JSON.parse(raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'));
    if (!p || typeof p.intent !== 'string' || !p.intent.trim() || !Array.isArray(p.items) ||
        ![p.meal, p.date, p.recipeQuery].every(nullableString) || !nullableNumber(p.recipeCount)) return null;
    for (const i of p.items) {
      if (typeof i?.foodQuery !== 'string' || !i.foodQuery.trim() || !nullableNumber(i.amount) ||
          ![i.brand, i.unit, i.cookedState].every(nullableString)) return null;
    }
    return p;
  } catch { return null; }
}

const words = (v?: string | null) => (v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const unitNames: Record<string, string> = {
  grams: 'g', gram: 'g', ounces: 'oz', ounce: 'oz', pound: 'lb', pounds: 'lb', lbs: 'lb',
  'fluid ounces': 'fl oz', cups: 'cup', tablespoons: 'tbsp', tablespoon: 'tbsp', teaspoons: 'tsp',
  slices: 'slice', teaspoon: 'tsp', milliliters: 'ml',
};
const unit = (v?: string | null) => unitNames[words(v)] ?? words(v);
function food(i: Item) {
  // Keep modifiers like "breast" and "fried". Ignore only redundant state words and simple plurals.
  return words(i.foodQuery).replace(/^some /, '').replace(/\b(egg|bean|cracker)s\b/g, '$1')
    .replace(i.cookedState === 'cooked' ? /^(cooked|grilled|boiled|baked) / : i.cookedState === 'raw' ? /^raw / : /^$/, '');
}

// Score whole fields per message, in utterance order. Missing values must stay missing.
// Exclude true negatives (e.g. no brand on either side) from per-field denominators.
export function check(expected: Parse, actual: Parse | null) {
  const fields: Record<string, boolean> = {};
  function compare(key: string, a: unknown, b: unknown) {
    if ((a == null || a === '') && (b == null || b === '')) return;
    fields[key] = fields[key] !== false && a === b;
  }
  compare('Intent', words(expected.intent).replaceAll('_', ''), words(actual?.intent).replaceAll('_', ''));
  compare('Meal', words(expected.meal), words(actual?.meal));
  compare('Date', expected.date, actual?.date);
  compare('Recipe', words(expected.recipeQuery), words(actual?.recipeQuery));
  compare('Recipe count', expected.recipeCount, actual?.recipeCount);
  const items = actual?.items ?? [];
  if (expected.items.length || items.length) fields['Item count'] = expected.items.length === items.length;
  for (let i = 0; i < Math.max(expected.items.length, items.length); i++) {
    const a = expected.items[i], b = items[i];
    compare('Food', a && food(a), b && food(b));
    compare('Amount', a?.amount, b?.amount);
    compare('Unit', unit(a?.unit), unit(b?.unit));
    compare('Brand', words(a?.brand), words(b?.brand));
    compare('Raw/cooked', words(a?.cookedState), words(b?.cookedState));
  }
  return fields;
}

export function summarize(cases: Example[], results: Result[]) {
  const fields: Record<string, { hits: number; total: number }> = {};
  const categories: Record<string, { hits: number; total: number }> = {};
  const misses: { index: number; wrong: string[] }[] = [];
  function count(record: typeof fields, key: string, hit: boolean) {
    const f = record[key] ??= { hits: 0, total: 0 };
    f.total++;
    if (hit) f.hits++;
  }
  results.forEach(({ parsed }, index) => {
    const sample = cases[index];
    const scores = check(sample.expected, parsed);
    for (const [name, hit] of Object.entries(scores)) count(fields, name, hit);
    const wrong = Object.keys(scores).filter(k => !scores[k]);
    count(categories, sample.group, wrong.length === 0);
    if (wrong.length) misses.push({ index, wrong: parsed ? wrong : ['Invalid response'] });
  });
  const times = results.map(r => r.ms).sort((a, b) => a - b);
  const percentile = (p: number) => times[Math.ceil(times.length * p) - 1] ?? 0;
  return {
    total: results.length, hits: results.length - misses.length, invalid: results.filter(r => !r.parsed).length,
    p50: percentile(.5), p95: percentile(.95), fields, categories, misses,
  };
}
