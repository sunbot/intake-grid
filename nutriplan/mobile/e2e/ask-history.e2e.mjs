// Ask: one undo history for voice, typing and touch; Start over with restore; a cancelled request stays cancelled; a logged
// meal folds into a receipt that nothing in Ask can change (the owner's Ask UX brief, phase 1).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { browser, mockApi, N, phone, serve, today } from './helpers.mjs';

let server, b;
before(async () => { server = await serve(); b = await browser(); });
after(async () => { await b?.close(); await server?.close(); });

const measure = (unit, base, kind = 'Count', plural = `${unit}s`) => ({ unit, label: unit, plural, base, kind, source: unit, countable: kind === 'Count' });
const grams = { unit: 'g', label: 'g', plural: 'g', base: 1, kind: 'Mass', source: null, countable: false };
const food = (id, name, kcal, measures, portions) => ({ id, name, source: 'UsdaSrLegacy', quality: 'Standard', per100g: N(kcal, 10, 20, 5), portions, baseUnit: 'g', measures: [...measures, grams] });
const egg = food('egg', 'Egg, whole, raw, fresh', 143, [measure('large', 50, 'Count', 'large')], [{ description: 'large', grams: 50 }]);
const toast = food('toast', 'Bread, white, toasted', 293, [measure('slice', 25)], [{ description: 'slice', grams: 25 }]);
const apple = food('apple', 'Apples, raw, with skin', 52, [measure('medium', 182)], [{ description: 'medium', grams: 182 }]);
const group = (text, f, g, portion) => ({ text, amount: 1, unit: null, foodQuery: text.replace(/^(and|an|a) /g, ''),
  matches: [{ food: f, score: 60, confidence: 0.9, nutrition: null, quantity: { grams: g, method: 'DefaultPortion', explanation: `1 × ${portion} (${g} g each)`, status: 'Given' } }] });
const answer = (intent, foodMatches, extra = {}) => ({ intent, reply: 'Review these foods.', usedLanguageModel: false, meal: null, date: today(),
  foodMatches, savedRecipes: [], recipeIdeas: [], cookable: [], ...extra });
const eggs = answer('LogFood', [group('an egg', egg, 50, 'large')]);
const toasts = answer('FindFood', [group('and toast', toast, 25, 'slice')]);
const question = answer('FindRecipe', [], { reply: 'No saved recipes match. Try another word.' });

async function open(handlers) {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const calls = await mockApi(p, { 'POST /api/diary/foods': (c) => [200, JSON.parse(c.body).items.map((_, i) => ({ id: `e${i}` }))], ...handlers });
  await p.goto(`${server.url}/assistant`);
  const box = p.getByRole('textbox', { name: 'Describe what you ate or ask a question' });
  const say = async (text) => { await box.fill(text); await p.getByRole('button', { name: 'Send' }).click(); };
  const y = async (locator) => (await locator.boundingBox()).y;
  return { ctx, p, calls, errors, box, say, y };
}

