import type { Account, Invitation } from '../../api/types.ts';

/** Day and time without seconds: "Dec 28, 6:03 PM" (the year only when it isn't this year's). */
export function shortTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** Day only: "Dec 16". */
export function shortDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

export type InvitationRow = {
  id: string;
  /** What happened, in words: never only a colour. */
  title: string;
  /** When, and anything else worth knowing; the short code tells invitations apart. */
  detail: string;
  canRevoke: boolean;
};

/**
 * One invitation in plain words. The deadline is when the invitation can last be used, so it is shown only while it can
 * still be used; for a used invitation the person who joined matters, and access limits belong to the person (Members).
 */
export function invitationRow(i: Invitation, members: Pick<Account, 'id' | 'displayName' | 'email'>[], now = new Date()): InvitationRow {
  const code = `Code ${i.id.slice(0, 8)}`;
  const access = i.accessExpiresAt ? ` · access ends ${shortDay(i.accessExpiresAt, now)}` : '';
  switch (i.status) {
    case 'Pending':
      return { id: i.id, title: 'Not used yet', detail: `Use by ${shortTime(i.expiresAt, now)}${access} · ${code}`, canRevoke: true };
    case 'Redeemed': {
      const who = members.find((m) => m.id === i.acceptedBy);
      const name = who ? who.displayName || who.email || 'a member' : null;
      return {
        id: i.id,
        title: name ? `Used by ${name}` : 'Used',
        detail: `${i.acceptedAt ? `Joined ${shortDay(i.acceptedAt, now)} · ` : ''}${code}`,
        canRevoke: false,
      };
    }
    case 'Revoked':
      return { id: i.id, title: 'Cancelled', detail: `Cancelled before anyone used it · ${code}`, canRevoke: false };
    case 'Expired':
      return { id: i.id, title: 'Expired unused', detail: `Nobody used it by ${shortDay(i.expiresAt, now)} · ${code}`, canRevoke: false };
  }
}

/** Invitations still waiting to be used come first and always show; the rest are history, folded away by default. */
export function splitInvitations(all: Invitation[]): { open: Invitation[]; past: Invitation[] } {
  return { open: all.filter((i) => i.status === 'Pending'), past: all.filter((i) => i.status !== 'Pending') };
}

export type MemberRow = {
  id: string;
  initials: string;
  name: string;
  /** You (the owner, also badged) · Owner · Active member · Access off · Access ends Mar 1 · Access ended Mar 1 — always words. */
  status: string;
  isOwner: boolean;
  isActive: boolean;
  /** The owner's own access, and any owner's, can't be changed here (the server refuses too). */
  canChange: boolean;
};

/** "Nathan Cockram" → "NC"; "jess@example.com" → "J". */
export function initialsOf(name: string): string {
  const words = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return ((words[0]?.[0] ?? '?') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
}

export function memberRow(a: Account, me: Pick<Account, 'id'>, now = new Date()): MemberRow {
  const name = a.displayName || a.email || 'Unnamed';
  const isOwner = a.role === 'Owner';
  const ended = a.accessExpiresAt != null && Date.parse(a.accessExpiresAt) <= now.getTime();
  const status = isOwner ? (a.id === me.id ? 'You' : 'Owner')
    : !a.isActive ? 'Access off'
    : ended ? `Access ended ${shortDay(a.accessExpiresAt!, now)}`
    : a.accessExpiresAt ? `Active member · access ends ${shortDay(a.accessExpiresAt, now)}`
    : 'Active member';
  return { id: a.id, initials: initialsOf(name), name, status, isOwner, isActive: a.isActive && !ended, canChange: !isOwner && a.id !== me.id && !ended };
}

/** Owner first, then everyone else by name. */
export function sortMembers(all: Account[]): Account[] {
  return [...all].sort((a, b) => (a.role === 'Owner' ? 0 : 1) - (b.role === 'Owner' ? 0 : 1) || (a.displayName || a.email || '').localeCompare(b.displayName || b.email || ''));
}

/** How long a new invitation can be used, and how long the access it gives lasts. */
export const INVITATION_LIFETIMES = [{ label: '1 day', hours: 24 }, { label: '2 days', hours: 48 }, { label: '1 week', hours: 168 }, { label: '30 days', hours: 720 }];
export const ACCESS_LENGTHS: { label: string; days: number | null }[] = [{ label: 'No end', days: null }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 }, { label: '1 year', days: 365 }];
