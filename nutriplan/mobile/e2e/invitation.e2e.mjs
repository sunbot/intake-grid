import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { browser, DIST, mockApi, phone, serve } from './helpers.mjs';

let server, b;
before(async () => { server = await serve(DIST + '/auth'); b = await browser(); });
after(async () => { await b?.close(); await server?.close(); });
const code = 'AB12'.repeat(8);
const email = 'member@example.com';

async function openSignIn(t) {
  const context = await phone(b);
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === server.url) return route.continue();
    if (url.pathname.endsWith('/accounts:lookup'))
      return route.fulfill({ json: { users: [{ localId: 'test', email, emailVerified: true, providerUserInfo: [] }] } });
    return route.abort();
  });
  return page;
}

// Simulate the Firebase session after returning from Google. The next document uses the real
// SDK's IndexedDB restore path, with a dummy identity and all external traffic intercepted.
async function seedSession(page) {
  await page.evaluate(async (email) => {
    const now = Math.floor(Date.now() / 1000);
    const payload = btoa(JSON.stringify({ iat: now, exp: now + 3600, auth_time: now, sub: 'test' }));
    const value = {
      uid: 'test', email, emailVerified: true, isAnonymous: false, providerData: [],
      stsTokenManager: { refreshToken: 'local', accessToken: 'e30.' + payload + '.mock', expirationTime: Date.now() + 3600000 },
      apiKey: 'test', appName: '[DEFAULT]',
    };
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('firebaseLocalStorageDb', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const tx = request.result.transaction('firebaseLocalStorage', 'readwrite');
        tx.objectStore('firebaseLocalStorage').put({ fbase_key: 'firebase:authUser:test:[DEFAULT]', value });
        tx.oncomplete = () => { request.result.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
    });
  }, email);
}

test('a mobile link survives a full sign-in reload and redemption locks account switching', async (t) => {
  const page = await openSignIn(t);
  let leaked = false;
  page.on('request', (r) => { if (r.url().includes(code)) leaked = true; });
  let redeemed = false;
  const release = Promise.withResolvers();
  const calls = await mockApi(page, {
    'GET /api/account/session': () => ({ state: redeemed ? 'Expired' : 'NotInvited', subject: 'test', message: 'Test account' }),
    'POST /api/account/redeem': async () => { await release.promise; redeemed = true; return [204]; },
  });
  await page.goto(server.url + '/#invite=' + code);
  await page.getByText(/Invitation ready/).first().waitFor();
  assert.equal(new URL(page.url()).hash, '');
  await seedSession(page);
  await page.reload();
  const submitted = page.waitForRequest('**/api/account/redeem');
  await page.getByText('Redeem invitation', { exact: true }).first().click();
  await submitted;
  try {
    assert.equal(await page.getByRole('button', { name: 'Use a different account' }).isDisabled(), true);
    assert.equal(await page.getByRole('button', { name: 'Try again' }).isDisabled(), true);
    assert.deepEqual(JSON.parse(calls.find((c) => c.path.endsWith('/redeem')).body), { code });
  } finally { release.resolve(); }
  await page.getByText('Access expired', { exact: true }).first().waitFor();
  assert.equal(await page.evaluate(() => sessionStorage.getItem('pendingInvitation')), null);
  assert.equal(leaked, false);
});

