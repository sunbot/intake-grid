import { useSyncExternalStore } from 'react';

/**
 * Free hosting sleeps when idle: the first request after a break can take about a minute (Render wakes the server, Neon the
 * database). Instead of a blank screen or an error, reads (GET) wait and retry on their own while a banner says what is
 * happening. Writes are never retried automatically: a retried save could double-save, and they already say "wait a minute".
 */

/** A read this slow (in total, retries included) is probably a sleeping server, not a slow screen. */
export const WAKING_AFTER_MS = 5_000;
/** About a minute and a half of patience in total: longer than a cold start takes. */
export const RETRY_DELAYS_MS = [2_000, 4_000, 8_000, 12_000, 16_000, 20_000];

/**
 * A gateway saying the app is not up yet (502/503/504). A request that gets no answer at all (status 0: no connection, a
 * dropped link) is not retried: that is usually your connection, and it should say so at once. A server that is simply
 * still booting holds the request, which the banner covers.
 */
export const looksAsleep = (status: number) => status === 502 || status === 503 || status === 504;

export const isRead = (method?: string) => !method || method.toUpperCase() === 'GET';

/**
 * Runs `attempt`, and for a read that fails because the server looks asleep waits and tries again (up to RETRY_DELAYS_MS).
 * Offline is not "asleep": it fails straight away. Anything else (a real error answer) is returned as it is.
 */
export async function withWakeRetry<T>(
  attempt: () => Promise<T>,
  opts: { method?: string; offline?: () => boolean; sleep?: (ms: number) => Promise<void>; signal?: AbortSignal | null },
): Promise<T> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let i = 0; ; i++) {
    try {
      return await attempt();
    } catch (e) {
      const status = (e as { status?: unknown })?.status;
      const retry = isRead(opts.method) && typeof status === 'number' && looksAsleep(status)
        && i < RETRY_DELAYS_MS.length && !opts.offline?.() && !opts.signal?.aborted;
      if (!retry) throw e;
      await sleep(RETRY_DELAYS_MS[i]);
      if (opts.signal?.aborted) throw e;
    }
  }
}

// ── "Waking the server up" banner state ────────────────────────────────────────────────────────────────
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
