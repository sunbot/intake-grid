// Even the gate-bypassed export runs the real entry point and Expo Router.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browser, mockApi, phone, serve } from './helpers.mjs';

test('Expo Router does not restore the invitation fragment on mobile', async (t) => {
  const server = await serve();
  t.after(() => server.close());
  const b = await browser();
  t.after(() => b.close());
  const page = await (await phone(b)).newPage();
  const code = 'AB12'.repeat(8);
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await mockApi(page, {});
  await page.goto(server.url + '/#invite=' + code);
  await page.waitForFunction(() => document.body.innerText.length > 0);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('pendingInvitation')), code);
  assert.equal(new URL(page.url()).hash, '');
  assert.ok(requests.every((url) => !url.includes(code)));
});
