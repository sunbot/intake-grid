import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { post } from '@/api/client';
import { prompt, readParse, type Parse, type Result } from './score';

export type Status = 'ready' | 'downloadable' | 'downloading' | 'unavailable';
type Nano = { status(): Promise<Status>; download(): Promise<Status>; parse(text: string): Promise<string> };
export const nano = Platform.OS === 'android' ? requireOptionalNativeModule<Nano>('IntakeNano') : null;

export const local = 'Gemini Nano';

export async function runOne(model: string, index: number, text: string): Promise<Result> {
  const start = performance.now();
  let parsed: Parse | null;
  if (model === local) {
    if (!nano) throw new Error('This build does not include Gemini Nano.');
    parsed = readParse(await nano.parse(prompt(text)));
  } else {
    const response = await post<{ model: string; parsed: Parse }>('/account/ai-benchmark', {
      model, index, text, confirmPaid: true,
    });
    if (response.model !== model) throw new Error('The server returned a different model.');
    parsed = readParse(JSON.stringify(response.parsed));
  }
  return { model, ms: Math.round(performance.now() - start), parsed };
}
