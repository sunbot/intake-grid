/**
 * Guard: voice input on Android needs RECORD_AUDIO in the built app. A plugin option such as expo-image-picker's
 * `microphonePermission: false` doesn't just skip the permission, it strips it from the manifest
 * (`tools:node="remove"`) for every library, so the microphone could never be asked for and voice never worked in the
 * APK (it did on the web). Only a device shows the failure, so this checks the configuration that caused it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const app = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8')).expo;

test('the Android app asks for the microphone', () => {
  assert.ok(app.android.permissions.includes('RECORD_AUDIO'));
  assert.ok(!(app.android.blockedPermissions ?? []).some((p: string) => p.includes('RECORD_AUDIO')));
});

test('no plugin option strips the microphone permission', () => {
  for (const plugin of app.plugins) {
    if (!Array.isArray(plugin)) continue;
    const [name, options] = plugin;
    assert.notEqual(options?.microphonePermission, false, `${name} sets microphonePermission: false, which removes RECORD_AUDIO`);
  }
});
