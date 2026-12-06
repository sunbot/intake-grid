import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { speech as speechTokens } from '@/design/tokens';

export type SpeechState = 'idle' | 'speaking' | 'paused' | 'error';

/** expo-speech supports pause/resume on iOS and web only (SDK 58 docs). */
export const canPause = Platform.OS === 'ios' || Platform.OS === 'web';

/**
 * Read-aloud in Korean at a slightly slower rate (spec section 04).
 * Exposes play, pause, resume and replay; stops when the screen unmounts.
 */
export function useSpeech(script: string) {
  const [state, setState] = useState<SpeechState>('idle');
  // Ignore callbacks from an utterance that was replaced by a replay.
  const generation = useRef(0);

  const speak = useCallback(() => {
    const id = ++generation.current;
    const current = () => id === generation.current;
    setState('speaking');
    Speech.speak(script, {
      language: speechTokens.language,
      rate: speechTokens.rate,
      onDone: () => {
        if (current()) setState('idle');
      },
      onStopped: () => {
        if (current()) setState('idle');
      },
      onError: () => {
        if (current()) setState('error');
      },
    });
  }, [script]);

  const play = useCallback(async () => {
    await Speech.stop();
    speak();
  }, [speak]);

  const pause = useCallback(async () => {
    if (!canPause) return;
    await Speech.pause();
    setState('paused');
  }, []);

  const resume = useCallback(async () => {
    await Speech.resume();
    setState('speaking');
  }, []);

  const stop = useCallback(async () => {
    generation.current++;
    await Speech.stop();
    setState('idle');
  }, []);

  useEffect(
    () => () => {
      generation.current++;
      void Speech.stop();
    },
    [],
  );

  return { state, play, replay: play, pause, resume, stop };
}
