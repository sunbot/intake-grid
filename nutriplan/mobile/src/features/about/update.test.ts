import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type LatestRelease, updateRow, updateState, versionLabel } from './update.ts';

const FALLBACK = 'https://github.com/sunbot/intake-grid/releases/download/android-latest/IntakeGrid.apk';
const latest: LatestRelease = {
  versionName: '1.2.0', versionCode: 70, commit: 'a'.repeat(40), tag: 'android-v1.2.0-build70',
  apkUrl: 'https://github.com/sunbot/intake-grid/releases/download/android-v1.2.0-build70/IntakeGrid.apk',
  releaseUrl: 'https://github.com/sunbot/intake-grid/releases/tag/android-v1.2.0-build70', publishedAt: '2026-12-20T10:00:00Z',
  notes: ['Version the Android app (#124)'],
};

test('the build number decides: older is an update, equal is current, newer is a test build', () => {
  assert.equal(updateState('android', 64, latest).kind, 'available');
  assert.equal(updateState('android', 70, latest).kind, 'current');
  assert.equal(updateState('android', 71, latest).kind, 'ahead');
});

test('no answer from the server claims nothing; web and development builds are offered the newest', () => {
  assert.equal(updateState('android', 64, null).kind, 'unknown');
  assert.equal(updateState('android', 64, undefined).kind, 'unknown');
  assert.equal(updateState('web', null, latest).kind, 'offer');
  assert.equal(updateState('android', null, latest).kind, 'offer');
});

test('the row names the version and links to that exact build, or to latest when it can’t check', () => {
  assert.equal(versionLabel(latest), '1.2.0 (build 70)');
  const update = updateRow(updateState('android', 64, latest), 'android', FALLBACK);
  assert.deepEqual([update.title, update.url, update.showNotes], ['Update to version 1.2.0 (build 70)', latest.apkUrl, true]);
  const current = updateRow(updateState('android', 70, latest), 'android', FALLBACK);
  assert.equal(current.title, 'You’re up to date');
  assert.match(current.hint, /1\.2\.0 \(build 70\) is the newest/);
  assert.equal(current.showNotes, false);
  assert.equal(updateRow(updateState('android', 71, latest), 'android', FALLBACK).title, 'You have a test build');
  const web = updateRow(updateState('web', null, latest), 'web', FALLBACK);
  assert.deepEqual([web.title, web.url], ['Get the Android app', latest.apkUrl]);
  assert.match(web.hint, /^Version 1\.2\.0 \(build 70\)\./);
  const offline = updateRow(updateState('android', 64, null), 'android', FALLBACK);
  assert.deepEqual([offline.title, offline.url, offline.showNotes], ['Update the Android app', FALLBACK, false]);
  assert.equal(updateRow({ kind: 'unknown' }, 'web', FALLBACK).title, 'Get the Android app');
});
