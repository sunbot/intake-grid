/**
 * Conversation mode with a fake recognizer and a fake clock. Run with `npm test`.
 * The phone's real recognizer timing (how long it keeps a continuous session, restart gaps) is checked on a device:
 * docs/VOICE.md, "Checks on a phone".
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DUPLICATE_WINDOW_MS, IDLE_STOP_MS, MAX_RESTARTS_IN_ROW, RESTART_WATCHDOG_MS,
  endsWithSendWord, initialState, isMeaningful, reduce, settleInterim, statusOf, transcriptText, withFinal, withInterim, withoutSendWord,
  emptyTranscript, type Action, type ConversationState, type Effect,
} from './conversation.ts';

/** Drives the state machine like the app does, recording what it asked for. */
function harness(pauseMs = 3000, isUrgent: ((text: string) => boolean) | null = null, isRepeatable: ((text: string) => boolean) | null = null) {
  let state: ConversationState = initialState(pauseMs, isUrgent, isRepeatable);
  let now = 1_000_000;
  const sent: string[] = [];
  const interrupts: string[] = [];
  const effects: Effect[] = [];
  const act = (a: Action) => {
    const step = reduce(state, a);
    state = step.state;
    effects.push(...step.effects);
    for (const e of step.effects) if (e.type === 'send') sent.push(e.text); else if (e.type === 'interrupt') interrupts.push(e.text);
  };
  const h = {
    get state() { return state; },
    get now() { return now; },
    sent, interrupts, effects,
    /** The id of the latest send, as the hook passes it back with the answer. */
    lastId: () => { const e = [...effects].reverse().find((x) => x.type === 'send'); return e && e.type === 'send' ? e.id : undefined; },
    act,
    open: (text?: string) => { act({ type: 'open', now, text }); act({ type: 'engineStart', now }); },
    say: (text: string, isFinal = true) => act({ type: 'result', text, isFinal, now }),
    /** Let time pass in 250 ms ticks, as the app's timer does. */
    wait: (ms: number) => { const end = now + ms; while (now < end) { now = Math.min(end, now + 250); act({ type: 'tick', now }); } },
    starts: () => effects.filter((e) => e.type === 'startEngine').length,
    stops: () => effects.filter((e) => e.type === 'stopEngine').length,
    status: () => statusOf(state, now),
  };
  return h;
}

test('thinking pauses of 2 and 5 seconds do not send with a 10-second tolerance; 10 seconds does', () => {
  const h = harness(10_000);
  h.open();
  h.say('I had two eggs', false);
  h.wait(2000);
  h.say('I had two eggs and', false);
  h.wait(5000);
  assert.deepEqual(h.sent, []);
  assert.equal(h.state.phase, 'listening', 'still listening through the pauses');
  h.say('I had two eggs and toast');
  h.wait(9750);
  assert.deepEqual(h.sent, []);
  h.wait(250);
  assert.deepEqual(h.sent, ['I had two eggs and toast']);
});

test('with the default 3 seconds, a 2-second pause keeps listening and a 5-second pause sends', () => {
  const h = harness(3000);
  h.open();
  h.say('two eggs');
  h.wait(2000);
  assert.deepEqual(h.sent, []);
  assert.match(h.status().label, /Still listening · sends in 1 s/);
  h.say('and toast');
  h.wait(5000);
  assert.deepEqual(h.sent, ['two eggs and toast']);
});

test('the countdown starts after a second of quiet and any new word resets it', () => {
  const h = harness(5000);
  h.open();
  h.say('a banana');
  h.wait(500);
  assert.equal(h.status().kind, 'listening');
  h.wait(1500);
  const s = h.status();
  assert.equal(s.kind, 'thinking');
  assert.equal(s.countdown?.secondsLeft, 3);
  h.say('and a coffee', false);
  assert.equal(h.status().kind, 'listening', 'speech resets the countdown');
  h.wait(4750);
  assert.deepEqual(h.sent, []);
});

test('pause tolerance "only when I say" never sends by itself, but "send" and the Send button do', () => {
  const h = harness(0);
  h.open();
  h.say('oatmeal with blueberries');
  h.wait(60_000);
  assert.deepEqual(h.sent, []);
  assert.match(h.status().detail ?? '', /Say “send”/);
  h.say('and walnuts, send');
  assert.deepEqual(h.sent, ['oatmeal with blueberries and walnuts']);
  h.act({ type: 'sent', ok: true, now: h.now });
  h.say('a glass of milk');
  h.act({ type: 'sendNow', now: h.now });
  assert.deepEqual(h.sent.at(-1), 'a glass of milk');
});

