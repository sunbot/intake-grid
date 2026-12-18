import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Account, Invitation } from '../../api/types.ts';
import { initialsOf, invitationRow, memberRow, sortMembers, splitInvitations } from './invitations.ts';

const now = new Date(2026, 11, 18, 9, 0);
const base: Invitation = { id: '66a2e446-0000-0000-0000-000000000000', createdAt: '2026-12-16T00:00:00Z', expiresAt: new Date(2026, 11, 28, 18, 3, 32).toISOString(),
  accepted: false, revoked: false, status: 'Pending', accessExpiresAt: null };
const jess = { id: 'u1', displayName: 'Jess', email: 'jess@example.com' };

test('a pending invitation shows when it can last be used, without seconds, and can be cancelled', () => {
  const row = invitationRow(base, [], now);
  assert.equal(row.title, 'Not used yet');
  assert.match(row.detail, /^Use by Dec 28, 6:03\s?PM · Code 66a2e446$/);
  assert.equal(row.canRevoke, true);
});

test('a used invitation says who joined and when, not its old deadline', () => {
  const row = invitationRow({ ...base, status: 'Redeemed', accepted: true, acceptedBy: 'u1', acceptedAt: new Date(2026, 11, 16, 10).toISOString() }, [jess], now);
  assert.equal(row.title, 'Used by Jess');
  assert.equal(row.detail, 'Joined Dec 16 · Code 66a2e446');
  assert.equal(row.canRevoke, false);
  assert.doesNotMatch(row.detail, /Dec 28/);
  // From an older server, or a person no longer listed: still plain words.
  assert.equal(invitationRow({ ...base, status: 'Redeemed', accepted: true }, [], now).title, 'Used');
});

test('cancelled and expired invitations say what happened in words', () => {
  assert.deepEqual([invitationRow({ ...base, status: 'Revoked', revoked: true }, [], now).title, invitationRow({ ...base, status: 'Revoked' }, [], now).detail],
    ['Cancelled', 'Cancelled before anyone used it · Code 66a2e446']);
  const expired = invitationRow({ ...base, status: 'Expired', expiresAt: new Date(2026, 11, 5, 22, 35).toISOString() }, [], now);
  assert.equal(expired.title, 'Expired unused');
  assert.equal(expired.detail, 'Nobody used it by Dec 5 · Code 66a2e446');
});

test('another year is named; access limits show on pending invitations', () => {
  const row = invitationRow({ ...base, expiresAt: new Date(2027, 0, 2, 9, 0).toISOString(), accessExpiresAt: new Date(2027, 1, 1).toISOString() }, [], now);
  assert.match(row.detail, /^Use by Jan 2, 2027, 9:00\s?AM · access ends Feb 1, 2027 · Code/);
});

test('only invitations still waiting show by default', () => {
  const { open, past } = splitInvitations([base, { ...base, id: 'b', status: 'Revoked' }, { ...base, id: 'c', status: 'Redeemed' }]);
  assert.deepEqual(open.map((i) => i.id), [base.id]);
  assert.deepEqual(past.map((i) => i.id), ['b', 'c']);
});

const account = (over: Partial<Account>): Account => ({ id: 'x', displayName: 'Nathan Cockram', email: 'n@example.com', role: 'Member', accessExpiresAt: null,
  isActive: true, createdAt: '2026-12-01T00:00:00Z', lastLoginAt: null, ...over });

test('members show initials and their access in words; the owner can never be turned off here', () => {
  assert.deepEqual([initialsOf('Nathan Cockram'), initialsOf('Jessica'), initialsOf('jess.marie@example.com'), initialsOf('')], ['NC', 'J', 'JM', '?']);
  const me = { id: 'owner' };
  const owner = memberRow(account({ id: 'owner', role: 'Owner', displayName: 'Angela Sun' }), me, now);
  assert.deepEqual([owner.status, owner.canChange, owner.initials], ['You', false, 'AS']);
  assert.equal(memberRow(account({ id: 'other-owner', role: 'Owner' }), me, now).canChange, false);
  assert.deepEqual(Object.values((({ status, canChange, isActive }) => ({ status, canChange, isActive }))(memberRow(account({}), me, now))), ['Active member', true, true]);
  assert.equal(memberRow(account({ isActive: false }), me, now).status, 'Access off');
  assert.equal(memberRow(account({ accessExpiresAt: new Date(2027, 2, 1).toISOString() }), me, now).status, 'Active member · access ends Mar 1, 2027');
  const ended = memberRow(account({ accessExpiresAt: new Date(2026, 11, 1).toISOString() }), me, now);
  assert.deepEqual([ended.status, ended.canChange, ended.isActive], ['Access ended Dec 1', false, false]);
});

test('the owner is listed first, then everyone by name', () => {
  const list = sortMembers([account({ id: 'b', displayName: 'Nathan' }), account({ id: 'o', role: 'Owner', displayName: 'Zed' }), account({ id: 'a', displayName: 'Jessica' })]);
  assert.deepEqual(list.map((a) => a.id), ['o', 'a', 'b']);
});
