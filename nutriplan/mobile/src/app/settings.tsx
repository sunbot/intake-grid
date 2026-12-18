import { useEffect, useMemo, useState } from 'react';
import { Platform, Share, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import * as Clipboard from 'expo-clipboard';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, post } from '@/api/client';
import type { Account, Invitation } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { Button, Card, Field } from '@/components/ui';
import { loadSettings, saveSettings } from '@/lib/settings';
import { colors, font, spacing } from '@/lib/theme';
import { SecondaryButton, useSnackbar } from '@/components/ds';
import { Copy, LogOut, Trash2, UserPlus } from '@/components/ds/icons';
import { AiUsageCard } from '@/features/ask/AiUsageCard';
import { startupTiming } from '@/features/today/startup';
import { clearPreview } from '@/features/today/previewStore';
import { buildInfo } from '@/features/about/buildInfo';
import { buildEnv } from '@/lib/buildEnv';
import { invitationRow, splitInvitations } from '@/features/people/invitations';

/** Your account, where Intake Grid finds its server, and (for the owner) who may use it. */
export default function SettingsScreen() {
  const snackbar = useSnackbar(); // alerts don't show on web; the snackbar works everywhere
  const { state, signOut, recheck } = useAuth();
  const account = state.status === 'active' ? state.account : null;
  const [apiUrl, setApiUrl] = useState('');
  const [testing, setTesting] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    loadSettings().then((s) => setApiUrl(s.apiUrl));
  }, []);

  const save = async () => {
    const previous = await loadSettings();
    await saveSettings({ apiUrl });
    if (previous.apiUrl !== (await loadSettings()).apiUrl) {
      clearPreview();
      qc.clear();
      await recheck();
      return;
    }
    setTesting(true);
    try {
      const status = await get<{ languageModel: boolean; foods: number }>('/status');
      snackbar({ message: `Connected · ${status.foods.toLocaleString()} foods · AI assistant ${status.languageModel ? 'on' : 'off'}` });
      qc.invalidateQueries();
    } catch (e) {
      snackbar({ message: `Saved, but couldn't connect: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setTesting(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card style={{ gap: spacing.md }}>
        <Text style={font.heading}>Account</Text>
        {account ? (
          <Text style={font.body}>
            {account.displayName}{account.email ? ` · ${account.email}` : ''}{account.role === 'Owner' ? ' · Owner' : ''}
          </Text>
        ) : null}
        <Button title="Sign out" variant="secondary" icon={LogOut} onPress={() => void signOut()} />
      </Card>
      {account?.role === 'Owner' ? <><AiUsageCard /><People me={account} /></> : null}
      <Card style={{ gap: spacing.md }}>
        <Field label="Server URL" value={apiUrl} onChangeText={setApiUrl} autoCapitalize="none" keyboardType="url" placeholder="http://192.168.1.20:5154" />
        <Button title="Save & test" onPress={save} loading={testing} />
      </Card>
      <About />
      <SecondaryButton label="AI benchmark" onPress={() => router.push('/ai-benchmark')} />
      <Text style={font.small}>
        Android emulator: http://10.0.2.2:5154 · Phone on the same Wi-Fi: http://&lt;your PC’s IP&gt;:5154 · Hosted: your https URL.
      </Text>
    </ScrollView>
  );
}

/** Owner only: create one-time invitations, withdraw invitations, and turn people's access off or back on. */
function People({ me }: { me: Account }) {
  const snackbar = useSnackbar();
  const qc = useQueryClient();
  const [hours, setHours] = useState('48');
  const [days, setDays] = useState('');
  const [issued, setIssued] = useState<{ id: string; link: string; code: string; expiresAt: string } | null>(null);
  const invitations = useQuery({ queryKey: ['account', 'invitations'], queryFn: ({ signal }) => get<Invitation[]>('/account/invitations', signal) });
  const users = useQuery({ queryKey: ['account', 'users'], queryFn: ({ signal }) => get<Account[]>('/account/users', signal) });
  const [showPast, setShowPast] = useState(false);
  const invitationList = useMemo(() => splitInvitations(invitations.data ?? []), [invitations.data]);
  const refresh = () => qc.invalidateQueries({ queryKey: ['account'] });
  const onError = (e: unknown) => snackbar({ message: e instanceof Error ? e.message : String(e) });

  // Keep plaintext only in this screen. The query cache holds the same metadata as the owner list.
  const pending = issued && invitations.data?.some((item) => item.id === issued.id && item.status === 'Pending');
  useEffect(() => {
    if (!issued) return;
    let timer: ReturnType<typeof setTimeout>;
    const expire = () => {
      const remaining = Date.parse(issued.expiresAt) - Date.now();
      if (pending === false) {
        // A refresh discovered withdrawal or redemption on another device.
        setIssued(null);
      } else if (remaining <= 0) {
        setIssued(null);
        void qc.invalidateQueries({ queryKey: ['account', 'invitations'] });
      } else {
        // Invitations can last longer than the platform's maximum timeout.
        timer = setTimeout(expire, Math.min(remaining, 2_147_483_647));
      }
    };
    timer = setTimeout(expire, 0);
    return () => clearTimeout(timer);
  }, [issued, pending, qc]);

  const invite = useMutation({
    onMutate: () => setIssued(null),
    mutationFn: async () => {
      if (!/^\d+$/.test(hours) || +hours < 1 || +hours > 8760) throw new Error('Choose 1 to 8760 hours.');
      if (days && (!/^\d+$/.test(days) || +days < 1 || +days > 3650)) throw new Error('Choose 1 to 3650 days or leave blank.');
      const { apiUrl } = await loadSettings();
      const accessExpiresAt = days ? new Date(Date.now() + Number(days) * 86400000).toISOString() : null;
      const { invitation, code } = await post<{ invitation: Invitation; code: string }>('/account/codes', { hours: +hours, accessExpiresAt });
      qc.setQueryData<Invitation[]>(['account', 'invitations'], (items = []) =>
        [invitation, ...items.filter((item) => item.id !== invitation.id)]);
      setIssued({ id: invitation.id, expiresAt: invitation.expiresAt, code, link: `${apiUrl.replace(/\/+$/, '')}/#invite=${code}` });
    },
    onSuccess: refresh,
    onError,
  });
  const revoke = useMutation({
    mutationFn: (id: string) => del(`/account/invitations/${id}`),
    onMutate: (id) => { if (id === issued?.id) setIssued(null); },
    onSettled: refresh,
    onError,
  });
  const setActive = useMutation({
    mutationFn: (u: { id: string; active: boolean }) => post<Account>(`/account/users/${u.id}/active`, { active: u.active }),
    onSuccess: refresh,
    onError,
  });

  return (
    <Card style={{ gap: spacing.md }}>
      <Text style={font.heading}>People</Text>
      <Text style={font.small}>Only people you invite can sign in. Each person’s diary, plans, recipes and pantry are private to them.</Text>
      <Field label="Invitation lifetime (hours)" value={hours} onChangeText={setHours} keyboardType="number-pad" />
      <Field label="Access ends in days from now (blank for unlimited)" value={days} onChangeText={setDays} keyboardType="number-pad" />
      <Button title="Create invitation" icon={UserPlus} onPress={() => invite.mutate()} loading={invite.isPending} disabled={invite.isPending} />
      {issued && pending && !invite.isPending ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={font.small}>Invitation {issued.id.slice(0, 8)}. Share privately. Only the first person to redeem gets access. This code is shown once.</Text>
          <Text selectable style={font.body}>{issued.code}</Text>
          <Button title="Copy invitation link" icon={Copy} onPress={() => Clipboard.setStringAsync(issued.link).then((copied) => snackbar({ message: copied ? 'Link copied.' : 'Copy failed. Select the code to copy it manually.' })).catch(onError)} />
          {Platform.OS !== 'web' ? <Button title="Share invitation" variant="secondary" onPress={() => Share.share({ message: issued.link }).catch(onError)} /> : null}
          <Button title="Hide code" variant="secondary" onPress={() => setIssued(null)} />
        </View>
      ) : null}
      <Button title="Refresh people and invitations" variant="secondary" compact onPress={() => void refresh()} />
      {(invitations.data ?? []).length ? <Text style={font.small}>Invitations</Text> : null}
      {[...invitationList.open, ...(showPast ? invitationList.past : [])].map((i) => {
        const row = invitationRow(i, users.data ?? []);
        return (
          <View key={i.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={font.body}>{row.title}</Text>
              <Text style={font.small}>{row.detail}</Text>
            </View>
            {row.canRevoke ? <Button title="Cancel" variant="secondary" compact icon={Trash2} accessibilityLabel={`Cancel invitation: ${row.detail}`} onPress={() => revoke.mutate(i.id)} /> : null}
          </View>
        );
      })}
      {invitationList.past.length ? (
        <Button title={showPast ? 'Hide past invitations' : `Show past invitations (${invitationList.past.length})`} variant="secondary" compact
          onPress={() => setShowPast((v) => !v)} />
      ) : null}
      {(users.data ?? []).filter((u) => u.id !== me.id).length ? <Text style={font.small}>Members</Text> : null}
      {(users.data ?? []).filter((u) => u.id !== me.id).map((u) => (
        <View key={u.id} style={styles.row}>
          <Text style={[font.body, { flex: 1, color: u.isActive ? colors.text : colors.textMuted }]}>
            {u.displayName}{u.email ? ` · ${u.email}` : ''}{u.isActive ? '' : ' · Access off'}
            {u.accessExpiresAt ? ` · ${Date.parse(u.accessExpiresAt) <= users.dataUpdatedAt ? 'Expired' : 'Access until'} ${new Date(u.accessExpiresAt).toLocaleString()}` : ''}
          </Text>
          {(!u.accessExpiresAt || Date.parse(u.accessExpiresAt) > users.dataUpdatedAt) ? <Button title={u.isActive ? 'Turn off' : 'Turn on'} variant="secondary" compact onPress={() => setActive.mutate({ id: u.id, active: !u.isActive })} /> : null}
        </View>
      ))}
      {invitations.error || users.error ? <Text style={[font.small, { color: colors.danger }]}>Couldn’t load people. {((invitations.error ?? users.error) as Error).message}</Text> : null}
    </Card>
  );
}

