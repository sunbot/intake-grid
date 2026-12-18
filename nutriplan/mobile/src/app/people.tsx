import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, post } from '@/api/client';
import type { Account, Invitation } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { loadSettings } from '@/lib/settings';
import { AppCard, AppText, Badge, BottomSheet, ConfirmationSheet, EmptyState, FilterChip, IconButton, ListGroup, ListRow, PrimaryButton, SecondaryButton, TextButton, useSnackbar } from '@/components/ds';
import { ChevronRight, Copy, EllipsisVertical, History, Share2, UserCheck, UserPlus, UserX } from '@/components/ds/icons';
import { useTheme } from '@/theme/ThemeProvider';
import { ACCESS_LENGTHS, INVITATION_LIFETIMES, invitationRow, memberRow, sortMembers, splitInvitations } from '@/features/people/invitations';

type Issued = { id: string; link: string; code: string; expiresAt: string };

/**
 * Owner only: who can use Intake Grid. Members, invitations not used yet, a history of the rest, and a sheet to create a
 * one-time invitation. Everything refreshes when you open the page and while it stays open; pull down to refresh at once.
 * The server enforces all of it (owner-only routes; the owner's own access can't be turned off).
 */
export default function PeopleScreen() {
  const t = useTheme();
  const snackbar = useSnackbar();
  const qc = useQueryClient();
  const { state } = useAuth();
  const me = state.status === 'active' ? state.account : null;
  const isOwner = me?.role === 'Owner';

  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    void qc.invalidateQueries({ queryKey: ['account'] });
    return () => setFocused(false);
  }, [qc]));
  const live = { enabled: isOwner, refetchInterval: focused ? 30_000 : false as const };
  const invitations = useQuery({ queryKey: ['account', 'invitations'], queryFn: ({ signal }) => get<Invitation[]>('/account/invitations', signal), ...live });
  const users = useQuery({ queryKey: ['account', 'users'], queryFn: ({ signal }) => get<Account[]>('/account/users', signal), ...live });
  const refresh = () => qc.invalidateQueries({ queryKey: ['account'] });
  const onError = (e: unknown) => snackbar({ message: e instanceof Error ? e.message : String(e) });

  const list = useMemo(() => splitInvitations(invitations.data ?? []), [invitations.data]);
  const members = useMemo(() => sortMembers(users.data ?? []), [users.data]);
  const [creating, setCreating] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [chosen, setChosen] = useState<Account | null>(null);
  const [confirmOff, setConfirmOff] = useState<Account | null>(null);

  const revoke = useMutation({
    mutationFn: (id: string) => del(`/account/invitations/${id}`),
    onSuccess: () => snackbar({ message: 'Invitation revoked. Its link no longer works.' }),
    onSettled: refresh,
    onError,
  });
  const setActive = useMutation({
    mutationFn: (u: { id: string; active: boolean }) => post<Account>(`/account/users/${u.id}/active`, { active: u.active }),
    onSuccess: (a) => snackbar({ message: a.isActive ? `${a.displayName || 'They'} can sign in again.` : `${a.displayName || 'They'} can no longer sign in.` }),
    onSettled: () => { setConfirmOff(null); setChosen(null); void refresh(); },
    onError,
  });

  if (!me || !isOwner) {
    return <View style={{ flex: 1, backgroundColor: t.colors.background, padding: t.screenPadding }}><EmptyState title="Only the owner can manage people." /></View>;
  }

  const chosenRow = chosen ? memberRow(chosen, me) : null;
  const loadError = invitations.error ?? users.error;

  return (
    <>
      <ScrollView style={{ backgroundColor: t.colors.background }} contentContainerStyle={{ padding: t.screenPadding, gap: t.space.lg, paddingBottom: t.space.huge }}
        refreshControl={<RefreshControl refreshing={invitations.isRefetching || users.isRefetching} onRefresh={() => void refresh()} colors={[t.colors.primary]} />}>
        <AppText variant="secondary" tone="secondary">Only people you invite can sign in. Each person’s diary, plans, recipes and pantry are private to them.</AppText>

        <View style={{ flexDirection: 'row', gap: t.space.md }}>
          <Stat label="Members" value={users.data ? members.length : null} />
          <Stat label="Pending invitations" value={invitations.data ? list.open.length : null} />
        </View>
        <PrimaryButton label="Create invitation" icon={UserPlus} onPress={() => setCreating(true)} fullWidth />

        {loadError ? <AppText variant="secondary" tone="error" accessibilityRole="alert">Couldn’t load people. {(loadError as Error).message} Pull down to try again.</AppText> : null}

        <AppCard padded={false}>
          <View style={{ paddingHorizontal: t.space.lg, paddingTop: t.space.lg }}>
            <AppText variant="cardTitle" accessibilityRole="header">Members</AppText>
          </View>
          {members.map((a, i) => {
            const row = memberRow(a, me);
            return (
              <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, minHeight: 72, paddingHorizontal: t.space.lg,
                borderTopWidth: i ? 1 : 0, borderTopColor: t.colors.border }}>
                <Avatar initials={row.initials} muted={!row.isActive && !row.isOwner} />
                <View style={{ flex: 1, gap: 2, paddingVertical: t.space.md }}>
                  <AppText variant="bodyStrong" numberOfLines={1}>{row.name}</AppText>
                  {a.email && a.email !== row.name ? <AppText variant="caption" tone="muted" numberOfLines={1}>{a.email}</AppText> : null}
                  <AppText variant="secondary" tone={row.isActive || row.isOwner ? 'secondary' : 'warning'}>{row.status}</AppText>
                </View>
                {row.isOwner ? <Badge label="Owner" />
                  : row.canChange ? <IconButton icon={EllipsisVertical} label={`Options for ${row.name}`} onPress={() => setChosen(a)} />
                  : null}
              </View>
            );
          })}
          {!users.data && !loadError ? <AppText variant="secondary" tone="muted" style={{ padding: t.space.lg }}>Loading…</AppText> : null}
        </AppCard>

        <AppCard padded={false}>
          <View style={{ paddingHorizontal: t.space.lg, paddingTop: t.space.lg }}>
            <AppText variant="cardTitle" accessibilityRole="header">{list.open.length === 1 ? 'Pending invitation' : 'Pending invitations'}</AppText>
          </View>
          {list.open.length === 0 && invitations.data
            ? <AppText variant="secondary" tone="muted" style={{ paddingHorizontal: t.space.lg, paddingVertical: t.space.md }}>None. Create one to invite someone.</AppText> : null}
          {list.open.map((i) => {
            const row = invitationRow(i, users.data ?? []);
            return (
              <View key={i.id} style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.md }}>
                <View style={{ flex: 1, gap: t.space.xs, alignItems: 'flex-start' }}>
                  <Badge label="Pending" tone="warning" />
                  <AppText variant="secondary" tone="secondary">{row.detail}</AppText>
                </View>
                <TextButton label="Revoke" onPress={() => revoke.mutate(i.id)} />
              </View>
            );
          })}
          <View style={{ borderTopWidth: 1, borderTopColor: t.colors.border }}>
            <ListRow icon={History} title="Invitation history" hint={list.past.length ? undefined : 'Nothing yet'}
              onPress={list.past.length ? () => setHistoryOpen(true) : undefined}
              trailing={list.past.length ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs }}>
                  <AppText variant="secondary" tone="muted" numeric>{list.past.length}</AppText>
                  <ChevronRight size={18} strokeWidth={1.8} color={t.colors.textMuted} />
                </View>) : undefined} />
          </View>
        </AppCard>
      </ScrollView>

      <CreateInvitationSheet visible={creating} onClose={() => setCreating(false)} invitations={invitations.data} onCreated={refresh} onError={onError} />

      <BottomSheet visible={historyOpen} onClose={() => setHistoryOpen(false)} title="Invitation history">
        <ScrollView style={{ maxHeight: 420 }}>
          <ListGroup>
            {list.past.map((i) => { const row = invitationRow(i, users.data ?? []); return <ListRow key={i.id} title={row.title} hint={row.detail} />; })}
          </ListGroup>
        </ScrollView>
      </BottomSheet>

      <BottomSheet visible={!!chosen && !confirmOff} onClose={() => setChosen(null)} title={chosenRow?.name}>
        {chosen && chosenRow ? (
          <View style={{ gap: t.space.md }}>
            <AppText variant="secondary" tone="secondary">{chosenRow.status}{chosen.email ? ` · ${chosen.email}` : ''}</AppText>
            {chosenRow.isActive
              ? <SecondaryButton label="Revoke access" icon={UserX} tone="danger" fullWidth onPress={() => setConfirmOff(chosen)} />
              : <PrimaryButton label="Restore access" icon={UserCheck} fullWidth loading={setActive.isPending}
                  onPress={() => setActive.mutate({ id: chosen.id, active: true })} />}
          </View>
        ) : null}
      </BottomSheet>

      <ConfirmationSheet visible={!!confirmOff} destructive loading={setActive.isPending}
        title={confirmOff?.displayName ? `Revoke ${confirmOff.displayName}’s access?` : 'Revoke their access?'}
        message="They’re signed out and can’t use Intake Grid until you restore access. Their diary, plans and recipes are kept."
        confirmLabel="Revoke access" onConfirm={() => confirmOff && setActive.mutate({ id: confirmOff.id, active: false })}
        onCancel={() => setConfirmOff(null)} />
    </>
  );
}

