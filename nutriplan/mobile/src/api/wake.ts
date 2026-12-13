import { useSyncExternalStore } from 'react';

export const WAKING_AFTER_MS = 5_000;
export const READ_TIMEOUT_MS = 90_000;
export const RETRY_DELAYS_MS = [2_000, 4_000, 8_000, 12_000, 16_000, 20_000];

export const looksAsleep = (status: number) => status === 502 || status === 503 || status === 504;
export const isRead = (method?: string) => !method || method.toUpperCase() === 'GET';

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish);
  });
}

/** One deadline covers token retrieval, fetch, body parsing and every backoff. Writes bypass wake retries. */
export async function withWakeRetry<T>(
  attempt: (signal?: AbortSignal | null) => Promise<T>,
  opts: { method?: string; offline?: () => boolean; sleep?: typeof wait; signal?: AbortSignal | null },
): Promise<T> {
  if (!isRead(opts.method)) return attempt(opts.signal);

  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => controller.abort();
  const cancelled = () => Object.assign(new Error('Request cancelled.'), { name: 'AbortError' });
  if (opts.signal?.aborted) throw cancelled();
  opts.signal?.addEventListener('abort', cancel);

  let timedOut = false;
  const deadline = setTimeout(() => {
    timedOut = true;
    cancel();
  }, READ_TIMEOUT_MS);

  // Settle even if a platform operation (such as getting a token) ignores the signal.
  const stopped = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(timedOut
      ? new Error('The server took too long to respond. Please try again.')
      : cancelled()), { once: true });
  });
  try {
    for (let i = 0; ; i++) {
      try {
        return await Promise.race([attempt(signal), stopped]);
      } catch (e) {
        const error = e as { status?: unknown; reason?: string } | null;
        if (signal.aborted || opts.offline?.() || i >= RETRY_DELAYS_MS.length ||
          typeof error?.status !== 'number' || !looksAsleep(error.status) || error.reason) throw e;
        await Promise.race([(opts.sleep ?? wait)(RETRY_DELAYS_MS[i], signal), stopped]);
        if (signal.aborted) throw cancelled();
      }
    }
  } finally {
    clearTimeout(deadline);
    opts.signal?.removeEventListener('abort', cancel);
  }
}

// ── Slow read banner state ────────────────────────────────────────────────────────────────
let slow = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => slow > 0;

/** Marks a read as in flight; if it is still running after WAKING_AFTER_MS the banner shows. Call the result when it ends. */
export function trackRead(after = WAKING_AFTER_MS): () => void {
  let counted = false;
  const timer = setTimeout(() => { counted = true; slow++; emit(); }, after);
  return () => {
    clearTimeout(timer);
    if (counted) { counted = false; slow--; emit(); }
  };
}

export const useServerWaking = () => useSyncExternalStore(subscribe, snapshot, snapshot);
