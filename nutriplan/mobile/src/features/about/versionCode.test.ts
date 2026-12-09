/** CI's choice of Android versionCode: every published build must install over the previous one. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseVersionCode, highestPublishedBuild, MAX_VERSION_CODE } from './versionCode.ts';

const titles = ['Intake Grid for Android (build 37)', 'Intake Grid for Android (build 35, test build)', 'Something else', 'Notes (build x)'];

test('reads the highest build number from release titles', () => {
  assert.equal(highestPublishedBuild(titles), 37);
  assert.equal(highestPublishedBuild([]), null);
  assert.equal(highestPublishedBuild(['(build 9)', '(build 10)']), 10);
});

test('run number plus offset, accepted when not lower than any published build', () => {
  assert.deepEqual(chooseVersionCode('38', undefined, titles), { ok: true, versionCode: 38, highest: 37 });
  assert.deepEqual(chooseVersionCode('5', '40', titles), { ok: true, versionCode: 45, highest: 37 });
  assert.deepEqual(chooseVersionCode('1', '', []), { ok: true, versionCode: 1, highest: null });
});

test('a re-run of the same build number is allowed (installs over itself)', () => {
  assert.equal(chooseVersionCode('37', '0', titles).ok, true);
});

test('a number that went backwards (workflow renamed, repo moved) fails with the fix', () => {
  const r = chooseVersionCode('3', undefined, titles);
  assert.equal(r.ok, false);
  assert.match(!r.ok ? r.message : '', /lower than published build 37/);
  assert.match(!r.ok ? r.message : '', /ANDROID_VERSION_CODE_OFFSET to at least 34/);
});

test('invalid inputs fail instead of producing a versionCode', () => {
  for (const [run, off] of [['0', ''], ['abc', ''], ['', ''], ['3', '-1'], ['3', '2.5'], [undefined, undefined]] as const) {
    assert.equal(chooseVersionCode(run, off, []).ok, false, `${run}/${off}`);
  }
  assert.equal(chooseVersionCode(String(MAX_VERSION_CODE), '1', []).ok, false);
});
