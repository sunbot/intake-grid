import { useEffect, useMemo, useState } from 'react';
import type { Day, DayTargets } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { today } from '@/lib/format';
import { makePreview, type Preview } from './preview';
import { loadPreview, savePreview } from './previewStore';
import { todayReady } from './startup';

/** A read-only summary during initial loading. Never seed the editable React Query cache from disk. */
export function usePreview(date: string, day: Day | undefined, targets: DayTargets | undefined, updatedAt: number) {
  const { state } = useAuth();
  const [saved, setSaved] = useState<Preview | null>(null);
  const currentDate = today();
  const scope = useMemo(() => state.status === 'active' && date === currentDate
    ? { accountId: state.account.id, server: state.server, date } : null, [state, date, currentDate]);

  useEffect(() => {
    if (!scope) return;
    if (day && targets) {
      todayReady();
      if (day.date === scope.date) savePreview(makePreview(scope, day, targets, updatedAt));
      return;
    }
    let active = true;
    void loadPreview(scope).then((value) => { if (active) setSaved(value); });
    return () => { active = false; };
  }, [scope, day, targets, updatedAt]);

  return scope && saved?.accountId === scope.accountId && saved.server === scope.server && saved.date === date ? saved : null;
}