test('several sentences in one message stay one message', () => {
  const h = harness(3000);
  h.open();
  h.say('I had two eggs for breakfast.');
  h.wait(1000);
  h.say('Then a turkey sandwich for lunch.');
  h.wait(1500);
  h.say('And an apple.');
  h.wait(3000);
  assert.deepEqual(h.sent, ['I had two eggs for breakfast. Then a turkey sandwich for lunch. And an apple.']);
});

test('the recognizer stopping mid-sentence keeps the words, restarts, and drops the repeat', () => {
  const h = harness(3000);
  h.open();
  h.say('chicken breast with', false);
  h.act({ type: 'engineEnd', now: h.now });              // interrupted before finishing
  assert.equal(h.starts(), 2, 'listening restarts by itself');
  assert.equal(h.status().kind, 'listening', 'no flicker to another state during the restart');
  assert.equal(transcriptText(h.state.transcript), 'chicken breast with', 'the guess is kept');
  h.wait(2000);
  assert.deepEqual(h.sent, [], 'nothing is sent while restarting');
  h.act({ type: 'engineStart', now: h.now });
  h.say('chicken breast with rice');                    // late final repeating the kept words
  assert.equal(transcriptText(h.state.transcript), 'chicken breast with rice');
  h.say('and broccoli');
  h.wait(3000);
  assert.deepEqual(h.sent, ['chicken breast with rice and broccoli']);
});

test('a new run that repeats the end of the last one is joined without the repeat', () => {
  let t = withFinal(emptyTranscript, 'I had a bowl of');
  t = withFinal(t, 'bowl of oatmeal', true);
  assert.equal(transcriptText(t), 'I had a bowl of oatmeal');
  // Within one run, repeated words are the person's, and are kept.
  t = withFinal(withFinal(emptyTranscript, 'two eggs'), 'two eggs and toast');
  assert.equal(transcriptText(t), 'two eggs two eggs and toast');
  assert.equal(transcriptText(settleInterim(withInterim(emptyTranscript, 'half a'))), 'half a');
});

test('no-speech and other recognizer give-ups restart; a stuck restart is retried; endless failures stop', () => {
  const h = harness();
  h.open();
  h.act({ type: 'engineError', error: 'no-speech', now: h.now });
  assert.equal(h.starts(), 2);
  h.act({ type: 'engineEnd', now: h.now });             // that run's own end: no second restart
  assert.equal(h.starts(), 2);
  h.wait(RESTART_WATCHDOG_MS);                          // the new run never reported back
  assert.equal(h.starts(), 3);
  for (let i = 0; i < MAX_RESTARTS_IN_ROW; i++) { h.act({ type: 'engineStart', now: h.now }); h.act({ type: 'engineEnd', now: h.now }); }
  assert.equal(h.state.phase, 'paused');
  assert.match(h.state.notice ?? '', /keeps stopping/);
});

test('slow answers: one message at a time, words said meanwhile wait and go next', () => {
  const h = harness(2000);
  h.open();
  h.say('two eggs');
  h.wait(2000);
  assert.deepEqual(h.sent, ['two eggs']);
  assert.equal(h.status().kind, 'sending');
  h.say('and a coffee');
  h.wait(2000);
  h.say('with milk');
  h.wait(10_000);                                      // the answer is slow
  assert.deepEqual(h.sent, ['two eggs'], 'nothing overlaps the request in flight');
  h.act({ type: 'sent', ok: true, now: h.now });
  assert.deepEqual(h.sent, ['two eggs', 'and a coffee with milk']);
});

test('rapid taps and repeated words send once', () => {
  const h = harness();
  h.open();
  h.say('a protein shake');
  h.act({ type: 'sendNow', now: h.now });
  h.act({ type: 'sendNow', now: h.now });
  h.act({ type: 'sendNow', now: h.now });
  assert.deepEqual(h.sent, ['a protein shake']);
  h.act({ type: 'sent', ok: true, now: h.now });
  h.say('A protein shake.');                           // the recognizer repeats itself
  h.act({ type: 'sendNow', now: h.now });
  assert.deepEqual(h.sent, ['a protein shake'], 'the same words within the window are not sent again');
  h.wait(DUPLICATE_WINDOW_MS);
  h.say('a protein shake');
  h.act({ type: 'sendNow', now: h.now });
  assert.equal(h.sent.length, 2, 'later, the same words are a new message');
});

