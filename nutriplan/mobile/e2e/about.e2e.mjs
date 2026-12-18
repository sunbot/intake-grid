// Settings → About on the web: shows the app version and source commit, never an Android build number (issue #91),
// and its copy button is a full-size touch target.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { browser, mockApi, phone, serve } from './helpers.mjs';

let server, b;
before(async () => { server = await serve(); b = await browser(); });
after(async () => { await b?.close(); await server?.close(); });

test('About shows the web build without an Android build number', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await mockApi(p, {});
  await p.goto(server.url + '/settings');
  const summary = p.getByTestId('build-summary');
  await summary.waitFor({ timeout: 10000 });
  const text = await summary.innerText();
  assert.match(text, /^Version \d+\.\d+\.\d+ · ([0-9a-f]{7}|commit not recorded)$/);
  assert.doesNotMatch(text, /build \d/);
  const copy = p.getByRole('button', { name: 'Copy build details' });
  const box = await copy.boundingBox();
  assert.ok(box && box.height >= 48, `copy button is ${box?.height}px tall`);
  await ctx.close();
});

test('Settings offers the Android app download, so nobody has to send the APK around', async () => {
  const ctx = await phone(b);
  const p = await ctx.newPage();
  await mockApi(p, {});
  // Don't fetch the real APK: record where the download goes.
  await ctx.route('https://github.com/**', (route) => route.fulfill({ status: 200, body: 'apk' }));
  await p.goto(server.url + '/settings');
  const row = p.getByRole('button', { name: /^Get the Android app/ });
  await row.waitFor({ timeout: 10000 });
  const box = await row.boundingBox();
  assert.ok(box && box.height >= 48, `row is ${box?.height}px tall`);
  const [opened] = await Promise.all([ctx.waitForEvent('page'), row.click()]);
  assert.equal(opened.url(), 'https://github.com/sunbot/intake-grid/releases/download/android-latest/IntakeGrid.apk');
  await ctx.close();
});
