// Ask corrections that name a food in several words ("change the chicken thighs to 4 oz", "make that 3 oz of chicken
// thighs"): the named food changes, not the one added last; a name that fits two foods asks which; Undo puts it back.
// Also: the blocked button's label fits, and the card moving under a new reply isn't remounted and the screen follows
// it with one smooth scroll.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { browser, mockApi, N, phone, serve, today } from './helpers.mjs';

let server, b;
before(async () => { server = await serve(); b = await browser(); });
after(async () => { await b?.close(); await server?.close(); });

const measure = (unit, base, kind = 'Count', plural = `${unit}s`) => ({ unit, label: unit, plural, base, kind, source: unit, countable: kind === 'Count' });
const grams = { unit: 'g', label: 'g', plural: 'g', base: 1, kind: 'Mass', source: null, countable: false };
const oz = { unit: 'oz', label: 'oz', plural: 'oz', base: 28.35, kind: 'Mass', source: null, countable: false };
const food = (id, name, kcal, measures, portions) => ({ id, name, source: 'UsdaSrLegacy', quality: 'Standard', per100g: N(kcal, 10, 20, 5), portions, baseUnit: 'g', measures: [...measures, oz, grams] });
const thighs = food('thigh', 'Chicken, broilers or fryers, thigh, meat only, cooked, roasted', 179, [measure('thigh', 104)], [{ description: 'thigh', grams: 104 }]);
const breast = food('breast', 'Chicken, broilers or fryers, breast, meat only, cooked, roasted', 165, [measure('breast', 172)], [{ description: 'breast', grams: 172 }]);
const collards = food('collards', 'Collards, cooked, boiled, drained, without salt', 33, [measure('cup', 190, 'Volume', 'cups')], [{ description: 'cup', grams: 190 }]);
const egg = food('egg', 'Egg, whole, raw, fresh', 143, [measure('large', 50, 'Count', 'large')], [{ description: 'large', grams: 50 }]);
const toast = food('toast', 'Bread, white, toasted', 293, [measure('slice', 25)], [{ description: 'slice', grams: 25 }]);
const group = (text, f, g, portion, query = text.replace(/^(and|an|a) /g, '')) => ({ text, amount: 1, unit: null, foodQuery: query,
  matches: [{ food: f, score: 60, confidence: 0.9, nutrition: null, quantity: { grams: g, method: 'DefaultPortion', explanation: `1 × ${portion} (${g} g each)`, status: 'Given' } }] });
const answer = (intent, foodMatches, extra = {}) => ({ intent, reply: 'Review these foods.', usedLanguageModel: false, meal: null, date: today(),
  foodMatches, savedRecipes: [], recipeIdeas: [], cookable: [], ...extra });
// Collards are added last, so "that" alone would mean the collards.
const dinner = answer('LogFood', [group('chicken thighs', thighs, 104, 'thigh'), group('and collard greens', collards, 190, 'cup')]);

async function open(handlers) {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const calls = await mockApi(p, { 'POST /api/diary/foods': (c) => [200, JSON.parse(c.body).items.map((_, i) => ({ id: `e${i}` }))], ...handlers });
  await p.goto(`${server.url}/assistant`);
  const box = p.getByRole('textbox', { name: 'Describe what you ate or ask a question' });
  const say = async (text) => { await box.fill(text); await p.getByRole('button', { name: 'Send' }).click(); };
  const asked = () => calls.filter((c) => c.method === 'POST' && c.path === '/api/assistant').map((c) => JSON.parse(c.body).text);
  return { ctx, p, errors, say, asked };
}

/** Each row's amount line, e.g. ["1 thigh · 104 g", "1 cup · 190 g"]. */
const amounts = (p) => p.getByText(/^[\d./]+ [a-z ]+ · \d+ g$/).allInnerTexts();

