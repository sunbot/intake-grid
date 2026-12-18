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
function harness(pauseMs = 3000) {
  let state: ConversationState = initialState(pauseMs);
  let now = 1_000_000;
  const sent: string[] = [];
  const effects: Effect[] = [];
  const act = (a: Action) => {
    const step = reduce(state, a);
    state = step.state;
    effects.push(...step.effects);
    for (const e of step.effects) if (e.type === 'send') sent.push(e.text);
  };
  const h = {
    get state() { return state; },
    get now() { return now; },
    sent, effects,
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

test('coming back to the screen listens again, but only after a pause caused by leaving it', () => {
  const h = harness();
  h.open();
  h.say('a pear', false);
  h.act({ type: 'pause', reason: 'away', now: h.now });
  h.act({ type: 'return', now: h.now });
  assert.equal(h.state.phase, 'starting');
  assert.equal(h.state.notice, null);
  assert.equal(transcriptText(h.state.transcript), 'a pear', 'your words are kept');

  for (const reason of ['user', 'background', 'editing'] as const) {
    const g = harness();
    g.open();
    g.act({ type: 'pause', reason, now: g.now });
    g.act({ type: 'return', now: g.now });
    assert.equal(g.state.phase, 'paused', `a ${reason} pause stays paused`);
  }
});
