import type { NutrientDefinition, NutrientTarget, Nutrition } from '../../api/types';

const groups = [
  { title: 'Calories and macros', types: ['Energy', 'Macronutrient'] },
  { title: 'Carbohydrates', types: ['Carbohydrate'] },
  { title: 'Fats', types: ['Lipid'] },
  { title: 'Vitamins', types: ['Vitamin'] },
  { title: 'Minerals', types: ['Mineral'] },
  { title: 'Other', types: ['Other'] },
] as const;

/** A limit this item alone uses at least this share of is flagged (a quarter of a day's sodium in one item is worth seeing). */
export const LIMIT_FLAG_SHARE = 0.25;

/**
 * Amounts read at a glance: whole numbers from 10 up, one decimal from 1 to 10, at most two below 1,
 * trailing zeros dropped. Tiny but present amounts read "<0.01", never a misleading "0".
 */
export function fmtNutrient(n: number): string {
  if (n === 0) return '0';
  if (n >= 10) return String(Math.round(n));
  if (n >= 1) return n.toFixed(1).replace(/\.0$/, '');
  if (n < 0.005) return '<0.01';
  return n.toFixed(2).replace(/0$/, '').replace(/\.0$/, '');
}

export type SnapshotMark = { kind: 'focus' | 'limit'; note?: string };
export type SnapshotRow = { id: string; name: string; value: string; mark?: SnapshotMark };
export type SnapshotSection = { title: string; rows: SnapshotRow[] };

const share = (amount: number | undefined, target: NutrientTarget | undefined) =>
  amount != null && target?.target ? amount / target.target : null;

const pct = (s: number) => (s > 0 && s < 0.01 ? '<1%' : `${Math.round(s * 100)}%`);

/**
 * The saved nutrition grouped for reading. With the person's targets, their focus nutrients come first
 * ("Your focus", each with its share of the daily goal or limit) and any limit this item uses a big share of is flagged.
 */
export function snapshotNutrition(nutrition: Nutrition, catalog: NutrientDefinition[], targets?: NutrientTarget[]): SnapshotSection[] {
  const amounts = nutrition.nutrients ?? {};
  const byId = new Map((targets ?? []).map((t) => [t.nutrientId, t]));
  const focus = new Set((targets ?? []).filter((t) => t.isFocus).map((t) => t.nutrientId));
  const row = (n: NutrientDefinition): SnapshotRow => {
    const amount = amounts[n.id];
    const target = byId.get(n.id);
    const s = share(amount, target);
    const isLimit = target?.kind === 'Limit';
    const note = s == null ? undefined : `${pct(s)} of daily ${isLimit ? 'limit' : 'goal'}`;
    const mark: SnapshotMark | undefined =
      isLimit && s != null && s >= LIMIT_FLAG_SHARE ? { kind: 'limit', note }
      : focus.has(n.id) ? { kind: 'focus', note }
      : undefined;
    return { id: String(n.id), name: n.name, value: amount == null ? 'Not reported' : `${fmtNutrient(amount)} ${n.unit}`, ...(mark ? { mark } : {}) };
  };
  const ordered = [...catalog].sort((a, b) => a.displayOrder - b.displayOrder);
  const sections: SnapshotSection[] = [];
  const focusRows = ordered.filter((n) => focus.has(n.id)).map(row);
  if (focusRows.length) sections.push({ title: 'Your focus', rows: focusRows });
  for (const { title, types } of groups) {
    const rows = ordered.filter((n) => !focus.has(n.id) && (types as readonly string[]).includes(n.group)).map(row);
    if (rows.length) sections.push({ title, rows });
  }
  const knownIds = new Set(catalog.map((n) => String(n.id)));
  const unrecognized = Object.entries(amounts).filter(([id]) => !knownIds.has(id))
    .map(([id, value]) => ({ id, name: `Nutrient ${id}`, value: `${fmtNutrient(value)} (unit unavailable)` }));
  if (unrecognized.length) sections.push({ title: 'Other reported nutrients', rows: unrecognized });
  return sections;
}