/** Which build this is, to match against the APK's release page or a bug report (docs: DEPLOY.md, "Which build do I have?"). */
function About() {
  const timing = startupTiming();
  const snackbar = useSnackbar();
  const info = useMemo(
    () =>
      buildInfo({
        platform: Platform.OS,
        appVersion: Constants.expoConfig?.version,
        androidVersionCode: Constants.expoConfig?.android?.versionCode,
        env: buildEnv,
      }),
    [],
  );
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(info.details);
      snackbar({ message: 'Build details copied' });
    } catch (e) {
      snackbar({ message: `Couldn't copy: ${e instanceof Error ? e.message : String(e)}` });
    }
  };
  return (
    <Card style={{ gap: spacing.md }}>
      <Text style={font.heading}>About</Text>
      <Text style={font.body} testID="build-summary">{info.summary}</Text>
      {timing ? <Text style={font.small}>Startup · Account check {timing.access} ms · Today {timing.diary} ms</Text> : null}
      {info.isDevelopment ? <Text style={font.small}>This build didn’t record its source commit (usually a local or development build).</Text> : null}
      {info.mismatch ? <Text style={[font.small, { color: colors.danger }]}>Warning: {info.mismatch}. Reinstall the APK from the release page.</Text> : null}
      <SecondaryButton label="Copy build details" icon={Copy} onPress={() => void copy()} fullWidth />
    </Card>
  );
}

const styles = StyleSheet.create({
  page: { padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
});
