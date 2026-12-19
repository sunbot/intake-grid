import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { initialState, reduce, statusOf, transcriptText, unsentText, type Action, type ConversationState } from './conversation';
import { phoneSpeechEngine, type SpeechEngine } from './engine';

/**
 * Conversation mode for a screen: continuous listening that sends each finished message through `send`, one at a
 * time. `send` resolves true when the message was handled (false puts the words back). The microphone stops when the
 * app leaves the foreground, when the screen unmounts, and after 2 minutes of quiet.
 */
export function useConversation({ send, pauseMs, engine, isUrgent, isRepeatable }: {
  send: (text: string) => Promise<boolean>;
  pauseMs: number;
  engine?: SpeechEngine;
  /** Words that go to `send` at once even while an answer is pending (Ask: "scratch that" cancels it). */
  isUrgent?: (text: string) => boolean;
  /** Commands that may be said twice in a row on purpose (exempt from the 10-second repeat filter). */
  isRepeatable?: (text: string) => boolean;
}) {
  const [recognizer] = useState<SpeechEngine>(() => engine ?? phoneSpeechEngine());
  const [initial] = useState(() => initialState(pauseMs, isUrgent ?? null, isRepeatable ?? null));
  const stateRef = useRef<ConversationState>(initial);
  const [state, setState] = useState<ConversationState>(initial);
  const [now, setNow] = useState(() => Date.now());
  const [level, setLevel] = useState<number | null>(null);
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; }, [send]);

  const dispatch = useCallback(function run(a: Action) {
    const step = reduce(stateRef.current, a);
    stateRef.current = step.state;
    setState(step.state);
    for (const effect of step.effects) {
      if (effect.type === 'startEngine') recognizer.start().catch(() => run({ type: 'engineError', error: 'unsupported', now: Date.now() }));
      else if (effect.type === 'stopEngine') { recognizer.stop(); setLevel(null); }
      else if (effect.type === 'interrupt') void sendRef.current(effect.text).catch(() => undefined);
      else {
        const id = effect.id;
        sendRef.current(effect.text).then(
          (ok) => run({ type: 'sent', ok, id, now: Date.now() }),
          () => run({ type: 'sent', ok: false, id, now: Date.now() }),
        );
      }
    }
  }, [recognizer]);

  // Recognizer events (only acted on while conversation mode is on: the state machine ignores the rest).
  useEffect(() => recognizer.subscribe((ev) => {
    const t = Date.now();
    if (stateRef.current.phase === 'off') return;
    if (ev.type === 'start') dispatch({ type: 'engineStart', now: t });
    else if (ev.type === 'end') { setLevel(null); dispatch({ type: 'engineEnd', now: t }); }
    else if (ev.type === 'result') dispatch({ type: 'result', text: ev.text, isFinal: ev.isFinal, now: t });
    else if (ev.type === 'error') dispatch({ type: 'engineError', error: ev.error, message: ev.message, now: t });
    else if (stateRef.current.phase === 'listening') setLevel(ev.value);
  }), [recognizer, dispatch]);

  // The clock: pause countdown, quiet timeout and restart watchdog. Only runs while the microphone is wanted.
  const ticking = state.phase === 'listening' || state.phase === 'starting';
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => { const t = Date.now(); setNow(t); dispatch({ type: 'tick', now: t }); }, 250);
    return () => clearInterval(id);
  }, [ticking, dispatch]);

  // Leaving the app turns the microphone off; it stays off until you tap Resume.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') dispatch({ type: 'pause', reason: 'background', now: Date.now() }); });
    return () => sub.remove();
  }, [dispatch]);

  // Leaving the screen turns it off too.
  useEffect(() => () => { if (stateRef.current.engineRunning) recognizer.abort(); }, [recognizer]);

  useEffect(() => { dispatch({ type: 'setPause', ms: pauseMs }); }, [pauseMs, dispatch]);

  const actions = useMemo(() => ({
    open: (text?: string) => dispatch({ type: 'open', now: Date.now(), text }),
    /** Turns conversation mode off and returns the words not yet sent, for the normal text box. */
    close: () => { const words = transcriptText(stateRef.current.transcript); dispatch({ type: 'close' }); return words; },
    pause: () => dispatch({ type: 'pause', reason: 'user', now: Date.now() }),
    /** The screen lost focus (another tab, another screen on top): microphone off until you tap Resume (never by itself). */
    leave: () => dispatch({ type: 'pause', reason: 'away', now: Date.now() }),
    resume: () => dispatch({ type: 'resume', now: Date.now() }),
    sendNow: () => dispatch({ type: 'sendNow', now: Date.now() }),
    edit: (text: string) => dispatch({ type: 'edit', text, now: Date.now() }),
    /** Whether conversation mode is on now (not as of the last render: callbacks such as a snackbar's outlive it). */
    isOn: () => stateRef.current.phase !== 'off',
    /** Words said but not sent yet (queued ones first), read now rather than from the last render. */
    unsent: () => unsentText(stateRef.current),
    /** Start over: returns the unsent words (for a possible restore) and drops them, with the microphone off. */
    discard: () => { const words = unsentText(stateRef.current); dispatch({ type: 'discard', now: Date.now() }); return words; },
  }), [dispatch]);

  return {
    state,
    status: statusOf(state, now),
    /** Microphone level for the waveform, null when not available (web) or not listening. */
    level,
    ...actions,
  };
}
