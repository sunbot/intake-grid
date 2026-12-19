/**
 * Conversation mode: continuous listening, with our own decision about when a message is finished.
 *
 * Pure and framework-free (no React, no speech library), so every timing case is unit-tested with fake clocks and a
 * fake recognizer (`conversation.test.ts`). `useConversation` wires it to the phone's recognizer; `ConversationBar`
 * shows it. Nothing here knows about Ask: a screen passes its own `send`.
 *
 * The recognizer runs in continuous mode, so a thinking pause doesn't end it. A message is sent when:
 *   - the pause timer runs out (configurable; 0 = never by itself),
 *   - you say "send" at the end, or
 *   - you tap Send.
 * One message is in flight at a time; words said meanwhile wait and go next, except words the screen marks as urgent
 * (`isUrgent`, e.g. Ask's "scratch that"), which go straight to it so they can cancel the one in flight. Each send has an
 * id, so a late answer to a message that was cancelled or discarded can't complete a newer one. The same words twice within
 * `DUPLICATE_WINDOW_MS` are sent once. Words survive recognizer restarts, pauses, failed sends and going offline.
 */

// ---------------------------------------------------------------------------------------------------------------
// Transcript: final segments (kept) plus the recognizer's current guess (replaced as it changes).

export type Segment = { text: string; /** settled from a guess because the recognizer stopped before finishing */ provisional: boolean };
export type Transcript = { segments: Segment[]; interim: string };
export const emptyTranscript: Transcript = { segments: [], interim: '' };

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
/** Comparison form: lower case, no punctuation, single spaces. */
export const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();

export function withInterim(t: Transcript, text: string): Transcript {
  return { ...t, interim: text.trim() };
}

/**
 * A final result. `afterRestart`: the first final of a new recognizer run, which may repeat the end of the last one;
 * a repeated run of 2+ words across that join is dropped. A final that completes a provisional segment replaces it.
 */
export function withFinal(t: Transcript, text: string, afterRestart = false): Transcript {
  let add = text.trim();
  const segments = [...t.segments];
  if (!add) return { segments, interim: '' };
  const last = segments[segments.length - 1];
  if (last) {
    const a = normalize(last.text), b = normalize(add);
    if (a === b) return { segments, interim: '' };
    if (last.provisional && (b.startsWith(a) || a.startsWith(b))) {
      segments[segments.length - 1] = { text: b.length >= a.length ? add : last.text, provisional: false };
      return { segments, interim: '' };
    }
    if (afterRestart || last.provisional) {
      const lw = words(last.text), aw = words(add);
      for (let k = Math.min(lw.length, aw.length, 8); k >= 2; k--) {
        if (normalize(lw.slice(-k).join(' ')) === normalize(aw.slice(0, k).join(' '))) { add = aw.slice(k).join(' '); break; }
      }
      if (!add) return { segments, interim: '' };
    }
  }
  segments.push({ text: add, provisional: false });
  return { segments, interim: '' };
}

/** The recognizer stopped before finishing its guess: keep the guess rather than lose the words. */
export function settleInterim(t: Transcript): Transcript {
  return t.interim ? { segments: [...t.segments, { text: t.interim, provisional: true }], interim: '' } : t;
}

export function committedText(t: Transcript): string {
  return t.segments.map((s) => s.text).join(' ').trim();
}

export function transcriptText(t: Transcript): string {
  return [committedText(t), t.interim].filter(Boolean).join(' ').trim();
}

export function fromText(text: string): Transcript {
  const v = text.trim();
  return v ? { segments: [{ text: v, provisional: false }], interim: '' } : emptyTranscript;
}

/** "… and toast, send" / "send it": the spoken way to finish. Only at the very end, so "send" inside a sentence stays. */
const SEND_WORD = /(?:^|[\s,.;:!?-])send(?:\s+it)?[\s.!?]*$/i;
export const endsWithSendWord = (text: string) => SEND_WORD.test(text.trim());
export const withoutSendWord = (text: string) => text.trim().replace(SEND_WORD, '').replace(/[\s,;:-]+$/, '').trim();

/** Only fillers ("um", "uh, okay"): nothing to send. */
const FILLER = /^(?:um+|uhm*|uh+|hmm+|mm+|er+m*|ah+|oh+|okay|ok|so|well|like)$/i;
export function isMeaningful(text: string): boolean {
  return normalize(text).split(' ').some((w) => w.length > 0 && !FILLER.test(w));
}

// ---------------------------------------------------------------------------------------------------------------
// Settings and timings.