test('a failed send puts the words back and waits for a tap instead of retrying on its own', () => {
  const h = harness(2000);
  h.open();
  h.say('salmon and rice');
  h.wait(2000);
  h.say('and a salad', false);
  h.act({ type: 'sent', ok: false, now: h.now });
  assert.equal(transcriptText(h.state.transcript), 'salmon and rice and a salad');
  assert.match(h.state.notice ?? '', /Couldn’t send/);
  h.wait(20_000);
  assert.deepEqual(h.sent, ['salmon and rice'], 'no automatic retry loop');
  h.act({ type: 'sendNow', now: h.now });
  assert.deepEqual(h.sent, ['salmon and rice', 'salmon and rice and a salad']);
});

test('going to the background turns the microphone off and keeps the words; it does not come back on by itself', () => {
  const h = harness();
  h.open();
  h.say('a cup of', false);
  h.act({ type: 'pause', reason: 'background', now: h.now });
  assert.equal(h.stops(), 1);
  assert.equal(h.state.phase, 'paused');
  assert.equal(h.state.engineRunning, false);
  assert.equal(transcriptText(h.state.transcript), 'a cup of');
  h.wait(60_000);
  assert.equal(h.starts(), 1, 'stays off until Resume');
  assert.deepEqual(h.sent, []);
  h.act({ type: 'resume', now: h.now });
  assert.equal(h.starts(), 2);
});

test('closing stops the microphone; late results after closing are ignored', () => {
  const h = harness();
  h.open();
  h.say('pizza');
  h.act({ type: 'close' });
  assert.equal(h.stops(), 1);
  h.say('more words');
  h.wait(10_000);
  assert.deepEqual(h.sent, []);
  assert.equal(h.state.phase, 'off');
});

test('two minutes of quiet turns the microphone off', () => {
  const h = harness();
  h.open();
  h.wait(IDLE_STOP_MS - 250);
  assert.equal(h.state.phase, 'listening');
  h.wait(250);
  assert.equal(h.state.phase, 'paused');
  assert.equal(h.stops(), 1);
});

test('offline and permission problems stop listening and keep the words', () => {
  const h = harness();
  h.open();
  h.say('tuna sandwich');
  h.act({ type: 'engineError', error: 'network', now: h.now });
  assert.equal(h.state.phase, 'offline');
  assert.equal(h.status().label, 'Offline, your words are kept');
  h.wait(10_000);
  assert.deepEqual(h.sent, []);
  h.act({ type: 'resume', now: h.now });
  h.act({ type: 'engineStart', now: h.now });
  assert.equal(h.state.phase, 'listening');

  const p = harness();
  p.open();
  p.act({ type: 'engineError', error: 'not-allowed', now: p.now });
  assert.equal(p.state.phase, 'blocked');
  assert.equal(p.status().label, 'Microphone is off');

  // The speech service refusing is not the app's microphone permission: say which, and pass the phone's words on.
  const q = harness();
  q.open();
  q.act({ type: 'engineError', error: 'service-not-allowed', message: 'Insufficient permissions', now: q.now });
  assert.equal(q.state.phase, 'blocked');
  assert.equal(q.status().label, 'The phone’s speech service is blocked');
  assert.equal(q.state.notice, 'The phone said: Insufficient permissions');
  q.act({ type: 'resume', now: q.now });
  assert.equal(q.state.phase, 'starting');
});

test('editing pauses listening; Send sends the edit and listening carries on', () => {
  const h = harness();
  h.open();
  h.say('to eggs');
  h.act({ type: 'edit', text: 'two eggs', now: h.now });
  assert.equal(h.state.phase, 'paused');
  h.wait(10_000);
  assert.deepEqual(h.sent, []);
  h.act({ type: 'sendNow', now: h.now });
  assert.deepEqual(h.sent, ['two eggs']);
  assert.equal(h.state.phase, 'starting');
});

test('typed words carry into conversation mode; "your turn" after an answer', () => {
  const h = harness();
  h.open('a bagel');
  h.say('with cream cheese');
  h.wait(4000);
  assert.deepEqual(h.sent, ['a bagel with cream cheese']);
  h.act({ type: 'sent', ok: true, now: h.now });
  assert.equal(h.status().label, 'Your turn');
});

