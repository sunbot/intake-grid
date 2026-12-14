import { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { deviceFirstEnabled, deviceModel, setDeviceFirst } from '@/features/ask/deviceNative';
import { startupTiming } from '@/features/today/startup';
import { clearPreview } from '@/features/today/previewStore';
import { buildInfo } from '@/features/about/buildInfo';
import { buildEnv } from '@/lib/buildEnv';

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
      {deviceModel ? <DeviceAiCard /> : null}
      <About />
      <SecondaryButton label="AI benchmark" onPress={() => router.push('/ai-benchmark')} />
      <Text style={font.small}>
        Android emulator: http://10.0.2.2:5154 · Phone on the same Wi-Fi: http://&lt;your PC’s IP&gt;:5154 · Hosted: your https URL.
      </Text>
    </ScrollView>
  );
}

/** Ask tries this phone's own AI (Gemini Nano) before the cloud. Shown only where the build includes it. */
function DeviceAiCard() {
  const [on, setOn] = useState(true);
  useEffect(() => { void deviceFirstEnabled().then(setOn); }, []);
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text style={font.heading}>On-device AI</Text>
      <Text style={font.small}>
        Ask first tries this phone’s own AI (Gemini Nano) when it is installed and ready, so your text stays on the phone. If it isn’t available, Ask uses Claude, then the built-in rules. Foods and numbers always come from the food database.
      </Text>
      <SecondaryButton label={on ? 'On: use on-device AI first' : 'Off: use cloud AI'}
        accessibilityState={{ checked: on }} onPress={() => { setOn(!on); void setDeviceFirst(!on); }} />
    </Card>
  );
}

/** Owner only: invite a Google account by email, withdraw invitations, and turn people's access off or back on. */
function People({ me }: { me: Account }) {
  const snackbar = useSnackbar();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const invitations = useQuery({ queryKey: ['account', 'invitations'], queryFn: ({ signal }) => get<Invitation[]>('/account/invitations', signal) });
  const users = useQuery({ queryKey: ['account', 'users'], queryFn: ({ signal }) => get<Account[]>('/account/users', signal) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['account'] });
  const onError = (e: unknown) => snackbar({ message: e instanceof Error ? e.message : String(e) });

  const invite = useMutation({
    mutationFn: () => post<Invitation>('/account/invitations', { email }),
    onSuccess: () => { setEmail(''); refresh(); snackbar({ message: 'Invited. They can now sign in with that Google account (for 14 days).' }); },
    onError,
  });
  const revoke = useMutation({ mutationFn: (id: string) => del(`/account/invitations/${id}`), onSuccess: refresh, onError });
  const setActive = useMutation({
    mutationFn: (u: { id: string; active: boolean }) => post<Account>(`/account/users/${u.id}/active`, { active: u.active }),
    onSuccess: refresh,
    onError,
  });

  const open = (invitations.data ?? []).filter((i) => !i.accepted && !i.revoked && new Date(i.expiresAt) > new Date());
  return (
    <Card style={{ gap: spacing.md }}>
      <Text style={font.heading}>People</Text>
      <Text style={font.small}>Only people you invite can sign in. Each person’s diary, plans, recipes and pantry are private to them.</Text>
      <Field label="Invite a Google account (email)" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="off" />
      <Button title="Send invitation" icon={UserPlus} onPress={() => invite.mutate()} loading={invite.isPending} disabled={!email.includes('@')} />
      {open.length ? <Text style={font.small}>Open invitations</Text> : null}
      {open.map((i) => (
        <View key={i.id} style={styles.row}>
          <Text style={[font.body, { flex: 1 }]}>Expires {new Date(i.expiresAt).toLocaleDateString()}</Text>
          <Button title="Withdraw" variant="secondary" compact icon={Trash2} onPress={() => revoke.mutate(i.id)} />
        </View>
      ))}
      {(users.data ?? []).filter((u) => u.id !== me.id).length ? <Text style={font.small}>Members</Text> : null}
      {(users.data ?? []).filter((u) => u.id !== me.id).map((u) => (
        <View key={u.id} style={styles.row}>
          <Text style={[font.body, { flex: 1, color: u.isActive ? colors.text : colors.textMuted }]}>
            {u.displayName}{u.email ? ` · ${u.email}` : ''}{u.isActive ? '' : ' · Access off'}
          </Text>
          <Button title={u.isActive ? 'Turn off' : 'Turn on'} variant="secondary" compact onPress={() => setActive.mutate({ id: u.id, active: !u.isActive })} />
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