/** Pause tolerance choices in ms; 0 = only when you say "send" or tap Send. */
export const PAUSE_CHOICES = [0, 2000, 3000, 5000, 8000, 10000] as const;
export const DEFAULT_PAUSE_MS = 3000;
/** Quiet this long with words waiting shows "Still listening" and the countdown. */
export const THINKING_AFTER_MS = 1000;
/** No speech this long (and nothing waiting): the microphone turns off. */
export const IDLE_STOP_MS = 120_000;
export const DUPLICATE_WINDOW_MS = 10_000;
/** A restart that hasn't reported back in this long is tried again. */
export const RESTART_WATCHDOG_MS = 5_000;
/** This many restarts in a row with no words between them: stop and say so rather than loop. */
export const MAX_RESTARTS_IN_ROW = 5;

export const pauseLabel = (ms: number) => (ms === 0 ? 'Only when I say' : `${ms / 1000} s`);

// ---------------------------------------------------------------------------------------------------------------
// State machine.

export type Phase = 'off' | 'starting' | 'listening' | 'paused' | 'offline' | 'blocked';
export type PauseReason = 'user' | 'editing' | 'background' | 'away' | 'idle' | 'stuck';
/** `permission`: Intake Grid isn't allowed the microphone. `service`: it is, but the phone's speech service refused. */
export type Problem = 'permission' | 'service' | 'no-mic' | 'unsupported';

export type ConversationState = {
  phase: Phase;
  transcript: Transcript;
  /** Recognizer is running (between asking it to start and its end). */
  engineRunning: boolean;
  restartingSince: number | null;
  /** The next final is the first of a new recognizer run (see `withFinal`). */
  afterRestart: boolean;
  restartsInRow: number;
  lastSpeechAt: number | null;
  lastActivityAt: number;
  /** The message being sent; null when nothing is in flight. */
  inFlight: string | null;
  /** The id of the send in flight; answers carrying another id are stale and ignored. */
  inFlightId: number | null;
  sendSeq: number;
  /** Words that shouldn't wait behind the message in flight (the screen decides; null: none). */
  isUrgent: ((text: string) => boolean) | null;
  /** Words that mean the same thing on purpose when said twice (Ask's "undo", "redo"): exempt from the repeat filter. */
  isRepeatable: ((text: string) => boolean) | null;
  queued: string | null;
  lastSent: { key: string; at: number } | null;
  /** True once a message has been answered in this conversation ("Your turn"). */
  answered: boolean;
  /** After a failed send: don't send by timer again until new words or a tap. */
  holdAutoSend: boolean;
  pauseReason: PauseReason | null;
  problem: Problem | null;
  notice: string | null;
  pauseMs: number;
};

export type Effect =
  | { type: 'startEngine' }
  | { type: 'stopEngine' }
  | { type: 'send'; text: string; id: number }
  /** Urgent words, handed over at once while another message is in flight. Its answer isn't awaited. */
  | { type: 'interrupt'; text: string };

export type Action =
  | { type: 'open'; now: number; /** words already typed carry over */ text?: string }
  | { type: 'engineStart'; now: number }
  | { type: 'result'; text: string; isFinal: boolean; now: number }
  | { type: 'engineEnd'; now: number }
  | { type: 'engineError'; error: string; message?: string; now: number }
  | { type: 'tick'; now: number }
  | { type: 'sendNow'; now: number }
  | { type: 'pause'; reason: PauseReason; now: number }
  | { type: 'resume'; now: number }
  | { type: 'edit'; text: string; now: number }
  /** `id`: the send this answers (from its effect). Omitted only by callers that never overlap sends. */
  | { type: 'sent'; ok: boolean; now: number; id?: number }
  /** The screen threw its conversation away (Ask's Start over): drop unsent and queued words, ignore the answer in
   *  flight, microphone off. It is never turned back on by this. */
  | { type: 'discard'; now: number }
  | { type: 'setPause'; ms: number }
  | { type: 'close' };

export function initialState(pauseMs = DEFAULT_PAUSE_MS, isUrgent: ConversationState['isUrgent'] = null,
  isRepeatable: ConversationState['isRepeatable'] = null): ConversationState {
  return {
    phase: 'off', transcript: emptyTranscript, engineRunning: false, restartingSince: null, afterRestart: false, restartsInRow: 0,
    lastSpeechAt: null, lastActivityAt: 0, inFlight: null, inFlightId: null, sendSeq: 0, isUrgent, isRepeatable, queued: null, lastSent: null, answered: false,
    holdAutoSend: false, pauseReason: null, problem: null, notice: null, pauseMs,
  };
}

/** Words not yet sent, oldest first: what's queued behind the message in flight, then what's being said. */
export function unsentText(s: ConversationState): string {
  return [s.queued, transcriptText(s.transcript)].filter(Boolean).join(' ').trim();
}

