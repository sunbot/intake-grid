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

export type DeviceRecipe = { name: string; description: string; servings: number; ingredients: string[]; directions: string };
export const RECIPE_TIMEOUT_MS = 45000;

/** One recipe per request keeps the phone's short output limit from cutting a draft off. No nutrition numbers are asked for. */
export function recipePrompt(request: string, avoid: string[] = []) {
  return `Write one real, cookable home recipe for this request: ${request}
Return only one JSON object: {"name":"...","description":"one sentence","servings":4,"ingredients":["1 cup red lentils","1 medium onion, diced"],"directions":"1. ...\n2. ..."}
Write every ingredient as "<amount> <unit> <ingredient>[, preparation]" with grams or US measures (cup, tbsp, tsp, oz, lb) or counts like "2 large eggs", one per line, named as a grocery database would. Keep directions to at most 6 short steps. Never include calories or nutrition numbers.${avoid.length ? ` Do not repeat: ${avoid.join('; ')}.` : ''}`;
}

export function readRecipe(raw: string): DeviceRecipe | null {
  try {
    const r = JSON.parse(raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'));
    if (typeof r?.name !== 'string' || !r.name.trim() || !Array.isArray(r.ingredients)) return null;
    const ingredients = r.ingredients.filter((i: unknown): i is string => typeof i === 'string' && i.trim().length > 0);
    if (ingredients.length < 2 || ingredients.length !== r.ingredients.length) return null;
    return {
      name: r.name.trim(),
      description: typeof r.description === 'string' ? r.description : '',
      servings: typeof r.servings === 'number' && Number.isFinite(r.servings) && r.servings >= 1 ? r.servings : 2,
      ingredients,
      directions: typeof r.directions === 'string' ? r.directions : Array.isArray(r.directions) ? r.directions.join('\n') : '',
    };
  } catch { return null; }
}

/** Draft up to `count` recipes on the phone. Fewer (or none) is fine: the server prices them and falls back to the cloud. */
export async function draftRecipesOnDevice(
  model: DeviceModel | null, request: string, count = 2, timeoutMs = RECIPE_TIMEOUT_MS,
): Promise<DeviceRecipe[]> {
  if (!model) return [];
  const drafts: DeviceRecipe[] = [];
  try {
    if ((await model.status()) !== 'ready') return [];
    for (let i = 0; i < count; i++) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const slow = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); });
      const raw = await Promise.race([model.parse(recipePrompt(request, drafts.map((d) => d.name))), slow]);
      clearTimeout(timer);
      if (raw == null) break;
      const recipe = readRecipe(raw);
      if (recipe) drafts.push(recipe);
    }
  } catch { /* keep what was drafted */ }
  return drafts;
}

/** Same wording the server uses to decide a request wants brand-new recipe ideas. */
export const wantsNewRecipes = (text: string) => /\b(new|generate|create|invent|suggest|ideas)\b/i.test(text);
