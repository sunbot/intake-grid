import { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import * as Clipboard from 'expo-clipboard';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { get } from '@/api/client';
import type { Account, Invitation } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { Button, Card, Field } from '@/components/ui';
import { loadSettings, saveSettings } from '@/lib/settings';
import { colors, font, spacing } from '@/lib/theme';
import { ListGroup, ListRow, SecondaryButton, useSnackbar } from '@/components/ds';
import { Copy, Download, LogOut, Users } from '@/components/ds/icons';
import { ANDROID_APK_URL } from '@/features/about/androidApp';
import { AiUsageCard } from '@/features/ask/AiUsageCard';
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
      {account?.role === 'Owner' ? <><AiUsageCard /><PeopleLink /></> : null}
      <Card style={{ gap: spacing.md }}>
        <Field label="Server URL" value={apiUrl} onChangeText={setApiUrl} autoCapitalize="none" keyboardType="url" placeholder="http://192.168.1.20:5154" />
        <Button title="Save & test" onPress={save} loading={testing} />
      </Card>
      <AndroidApp />
      <About />
      <SecondaryButton label="AI benchmark" onPress={() => router.push('/ai-benchmark')} />
      <Text style={font.small}>
        Android emulator: http://10.0.2.2:5154 · Phone on the same Wi-Fi: http://&lt;your PC’s IP&gt;:5154 · Hosted: your https URL.
      </Text>
    </ScrollView>
  );
}

/** Owner only: a row to People & access, with who's in and what's waiting. Its counts load in the background. */
function PeopleLink() {
  const invitations = useQuery({ queryKey: ['account', 'invitations'], queryFn: ({ signal }) => get<Invitation[]>('/account/invitations', signal) });
  const users = useQuery({ queryKey: ['account', 'users'], queryFn: ({ signal }) => get<Account[]>('/account/users', signal) });
  const pending = (invitations.data ?? []).filter((i) => i.status === 'Pending').length;
  const hint = users.data
    ? `${users.data.length} ${users.data.length === 1 ? 'member' : 'members'}${pending ? ` · ${pending} pending ${pending === 1 ? 'invitation' : 'invitations'}` : ''}`
    : 'Invite people and manage access';
  return (
    <ListGroup>
      <ListRow icon={Users} title="People & access" hint={hint} onPress={() => router.push('/people')} />
    </ListGroup>
  );
}

/**
 * Download the Android app (or the newest version of it) straight from the app, so nobody has to send the APK around.
 * Android only allows it after you let your browser install apps; the hint says so.
 */
function AndroidApp() {
  const snackbar = useSnackbar();
  const android = Platform.OS === 'android';
  const open = () => Linking.openURL(ANDROID_APK_URL).catch((e) => snackbar({ message: `Couldn't open the download: ${e instanceof Error ? e.message : String(e)}` }));
  return (
    <ListGroup>
      <ListRow icon={Download} title={android ? 'Update the Android app' : 'Get the Android app'}
        hint={android ? 'Downloads the newest version. Open it to install over this one; your data stays.'
          : 'Downloads IntakeGrid.apk for Android phones. Open it on the phone and allow installing from your browser when asked.'}
        onPress={() => void open()} />
    </ListGroup>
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