type Step = { state: ConversationState; effects: Effect[] };
const done = (state: ConversationState, ...effects: Effect[]): Step => ({ state, effects });

const listeningLike = (p: Phase) => p === 'starting' || p === 'listening';

function startEngine(s: ConversationState, now: number, phase: Phase = 'starting'): Step {
  return done({ ...s, phase, engineRunning: true, restartingSince: null, problem: null, lastActivityAt: now }, { type: 'startEngine' });
}

function stopEngine(s: ConversationState): Effect[] {
  return s.engineRunning ? [{ type: 'stopEngine' }] : [];
}

/** Hand a finished message over: send it, queue it behind the one in flight, or drop it as a repeat or filler. */
function submit(s: ConversationState, raw: string, now: number): Step {
  const text = withoutSendWord(raw);
  const cleared = { ...s, transcript: emptyTranscript, lastSpeechAt: null, holdAutoSend: false, lastActivityAt: now };
  if (!isMeaningful(text)) return done({ ...cleared, notice: text || raw.trim() ? 'Didn’t catch that. Try again.' : s.notice });
  const key = normalize(text);
  // A repeat within the window is a double tap or the recognizer echoing itself, unless the words are a command you
  // repeat on purpose ("undo", "undo" steps back twice). Food requests stay protected.
  if (s.lastSent && s.lastSent.key === key && now - s.lastSent.at < DUPLICATE_WINDOW_MS && !s.isRepeatable?.(text))
    return done({ ...cleared, notice: null });
  if (s.inFlight !== null && s.isUrgent?.(text)) {
    // "Scratch that" while an answer is pending: hand it over now, and stop waiting for the message it cancels. Words
    // queued in between come back to edit rather than going out on their own.
    // The cancelled message no longer counts as sent, so saying it again right away isn't dropped as a repeat.
    return done({ ...cleared, inFlight: null, inFlightId: null, queued: null, lastSent: null, transcript: s.queued ? fromText(s.queued) : emptyTranscript,
      holdAutoSend: !!s.queued, notice: s.queued ? 'Canceled. Your next words are kept: tap Send to send them.' : null }, { type: 'interrupt', text });
  }
  if (s.inFlight !== null) return done({ ...cleared, queued: s.queued ? `${s.queued} ${text}` : text, notice: null });
  const id = s.sendSeq + 1;
  return done({ ...cleared, inFlight: text, inFlightId: id, sendSeq: id, lastSent: { key, at: now }, notice: null }, { type: 'send', text, id });
}

/** Restart after the recognizer ended without being asked, unless it keeps happening with nothing heard. */
function restart(s: ConversationState, now: number): Step {
  if (s.restartsInRow >= MAX_RESTARTS_IN_ROW)
    return done({ ...s, phase: 'paused', pauseReason: 'stuck', engineRunning: false, restartingSince: null,
      notice: 'The microphone keeps stopping. Tap Resume to try again.' });
  return done({ ...s, engineRunning: true, restartingSince: now, afterRestart: true, restartsInRow: s.restartsInRow + 1 }, { type: 'startEngine' });
}

