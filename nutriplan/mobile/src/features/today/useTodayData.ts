import { useMemo, useState } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { useToday, useQuickLog, useTargets, useWeek } from '@/api/hooks';
import type { Day, DiaryEntry, Nutrition, PlanEntry } from '@/api/types';
import type { Meal } from '@/lib/format';

/**
 * Load Today first. Older servers ignore includeToday and still need the full targets and week requests.
 *
 * `hidden` supports Undo for deletes: an entry is hidden immediately and only deleted on the server once the
 * Undo window passes. While hidden, its nutrition is subtracted from the day's totals so the numbers on screen
 * match what you'll see after the delete commits. This is display-only; server totals are unchanged.
 */
export function useTodayData(date: string, quickMeal: Meal) {
  const { state } = useAuth();
  const day = useToday(date);
  const legacy = state.status === 'active' && !state.supportsToday;
  const needTargets = (legacy || !!day.data) && !day.data?.targets;
  const needWeek = (legacy || !!day.data) && !day.data?.planned;
  const legacyTargets = useTargets(needTargets);
  const week = useWeek(date, needWeek);
  const targets = day.data?.targets ?? (needTargets ? legacyTargets.data : undefined);
  const quick = useQuickLog(quickMeal, !!day.data && !!targets);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());

  const view = useMemo(() => {
    if (!day.data) return null;
    const hiddenEntries = day.data.meals.flatMap((m) => m.entries).filter((e) => hidden.has(e.id));
    return applyHidden(day.data, hiddenEntries, hidden);
  }, [day.data, hidden]);

  // Planned food for this date that hasn't been logged or skipped yet. Planned items never count toward totals.
  const planned = useMemo<PlanEntry[]>(() => {
    if (day.data?.planned) return day.data.planned;
    const d = week.data?.days.find((x) => x.date === date);
    return d ? d.planned.filter((p) => p.status === 'Planned') : [];
  }, [day.data, week.data, date]);

  return {
    day,
    targets,
    loading: day.isLoading || (needTargets && legacyTargets.isLoading),
    error: day.error ?? (needTargets ? legacyTargets.error : null),
    quick,
    view,
    planned,
    hide: (id: string) => setHidden((s) => new Set(s).add(id)),
    unhide: (id: string) => setHidden((s) => { const n = new Set(s); n.delete(id); return n; }),
    hideMany: (ids: string[]) => setHidden((s) => new Set([...s, ...ids])),
    unhideMany: (ids: string[]) => setHidden((s) => { const n = new Set(s); ids.forEach((id) => n.delete(id)); return n; }),
    refetchAll: () => Promise.all([
      day.refetch(),
      needTargets && legacyTargets.refetch(),
      needWeek && week.refetch(),
      targets && quick.refetch(),
    ]),
  };
}

function subtract(a: Nutrition, b: Nutrition): Nutrition {
  const nutrients = { ...a.nutrients };
  for (const [k, v] of Object.entries(b.nutrients)) nutrients[k] = (nutrients[k] ?? 0) - v;
  return { calories: a.calories - b.calories, protein: a.protein - b.protein, carbs: a.carbs - b.carbs, fat: a.fat - b.fat, fiber: a.fiber - b.fiber, nutrients };
}

function applyHidden(d: Day, hiddenEntries: DiaryEntry[], hidden: ReadonlySet<string>): Day {
  if (hiddenEntries.length === 0) return d;
  let totals = d.totals;
  for (const e of hiddenEntries) totals = subtract(totals, e.item.nutrition);
  const meals = d.meals.map((m) => {
    const gone = m.entries.filter((e) => hidden.has(e.id));
    let mt = m.totals;
    for (const e of gone) mt = subtract(mt, e.item.nutrition);
    return { ...m, totals: mt, entries: m.entries.filter((e) => !hidden.has(e.id)) };
  });
  const progress = d.progress.map((p) => {
    const removed = hiddenEntries.reduce((sum, e) => sum + (e.item.nutrition.nutrients[String(p.nutrientId)] ?? 0), 0);
    const amount = Math.max(0, p.amount - removed);
    const missingFrom = Math.max(0, (p.missingFrom ?? 0) - hiddenEntries.filter((e) => e.item.nutrition.nutrients[String(p.nutrientId)] === undefined).length);
    return { ...p, amount, missingFrom, percent: p.target ? (amount / p.target) * 100 : p.percent };
  });
  return { ...d, totals, meals, progress };
}
