import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkVersionName, compareVersionNames, parseVersionName, releaseBody, releaseManifest, releaseNotes, releaseTag } from './release.ts';

test('version names are plain x.y.z', () => {
  assert.deepEqual(parseVersionName('1.1.0'), [1, 1, 0]);
  assert.deepEqual(parseVersionName(' 10.0.12 '), [10, 0, 12]);
  for (const bad of ['1.1', 'v1.1.0', '1.1.0-beta', '01.1.0', '1.1.0.0', '', 'a.b.c']) assert.equal(parseVersionName(bad), null, bad);
});

test('versions compare by number, not as text', () => {
  assert.ok(compareVersionNames('1.10.0', '1.9.3') > 0);
  assert.ok(compareVersionNames('1.1.0', '1.1.1') < 0);
  assert.equal(compareVersionNames('2.0.0', '2.0.0'), 0);
});

test('a version name may stay or go up, never down, and must be valid', () => {
  assert.deepEqual(checkVersionName('1.1.0', null), { ok: true });
  assert.deepEqual(checkVersionName('1.1.0', { versionName: '1.1.0' }), { ok: true }, 'same version, next build');
  assert.deepEqual(checkVersionName('1.2.0', { versionName: '1.1.0' }), { ok: true });
  const down = checkVersionName('1.0.9', { versionName: '1.1.0' });
  assert.equal(down.ok, false);
  assert.match(down.ok ? '' : down.message, /lower than the published 1\.1\.0/);
  assert.equal(checkVersionName('1.1', null).ok, false);
});

test('the permanent tag names version and build', () => {
  assert.equal(releaseTag('1.1.0', 64), 'android-v1.1.0-build64');
});

const rec = (subject: string, body = '') => `${subject}\x1f${body}\x1e\n`;

test('release notes list merged pull requests by title and direct commits by subject, skipping branch merges', () => {
  const log = rec('Merge pull request #124 from sunbot/claude/android-versioning', 'Version the Android app\n\nlonger text') +
    rec('Fix a typo in DEPLOY.md') +
    rec("Merge branch 'master' into claude/x") +
    rec('Merge remote-tracking branch \'origin/master\' into y') +
    rec('Merge pull request #123 from sunbot/claude/ask-review-121-fixes', 'Ask: fix review 121 findings') +
    rec('Fix a typo in DEPLOY.md');
  assert.deepEqual(releaseNotes(log), ['Version the Android app (#124)', 'Fix a typo in DEPLOY.md', 'Ask: fix review 121 findings (#123)']);
  assert.deepEqual(releaseNotes(''), []);
  assert.deepEqual(releaseNotes(rec('Merge pull request #9 from a/b')), ['Pull request (#9)'], 'a PR without a title still counts');
});

test('long release notes are capped with a count', () => {
  const log = Array.from({ length: 25 }, (_, i) => rec(`Change ${i + 1}`)).join('');
  const notes = releaseNotes(log, 20);
  assert.equal(notes.length, 20);
  assert.equal(notes[19], '…and 6 more changes');
});

test('the manifest links to the exact APK, and the release page says what About should show', () => {
  const m = releaseManifest({ versionName: '1.1.0', versionCode: 64, commit: 'f834fbc5ed6d2e00e2f5adf39f42bc39ef5f4b25', tag: 'android-v1.1.0-build64',
    repository: 'sunbot/intake-grid', publishedAt: '2026-12-19T12:00:00Z', notes: ['Version the Android app (#124)'] });
  assert.equal(m.apkUrl, 'https://github.com/sunbot/intake-grid/releases/download/android-v1.1.0-build64/IntakeGrid.apk');
  assert.equal(m.releaseUrl, 'https://github.com/sunbot/intake-grid/releases/tag/android-v1.1.0-build64');
  const body = releaseBody(m, null);
  assert.match(body, /`Version 1\.1\.0 \(build 64\) · f834fbc`/);
  assert.match(body, /- Version the Android app \(#124\)/);
  assert.match(releaseBody({ ...m, notes: [] }, 'claude/x'), /test build from `claude\/x`[\s\S]*No changes since the previous build/);
});
