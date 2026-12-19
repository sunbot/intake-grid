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
  await p.getByText('This will clear the conversation and discard 1 unlogged food and your unsent words. Logged meals won’t change.').waitFor();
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

// ---------------------------------------------------------------------------------------------------------------
// Review 121 (docs/reviews/121-ask-history.md): voice mode and Ask together, with a fake recognizer the test drives.

async function fakeSpeech(page) {
  await page.addInitScript(() => {
    const speech = { starts: 0, stops: 0, rec: null };
    class FakeRecognition extends EventTarget {
      start() { speech.rec = this; speech.starts++; this.running = true; setTimeout(() => this.dispatchEvent(new Event('start')), 0); }
      stop() { if (!this.running) return; this.running = false; speech.stops++; setTimeout(() => this.dispatchEvent(new Event('end')), 0); }
      abort() { this.stop(); }
    }
    speech.say = (text, isFinal = true) => {
      const ev = new Event('result');
      ev.results = [Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal })];
      ev.resultIndex = 0;
      speech.rec.dispatchEvent(ev);
    };
    window.__speech = speech;
    window.webkitSpeechRecognition = FakeRecognition;
  });
}
const speak = (p, text) => p.evaluate((t) => window.__speech.say(t, true), text);
const mic = (p) => p.evaluate(() => ({ starts: window.__speech.starts, stops: window.__speech.stops }));
const asked = (calls) => calls.filter((c) => c.method === 'POST' && c.path === '/api/assistant').map((c) => JSON.parse(c.body).text);
/** A reply the test releases (or fails with a server error) when it chooses. */
function later() {
  let release;
  const promise = new Promise((ok) => { release = ok; });
  return { promise, release: (v) => release(v), fail: () => release([500, { title: 'Something went wrong.' }]) };
}

async function openVoice(handlers, pause = '2 s') {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await fakeSpeech(p);
  const calls = await mockApi(p, { 'POST /api/diary/foods': (c) => [200, JSON.parse(c.body).items.map((_, i) => ({ id: `e${i}` }))], ...handlers });
  await p.goto(`${server.url}/assistant`);
  await p.getByRole('button', { name: 'Conversation: keep listening while I talk' }).click();
  await p.getByText('Listening, take your time').waitFor({ timeout: 15000 });
  await p.getByRole('button', { name: 'Voice options' }).click();
  await p.getByRole('button', { name: pause, exact: true }).click();
  await p.getByRole('button', { name: 'Done', exact: true }).click();
  await p.getByText('Send after a pause of').waitFor({ state: 'hidden' });
  const startOver = async () => { await p.getByRole('button', { name: 'Conversation options' }).click(); await p.getByText('Start over', { exact: true }).click(); };
  return { ctx, p, calls, errors, startOver };
}