function Stat({ label, value }: { label: string; value: number | null }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value ?? 'loading'}`}
      style={{ flex: 1, gap: t.space.xs, padding: t.space.lg, borderRadius: t.radii.card, backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.cardBorder }}>
      <AppText variant="secondary" tone="secondary">{label}</AppText>
      <AppText variant="display" numeric>{value ?? '–'}</AppText>
    </View>
  );
}

function Avatar({ initials, muted }: { initials: string; muted?: boolean }) {
  const t = useTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: muted ? t.colors.surfaceMuted : t.colors.primaryLight }}>
      <AppText variant="bodyStrong" style={{ color: muted ? t.colors.textMuted : t.colors.primary }}>{initials}</AppText>
    </View>
  );
}

/** Choose how long the invitation works and how long access lasts, create it, then copy or share the link once. */
function CreateInvitationSheet({ visible, onClose, invitations, onCreated, onError }: {
  visible: boolean; onClose: () => void; invitations: Invitation[] | undefined; onCreated: () => void; onError: (e: unknown) => void;
}) {
  const t = useTheme();
  const snackbar = useSnackbar();
  const qc = useQueryClient();
  const [hours, setHours] = useState(48);
  const [days, setDays] = useState<number | null>(null);
  const [created, setIssued] = useState<Issued | null>(null);

  // The code exists only here and is shown once; it goes when the invitation is used, revoked or expires elsewhere.
  const stillPending = created ? invitations?.some((i) => i.id === created.id && i.status === 'Pending') : undefined;
  const issued = stillPending === false ? null : created;
  useEffect(() => {
    if (!issued) return;
    const timer = setTimeout(() => setIssued(null), Math.min(Math.max(Date.parse(issued.expiresAt) - Date.now(), 0), 2_147_483_647));
    return () => clearTimeout(timer);
  }, [issued, stillPending]);

  const create = useMutation({
    onMutate: () => setIssued(null),
    mutationFn: async () => {
      const { apiUrl } = await loadSettings();
      const accessExpiresAt = days ? new Date(Date.now() + days * 86400000).toISOString() : null;
      const { invitation, code } = await post<{ invitation: Invitation; code: string }>('/account/codes', { hours, accessExpiresAt });
      qc.setQueryData<Invitation[]>(['account', 'invitations'], (items = []) => [invitation, ...items.filter((item) => item.id !== invitation.id)]);
      setIssued({ id: invitation.id, expiresAt: invitation.expiresAt, code, link: `${apiUrl.replace(/\/+$/, '')}/#invite=${code}` });
    },
    onSuccess: onCreated,
    onError,
  });
  const close = () => { setIssued(null); onClose(); };

  return (
    <BottomSheet visible={visible} onClose={close} title={issued ? 'Invitation ready' : 'Create invitation'}
      footer={issued ? <>
        <PrimaryButton label="Copy invitation link" icon={Copy} fullWidth onPress={() => Clipboard.setStringAsync(issued.link)
          .then((ok) => snackbar({ message: ok ? 'Link copied.' : 'Copy failed. Select the code to copy it.' })).catch(onError)} />
        {Platform.OS !== 'web' ? <SecondaryButton label="Share invitation" icon={Share2} fullWidth onPress={() => Share.share({ message: issued.link }).catch(onError)} /> : null}
        <SecondaryButton label="Done" fullWidth onPress={close} />
      </> : <PrimaryButton label="Create invitation" icon={UserPlus} fullWidth loading={create.isPending} onPress={() => create.mutate()} />}>
      {issued ? (
        <View style={{ gap: t.space.md }}>
          <AppText variant="secondary" tone="secondary">Send this link privately. The first person to use it gets access; it works once. It’s shown only now.</AppText>
          <AppText variant="secondary" tone="secondary">The link opens the app in a browser. On an Android phone they can then install the app from Settings → Get the Android app.</AppText>
          <Pressable accessibilityLabel="Invitation code">
            <AppText selectable variant="body" style={{ padding: t.space.md, borderRadius: t.radii.button, backgroundColor: t.colors.surfaceMuted }}>{issued.code}</AppText>
          </Pressable>
        </View>
      ) : (
        <View style={{ gap: t.space.md }}>
          <AppText variant="label" accessibilityRole="header">Invitation can be used for</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
            {INVITATION_LIFETIMES.map((o) => <FilterChip key={o.hours} label={o.label} selected={hours === o.hours} onPress={() => setHours(o.hours)} />)}
          </View>
          <AppText variant="label" accessibilityRole="header">Their access lasts</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
            {ACCESS_LENGTHS.map((o) => <FilterChip key={o.label} label={o.label} selected={days === o.days} onPress={() => setDays(o.days)} />)}
          </View>
        </View>
      )}
    </BottomSheet>
  );
}
