/**
 * Spoken or typed corrections to the open review card, worked out on the phone with fixed rules (no language model, no
 * network): "actually, make that one ounce", "remove the apple", "that was for lunch", "make that yesterday".
 *
 * Only clear corrections are recognised. Anything else returns null and goes to Ask as a normal message (so "toast for
 * lunch" is still a new food, and "remove the cookie" with no cookie on the card still looks in your diary).
 * Pure: no React, no imports, so every phrasing is unit-tested.
 */

export type CardMeal = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';

export type DraftCommand =
  | { kind: 'remove'; target: string }
  /**
   * `unit` is the word said ("ounce", "cups"), or null for "make that two". `also` is a second food named in the same
   * sentence ("change the chicken to 4 oz of collards" → target "chicken", also "collards"): see `findTarget`.
   */
  | { kind: 'amount'; target: string; amount: number; unit: string | null; also?: string }
  | { kind: 'meal'; meal: CardMeal }
  /** Days from today: 0 today, -1 yesterday, -2 the day before yesterday. */
  | { kind: 'day'; offset: number };

/** "that", "it", "the last one": the food you added or mentioned last. */
export const LAST = '';

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  half: 0.5, 'a half': 0.5, 'one half': 0.5, quarter: 0.25, 'a quarter': 0.25, 'three quarters': 0.75,
  'one and a half': 1.5, 'an ounce and a half': 1.5, 'two and a half': 2.5, 'a couple': 2, 'a couple of': 2,
};

const MEALS: Record<string, CardMeal> = {
  breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', supper: 'Dinner', snack: 'Snack', snacks: 'Snack', 'a snack': 'Snack',
};

const DAYS: Record<string, number> = { today: 0, yesterday: -1, 'the day before yesterday': -2, 'last night': -1 };

/** "Actually, make that one ounce." → "make that one ounce" */
function clean(text: string): string {
  return text.toLowerCase().replace(/[’']/g, "'").replace(/[.!?]+$/g, '').replace(/\s+/g, ' ').trim()
    .replace(/^(actually|oh|sorry|oops|no|wait|hmm|um|uh|ok|okay|and|oh and|also)\b[,]?\s*/g, '')
    .replace(/^(actually|sorry|no|wait)\b[,]?\s*/g, '')
    .replace(/\s*,?\s*(please|thanks|thank you)$/g, '')
    .trim();
}

/** A spoken or written amount: "1", "1.5", "1/2", "1 1/2", "one", "half", "a half", "two and a half". */
export function parseAmount(s: string): number | null {
  const t = s.trim();
  if (t in NUMBER_WORDS) return NUMBER_WORDS[t];
  const mixed = /^(\d+) (\d+)\/(\d+)$/.exec(t);
  if (mixed) return Number(mixed[3]) ? Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]) : null;
  const frac = /^(\d+)\/(\d+)$/.exec(t);
  if (frac) return Number(frac[2]) ? Number(frac[1]) / Number(frac[2]) : null;
  if (/^\d*\.?\d+$/.test(t)) return Number(t);
  const and = /^(\w+) and a half$/.exec(t);
  if (and && and[1] in NUMBER_WORDS) return NUMBER_WORDS[and[1]] + 0.5;
  return null;
}

/** "one ounce" → {1, "ounce"}; "two" → {2, null}; "half a cup" → {0.5, "cup"}; "1.5 oz" → {1.5, "oz"}. */
function amountAndUnit(s: string): { amount: number; unit: string | null } | null {
  const halfA = /^half an? (.+)$/.exec(s);
  if (halfA) return { amount: 0.5, unit: halfA[1] };
  const words = s.split(' ');
  // The longest leading run of words that reads as an amount; the rest is the unit ("two and a half cups").
  for (let n = Math.min(words.length, 5); n >= 1; n--) {
    const amount = parseAmount(words.slice(0, n).join(' '));
    if (amount === null || !(amount > 0)) continue;
    const rest = words.slice(n).join(' ').replace(/^of /, '').trim();
    return { amount, unit: rest || null };
  }
  // "1oz", "200g"
  const glued = /^(\d*\.?\d+)([a-z]+)$/.exec(s);
  if (glued) return { amount: Number(glued[1]), unit: glued[2] };
  return null;
}

