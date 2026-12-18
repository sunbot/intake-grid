import assert from 'node:assert/strict';
import { test } from 'node:test';
import { invitationCode, takeInvitation, clearInvitation } from './invitation.ts';

test('accept a pasted link or code and reject malformed codes', () => {
  const code = 'ab12'.repeat(8);
  assert.equal(invitationCode(' ' + code + ' '), code.toUpperCase());
  assert.equal(invitationCode('https://example.org/#invite=' + code), code.toUpperCase());
  for (const input of ['', 'short', code + 'a', code + '?next=other', 'g'.repeat(32)]) assert.equal(invitationCode(input), '');
});

test('remove the fragment and keep the pending code only in tab storage and memory', () => {
  const code = 'AB12'.repeat(8);
  const items = new Map<string, string>();
  const location = { hash: '#invite=' + code, pathname: '/', search: '' };
  Object.assign(globalThis, { window: {
    location,
    history: { replaceState: () => { location.hash = ''; } },
    sessionStorage: { getItem: items.get.bind(items), setItem: items.set.bind(items), removeItem: items.delete.bind(items) },
  } });
  try {
    assert.equal(takeInvitation(), code);
    assert.equal(location.hash, '');
    assert.equal(items.get('pendingInvitation'), code);
    clearInvitation();
    assert.equal(items.size, 0);
    assert.equal(takeInvitation(), '');
  } finally { Reflect.deleteProperty(globalThis, 'window'); }
});
