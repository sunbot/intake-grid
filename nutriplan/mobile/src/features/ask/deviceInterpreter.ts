import { prompt, readParse, type Parse } from '../benchmark/score.ts';

/** The phone's own AI (Gemini Nano through ML Kit). Android only, and only where the phone supports it. */
export type DeviceModel = { status(): Promise<string>; parse(text: string): Promise<string> };

export const DEVICE_TIMEOUT_MS = 8000;
const itemIntents = ['logfood', 'findfood', 'planmeal', 'changeentry', 'removeentry'];
const otherIntents = ['findrecipes', 'whatcanimake', 'fillgaps'];

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function todayLine(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${weekdays[new Date(y, m - 1, d).getDay()]} ${iso}`;
}

/** Whether a parse is worth sending: a known intent (not Unknown) with what that intent needs. */
export function usable(p: Parse | null): p is Parse {
  if (!p) return false;
  const intent = p.intent.trim().toLowerCase();
  if (itemIntents.includes(intent)) return p.items.length > 0;
  if (intent === 'findrecipes') return !!p.recipeQuery?.trim();
  return otherIntents.includes(intent);
}

/**
 * Ask the phone's own model to structure the text. Returns null when it isn't available, is slow, or gives nothing usable,
 * so the caller falls back to the cloud. Never starts a model download: that is the owner's choice elsewhere.
 */
export async function parseOnDevice(
  model: DeviceModel | null, text: string, todayIso: string, timeoutMs = DEVICE_TIMEOUT_MS,
): Promise<Parse | null> {
  if (!model) return null;
  try {
    if ((await model.status()) !== 'ready') return null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); });
    const raw = await Promise.race([model.parse(prompt(text, todayLine(todayIso))), slow]);
    clearTimeout(timer);
    if (raw == null) return null;
    const parsed = readParse(raw);
    return usable(parsed) ? parsed : null;
  } catch { return null; }
}
