import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView } from 'react-native';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { get } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { AppCard, AppText, PrimaryButton, SecondaryButton } from '@/components/ds';
import { useTheme } from '@/theme/ThemeProvider';
import { baseline, Report } from '@/features/benchmark/Report';
import { local, nano, runOne, type Status } from '@/features/benchmark/run';
import type { Result } from '@/features/benchmark/score';
import cases from '@/features/benchmark/cases.json';

const availability = {
  ready: 'Ready for on-device testing.',
  unavailable: 'Unavailable on this phone. Check Android and AICore updates.',
  downloading: 'Downloading. Check again when the download finishes.',
  downloadable: 'Model download available. Use Wi-Fi for this large download.',
};

export default function BenchmarkScreen() {
  const { state } = useAuth();
  const owner = state.status === 'active' && state.account.role === 'Owner';
  const account = state.status === 'active' ? state.account.id : 'local';
  const t = useTheme();
  const [status, setStatus] = useState<Status>();
  const [models, setModels] = useState<string[]>();
  const [selected, setSelected] = useState('Rules');
  const [history, setHistory] = useState<Record<string, Result[]>>();
  const [message, setMessage] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const stop = useRef(false);
  const key = 'benchmark.v1.' + account;
  const results = selected === 'Rules' ? baseline : history?.[selected] ?? [];
  const count = Math.min(5, cases.length - results.length);
  const paid = selected !== 'Rules' && selected !== local;

  useFocusEffect(useCallback(() => () => { stop.current = true; }, []));

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(key).then(raw => {
      const saved = raw ? JSON.parse(raw) : {};
      if (active) setHistory(saved);
    }).catch(() => { if (active) setMessage('Could not load saved results.'); });
    const listener = AppState.addEventListener('change', s => { if (s !== 'active') stop.current = true; });
    return () => { active = false; stop.current = true; listener.remove(); };
  }, [key]);

  function choose(name: string) {
    setSelected(name);
    setConfirm(false);
    setMessage('');
  }

  async function perform(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    stop.current = false;
    setBusy(true);
    setMessage('');
    setConfirm(false);
    try {
      await work();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Test interrupted.');
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  async function save(rows: Result[]) {
    const next = { ...history, [selected]: rows };
    setHistory(next);
    await AsyncStorage.setItem(key, JSON.stringify(next));
  }

  async function batch() {
    if (!history || (paid ? !owner || !confirm || !models?.includes(selected) : selected !== local || status !== 'ready')) return;
    const rows = [...results];
    for (let i = 0; i < count && !stop.current; i++) {
      const index = rows.length;
      try {
        rows.push(await runOne(selected, index, cases[index].text));
      } catch (e) {
        if (paid) throw e;
        throw new Error('Nano stopped on example ' + (index + 1) + '. Check availability or wait for the device quota to reset, then resume.');
      }
      await save([...rows]);
    }
    if (stop.current) setMessage('Paused. Completed examples are saved.');
  }

  async function device(download = false) {
    if (!nano) return;
    choose(local);
    setStatus(undefined);
    setStatus(await (download ? nano.download() : nano.status()));
  }

  async function cloud() {
    try {
      const list = await get<string[]>('/account/ai-benchmark');
      if (!Array.isArray(list)) throw new Error();
      setModels(list);
    } catch {
      setModels(undefined);
      setMessage('Cloud tests unavailable. Check the connection and that the server has Phase 4.');
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: t.space.lg, gap: t.space.lg }}>
      <AppCard style={{ gap: t.space.md }}>
        <AppText variant="cardTitle">Test food parsing</AppText>
        <AppText variant="secondary">150 synthetic messages. Your diary and everyday Ask settings stay unchanged. The built-in rules were run in advance.</AppText>
        <SecondaryButton label="Show built-in rules" disabled={busy} onPress={() => choose('Rules')} />
        <AppText variant="bodyStrong">Gemini Nano</AppText>
        <AppText variant="secondary">{!nano ? 'Requires the Android test build.' : status ? availability[status] : 'Runs on this phone. No cloud fallback or API charge.'}</AppText>
        {!!nano && <SecondaryButton label="Check Gemini Nano" disabled={busy} onPress={() => void perform(() => device())} />}
        {status === 'downloadable' && <SecondaryButton label="Download Gemini Nano" disabled={busy} onPress={() => void perform(() => device(true))} />}
        {owner && <>
          <AppText variant="bodyStrong">Owner · Cloud comparisons</AppText>
          <SecondaryButton label="Check available models" disabled={busy} onPress={() => void perform(cloud)} />
          {models?.length === 0 && <AppText variant="secondary">No cloud AI configured.</AppText>}
          {models?.map(name => <SecondaryButton key={name} label={name} disabled={busy} onPress={() => choose(name)} />)}
        </>}
        {busy && selected === 'Rules' && <AppText variant="secondary">Checking…</AppText>}
        {message ? <AppText variant="secondary" accessibilityLiveRegion="polite">{message}</AppText> : null}
      </AppCard>
      {selected !== 'Rules' && <AppCard style={{ gap: t.space.md }}>
        <AppText variant="cardTitle">{selected} · {results.length}/{cases.length}</AppText>
        <AppText variant="secondary">Keep this screen open. Progress saves on this device after each response.</AppText>
        {busy ? <SecondaryButton label="Pause after this example" onPress={() => { stop.current = true; }} /> : <>
          {confirm && <AppText variant="bodyStrong">Send up to {count} examples to {selected}? This uses your paid Claude API and counts toward AI usage.</AppText>}
          {count > 0 && <PrimaryButton disabled={!history || (!paid && status !== 'ready')}
            label={confirm ? 'Confirm paid batch' : (paid ? 'Review paid batch' : 'Run next ' + count)}
            onPress={() => paid && !confirm ? setConfirm(true) : void perform(batch)} />}
          {confirm && <SecondaryButton label="Cancel" onPress={() => setConfirm(false)} />}
          {results.length > 0 && !confirm && <SecondaryButton label="Clear these test results" onPress={() => void perform(() => save([]))} />}
        </>}
      </AppCard>}
      {results.length > 0 && <Report key={selected} results={results} />}
    </ScrollView>
  );
}
