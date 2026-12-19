/**
 * Ask's conversation and meal drafts in one place, with one undo history for voice, typing and touch.
 *
 * Every completed change to a draft is one step: a whole request ("two eggs and toast"), a portion change, a checkbox, a
 * removal, a meal or day change. Questions, failed requests and opening a sheet are not steps. Undo and redo put back the
 * exact earlier draft (the same USDA matches and amounts): nothing is asked again and no number is worked out anew.
 * Once a draft is logged its steps are dropped, so no undo, redo or restore can make saved food editable again.
 *
 * Pure (type imports only), so the rules are unit-tested.
 */
import type { AssistantResponse } from '@/api/types';
import type { DraftItem } from './draft';

export type Meal = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';

/** A draft as it stands: its rows, meal and day. */
export type Snapshot = { items: DraftItem[]; meal: Meal; date: string; mealChosen: boolean };

export type Saved = { ids: string[]; calories: number; foods: number; meal: Meal; date: string };

export type Card = {
  id: number;
  response: AssistantResponse;
  planning: boolean;
  draft: Snapshot;
  /** The turn the card is shown under: the latest reply that changed it in the conversation. */
  anchor: number;
  /** One key per draft: a double tap or a retry after a dropped connection can't save it twice. */
  submitKey: string;
  saved: Saved | null;
};

/**
 * `card`: the meal draft this turn created or changed. `reply`: a short answer worked out on the phone (a correction,
 * an undo, a follow-up that joined the open card). `folded`: part of a meal that's now logged, shown as its receipt.
 */
export type Turn = {
  id: number;
  text: string;
  generateIdeas?: boolean;
  response?: AssistantResponse;
  error?: string;
  reply?: string;
  card?: number;
  canceled?: boolean;
  folded?: boolean;
  /** A reply that points somewhere else, e.g. "View in Today" for food that's already logged. */
  link?: { label: string; date: string; planning: boolean };
};

export type Step = { card: number; before: Snapshot; after: Snapshot; label: string };

export type Session = { turns: Turn[]; cards: Record<number, Card>; past: Step[]; future: Step[] };

export const emptySession: Session = { turns: [], cards: {}, past: [], future: [] };

const sameItem = (a: DraftItem, b: DraftItem) => a === b || (a.key === b.key && a.matchIndex === b.matchIndex && a.grams === b.grams
  && a.amountLabel === b.amountLabel && a.included === b.included && !!a.useRecipe === !!b.useRecipe
  && a.recipe?.servings === b.recipe?.servings && a.group.matches.length === b.group.matches.length
  && a.amount?.count === b.amount?.count && a.amount?.unit === b.amount?.unit);

/** The same draft as far as anyone could tell (so typing and deleting an amount isn't a change). */
export function sameDraft(a: Snapshot, b: Snapshot): boolean {
  return a.meal === b.meal && a.date === b.date && a.items.length === b.items.length && a.items.every((x, i) => sameItem(x, b.items[i]));
}

/** Drafts not yet logged. */
const open = (s: Session, id: number) => { const c = s.cards[id]; return c && !c.saved ? c : null; };

/** A new card from a request: one step, whose undo leaves the card empty ("Undo that" after "add butter" removes the butter). */
export function addCard(s: Session, card: Card, label: string): Session {
  const before: Snapshot = { ...card.draft, items: [] };
  return { ...s, cards: { ...s.cards, [card.id]: card }, past: [...s.past, { card: card.id, before, after: card.draft, label }], future: [] };
}

/** A completed change: one step; any redo is cleared. `anchor` moves the card under that turn (conversation changes only). */
export function change(s: Session, id: number, after: Snapshot, label: string, anchor?: number): Session {
  const card = open(s, id);
  if (!card || sameDraft(card.draft, after)) return s;
  return {
    ...s,
    cards: { ...s.cards, [id]: { ...card, draft: after, anchor: anchor ?? card.anchor } },
    past: [...s.past, { card: id, before: card.draft, after, label }],
    future: [],
  };
}