for (const [phrase, g] of [['change the chicken thighs to 4 oz', 113], ['make that 3 oz of chicken thighs', 85]]) {
  test(`"${phrase}" changes the chicken, not the collards added last, and Undo puts it back`, async () => {
    const { ctx, p, errors, say, asked } = await open({ 'POST /api/assistant': () => dinner });
    await say('chicken thighs and collard greens');
    await p.getByRole('button', { name: 'Log 2 foods' }).waitFor({ timeout: 15000 });
    assert.deepEqual(await amounts(p), ['1 thigh · 104 g', '1 cup · 190 g']);

    await say(phrase);
    await p.getByText(new RegExp(`^Changed chicken.* to ${phrase.match(/\d+/)[0]} oz\\.`, 'i')).waitFor();
    assert.deepEqual(await amounts(p), [`${phrase.match(/\d+/)[0]} oz · ${g} g`, '1 cup · 190 g'], 'the chicken changes; the collards don’t');
    const n = Number(phrase.match(/\d+/)[0]);
    await p.getByText(String(Math.round(n * 28.35 * 1.79)), { exact: true }).waitFor();   // calories from its own per-gram data (179 kcal/100 g)
    assert.deepEqual(asked(), ['chicken thighs and collard greens'], 'worked out on the phone');

    await say('undo');
    await p.getByText(/^Undid changing chicken/i).waitFor();
    assert.deepEqual(await amounts(p), ['1 thigh · 104 g', '1 cup · 190 g']);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

test('a name that fits two foods asks which, and changes nothing until you say', async () => {
  const both = answer('LogFood', [group('chicken thighs', thighs, 104, 'thigh'), group('and a chicken breast', breast, 172, 'breast', 'chicken breast')]);
  const { ctx, p, errors, say } = await open({ 'POST /api/assistant': () => both });
  await say('chicken thighs and a chicken breast');
  await p.getByRole('button', { name: 'Log 2 foods' }).waitFor({ timeout: 15000 });
  const before = await amounts(p);
  await say('change the chicken to 4 oz');
  await p.getByText('Which chicken do you mean: chicken thighs or chicken breast? Say its full name, or tap it on the card.').waitFor();
  assert.deepEqual(await amounts(p), before, 'nothing guessed');
  await say('change the chicken breast to 4 oz');
  await p.getByText(/^Changed chicken.*breast.* to 4 oz\./i).waitFor();
  assert.deepEqual(await amounts(p), [before[0], '4 oz · 113 g']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the blocked button says "Set amount" in full on a phone', async () => {
  const noAmount = answer('LogFood', [{ ...group('some chicken thighs', thighs, 104, 'thigh'),
    matches: [{ food: thighs, score: 60, confidence: 0.9, nutrition: null, quantity: { grams: null, method: 'Unknown', explanation: 'No amount given', status: 'Unknown' } }] }]);
  const { ctx, p, errors, say } = await open({ 'POST /api/assistant': () => noAmount });
  await say('some chicken thighs');
  const button = p.getByRole('button', { name: 'Set amount' });
  await button.waitFor({ timeout: 15000 });
  const cut = await button.evaluate((el) => [...el.querySelectorAll('*')].concat(el).some((n) => n.scrollWidth > n.clientWidth + 1));
  assert.equal(cut, false, 'no part of the label is cut off');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a follow-up moves the card under the new reply without remounting it, and the screen follows with one smooth scroll', async () => {
  const replies = [answer('LogFood', [group('an egg', egg, 50, 'large')]), answer('FindFood', [group('and toast', toast, 25, 'slice')])];
  const { ctx, p, errors, say } = await open({ 'POST /api/assistant': () => replies.shift() });
  await p.setViewportSize({ width: 390, height: 560 });   // short enough that the new reply is below the fold
  await say('an egg');
  const log = p.getByRole('button', { name: /^Log \d+ foods?$/ });
  await log.waitFor({ timeout: 15000 });
  await p.waitForTimeout(1000);   // the first scroll settles before recording
  const found = await log.evaluate((el) => {
    el.dataset.mark = 'same';
    // The conversation's scroller: the nearest ancestor that scrolls vertically. Record every scroll position from here on.
    let s = el.parentElement;
    while (s && !/(auto|scroll)/.test(getComputedStyle(s).overflowY)) s = s.parentElement;
    if (!s) return false;
    window.__scroll = s;
    window.__start = s.scrollTop;
    window.__tops = [];
    s.addEventListener('scroll', () => window.__tops.push(s.scrollTop));
    return true;
  });
  assert.ok(found, 'the conversation has a scroll container');
  await say('and toast');
  await p.getByRole('button', { name: 'Log 2 foods' }).waitFor({ timeout: 15000 });
  await p.waitForTimeout(1200);   // let the scroll finish
  assert.equal(await p.locator('[data-mark="same"]').count(), 1, 'the same card element, moved rather than remounted');
  const { start, tops, end, max } = await p.evaluate(() => {
    const s = window.__scroll;
    return { start: window.__start, tops: window.__tops, end: s.scrollTop, max: s.scrollHeight - s.clientHeight };
  });
  const trail = `start ${start}, then ${tops.join(', ')}; end ${end} of ${max}`;
  assert.ok(max - start > 100, `the new reply needed scrolling to (${trail})`);
  assert.ok(Math.abs(max - end) <= 2, `ends at the newest message (${trail})`);
  const steps = new Set(tops.map(Math.round));
  assert.ok(steps.size >= 3, `scrolled smoothly in several steps, not one jump (${trail})`);
  assert.ok(tops[0] > start - 1 && tops[0] < end, `the first step starts from where it was (${trail})`);
  for (let i = 1; i < tops.length; i++) assert.ok(tops[i] >= tops[i - 1] - 1, `never jumps back up (${trail})`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('"make that 3 oz chicken thighs" (no "of") changes the chicken, not the collards added last', async () => {
  const { ctx, p, errors, say, asked } = await open({ 'POST /api/assistant': () => dinner });
  await say('chicken thighs and collard greens');
  await p.getByRole('button', { name: 'Log 2 foods' }).waitFor({ timeout: 15000 });
  await say('make that 3 oz chicken thighs');
  await p.getByText(/^Changed chicken.* to 3 oz\./i).waitFor();
  assert.deepEqual(await amounts(p), ['3 oz · 85 g', '1 cup · 190 g']);
  assert.deepEqual(asked(), ['chicken thighs and collard greens'], 'worked out on the phone');
  await say('undo');
  await p.getByText(/^Undid changing chicken/i).waitFor();
  assert.deepEqual(await amounts(p), ['1 thigh · 104 g', '1 cup · 190 g']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

for (const phrase of ['change the chicken thighs to 4 oz of collards', 'make the collards 4 oz chicken thighs']) {
  test(`two different foods for one amount ("${phrase}") asks which, and changes nothing`, async () => {
    const { ctx, p, errors, say, asked } = await open({ 'POST /api/assistant': () => dinner });
    await say('chicken thighs and collard greens');
    await p.getByRole('button', { name: 'Log 2 foods' }).waitFor({ timeout: 15000 });
    await say(phrase);
    await p.getByText(/^You named the (chicken thighs|collards) and the (collards|chicken thighs)\. Which one should be 4 oz\?/).waitFor();
    assert.deepEqual(await amounts(p), ['1 thigh · 104 g', '1 cup · 190 g'], 'nothing guessed');
    assert.deepEqual(asked(), ['chicken thighs and collard greens'], 'not sent to Ask as a new food');
    await say('make the collards 2 cups');
    await p.getByText(/^Changed collards.* to 2 cups\./i).waitFor();
    assert.deepEqual(await amounts(p), ['1 thigh · 104 g', '2 cups · 380 g']);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}
