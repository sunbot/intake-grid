import { Platform } from 'react-native';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';

/** What a recognizer tells conversation mode. Any engine (the phone's, or a local one later) only has to produce these. */
export type EngineEvent =
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'result'; text: string; isFinal: boolean }
  | { type: 'error'; error: string; message?: string }
  | { type: 'volume'; value: number };

export type SpeechEngine = {
  /** Ask for permission if needed and start listening continuously. Problems arrive as `error` events. */
  start(): Promise<void>;
  /** Stop listening; a final result for words already heard may still arrive. */
  stop(): void;
  /** Stop at once, dropping anything pending. */
  abort(): void;
  subscribe(listener: (e: EngineEvent) => void): () => void;
};

/** Food words the recognizer might otherwise mishear. */
export const FOOD_WORDS = ['grams', 'ounces', 'tablespoon', 'teaspoon', 'Greek yogurt', 'oatmeal', 'quinoa', 'edamame'];

/**
 * The phone's (or browser's) own speech recognizer in continuous mode, so silence ends a segment, not the session.
 * On-device recognition is used when the phone reports the language model installed (free, private, works offline);
 * otherwise the platform decides. If on-device recognition fails, later starts don't ask for it again.
 */
export function phoneSpeechEngine(lang = 'en-US', contextualStrings = FOOD_WORDS): SpeechEngine {
  let onDevice: boolean | null = null;
  let usedOnDevice = false;
  const listeners = new Set<(e: EngineEvent) => void>();
  const emit = (e: EngineEvent) => listeners.forEach((l) => l(e));

  const onDeviceReady = async () => {
    if (onDevice !== null) return onDevice;
    onDevice = false;
    if (Platform.OS === 'web') return false;
    try {
      if (!ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) return false;
      const { installedLocales } = await ExpoSpeechRecognitionModule.getSupportedLocales({});
      onDevice = installedLocales.some((l) => l.toLowerCase().replace('_', '-') === lang.toLowerCase());
    } catch { onDevice = false; }
    return onDevice;
  };

  let subs: { remove(): void }[] = [];
  const attach = () => {
    if (subs.length) return;
    subs = [
      ExpoSpeechRecognitionModule.addListener('start', () => emit({ type: 'start' })),
      ExpoSpeechRecognitionModule.addListener('end', () => emit({ type: 'end' })),
      ExpoSpeechRecognitionModule.addListener('result', (ev) => emit({ type: 'result', text: ev.results[0]?.transcript ?? '', isFinal: ev.isFinal })),
      ExpoSpeechRecognitionModule.addListener('error', (ev) => {
        // On-device recognition can be refused by the phone's speech service ("insufficient permissions") even with the
        // microphone allowed, or not be ready; then use the platform's normal recognizer instead.
        if (usedOnDevice && ['language-not-supported', 'client', 'service-not-allowed', 'audio-capture'].includes(ev.error)) {
          onDevice = false; // fall back to the platform's choice next time; the state machine restarts
          emit({ type: 'error', error: 'client', message: ev.message });
          return;
        }
        emit({ type: 'error', error: ev.error, message: ev.message });
      }),
      ExpoSpeechRecognitionModule.addListener('volumechange', (ev) => emit({ type: 'volume', value: ev.value })),
    ];
  };
  const detach = () => { subs.forEach((s) => s.remove()); subs = []; };

  return {
    async start() {
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) { emit({ type: 'error', error: 'not-allowed' }); return; }
      usedOnDevice = await onDeviceReady();
      try {
        ExpoSpeechRecognitionModule.start({
          lang,
          interimResults: true,
          continuous: true,
          requiresOnDeviceRecognition: usedOnDevice,
          addsPunctuation: Platform.OS !== 'web',
          contextualStrings,
          iosTaskHint: 'dictation',
          volumeChangeEventOptions: { enabled: Platform.OS !== 'web', intervalMillis: 150 },
        });
      } catch {
        emit({ type: 'error', error: 'unsupported' });
      }
    },
    stop() { try { ExpoSpeechRecognitionModule.stop(); } catch { /* not running */ } },
    abort() { try { ExpoSpeechRecognitionModule.abort(); } catch { /* not running */ } },
    subscribe(listener) {
      listeners.add(listener);
      attach();
      return () => { listeners.delete(listener); if (!listeners.size) detach(); };
    },
  };
}