/** "that" / "it" / "the fish" / "fish" → the target, LAST for a pronoun. */
function target(s: string | undefined): string {
  const t = (s ?? '').trim().replace(/^(the|my|that|those|these)\s+/, '').trim();
  return !t || /^(that|it|this|them|those|the last one|last one|one)$/.test(t) ? LAST : t;
}

export function draftCommand(text: string): DraftCommand | null {
  const s = clean(text);
  if (!s || s.length > 80) return null;

  // Day: "make that yesterday", "that was yesterday", "it was the day before yesterday", "move it to today".
  const day = /^(?:(?:make|change|move) (?:that|it|this|them)(?: to)?|(?:that|it|this) was|(?:those|they) were|log (?:that|it|this|them))(?: for| from)? (today|yesterday|the day before yesterday|last night)$/.exec(s);
  if (day) return { kind: 'day', offset: DAYS[day[1]] };

  // Meal: "that was for lunch", "make it dinner", "it was a snack", "for lunch", "as a snack", "move that to breakfast".
  const meal = /^(?:(?:make|change|move|put) (?:that|it|this|them|those)(?: to| into| in| as)?|(?:that|it|this) (?:was|is)|(?:those|they) (?:were|are)|log (?:that|it|this|them))?(?: for| as)? ?(breakfast|lunch|dinner|supper|a snack|snacks?)$/.exec(s);
  if (meal && (meal[0] !== meal[1] || /^(for|as) /.test(s))) return { kind: 'meal', meal: MEALS[meal[1]] };
  if (/^(for|as) (breakfast|lunch|dinner|supper|a snack|snacks?)$/.test(s)) return { kind: 'meal', meal: MEALS[s.replace(/^(for|as) /, '')] };

  // Remove: "remove the apple", "take out the fish", "delete that", "no apple", "without the apple", "scratch the toast".
  const remove = /^(?:remove|delete|take out|take off|drop|scratch|cancel|skip|forget|get rid of|lose)\s+(.+?)(?:\s+(?:from|off) (?:the |my |this )?(?:list|card|meal|log))?$/.exec(s)
    ?? /^(?:without|no) (?:the )?(.+)$/.exec(s)
    ?? /^(?:i )?(?:didn't|did not|don't|do not) (?:have|eat|want) (?:the |that |an? )?(.+)$/.exec(s);
  if (remove) return { kind: 'remove', target: target(remove[1]) };

  // Amount: "make that one ounce", "change the chicken thighs to 4 oz", "make that 3 oz of chicken thighs", "make it two",
  // "it was 1 cup", "the apple was half". A food name can be several words, so every place the name could end is tried
  // (shortest first) until the rest reads as an amount.
  const verb = /^(?:make|change|set|update) (.+)$/.exec(s);
  if (verb) {
    const w = verb[1].split(' ');
    for (let i = 1; i < w.length; i++) {
      const name = w.slice(0, i).join(' ');
      if (!words(name).length && !/^(that|it|this|them|those)$/.test(name)) continue;   // "the" alone names nothing
      const rest = w.slice(i).join(' ').replace(/^(?:to|into) /, '');
      const cmd = amountCommand(name, rest);
      if (cmd) return cmd;
    }
  }
  const was = /^(that|it|this|the .+?) (?:was|is|were|are|should be) (?:actually )?(.+)$/.exec(s);
  if (was) return amountCommand(was[1], was[2]);
  return null;
}

/** Units a food name can follow without "of": "3 oz chicken thighs", "2 cups rice", "a tablespoon olive oil". */
const UNIT_THEN_FOOD = /^(fl oz|fluid ounces?|oz|ounces?|g|grams?|kg|kilograms?|lbs?|pounds?|cups?|tbsp|tablespoons?|tsp|teaspoons?|ml|milliliters?|millilitres?|l|liters?|litres?|slices?|pieces?|servings?|portions?|cans?|bowls?|handfuls?) (.+)$/;

/**
 * `name` and `rest` as an amount correction, or null. A food named after the amount ("3 oz of chicken thighs", "3 oz chicken
 * thighs") is the food it is about when `name` is only "that", so the chicken changes even when something else was added
 * last. When both name a food, both are kept (`also`) and the card checks they are the same one.
 */