test('the send word only counts at the end, and fillers alone are not sent', () => {
  assert.equal(endsWithSendWord('two eggs, send'), true);
  assert.equal(endsWithSendWord('two eggs send it.'), true);
  assert.equal(endsWithSendWord('send two eggs'), false);
  assert.equal(endsWithSendWord('I resend'), false);
  assert.equal(withoutSendWord('two eggs, send it'), 'two eggs');
  assert.equal(isMeaningful('um, uh'), false);
  assert.equal(isMeaningful('um, an egg'), true);
  const h = harness(2000);
  h.open();
  h.say('um');
  h.wait(2000);
  assert.deepEqual(h.sent, []);
  assert.match(h.state.notice ?? '', /Didn’t catch that/);
});

test('leaving the screen turns the microphone off and says why', () => {
  const h = harness();
  h.open();
  h.say('a pear', false);
  h.act({ type: 'pause', reason: 'away', now: h.now });
  assert.equal(h.stops(), 1);
  assert.equal(h.state.phase, 'paused');
  assert.match(h.state.notice ?? '', /left Ask/);
  assert.equal(transcriptText(h.state.transcript), 'a pear');
});

test('coming back to the screen never turns the microphone on by itself', () => {
  const h = harness();
  h.open();
  h.say('a pear', false);
  h.act({ type: 'pause', reason: 'away', now: h.now });
  h.wait(10_000);
  assert.equal(h.state.phase, 'paused');
  assert.equal(transcriptText(h.state.transcript), 'a pear', 'your words are kept');
  h.act({ type: 'resume', now: h.now });
  assert.equal(h.state.phase, 'starting', 'only Resume turns it back on');
});

// Review 121-A: Start over discards the voice queue, so nothing from the old conversation is sent into the new one.
test('discard: queued and partial words are dropped, the microphone stays off, and the old answer completes nothing', () => {
  const h = harness(2000);
  h.open();
  h.say('add fish');
  h.wait(2000);
  const oldId = h.lastId();
  assert.deepEqual(h.sent, ['add fish']);
  h.say('and an apple');
  h.wait(2000);                                        // queued behind the slow answer
  h.say('and a', false);                               // and still talking
  h.act({ type: 'discard', now: h.now });
  assert.equal(h.state.phase, 'paused');
  assert.equal(transcriptText(h.state.transcript), '');
  assert.equal(h.state.queued, null);
  const starts = h.starts();
  h.act({ type: 'sent', ok: true, id: oldId, now: h.now });   // the old answer arrives (Ask reports it handled)
  assert.deepEqual(h.sent, ['add fish'], 'the queued apple is never sent');
  h.act({ type: 'sent', ok: false, id: oldId, now: h.now });  // nor does a failure bring words back
  assert.equal(transcriptText(h.state.transcript), '');
  h.wait(30_000);
  assert.equal(h.starts(), starts, 'discard never turns the microphone back on');

  // A new conversation starts before the old answer arrives: the old answer can't complete the new request.
  h.act({ type: 'resume', now: h.now });
  h.act({ type: 'engineStart', now: h.now });
  h.say('two eggs');
  h.wait(2000);
  assert.deepEqual(h.sent, ['add fish', 'two eggs']);
  h.say('and toast');
  h.wait(2000);                                        // queued behind "two eggs"
  h.act({ type: 'sent', ok: true, id: oldId, now: h.now });
  assert.equal(h.state.inFlight, 'two eggs', 'still waiting for its own answer');
  assert.deepEqual(h.sent, ['add fish', 'two eggs']);
  h.act({ type: 'sent', ok: true, id: h.lastId(), now: h.now });
  assert.deepEqual(h.sent, ['add fish', 'two eggs', 'and toast']);
});

test('ordinary pause keeps queued words and resumes', () => {
  const h = harness(2000);
  h.open();
  h.say('two eggs');
  h.wait(2000);
  h.say('and toast');
  h.wait(2000);
  h.act({ type: 'pause', reason: 'user', now: h.now });
  assert.equal(h.state.queued, 'and toast');
  h.act({ type: 'resume', now: h.now });
  h.act({ type: 'sent', ok: true, id: h.lastId(), now: h.now });
  assert.deepEqual(h.sent, ['two eggs', 'and toast']);
});

