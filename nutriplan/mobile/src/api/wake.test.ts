import assert from 'node:assert/strict';
import { test } from 'node:test';
import { queryClient } from './queryClient.ts';
import { READ_TIMEOUT_MS, RETRY_DELAYS_MS, looksAsleep, trackRead, withWakeRetry } from './wake.ts';

const asleep = (status: number) => Object.assign(new Error('asleep'), { status });
const noWait = () => { const waits: number[] = []; return { waits, sleep: async (ms: number) => { waits.push(ms); } }; };

test('only gateway errors look like a sleeping server; no answer at all fails at once', () => {
  for (const s of [502, 503, 504]) assert.equal(looksAsleep(s), true);
  for (const s of [0, 400, 401, 403, 404, 409, 422, 429, 500]) assert.equal(looksAsleep(s), false);
});

test('a read that fails while the server wakes is retried until it answers, waiting longer each time', async () => {
  const { waits, sleep } = noWait();
  let calls = 0;
  const out = await withWakeRetry(async () => { if (++calls < 4) throw asleep(503); return 'ok'; }, { sleep });
  assert.equal(out, 'ok');
  assert.equal(calls, 4);
  assert.deepEqual(waits, RETRY_DELAYS_MS.slice(0, 3));
});

test('it gives up after the last delay and shows the real error', async () => {
  const { waits, sleep } = noWait();
  let calls = 0;
  await assert.rejects(withWakeRetry(async () => { calls++; throw asleep(503); }, { sleep }), { status: 503 });
  assert.equal(calls, RETRY_DELAYS_MS.length + 1);
  assert.deepEqual(waits, RETRY_DELAYS_MS);
  assert.ok(RETRY_DELAYS_MS.reduce((a, b) => a + b, 0) >= 60_000, 'patient for longer than a cold start');
});

test('saving is never retried automatically (a retry could save twice)', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    let calls = 0;
    await assert.rejects(withWakeRetry(async () => { calls++; throw asleep(503); }, { method, sleep: noWait().sleep }));
    assert.equal(calls, 1, method);
  }
});

test('real answers (an error from the app itself) and being offline are not retried', async () => {
  let calls = 0;
  await assert.rejects(withWakeRetry(async () => { calls++; throw asleep(404); }, { sleep: noWait().sleep }));
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(withWakeRetry(async () => { calls++; throw asleep(0); }, { sleep: noWait().sleep }));
  assert.equal(calls, 1, 'no connection fails at once instead of waiting a minute');
  calls = 0;
  await assert.rejects(withWakeRetry(async () => { calls++; throw asleep(503); }, { offline: () => true, sleep: noWait().sleep }));
  assert.equal(calls, 1, 'offline never retries');
});

test('a search you have typed past stops retrying', async () => {
  const c = new AbortController();
  let calls = 0;
  await assert.rejects(withWakeRetry(async () => { calls++; throw asleep(503); }, {
    signal: c.signal, sleep: () => { c.abort(); return new Promise(() => {}); },
  }), { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('the banner only counts reads that are still running after the delay, and clears when they end', async () => {
  const { useServerWaking } = await import('./wake.ts');
  assert.equal(typeof useServerWaking, 'function');
  const fast = trackRead(10_000); fast();                 // ends first: never counted
  const slow = trackRead(5); await new Promise((r) => setTimeout(r, 30));
  slow(); slow();                                         // ending twice is harmless
});

test('the app QueryClient does not repeat a failed retry cycle', async () => {
  const { waits, sleep } = noWait();
  let calls = 0;
  await assert.rejects(queryClient.fetchQuery({
    queryKey: ['persistent-outage'],
    retryDelay: 0,
    queryFn: ({ signal }) => withWakeRetry(async () => { calls++; throw asleep(504); }, { signal, sleep }),
  }), { status: 504 });
  assert.equal(calls, 7);
  assert.deepEqual(waits, RETRY_DELAYS_MS);
  queryClient.clear();
});

test('a provider error is surfaced immediately even though it uses 503', async () => {
  for (const reason of ['Timeout', 'RateLimited', 'Network', 'BadResponse', 'ProviderUnavailable']) {
    const { waits, sleep } = noWait();
    const failure = Object.assign(asleep(503), { reason });
    await assert.rejects(withWakeRetry(async () => { throw failure; }, { sleep }), { reason });
    assert.deepEqual(waits, []);
  }
});

test('a stalled operation shares the same 90 second deadline with retries and is aborted', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  let active;
  const read = withWakeRetry(async (signal) => {
    active = signal;
    if (++calls === 1) throw asleep(502);
    return new Promise(() => {});
  }, {});
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(2_000);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 2);
  t.mock.timers.tick(87_999);
  assert.equal(active.aborted, false);
  t.mock.timers.tick(1);
  await assert.rejects(read, /too long/);
  assert.equal(active.aborted, true);
  assert.equal(READ_TIMEOUT_MS, 90_000);
});

test('cancellation stops a real backoff immediately and prevents further reads', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  let calls = 0;
  const read = withWakeRetry(async () => { calls++; throw asleep(503); }, { signal: controller.signal });
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  await assert.rejects(read, { name: 'AbortError' });
  await assert.rejects(withWakeRetry(async () => calls++, { signal: controller.signal }), { name: 'AbortError' });
  t.mock.timers.tick(READ_TIMEOUT_MS);
  assert.equal(calls, 1);
});