test('active sessions strip incoming links and an invitation code is shown once, in the sheet', async (t) => {
  const page = await openSignIn(t);
  let attempt = 0;
  const invitation = () => ({ id: 'test-id', status: 'Pending', expiresAt: new Date(Date.now() + 3600000).toISOString() });
  const calls = await mockApi(page, {
    'GET /api/account/session': () => ({ state: 'Active', user: { id: 'owner', role: 'Owner', displayName: 'Owner' } }),
    'GET /api/account/users': () => [200, []],
    'GET /api/account/invitations': () => [200, attempt ? [invitation()] : []],
    'POST /api/account/codes': () => ++attempt === 2 ? [429, { title: 'Try later' }] : { invitation: invitation(), code },
  });
  await page.goto(server.url);
  await page.getByText('Continue with Google', { exact: true }).first().waitFor();
  await seedSession(page);
  await page.goto(server.url + '/people');
  const open = page.getByRole('button', { name: 'Create invitation' }).first();
  await open.waitFor();
  await page.evaluate((code) => { location.hash = 'invite=' + code; }, code);
  await page.getByText(/already have access/).first().waitFor();
  assert.equal(new URL(page.url()).hash, '');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('pendingInvitation')), null);
  assert.ok(!calls.some((c) => c.path.endsWith('/redeem')));

  const sheetCreate = page.getByTestId('bottom-sheet').getByRole('button', { name: 'Create invitation' });
  const copy = page.getByText('Copy invitation link', { exact: true }).first();
  await open.click();
  await page.getByText('Invitation can be used for', { exact: true }).first().waitFor();
  await page.getByText('1 week', { exact: true }).first().click();
  await page.getByText('90 days', { exact: true }).first().click();
  await sheetCreate.click();
  await copy.waitFor();
  const body = JSON.parse(calls.find((c) => c.path === '/api/account/codes').body);
  assert.equal(body.hours, 168);
  assert.ok(Math.abs(Date.parse(body.accessExpiresAt) - (Date.now() + 90 * 86400000)) < 120000);
  await page.getByText(code, { exact: true }).first().waitFor();
  await page.getByText('Done', { exact: true }).first().click();
  // Shown once: closing the sheet forgets the code.
  await page.getByTestId('bottom-sheet').waitFor({ state: 'detached' });
  assert.equal(await page.getByText(code, { exact: true }).count(), 0);
  await open.click();
  await sheetCreate.click();
  await page.getByText('Try later', { exact: true }).first().waitFor();
  assert.equal(await copy.isVisible(), false);
});