// Review 121-B: "scratch that" reaches the screen at once instead of waiting behind the request it cancels.
test('urgent words skip the queue; the cancelled answer is ignored; ordinary follow-ups still wait', () => {
  const urgent = (t: string) => /^scratch that$/i.test(t.trim());
  const h = harness(2000, urgent);
  h.open();
  h.say('any recipes with lentils');
  h.wait(2000);
  const recipeId = h.lastId();
  h.say('and an apple');
  h.wait(2000);
  assert.equal(h.state.queued, 'and an apple', 'an ordinary follow-up waits');
  h.say('scratch that');
  h.wait(2000);
  assert.deepEqual(h.interrupts, ['scratch that'], 'handed over immediately');
  assert.deepEqual(h.sent, ['any recipes with lentils']);
  assert.equal(h.state.inFlight, null);
  assert.equal(transcriptText(h.state.transcript), 'and an apple', 'words queued in between come back to edit');
  assert.match(h.state.notice ?? '', /Canceled/);
  h.wait(20_000);
  assert.deepEqual(h.sent, ['any recipes with lentils'], 'and are not sent by themselves');
  h.act({ type: 'sent', ok: true, id: recipeId, now: h.now });
  h.act({ type: 'sent', ok: false, id: recipeId, now: h.now });
  assert.equal(h.state.notice?.includes('Couldn’t send'), false, 'the late answer, success or failure, changes nothing');

  // With nothing in flight, the same words are an ordinary message.
  const idle = harness(2000, urgent);
  idle.open();
  idle.say('scratch that');
  idle.wait(2000);
  assert.deepEqual([idle.sent, idle.interrupts], [['scratch that'], []]);
});

test('saying the same words right after Start over or "scratch that" sends them again (#123 review)', () => {
  // Start over (discard) while a message is in flight, then repeat it within the 10-second repeat window.
  const h = harness(2000);
  h.open();
  h.say('two eggs');
  h.wait(2000);
  assert.deepEqual(h.sent, ['two eggs']);
  h.act({ type: 'discard', now: h.now });
  h.act({ type: 'resume', now: h.now });
  h.act({ type: 'engineStart', now: h.now });
  h.say('two eggs');
  h.wait(2000);
  assert.deepEqual(h.sent, ['two eggs', 'two eggs'], 'the retry after Start over is sent, not dropped as a repeat');

  // "Scratch that" cancels the message in flight; saying it again right away is a new request.
  const urgent = (t: string) => /^scratch that$/i.test(t.trim());
  const c = harness(2000, urgent);
  c.open();
  c.say('a banana');
  c.wait(2000);
  c.say('scratch that');
  c.wait(2000);
  assert.deepEqual(c.interrupts, ['scratch that']);
  c.say('a banana');
  c.wait(2000);
  assert.deepEqual(c.sent, ['a banana', 'a banana'], 'the retry after cancelling is sent');

  // An actual repeat (nothing cancelled) is still dropped.
  const r = harness(2000);
  r.open();
  r.say('an apple');
  r.wait(2000);
  r.act({ type: 'sent', ok: true, id: r.lastId(), now: r.now });
  r.say('an apple');
  r.wait(2000);
  assert.deepEqual(r.sent, ['an apple'], 'a repeat within 10 seconds is still dropped');
});

test('"undo" or "redo" said twice in a row is sent twice; a repeated food request is still dropped once', () => {
  const step = (t: string) => /^(undo|redo|scratch that)$/i.test(t.trim());
  const h = harness(2000, (t) => /^(undo|scratch that)$/i.test(t.trim()), step);
  h.open();
  const turn = (words: string) => { h.say(words); h.wait(2000); h.act({ type: 'sent', ok: true, id: h.lastId(), now: h.now }); };
  turn('undo');
  turn('undo');
  turn('redo');
  turn('redo');
  assert.deepEqual(h.sent, ['undo', 'undo', 'redo', 'redo'], 'each one is a step');
  turn('an apple');
  turn('an apple');
  assert.deepEqual(h.sent.slice(4), ['an apple'], 'a food request repeated within 10 seconds is sent once');
  h.wait(10_000);
  turn('an apple');
  assert.deepEqual(h.sent.slice(4), ['an apple', 'an apple'], 'after 10 seconds it is a new request');
});
