import { useEffect, useState } from 'react';

/** The value, once it has stopped changing for `ms` (so remote searches don't fire on every keystroke). */
export function useDebounced<T>(value: T, ms = 500): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

/** How long typing must pause before your own foods are searched: short enough to feel instant, long enough to skip most keystrokes. */
export const SEARCH_PAUSE_MS = 250;
