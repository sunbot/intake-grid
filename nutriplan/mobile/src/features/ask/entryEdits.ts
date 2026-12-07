import type { EntryEdit, EntryEditCandidate, Item } from '@/api/types';

/** Formats an amount and unit ("1 cup", "2 cookies"); the screen passes `amountText` from the quantity model. */
type Fmt = (qty: number, unit: string) => string;

const kcal = (i: Item) => `${Math.round(i.nutrition.calories)} kcal`;

/**
 * What a found entry shows: what is logged now, what it would become (a change), and the button. A change with no previewed
 * result (unknown measure, no amount said) can't be made here: it says why instead.
 */
export function entryLines(edit: EntryEdit, c: EntryEditCandidate, fmt: Fmt) {
  const now = `${fmt(c.entry.item.quantity, c.entry.item.unit)} · ${kcal(c.entry.item)}`;
  if (edit.action === 'Remove') return { now, after: null, action: 'Remove', canAct: true, problem: null };
  const after = c.after ? `${fmt(c.after.quantity, c.after.unit)} · ${kcal(c.after)}` : null;
  return {
    now,
    after,
    action: c.after ? `Change to ${fmt(c.after.quantity, c.after.unit)}` : 'Change',
    canAct: !!c.after,
    problem: c.after ? null : c.problem ?? 'That amount can’t be used for this food.',
  };
}

/** The PATCH that puts an entry back exactly as it was (Undo after a change). */
export const undoBody = (c: EntryEditCandidate) => ({ id: c.entry.id, amount: c.entry.item.quantity, unit: c.entry.item.unit });

/** The PATCH for the change itself. */
export const changeBody = (c: EntryEditCandidate) => (c.after ? { id: c.entry.id, amount: c.after.quantity, unit: c.after.unit } : null);