export function reduce(s: ConversationState, a: Action): Step {
  switch (a.type) {
    case 'open':
      if (s.phase !== 'off') return done(s);
      return startEngine({ ...initialState(s.pauseMs, s.isUrgent, s.isRepeatable), sendSeq: s.sendSeq, transcript: a.text !== undefined ? fromText(a.text) : s.transcript }, a.now);

    case 'engineStart':
      if (s.phase === 'off') return done(s);
      return done({ ...s, phase: listeningLike(s.phase) ? 'listening' : s.phase, restartingSince: null });

    case 'result': {
      if (s.phase === 'off') return done(s);
      const text = a.text.trim();
      if (!a.isFinal) {
        // A guess only matters while listening; after a pause the final (if any) will follow.
        if (!listeningLike(s.phase) || !text) return done(s);
        return done({ ...s, transcript: withInterim(s.transcript, text), lastSpeechAt: a.now, lastActivityAt: a.now, holdAutoSend: false, notice: null, restartsInRow: 0 });
      }
      // Finals are real words even if they arrive just after a pause: keep them.
      const transcript = withFinal(s.transcript, text, s.afterRestart);
      const next = { ...s, transcript, afterRestart: false, lastSpeechAt: text ? a.now : s.lastSpeechAt, lastActivityAt: a.now,
        holdAutoSend: text ? false : s.holdAutoSend, notice: text ? null : s.notice, restartsInRow: text ? 0 : s.restartsInRow };
      if (text && endsWithSendWord(text) && listeningLike(s.phase)) return submit(next, transcriptText(transcript), a.now);
      return done(next);
    }

    case 'engineEnd': {
      const settled = { ...s, transcript: settleInterim(s.transcript) };
      if (s.phase === 'off') return done({ ...s, engineRunning: false });
      // The old run's end arriving while a restart is already under way: nothing to do.
      if (s.restartingSince !== null) return done(settled);
      if (listeningLike(s.phase)) return restart(settled, a.now);
      return done({ ...settled, engineRunning: false });
    }

    case 'engineError': {
      const base = { ...s, transcript: settleInterim(s.transcript) };
      if (s.phase === 'off') return done({ ...s, engineRunning: false });
      switch (a.error) {
        case 'not-allowed':
          return done({ ...base, phase: 'blocked', problem: 'permission', engineRunning: false, restartingSince: null }, ...stopEngine(s));
        case 'service-not-allowed':
          // Android's "insufficient permissions" comes from the speech service, not from Intake Grid's own permission
          // (the engine checks that first), so don't tell the user to allow a microphone they already allowed.
          return done({ ...base, phase: 'blocked', problem: 'service', engineRunning: false, restartingSince: null,
            notice: a.message ? `The phone said: ${a.message}` : base.notice }, ...stopEngine(s));
        case 'audio-capture':
          return done({ ...base, phase: 'blocked', problem: 'no-mic', engineRunning: false, restartingSince: null }, ...stopEngine(s));
        case 'language-not-supported':
        case 'unsupported':
          return done({ ...base, phase: 'blocked', problem: 'unsupported', engineRunning: false, restartingSince: null }, ...stopEngine(s));
        case 'network':
          return done({ ...base, phase: 'offline', engineRunning: false, restartingSince: null }, ...stopEngine(s));
        default:
          // no-speech, speech-timeout, aborted, busy, client…: the recognizer gave up; listen again if we still are.
          if (!listeningLike(s.phase) || s.restartingSince !== null) return done({ ...base, engineRunning: s.restartingSince !== null && s.engineRunning });
          return restart(base, a.now);
      }
    }

    case 'tick': {
      if (s.restartingSince !== null && listeningLike(s.phase) && a.now - s.restartingSince >= RESTART_WATCHDOG_MS) return restart(s, a.now);
      if (s.phase !== 'listening') return done(s);
      const text = transcriptText(s.transcript);
      // While an answer is pending the timer still finishes the message; `submit` queues it behind the one in flight.
      if (text && !s.holdAutoSend && s.restartingSince === null && s.pauseMs > 0
        && s.lastSpeechAt !== null && a.now - s.lastSpeechAt >= s.pauseMs) return submit(s, text, a.now);
      if (!text && s.inFlight === null && s.queued === null && a.now - s.lastActivityAt >= IDLE_STOP_MS)
        return done({ ...s, phase: 'paused', pauseReason: 'idle', engineRunning: false, restartingSince: null,
          notice: 'Paused after 2 minutes of quiet, so the microphone is off.' }, ...stopEngine(s));
      return done(s);
    }

    case 'sendNow': {
      if (s.phase === 'off') return done(s);
      const text = transcriptText(s.transcript);
      if (!text) return done(s);
      const step = submit(s, text, a.now);
      // Sending what you edited carries on the conversation.
      if (step.state.phase === 'paused' && s.pauseReason === 'editing') {
        const resumed = startEngine({ ...step.state, pauseReason: null }, a.now);
        return done(resumed.state, ...step.effects, ...resumed.effects);
      }
      return step;
    }

    case 'pause': {
      if (!listeningLike(s.phase)) return done(s);
      const notice = a.reason === 'background' ? 'Paused while Intake Grid was in the background.'
        : a.reason === 'away' ? 'Paused when you left Ask.' : s.notice;
      return done({ ...s, phase: 'paused', pauseReason: a.reason, engineRunning: false, restartingSince: null, transcript: settleInterim(s.transcript), notice },
        ...stopEngine(s));
    }

    case 'resume':
      if (s.phase !== 'paused' && s.phase !== 'offline' && s.phase !== 'blocked') return done(s);
      return startEngine({ ...s, pauseReason: null, notice: null, restartsInRow: 0, afterRestart: s.transcript.segments.length > 0 }, a.now);

    case 'edit': {
      const transcript = fromText(a.text);
      if (listeningLike(s.phase))
        return done({ ...s, transcript, phase: 'paused', pauseReason: 'editing', engineRunning: false, restartingSince: null }, ...stopEngine(s));
      return done({ ...s, transcript, holdAutoSend: false });
    }

    case 'sent': {
      if (s.inFlight === null || (a.id !== undefined && a.id !== s.inFlightId)) return done(s);   // stale: cancelled or discarded
      if (!a.ok) {
        // Put the words back (with anything queued and anything said since) and wait for a tap or new words.
        const back = [s.inFlight, s.queued, transcriptText(s.transcript)].filter(Boolean).join(' ');
        return done({ ...s, inFlight: null, inFlightId: null, queued: null, lastSent: null, transcript: fromText(back), holdAutoSend: true, lastActivityAt: a.now,
          notice: 'Couldn’t send. Your words are back: tap Send to try again.' });
      }
      const next = { ...s, inFlight: null, inFlightId: null, answered: true, lastActivityAt: a.now };
      if (s.queued) return submit({ ...next, queued: null }, s.queued, a.now);
      return done(next);
    }

    case 'setPause':
      return done({ ...s, pauseMs: Math.max(0, a.ms) });

    case 'discard': {
      if (s.phase === 'off') return done(s);
      const wasOn = listeningLike(s.phase);
      return done({ ...s, phase: wasOn ? 'paused' : s.phase, pauseReason: wasOn ? 'user' : s.pauseReason, engineRunning: false, restartingSince: null,
        transcript: emptyTranscript, queued: null, inFlight: null, inFlightId: null, lastSent: null, holdAutoSend: false, lastSpeechAt: null, lastActivityAt: a.now, notice: null },
        ...stopEngine(s));
    }

    case 'close':
      return done({ ...initialState(s.pauseMs, s.isUrgent, s.isRepeatable), sendSeq: s.sendSeq }, ...stopEngine(s));
  }
}

