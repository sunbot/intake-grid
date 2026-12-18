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

test('active sessions strip incoming links and owners cannot share stale invitations', async (t) => {
  const page = await openSignIn(t);
  let attempt = 0;
  let status = 'Pending';
  const invitation = () => ({ id: 'test-id', status, expiresAt: new Date(Date.now() + 3600000).toISOString() });
  const calls = await mockApi(page, {
    'GET /api/account/session': () => ({ state: 'Active', user: { id: 'owner', role: 'Owner', displayName: 'Owner' } }),
    'GET /api/account/users': () => [200, []],
    'GET /api/account/invitations': () => [200, attempt ? [invitation()] : []],
    'POST /api/account/codes': () => ++attempt === 2 ? [429, { title: 'Try later' }] : { invitation: invitation(), code },
  });
  await page.goto(server.url);
  await page.getByText('Continue with Google', { exact: true }).first().waitFor();
  await seedSession(page);
  await page.goto(server.url + '/settings');
  const create = page.getByText('Create invitation', { exact: true }).first();
  const copy = page.getByText('Copy invitation link', { exact: true }).first();
  await create.waitFor();
  await page.evaluate((code) => { location.hash = 'invite=' + code; }, code);
  await page.getByText(/already have access/).first().waitFor();
  assert.equal(new URL(page.url()).hash, '');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('pendingInvitation')), null);
  assert.ok(!calls.some((c) => c.path.endsWith('/redeem')));

  await create.click();
  await copy.waitFor();
  await create.click();
  await page.getByText('Try later', { exact: true }).first().waitFor();
  assert.equal(await copy.isVisible(), false);
  await create.click();
  await copy.waitFor();
  status = 'Revoked';
  await page.getByText('Refresh people and invitations', { exact: true }).first().click();
  await page.getByText('Show past invitations (1)', { exact: true }).first().click();
  await page.getByText('Cancelled', { exact: true }).first().waitFor();
  assert.equal(await copy.isVisible(), false);
});


test('the invitation list says what happened in words, with past invitations folded away', async (t) => {
  const page = await openSignIn(t);
  const soon = new Date(Date.now() + 2 * 86400000).toISOString();
  const past = new Date(Date.now() - 5 * 86400000).toISOString();
  const calls = await mockApi(page, {
    'GET /api/account/session': () => ({ state: 'Active', user: { id: 'owner', role: 'Owner', displayName: 'Owner' } }),
    'GET /api/account/users': () => [200, [{ id: 'jess', displayName: 'Jess', email: 'jess@example.com', role: 'Member', isActive: true, accessExpiresAt: null }]],
    'GET /api/account/invitations': () => [200, [
      { id: '66a2e446-a', status: 'Pending', expiresAt: soon, accessExpiresAt: null },
      { id: '101bde54-b', status: 'Redeemed', expiresAt: soon, accessExpiresAt: null, acceptedBy: 'jess', acceptedAt: past },
      { id: 'bac1a2c3-c', status: 'Revoked', expiresAt: past, accessExpiresAt: null },
      { id: 'bc775a30-d', status: 'Expired', expiresAt: past, accessExpiresAt: null },
    ]],
    'DELETE /api/account/invitations/66a2e446-a': () => [204, null],
  });
  await page.goto(server.url);
  await page.getByText('Continue with Google', { exact: true }).first().waitFor();
  await seedSession(page);
  await page.goto(server.url + '/settings');
  await page.getByText('Not used yet', { exact: true }).first().waitFor();
  await page.getByText(/^Use by .* · Code 66a2e446$/).first().waitFor();
  // History is folded away; nothing reads "deadline" or shows seconds.
  assert.equal(await page.getByText('Used by Jess', { exact: true }).count(), 0);
  await page.getByText('Show past invitations (3)', { exact: true }).first().click();
  await page.getByText('Used by Jess', { exact: true }).first().waitFor();
  await page.getByText('Cancelled before anyone used it · Code bac1a2c3', { exact: true }).first().waitFor();
  await page.getByText('Expired unused', { exact: true }).first().waitFor();
  const text = await page.locator('body').innerText();
  assert.doesNotMatch(text, /deadline/i);
  assert.doesNotMatch(text, /\d:\d\d:\d\d/);
  await page.getByText('Hide past invitations', { exact: true }).first().click();
  assert.equal(await page.getByText('Used by Jess', { exact: true }).count(), 0);
  await page.getByRole('button', { name: /^Cancel invitation: Use by .* · Code 66a2e446$/ }).first().click();
  await expectCall(calls, 'DELETE', '/api/account/invitations/66a2e446-a');
});

async function expectCall(calls, method, path) {
  for (let i = 0; i < 50 && !calls.some((c) => c.method === method && c.path === path); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(calls.some((c) => c.method === method && c.path === path), `${method} ${path} was called`);
}
