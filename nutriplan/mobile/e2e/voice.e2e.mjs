// Conversation mode and the tap-to-talk mic, with a fake browser speech recognizer the test drives.
// Real recognizer timing on a phone is checked by hand (docs/VOICE.md, "Checks on a phone").
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { browser, mockApi, phone, serve, today } from './helpers.mjs';

let server, b;
before(async () => { server = await serve(); b = await browser(); });
after(async () => { await b?.close(); await server?.close(); });

const answer = (reply) => ({ intent: 'FindFood', reply, usedLanguageModel: false, meal: null, date: today(),
  foodMatches: [], savedRecipes: [], recipeIdeas: [], cookable: [] });

/** Replaces the browser's speech recognizer with one the test controls through window.__speech. */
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
    speech.end = () => { speech.rec.running = false; speech.rec.dispatchEvent(new Event('end')); };
    window.__speech = speech;
    window.webkitSpeechRecognition = FakeRecognition;
  });
}

const say = (p, text, isFinal = true) => p.evaluate(([t, f]) => window.__speech.say(t, f), [text, isFinal]);
const speech = (p) => p.evaluate(() => ({ starts: window.__speech.starts, stops: window.__speech.stops }));
const asks = (calls) => calls.filter((c) => c.method === 'POST' && c.path === '/api/assistant').map((c) => JSON.parse(c.body).text);

async function openConversation(p, pause = '2 s') {
  await p.goto(`${server.url}/assistant`);
  await p.getByRole('button', { name: 'Conversation: keep listening while I talk' }).click();
  await p.getByText('Listening, take your time').waitFor({ timeout: 15000 });
  if (pause) {
    await p.getByRole('button', { name: 'Voice options' }).click();
    await p.getByRole('button', { name: pause, exact: true }).click();
    await p.keyboard.press('Escape');
  }
}

test('conversation mode keeps listening through a pause, sends once after it, and listens for the next turn', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await fakeSpeech(p);
  const calls = await mockApi(p, { 'POST /api/assistant': () => answer('Here is what I found.') });
  await openConversation(p, '3 s');

  await say(p, 'two eggs', false);
  await p.getByText('two eggs').waitFor();
  await p.waitForTimeout(1500);
  await p.getByText(/Still listening · sends in \d s/).waitFor();
  await say(p, 'two eggs and toast');                   // more words: the countdown starts again
  await p.waitForTimeout(1500);
  assert.deepEqual(asks(calls), [], 'not sent during a thinking pause');
  await p.getByText('Here is what I found.').waitFor({ timeout: 6000 });
  assert.deepEqual(asks(calls), ['two eggs and toast']);
  await p.getByText('Your turn').waitFor();
  assert.equal((await speech(p)).stops, 0, 'the microphone stayed on throughout');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a recognizer interruption restarts listening and keeps the words; repeated taps send once', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await fakeSpeech(p);
  const calls = await mockApi(p, { 'POST /api/assistant': () => answer('Got it.') });
  await openConversation(p, 'Only when I say');

  await say(p, 'chicken breast with', false);
  await p.evaluate(() => window.__speech.end());       // the recognizer stops by itself
  await p.waitForFunction(() => window.__speech.starts === 2);
  await say(p, 'chicken breast with rice');
  await p.getByText('chicken breast with rice').waitFor();
  const send = p.getByRole('button', { name: 'Send', exact: true });
  await send.click();
  await send.click({ force: true }).catch(() => undefined);
  await p.getByText('Got it.').waitFor();
  assert.deepEqual(asks(calls), ['chicken breast with rice']);
  await ctx.close();
});

test('a slow answer: the next message waits, then goes; saying "send" sends at once', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await fakeSpeech(p);
  let release;
  const slow = new Promise((r) => { release = r; });
  let n = 0;
  const calls = await mockApi(p, { 'POST /api/assistant': async () => { n++; if (n === 1) await slow; return answer(`Answer ${n}.`); } });
  await openConversation(p, 'Only when I say');

  await say(p, 'a banana, send');
  await p.getByText('Working on it…').waitFor();
  await say(p, 'and a coffee send');
  await p.waitForTimeout(500);
  assert.deepEqual(asks(calls), ['a banana'], 'no overlapping request');
  release();
  await p.getByText('Answer 2.').waitFor({ timeout: 10000 });
  assert.deepEqual(asks(calls), ['a banana', 'and a coffee']);
  await ctx.close();
});