function amountCommand(name: string, rest: string): DraftCommand | null {
  const q = amountAndUnit(rest.replace(/^(?:about|around|roughly) /, ''));
  if (!q) return null;
  const food = q.unit ? /^(.+?) of (.+)$/.exec(q.unit) ?? UNIT_THEN_FOOD.exec(q.unit) : null;
  const named = target(name);
  if (!food || target(food[2]) === LAST) return { kind: 'amount', target: named, ...q };
  if (named === LAST) return { kind: 'amount', target: target(food[2]), amount: q.amount, unit: food[1] };
  return { kind: 'amount', target: named, amount: q.amount, unit: food[1], also: target(food[2]) };
}

const singular = (w: string) => w.replace(/(ies)$/, 'y').replace(/(oes|ses|xes)$/, (m) => m.slice(0, -2)).replace(/s$/, '');
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w && !['the', 'a', 'an', 'of', 'my'].includes(w)).map(singular);

/**
 * Which rows of the card a target names. `names` are what each row is called on screen and what was said for it
 * ("Fish (unspecified)" / "half an ounce of fish"). Every word of the target must be in one of them; LAST is the newest row.
 * When several rows match, a row called exactly that wins; otherwise all of them are returned, and the caller asks.
 */
export function findRows(targetText: string, rows: { key: string; names: string[] }[], lastKey: string | null): string[] {
  if (targetText === LAST) return lastKey ? [lastKey] : rows.length ? [rows[rows.length - 1].key] : [];
  const want = words(targetText);
  if (!want.length) return [];
  const hits = rows.filter((r) => r.names.some((n) => { const have = new Set(words(n)); return want.every((w) => have.has(w)); }));
  if (hits.length < 2) return hits.map((r) => r.key);
  // "the chicken" with "chicken" and "chicken thighs" on the card: the row called exactly that.
  const exact = hits.filter((r) => r.names.some((n) => { const have = words(n); return have.length === want.length && want.every((w) => have.includes(w)); }));
  return (exact.length === 1 ? exact : hits).map((r) => r.key);
}

/**
 * The rows an amount correction is about. With a second food named (`also`), both names must come to the same food: the
 * narrower one wins ("the chicken … 4 oz of chicken thighs" with chicken breast and chicken thighs on the card: the thighs);
 * names that point at different foods, or at a food not on the card, are a conflict, and the card asks which one was meant
 * rather than picking one. Without `also` this is `findRows`.
 */
export function findTarget(
  cmd: { target: string; also?: string }, rows: { key: string; names: string[] }[], lastKey: string | null,
): { keys: string[] } | { conflict: [string, string] } {
  const a = findRows(cmd.target, rows, lastKey);
  if (!cmd.also) return { keys: a };
  const b = findRows(cmd.also, rows, lastKey);
  const within = (x: string[], y: string[]) => x.length > 0 && x.every((k) => y.includes(k));
  if (within(b, a)) return { keys: b };
  if (within(a, b)) return { keys: a };
  return { conflict: [cmd.target, cmd.also] };
}

export type HistoryCommand = 'undo' | 'redo' | 'reset' | 'unclear';

/**
 * "Undo", "undo that", "scratch that", "redo", "start over": history words, checked before any other correction (so
 * "scratch that" undoes the last change rather than removing a food). "Undo lunch" is unclear and changes nothing.
 */
export function historyCommand(text: string): HistoryCommand | null {
  const s = text.toLowerCase().replace(/[’']/g, "'").replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(oh|oops|sorry|no|wait|actually|ok|okay|um|uh)\s+/g, '').replace(/\s+(please|thanks|thank you)$/g, '').trim();
  if (/^(undo|undo (that|it|this|the last (one|change|thing))|scratch that|cancel that|never ?mind( that)?|take that back)$/.test(s)) return 'undo';
  if (/^(redo|redo (that|it|this|the last (one|change|thing))|put (that|it) back)$/.test(s)) return 'redo';
  if (/^(start over|start again|clear (the |this )?(conversation|chat)|new conversation)$/.test(s)) return 'reset';
  if (/^(undo|redo)\s+\S/.test(s)) return 'unclear';
  return null;
}
