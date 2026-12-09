/** What the About card says about a build: Settings must match the APK's own metadata and never invent a build number. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildInfo } from './buildInfo.ts';

const SHA = '818b134a2f0c9d1e5b6a7c8d9e0f1a2b3c4d5e6f';

test('a CI Android build shows version, build number and short commit', () => {
  const b = buildInfo({ platform: 'android', appVersion: '1.0.0', androidVersionCode: 38, env: { gitSha: SHA, buildNumber: '38', buildId: '123.1', buildRef: 'master' } });
  assert.equal(b.summary, 'Version 1.0.0 · build 38 · 818b134');
  assert.equal(b.androidBuild, 38);
  assert.equal(b.commit, SHA);
  assert.equal(b.isDevelopment, false);
  assert.equal(b.mismatch, null);
  assert.equal(b.details, ['Intake Grid 1.0.0', 'Platform: android', 'Android build: 38', `Commit: ${SHA}`, 'CI run: 123.1 (master)'].join('\n'));
});

test('web never shows an Android build number, even if one leaked into the bundle', () => {
  const b = buildInfo({ platform: 'web', appVersion: '1.0.0', androidVersionCode: 38, env: { gitSha: SHA, buildNumber: '38' } });
  assert.equal(b.androidBuild, null);
  assert.equal(b.summary, 'Version 1.0.0 · 818b134');
  assert.doesNotMatch(b.details, /Android|build 38/);
});

test('a build without a recorded commit says so instead of inventing one', () => {
  const b = buildInfo({ platform: 'android', appVersion: '1.0.0', androidVersionCode: 1, env: {} });
  assert.equal(b.isDevelopment, true);
  assert.equal(b.commit, null);
  assert.equal(b.summary, 'Version 1.0.0 · build 1 · commit not recorded');
  assert.match(b.details, /Commit: not recorded \(usually a local or development build\)/);
  assert.doesNotMatch(b.details, /CI run/);
});

test('a malformed commit value is not shown as a commit', () => {
  for (const gitSha of ['', '  ', 'abc', 'not-a-sha-at-all', '$GITHUB_SHA']) {
    assert.equal(buildInfo({ platform: 'web', appVersion: '1.0.0', env: { gitSha } }).commit, null, gitSha);
  }
  assert.equal(buildInfo({ platform: 'web', appVersion: '1.0.0', env: { gitSha: ` ${SHA.toUpperCase()} ` } }).commit, SHA);
});

test('the installed versionCode wins, and a disagreeing bundle is flagged', () => {
  const b = buildInfo({ platform: 'android', appVersion: '1.0.0', androidVersionCode: 38, env: { gitSha: SHA, buildNumber: '37' } });
  assert.equal(b.androidBuild, 38);
  assert.match(b.mismatch ?? '', /app says 38, its code says 37/);
  assert.match(b.details, /mismatch/);
});

test('the bundle build number is used when the config has none; junk numbers are ignored', () => {
  assert.equal(buildInfo({ platform: 'android', appVersion: '1.0.0', androidVersionCode: null, env: { buildNumber: '41' } }).androidBuild, 41);
  for (const buildNumber of ['0', '-3', '4.5', 'abc', '']) {
    assert.equal(buildInfo({ platform: 'android', appVersion: '1.0.0', androidVersionCode: undefined, env: { buildNumber } }).androidBuild, null, buildNumber);
  }
  assert.match(buildInfo({ platform: 'android', appVersion: '1.0.0', env: {} }).details, /Android build: not recorded/);
});

test('a missing app version reads as unknown', () => {
  assert.equal(buildInfo({ platform: 'ios', appVersion: undefined, env: {} }).summary, 'Version unknown · commit not recorded');
});