test('undo and redo follow one history across typing and taps; the card sits under the latest change; an answer in between stays', async () => {
  const replies = [eggs, toasts, question];
  const { ctx, p, calls, errors, say, y } = await open({ 'POST /api/assistant': () => replies.shift() });
  await say('an egg');
  await p.getByText("Added an egg. That's 72 calories so far.").waitFor({ timeout: 15000 });
  await say('and toast');
  await p.getByText("Added toast. That's 145 calories so far.").waitFor({ timeout: 15000 });
  const log = p.getByRole('button', { name: /^Log \d+ foods?$/ });
  assert.equal(await log.count(), 1, 'one card');
  assert.ok(await y(log) > await y(p.getByText("Added toast. That's 145 calories so far.")), 'the card moved under the reply that changed it');

  // A recipe question in between: the card stays where it is, the answer stays below it.
  await say('any recipes with lentils?');
  await p.getByText('No saved recipes match. Try another word.').waitFor({ timeout: 15000 });
  assert.ok(await y(log) < await y(p.getByText('No saved recipes match. Try another word.')), 'an unrelated answer doesn’t move the card');

  // Touch: exclude toast, then the card's Undo puts it back.
  const toastBox = p.getByRole('checkbox', { name: /^Include .*toast/i });
  await toastBox.click();
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor();
  await p.getByRole('button', { name: /^Undo excluding .*toast/i }).click();
  await p.getByRole('button', { name: 'Log 2 foods' }).waitFor();
  assert.equal(await toastBox.isChecked(), true);

  // Typing: "scratch that" undoes the last step (adding toast), "undo that" the one before (adding the egg).
  await say('scratch that');
  await p.getByText("Undid adding toast. That's 72 calories so far.").waitFor();
  await say('undo that');
  await p.getByText("Undid adding egg. That's 0 calories so far.").waitFor();
  await p.getByText('No foods left. Add one, or tell me what you had.').waitFor();
  await say('undo');
  await p.getByText('No meal changes to undo.').waitFor();
  await say('undo lunch');
  await p.getByText('Do you mean the last change to the meal? Say “undo”, or tap Undo on the meal card.').waitFor();

  // Redo from the header menu; a new change after that clears redo.
  await p.getByRole('button', { name: 'Conversation options' }).click();
  await p.getByText('Redo adding egg').waitFor();
  await p.getByText('Redo last change', { exact: true }).click();
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor();
  await say('redo');
  await p.getByText("Redid adding toast. That's 145 calories so far.").waitFor();
  await p.getByRole('button', { name: 'Log 2 foods' }).waitFor();
  await say('redo');   // the exclusion that the card's Undo took back
  await p.getByText(/^Redid excluding .*toast.*\. That's 72 calories so far\.$/i).waitFor();
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor();
  await say('redo');
  await p.getByText('Nothing to redo.').waitFor();

  assert.equal(calls.filter((c) => c.path === '/api/assistant').length, 3, 'undo and redo are worked out on the phone');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Start over: keeps the meal when you say so, clears with Undo otherwise, and brings back unticked rows and typed words', async () => {
  const { ctx, p, errors, box, say } = await open({ 'POST /api/assistant': () => eggs });
  await say('an egg');
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor({ timeout: 15000 });
  await p.getByRole('checkbox', { name: /^Include egg/i }).click();
  await box.fill('half a banana');

  const startOver = async () => { await p.getByRole('button', { name: 'Conversation options' }).click(); await p.getByText('Start over', { exact: true }).click(); };
  await startOver();
  await p.getByText('This will clear the conversation and discard 1 unlogged food and what you’ve typed. Logged meals won’t change.').waitFor();
  await p.getByRole('button', { name: 'Keep meal' }).click();
  await p.getByText("Added an egg. That's 72 calories so far.").waitFor();
  assert.equal(await box.inputValue(), 'half a banana');

  await startOver();
  await p.getByRole('button', { name: 'Start over' }).last().click();
  await p.getByText('What did you eat?').waitFor();
  assert.equal(await box.inputValue(), '');
  await p.getByText('Conversation and draft cleared.').waitFor();
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.getByText("Added an egg. That's 72 calories so far.").waitFor();
  assert.equal(await p.getByRole('checkbox', { name: /^Include egg/i }).isChecked(), false, 'the unticked row stays unticked');
  assert.equal(await box.inputValue(), 'half a banana');

  // Cleared again, then restored from the header menu after the snackbar has gone.
  await startOver();
  await p.getByRole('button', { name: 'Start over' }).last().click();
  await p.getByText('What did you eat?').waitFor();
  await p.getByRole('button', { name: 'Conversation options' }).click();
  await p.getByText('Restore cleared conversation').click();
  await p.getByText('Meal and conversation restored.').waitFor();
  await p.getByText("Added an egg. That's 72 calories so far.").waitFor();
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('"scratch that" cancels a request still being answered; its late answer changes nothing', async () => {
  let release;
  const late = new Promise((r) => { release = r; });
  const replies = [answer('LogFood', [group('toast', toast, 25, 'slice')]), late.then(() => answer('FindFood', [group('and an egg', egg, 50, 'large')]))];
  const { ctx, p, errors, box, say } = await open({ 'POST /api/assistant': () => replies.shift() });
  await say('toast');
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor({ timeout: 15000 });
  await say('and an egg');
  await box.fill('scratch that');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText('Canceled that request.').waitFor();
  release();
  await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor();
  assert.equal(await p.getByText(/Added egg/).count(), 0, 'the cancelled answer never lands');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('logging folds the meal into a receipt; a later correction points to Today and a follow-up starts a new draft', async () => {
  const yesterday = new Date(Date.now() - 86400000);
  const day = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  const replies = [question, answer('LogFood', [group('an egg', egg, 50, 'large'), group('toast', toast, 25, 'slice')], { meal: 'Lunch', date: day }),
    answer('FindFood', [group('an apple', apple, 182, 'medium')], { meal: 'Lunch', date: day })];
  const { ctx, p, calls, errors, say } = await open({ 'POST /api/assistant': () => replies.shift() });
  await say('any recipes with lentils?');
  await p.getByText('No saved recipes match. Try another word.').waitFor({ timeout: 15000 });
  await say('egg and toast for lunch yesterday');
  await p.getByRole('button', { name: 'Log 2 foods' }).click({ timeout: 15000 });

  const receipt = p.getByRole('button', { name: /^Lunch logged, \d+ calories, 2 foods, Yesterday\. View in Today$/ });
  await receipt.waitFor();
  await p.getByText(/^Logged to Lunch · \d+ kcal$/).waitFor();
  await p.getByText('2 foods · Yesterday').waitFor();
  assert.equal(await p.getByText('egg and toast for lunch yesterday').count(), 0, 'the turns that built the meal fold into it');
  await p.getByText('No saved recipes match. Try another word.').waitFor();   // unrelated answers stay
  assert.equal(await p.getByRole('button', { name: /^Undo / }).count(), 0, 'no undo on a logged meal');

  await say('make the egg two large');
  await p.getByText('That meal is already logged. You can change it in Today.').waitFor();
  await p.getByRole('button', { name: 'View in Today', exact: true }).waitFor();

  await say('and an apple for lunch');
  await p.getByText('Started a new lunch entry with an apple. Your previous lunch is already logged.').waitFor({ timeout: 15000 });
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor();
  await say('undo');
  await p.getByText(/^Undid adding apple\./).waitFor();
  await say('undo');
  await p.getByText('No meal changes to undo.').waitFor();
  await receipt.waitFor();
  assert.equal(calls.filter((c) => c.method === 'POST' && c.path === '/api/diary/foods').length, 1, 'logged once');
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, 0, 'nothing in Ask changes logged food');

  await receipt.click();
  await p.waitForURL((u) => u.pathname === '/' && u.searchParams.get('date') === day);
  assert.deepEqual(errors, []);
  await ctx.close();
});