/** Changes while a sheet is open (each keystroke of an amount): shown at once, recorded as one step when it closes. */
export function live(s: Session, id: number, after: Snapshot): Session {
  const card = open(s, id);
  return card ? { ...s, cards: { ...s.cards, [id]: { ...card, draft: after } } } : s;
}

/** The sheet closed: everything since `before` becomes one step (none if nothing really changed). */
export function record(s: Session, id: number, before: Snapshot, label: string): Session {
  const card = open(s, id);
  if (!card || sameDraft(before, card.draft)) return s;
  return { ...s, past: [...s.past, { card: id, before, after: card.draft, label }], future: [] };
}

export const lastStep = (s: Session): Step | null => s.past[s.past.length - 1] ?? null;
export const nextStep = (s: Session): Step | null => s.future[s.future.length - 1] ?? null;

/** Puts back the draft before the latest step. Null when there's nothing to undo. */
export function undo(s: Session, anchor?: number): { session: Session; step: Step } | null {
  const step = lastStep(s);
  const card = step && open(s, step.card);
  if (!step || !card) return null;
  return {
    step,
    session: { ...s, cards: { ...s.cards, [card.id]: { ...card, draft: step.before, anchor: anchor ?? card.anchor } }, past: s.past.slice(0, -1), future: [...s.future, step] },
  };
}

/** Makes the change undo took back. Null when there's nothing to redo. */
export function redo(s: Session, anchor?: number): { session: Session; step: Step } | null {
  const step = nextStep(s);
  const card = step && open(s, step.card);
  if (!step || !card) return null;
  return {
    step,
    session: { ...s, cards: { ...s.cards, [card.id]: { ...card, draft: step.after, anchor: anchor ?? card.anchor } }, past: [...s.past, step], future: s.future.slice(0, -1) },
  };
}

/**
 * The draft was logged: it becomes a receipt, the turns that built it fold into it, and its steps are dropped so nothing
 * can bring the saved draft back as editable.
 */
export function markSaved(s: Session, id: number, saved: Saved): Session {
  const card = open(s, id);
  if (!card) return s;
  return {
    ...s,
    cards: { ...s.cards, [id]: { ...card, saved } },
    turns: s.turns.map((t) => (t.card === id ? { ...t, folded: true } : t)),
    past: s.past.filter((x) => x.card !== id),
    future: s.future.filter((x) => x.card !== id),
  };
}

/** The newest draft not yet logged (follow-ups and corrections go to it). */
export function openCard(s: Session): Card | null {
  const ids = Object.keys(s.cards).map(Number).sort((a, b) => b - a);
  for (const id of ids) if (!s.cards[id].saved) return s.cards[id];
  return null;
}

/** The newest card, logged or not. */
export function latestCard(s: Session): Card | null {
  const ids = Object.keys(s.cards).map(Number);
  return ids.length ? s.cards[Math.max(...ids)] : null;
}

/** What Start over would throw away, for its confirmation: unlogged foods (ticked or not), a request still running, typed or dictated words. */
export function unsaved(s: Session, text: string): { foods: number; pending: boolean; typed: boolean } {
  const foods = Object.values(s.cards).filter((c) => !c.saved).reduce((n, c) => n + c.draft.items.length, 0);
  const pending = s.turns.some((t) => !t.response && !t.error && !t.reply && !t.canceled);
  return { foods, pending, typed: text.trim().length > 0 };
}

/** "This will clear the conversation and discard 2 unlogged foods. Logged meals won't change." */
export function startOverMessage(u: { foods: number; pending: boolean; typed: boolean }): string {
  const parts: string[] = [];
  if (u.foods) parts.push(`${u.foods} unlogged ${u.foods === 1 ? 'food' : 'foods'}`);
  if (u.pending) parts.push('the request still being answered');
  if (u.typed) parts.push('your unsent words');
  const what = parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `This will clear the conversation${what ? ` and discard ${what}` : ''}. Logged meals won’t change.`;
}