test('121-A: Start over drops words queued behind a slow answer; the old answer sends nothing and the microphone stays off', async () => {
  const fish = later();
  const replies = [fish.promise];
  const { ctx, p, calls, errors, startOver } = await openVoice({ 'POST /api/assistant': () => replies.shift() ?? eggs });
  await speak(p, 'add fish');
  await p.waitForTimeout(2600);
  assert.deepEqual(asked(calls), ['add fish']);
  await speak(p, 'and an apple');
  await p.waitForTimeout(2600);                        // queued behind the slow answer

  await startOver();
  await p.getByText(/the request still being answered/).waitFor();
  await p.getByRole('button', { name: 'Start over' }).last().click();
  await p.getByText('What did you eat?').waitFor();
  const after = await mic(p);
  assert.ok(after.stops >= 1, 'clearing stopped the microphone');
  await p.getByRole('button', { name: 'Resume listening' }).waitFor();

  fish.release(answer('LogFood', [group('fish', egg, 50, 'large')]));
  await p.waitForTimeout(1500);
  assert.deepEqual(asked(calls), ['add fish'], 'the queued apple never goes into the new conversation');
  assert.equal(await p.getByRole('button', { name: /^Log \d+ foods?$/ }).count(), 0, 'the old answer adds nothing');
  assert.equal((await mic(p)).starts, after.starts, 'and nothing turns the microphone back on');

  // Undo brings the unsent words back once, to edit, still paused and unsent.
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.getByRole('button', { name: 'Your words: add fish and an apple' }).waitFor();
  await p.waitForTimeout(2600);
  assert.deepEqual(asked(calls), ['add fish'], 'restored words aren’t resent');
  assert.equal((await mic(p)).starts, after.starts);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('121-B: a spoken "scratch that" cancels the pending request at once; the apple and its undo stay', async () => {
  const recipe = later();
  const replies = [answer('LogFood', [group('an apple', apple, 182, 'medium')]), recipe.promise];
  const { ctx, p, calls, errors } = await openVoice({ 'POST /api/assistant': () => replies.shift() });
  await speak(p, 'an apple');
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor({ timeout: 15000 });
  await speak(p, 'any lentil recipes');
  await p.waitForTimeout(2600);
  assert.deepEqual(asked(calls), ['an apple', 'any lentil recipes']);
  await speak(p, 'scratch that');
  await p.getByText('Canceled that request.').waitFor({ timeout: 4000 });   // while the recipe answer is still pending
  recipe.release(question);
  await p.waitForTimeout(1500);
  assert.equal(await p.getByText('No saved recipes match. Try another word.').count(), 0, 'the late answer is ignored');
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor();
  await p.getByRole('button', { name: 'Undo adding apple' }).waitFor();
  assert.deepEqual(asked(calls), ['an apple', 'any lentil recipes'], '"scratch that" is handled on the phone');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('121-B: a cancelled request that then fails shows no error and doesn’t put its words back', async () => {
  const recipe = later();
  const replies = [recipe.promise];
  const { ctx, p, errors } = await openVoice({ 'POST /api/assistant': () => replies.shift() });
  await speak(p, 'any lentil recipes');
  await p.waitForTimeout(2600);
  await speak(p, 'scratch that');
  await p.getByText('Canceled that request.').waitFor({ timeout: 4000 });
  recipe.fail();
  await p.waitForTimeout(1500);
  assert.equal(await p.getByText(/Couldn’t send|Try again/).count(), 0);
  assert.equal(await p.getByRole('button', { name: /^Your words: / }).count(), 0, 'the cancelled words don’t come back');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('121-D: unsent dictation counts for Start over, with and without a meal, and comes back once on Undo', async () => {
  const { ctx, p, calls, errors, startOver } = await openVoice({ 'POST /api/assistant': () => eggs }, 'Only when I say');
  await speak(p, 'half a banana');
  await p.getByRole('button', { name: 'Pause listening' }).click();
  await p.getByRole('button', { name: 'Resume listening' }).waitFor();
  const before = await mic(p);

  // No meal yet: the dictation alone asks first.
  await startOver();
  await p.getByText('This will clear the conversation and discard your unsent words. Logged meals won’t change.').waitFor();
  await p.getByRole('button', { name: 'Cancel', exact: true }).click();
  await p.getByRole('button', { name: 'Your words: half a banana' }).waitFor();
  await startOver();
  await p.getByRole('button', { name: 'Start over' }).last().click();
  await p.getByText('Conversation cleared.').waitFor();
  assert.equal(await p.getByRole('button', { name: /^Your words: / }).count(), 0, 'cleared');
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.getByRole('button', { name: 'Your words: half a banana' }).waitFor();
  assert.equal(await p.getByText('half a banana half a banana').count(), 0, 'once, not twice');
  assert.equal((await mic(p)).starts, before.starts, 'restore doesn’t turn the microphone on');
  assert.deepEqual(asked(calls), [], 'nor send the words');

  // With a meal: the warning names both.
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor({ timeout: 15000 });
  await p.getByRole('button', { name: 'Resume listening' }).click();
  await speak(p, 'and a coffee');
  await p.getByRole('button', { name: 'Pause listening' }).click();
  await startOver();
  await p.getByText('This will clear the conversation and discard 1 unlogged food and your unsent words. Logged meals won’t change.').waitFor();
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('121-C: typing after Start over retires the restore, so neither Undo nor the menu replaces the new words', async () => {
  const { ctx, p, errors, box, say } = await open({ 'POST /api/assistant': () => eggs });
  await say('an egg');
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor({ timeout: 15000 });
  await p.getByRole('button', { name: 'Conversation options' }).click();
  await p.getByText('Start over', { exact: true }).click();
  await p.getByRole('button', { name: 'Start over' }).last().click();
  await p.getByText('Conversation and draft cleared.').waitFor();
  await box.fill('two eggs');
  await p.getByRole('button', { name: 'Undo' }).click();   // the snackbar made before typing
  await p.getByText('You’ve started something new, so the cleared conversation can’t be restored.').waitFor();
  assert.equal(await box.inputValue(), 'two eggs');
  assert.equal(await p.getByRole('button', { name: /^Log \d+ foods?$/ }).count(), 0, 'the old meal stays cleared');
  await p.getByRole('button', { name: 'Conversation options' }).click();
  await p.getByText('Start over', { exact: true }).waitFor();
  assert.equal(await p.getByText('Restore cleared conversation').count(), 0, 'no restore in the menu either');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('#123 review: Undo after switching between voice and typing puts the words where you are now', async () => {
  const { ctx, p, calls, errors, startOver } = await openVoice({ 'POST /api/assistant': () => eggs }, 'Only when I say');
  const box = p.getByRole('textbox', { name: 'Describe what you ate or ask a question' });
  const endVoice = async () => {
    await p.getByRole('button', { name: 'Voice options' }).click();   // a real tap: the snackbar no longer covers it
    await p.getByText('End voice conversation').click();
    await box.waitFor();
  };

  // Cleared while talking, restored after going back to typing: the words land in the text box.
  await speak(p, 'half a banana');
  await p.getByRole('button', { name: 'Pause listening' }).click();
  await startOver();
  await p.getByRole('button', { name: 'Start over' }).last().click();
  await p.getByText('Conversation cleared.').waitFor();
  await endVoice();
  await p.getByRole('button', { name: 'Undo' }).click();   // the snackbar made while voice mode was on
  await p.getByText('Conversation restored.').waitFor();
  assert.equal(await box.inputValue(), 'half a banana');

  // Cleared while typing, restored after starting voice mode: the words land in the voice bar, to edit.
  await startOver();
  await p.getByRole('button', { name: 'Start over' }).last().click();
  await p.getByText('Conversation cleared.').waitFor();
  assert.equal(await box.inputValue(), '');
  await p.getByRole('button', { name: 'Conversation: keep listening while I talk' }).click();
  await p.getByText('Listening, take your time').waitFor({ timeout: 15000 });
  await p.getByRole('button', { name: 'Undo' }).click();   // the snackbar made while typing
  await p.getByRole('button', { name: 'Your words: half a banana' }).waitFor();
  assert.deepEqual(asked(calls), [], 'restoring sends nothing');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('#123 review: "undo" twice and "redo" twice by voice are two steps each; a repeated food request is sent once', async () => {
  const replies = [eggs, toasts, answer('LogFood', [group('an apple', apple, 182, 'medium')])];
  const { ctx, p, calls, errors } = await openVoice({ 'POST /api/assistant': () => replies.shift() });
  await speak(p, 'an egg');
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor({ timeout: 15000 });
  await speak(p, 'and toast');
  await p.getByRole('button', { name: 'Log 2 foods' }).waitFor({ timeout: 15000 });

  const started = Date.now();
  await speak(p, 'undo');
  await p.getByText(/^Undid adding toast\./).waitFor({ timeout: 4000 });
  await speak(p, 'undo');
  await p.getByText(/^Undid adding egg\./).waitFor({ timeout: 4000 });
  await speak(p, 'redo');
  await p.getByText(/^Redid adding egg\./).waitFor({ timeout: 4000 });
  await speak(p, 'redo');
  await p.getByText(/^Redid adding toast\./).waitFor({ timeout: 4000 });
  await p.getByRole('button', { name: 'Log 2 foods' }).waitFor();
  assert.ok(Date.now() - started < 20_000, 'each pair was said within the 10-second repeat window');

  // An accidental repeat of a food request is still dropped.
  await speak(p, 'an apple');
  await p.getByRole('button', { name: 'Log 3 foods' }).waitFor({ timeout: 15000 });
  await speak(p, 'an apple');
  await p.waitForTimeout(3000);
  assert.deepEqual(asked(calls), ['an egg', 'and toast', 'an apple'], 'undo/redo stay on the phone; the apple is asked once');
  await p.getByRole('button', { name: 'Log 3 foods' }).waitFor();
  assert.deepEqual(errors, []);
  await ctx.close();
});

const overlaps = (a, b) => a.y < b.y + b.height && b.y < a.y + a.height;

test('#123 review: the snackbar sits above the voice bar and the composer, so their buttons take real taps while it shows', async () => {
  const { ctx, p, errors, startOver } = await openVoice({ 'POST /api/assistant': () => eggs }, 'Only when I say');
  const snack = p.getByText('Conversation cleared.');
  await speak(p, 'half a banana');
  await startOver();
  await p.getByRole('button', { name: 'Start over' }).last().click();
  await snack.waitFor();

  // Voice mode: Resume, Pause and ⋯ are all reachable with ordinary clicks.
  const voiceBar = await p.getByRole('button', { name: 'Voice options' }).boundingBox();
  assert.ok(!overlaps(await snack.boundingBox(), voiceBar), 'the snackbar doesn’t cover the voice bar');
  await p.getByRole('button', { name: 'Resume listening' }).click();
  await p.getByRole('button', { name: 'Pause listening' }).click();
  await p.getByRole('button', { name: 'Voice options' }).click();
  await p.getByText('End voice conversation').click();
  assert.equal(await snack.isVisible(), true, 'all while the snackbar still shows');

  // Typing: the composer's buttons too.
  const box = p.getByRole('textbox', { name: 'Describe what you ate or ask a question' });
  await box.waitFor();
  const conversationButton = p.getByRole('button', { name: 'Conversation: keep listening while I talk' });
  assert.ok(!overlaps(await snack.boundingBox(), await conversationButton.boundingBox()), 'nor the composer');
  await box.click();
  await box.fill('an egg');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByRole('button', { name: 'Log 1 food' }).waitFor({ timeout: 15000 });

  // Other tabs have no composer: the snackbar goes back to just above the tab bar.
  await p.getByRole('button', { name: 'Conversation options' }).click();
  await p.getByText('Start over', { exact: true }).click();
  await p.getByRole('button', { name: 'Start over' }).last().click();
  const cleared = p.getByText('Conversation and draft cleared.');
  await cleared.waitFor();
  const onAsk = (await cleared.boundingBox()).y;
  await p.getByRole('tab', { name: /Today/ }).click();
  await p.waitForTimeout(400);
  assert.ok((await cleared.boundingBox()).y > onAsk + 40, 'lower on Today, where nothing is docked above the tab bar');
  assert.deepEqual(errors, []);
  await ctx.close();
});