test('People & access: members and invitations in words, history in a sheet, access changes confirmed', async (t) => {
  const page = await openSignIn(t);
  const soon = new Date(Date.now() + 2 * 86400000).toISOString();
  const past = new Date(Date.now() - 5 * 86400000).toISOString();
  const member = (id, displayName, isActive) => ({ id, displayName, email: `${id}@example.com`, role: 'Member', isActive, accessExpiresAt: null, createdAt: past, lastLoginAt: null });
  const calls = await mockApi(page, {
    'GET /api/account/session': () => ({ state: 'Active', user: { id: 'owner', role: 'Owner', displayName: 'Angela Sun', email: 'owner@example.com', isActive: true } }),
    'GET /api/account/users': () => [200, [member('nate', 'Nathan Cockram', false), { ...member('owner', 'Angela Sun', true), role: 'Owner' }, member('jess', 'Jessica', true)]],
    'GET /api/account/invitations': () => [200, [
      { id: '66a2e446-a', status: 'Pending', expiresAt: soon, accessExpiresAt: null },
      { id: '101bde54-b', status: 'Redeemed', expiresAt: soon, accessExpiresAt: null, acceptedBy: 'jess', acceptedAt: past },
      { id: 'bac1a2c3-c', status: 'Revoked', expiresAt: past, accessExpiresAt: null },
      { id: 'bc775a30-d', status: 'Expired', expiresAt: past, accessExpiresAt: null },
    ]],
    'GET /api/account/ai-usage': () => [200, { month: '2026-12-01', monthlyLimitUsd: null, estimatedUsd: 0.24, paused: false,
      rows: [{ feature: 'Interpretation', model: 'test-model', calls: 2, failures: 0, elapsedMs: 3000, inputTokens: 10, outputTokens: 5, estimatedUsd: 0.01, unpriced: 0 }],
      dailyUserLimitUsd: 0.5,
      people: [{ userId: 'nate', name: 'Nathan Cockram', calls: 40, estimatedUsd: 0.62, todayUsd: 0.51 },
        { userId: 'jess', name: 'Jessica', calls: 1, estimatedUsd: 0.002, todayUsd: 0 }] }],
    'DELETE /api/account/invitations/66a2e446-a': () => [204, null],
    'POST /api/account/users/jess/active': () => member('jess', 'Jessica', false),
    'POST /api/account/users/nate/active': () => member('nate', 'Nathan Cockram', true),
  });
  await page.goto(server.url);
  await page.getByText('Continue with Google', { exact: true }).first().waitFor();
  await seedSession(page);

  // Settings links to the page with a summary; the old refresh button is gone.
  await page.goto(server.url + '/settings');
  // The AI usage report opens on demand and folds back to one line.
  await page.getByRole('button', { name: 'Show AI usage' }).click();
  await page.getByText('2 calls · 0 failed · 1500 ms average').waitFor();
  // Per person, with today's spend against the daily allowance, said in words when it's used up.
  await page.getByText('Daily allowance $0.50 per person', { exact: false }).waitFor();
  await page.getByText('Nathan Cockram · $0.62000').waitFor();
  await page.getByText('40 calls · today $0.51 of $0.50 · allowance used').waitFor();
  await page.getByText('1 call · today $0.00 of $0.50', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Hide AI usage' }).click();
  assert.equal(await page.getByText('2 calls · 0 failed · 1500 ms average').count(), 0, 'closed');
  await page.getByText('2026-12 UTC · $0.24000 estimated').waitFor();
  await page.getByText('3 members · 1 pending invitation', { exact: true }).first().click();
  await page.getByLabel('Members: 3').first().waitFor();
  await page.getByLabel('Pending invitations: 1').first().waitFor();
  assert.equal(await page.getByText(/Refresh people/).count(), 0);

  // The owner is first, marked in words, and has no way to be turned off.
  await page.getByText('You', { exact: true }).first().waitFor();
  await page.getByText('Owner', { exact: true }).first().waitFor();
  assert.equal(await page.getByRole('button', { name: 'Options for Angela Sun' }).count(), 0);
  await page.getByText('Access off', { exact: true }).first().waitFor();

  await page.getByText(/^Use by .* · Code 66a2e446$/).first().waitFor();
  assert.equal(await page.getByText('Used by Jessica', { exact: true }).count(), 0);
  await page.getByText('Invitation history', { exact: true }).first().click();
  await page.getByText('Used by Jessica', { exact: true }).first().waitFor();
  await page.getByText('Cancelled before anyone used it · Code bac1a2c3', { exact: true }).first().waitFor();
  await page.getByText('Expired unused', { exact: true }).first().waitFor();
  const text = await page.locator('body').innerText();
  assert.doesNotMatch(text, /deadline/i);
  assert.doesNotMatch(text, /\d:\d\d:\d\d/);
  await page.getByRole('button', { name: 'Close' }).last().click();
  await page.getByTestId('bottom-sheet').waitFor({ state: 'detached' });

  await page.getByText('Revoke', { exact: true }).first().click();
  await expectCall(calls, 'DELETE', '/api/account/invitations/66a2e446-a');

  // Revoking someone's access asks first; restoring doesn't.
  await page.getByRole('button', { name: 'Options for Jessica' }).click();
  await page.getByText('Revoke access', { exact: true }).first().click();
  await page.getByText('Revoke Jessica’s access?', { exact: true }).first().waitFor();
  assert.ok(!calls.some((c) => c.path === '/api/account/users/jess/active'));
  await page.getByTestId('bottom-sheet').last().getByText('Revoke access', { exact: true }).click();
  await expectCall(calls, 'POST', '/api/account/users/jess/active');
  assert.equal(JSON.parse(calls.find((c) => c.path === '/api/account/users/jess/active').body).active, false);
  await page.getByText('Jessica can no longer sign in.', { exact: true }).first().waitFor();

  await page.getByRole('button', { name: 'Options for Nathan Cockram' }).click();
  await page.getByText('Restore access', { exact: true }).first().click();
  await expectCall(calls, 'POST', '/api/account/users/nate/active');
  assert.equal(JSON.parse(calls.find((c) => c.path === '/api/account/users/nate/active').body).active, true);
});

async function expectCall(calls, method, path) {
  for (let i = 0; i < 50 && !calls.some((c) => c.method === method && c.path === path); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(calls.some((c) => c.method === method && c.path === path), `${method} ${path} was called`);
}