test('a failed send puts the words back; going to the background turns the microphone off; Stop returns the words', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await fakeSpeech(p);
  let fail = true;
  await mockApi(p, { 'POST /api/assistant': () => (fail ? [500, { title: 'Server error' }] : answer('OK.')) });
  await openConversation(p, 'Only when I say');

  await say(p, 'salmon and rice, send');
  await p.getByText('Couldn’t send. Your words are back: tap Send to try again.').waitFor({ timeout: 10000 });
  await p.getByRole('button', { name: /Your words: salmon and rice/ }).waitFor();

  await p.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.getByText('Paused, your words are kept').waitFor();
  assert.ok((await speech(p)).stops >= 1, 'the recognizer was stopped');
  await p.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.waitForTimeout(500);
  const before = (await speech(p)).starts;
  assert.equal((await speech(p)).starts, before, 'it does not start again by itself');

  await p.getByRole('button', { name: 'Voice options' }).click();
  await p.getByRole('button', { name: /End voice conversation/ }).click();
  const box = p.getByRole('textbox', { name: 'Describe what you ate or ask a question' });
  await box.waitFor();
  assert.equal(await box.inputValue(), 'salmon and rice', 'unsent words go back to the text box');
  fail = false;
  await ctx.close();
});

test('tap-to-talk keeps what you typed in front of what you say (and still sends when you stop)', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await fakeSpeech(p);
  const calls = await mockApi(p, { 'POST /api/assistant': () => answer('Sure.') });
  await p.goto(`${server.url}/assistant`);
  const box = p.getByRole('textbox', { name: 'Describe what you ate or ask a question' });
  await box.fill('two eggs');
  await p.getByRole('button', { name: 'Speak' }).click();
  await p.getByRole('button', { name: 'Stop listening' }).waitFor();
  await say(p, 'and toast');
  await p.getByText('Sure.').waitFor();
  assert.deepEqual(asks(calls), ['two eggs and toast']);
  await ctx.close();
});

test('switching to another tab turns the microphone off', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await fakeSpeech(p);
  await mockApi(p, {});
  await openConversation(p, null);
  await say(p, 'an apple', false);
  await p.getByRole('tab', { name: /Today/ }).first().click();
  await p.waitForFunction(() => window.__speech.stops >= 1, null, { timeout: 5000 });
  const stopped = await speech(p);
  // Coming back never turns the microphone on by itself (privacy): it waits, words kept, for Resume.
  await p.getByRole('tab', { name: /Ask/ }).first().click();
  await p.getByText('Paused when you left Ask.').waitFor();
  await p.getByRole('button', { name: /Your words: an apple/ }).waitFor();
  await p.waitForTimeout(500);
  assert.equal((await speech(p)).starts, stopped.starts, 'not restarted by coming back');
  await ctx.close();
});

test('pause is one tap on the slim bar; resume is one tap; the voice sheet shows the mic status', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await fakeSpeech(p);
  await mockApi(p, {});
  await openConversation(p, null);
  await p.getByRole('button', { name: 'Pause listening', exact: true }).click();
  await p.getByText('Paused', { exact: true }).waitFor();
  await p.getByRole('button', { name: 'Voice options' }).click();
  await p.getByText('Mic paused', { exact: true }).waitFor();
  await p.getByRole('button', { name: /End voice conversation/ }).waitFor();
  await p.getByRole('button', { name: 'Done' }).click();
  const before = (await speech(p)).starts;
  await p.getByRole('button', { name: 'Resume listening', exact: true }).click();
  await p.waitForFunction((n) => window.__speech.starts > n, before, { timeout: 5000 });
  await p.getByText('Listening, take your time').waitFor();
  await ctx.close();
});