// ---------------------------------------------------------------------------------------------------------------
// What to show.

export type StatusKind = 'off' | 'starting' | 'listening' | 'thinking' | 'sending' | 'your-turn' | 'paused' | 'offline' | 'blocked';
export type Status = {
  kind: StatusKind;
  label: string;
  detail: string | null;
  /** While thinking with a timer: seconds left and how far the countdown has run (0..1). */
  countdown: { secondsLeft: number; fraction: number } | null;
};

export function statusOf(s: ConversationState, now: number): Status {
  const text = transcriptText(s.transcript);
  const st = (kind: StatusKind, label: string, detail: string | null = null, countdown: Status['countdown'] = null): Status => ({ kind, label, detail, countdown });
  switch (s.phase) {
    case 'off': return st('off', 'Conversation is off');
    case 'starting': return st('starting', 'Starting the microphone…');
    case 'offline': return st('offline', text ? 'Offline, your words are kept' : 'Offline', 'Voice input needs a connection here. Tap Resume to try again.');
    case 'blocked':
      return s.problem === 'permission' ? st('blocked', 'Microphone is off', 'Allow the microphone for Intake Grid, then tap Resume.')
        : s.problem === 'service' ? st('blocked', 'The phone’s speech service is blocked', 'Your phone’s speech service (usually Speech Services by Google or the Google app) needs the microphone. Allow it, then tap Resume. Tap-to-talk may still work.')
        : s.problem === 'no-mic' ? st('blocked', 'No microphone found')
        : st('blocked', 'Voice input isn’t available here', 'You can still type.');
    case 'paused': return st('paused', text ? 'Paused, your words are kept' : 'Paused', s.pauseReason === 'editing' ? 'Edit your words, then tap Send or Resume.' : null);
    case 'listening': {
      const waiting = s.inFlight !== null ? 'Your next words will wait until this one is answered.' : null;
      if (s.inFlight !== null && !text) return st('sending', 'Working on it…', 'Keep talking if you like: your next words will wait.');
      if (!text) return s.answered ? st('your-turn', 'Your turn') : st('listening', 'Listening, take your time');
      const quiet = s.lastSpeechAt === null ? 0 : now - s.lastSpeechAt;
      if (quiet < THINKING_AFTER_MS || s.restartingSince !== null) return st('listening', 'Listening, take your time', waiting);
      if (s.holdAutoSend) return st('thinking', 'Still listening', 'Tap Send when you’re ready.');
      if (s.pauseMs === 0) return st('thinking', 'Still listening', 'Say “send” or tap Send when you’re done.');
      const left = Math.max(0, s.pauseMs - quiet);
      return st('thinking', `Still listening · sends in ${Math.ceil(left / 1000)} s`, waiting ?? 'Keep talking, or tap Send.',
        { secondsLeft: Math.ceil(left / 1000), fraction: Math.min(1, quiet / s.pauseMs) });
    }
  }
}
