import { useState } from 'react';
import { View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { AppCard, AppText, SecondaryButton } from '@/components/ds';
import { useTheme } from '@/theme/ThemeProvider';
import { buildEnv } from '@/lib/buildEnv';
import { summarize, type Result } from './score';
import cases from './cases.json';
import rules from './rules.json';

export const baseline = rules.map(({ parsed }) => ({ parsed, model: 'Rules', ms: 0 }));
const fraction = (s: { hits: number; total: number }) => s.hits + '/' + s.total;

export function Report({ results }: { results: Result[] }) {
  const t = useTheme();
  const [review, setReview] = useState(false);
  const [index, setIndex] = useState(0);
  const [copied, setCopied] = useState('');
  const summary = summarize(cases, results);
  const model = results[0].model;
  const reference = summarize(cases, baseline.slice(0, results.length));
  const miss = summary.misses[index];
  const sample = miss && cases[miss.index];
  async function copy() {
    const details = summary.misses.map(m => ({ ...m, ...cases[m.index], actual: results[m.index].parsed }));
    try {
      await Clipboard.setStringAsync(JSON.stringify({ model, build: buildEnv.gitSha, summary, details, reference }, null, 2));
      setCopied('Report copied');
    } catch { setCopied('Could not copy report'); }
  }
  return (
    <AppCard style={{ gap: t.space.md }}>
      <AppText variant="cardTitle">{model} · {fraction(summary)} matched</AppText>
      {model !== 'Rules' && <>
        <AppText variant="bodyStrong">Rules on the same examples · {fraction(reference)}</AppText>
        <AppText variant="secondary">Median {summary.p50} ms · 95th percentile {summary.p95} ms · {summary.invalid} invalid</AppText>
      </>}
      <AppText variant="secondary" tone="secondary">All scored fields must match. Counts below exclude fields absent from both answers.</AppText>
      {Object.entries(summary.fields).map(([key, score]) => (
        <View key={key} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="secondary">{key}</AppText>
          <AppText variant="label">{fraction(score)}</AppText>
        </View>
      ))}
      {miss && <SecondaryButton label={review ? 'Hide examples' : 'Review missed examples'} onPress={() => setReview(!review)} />}
      {review && sample && <>
        <AppText variant="bodyStrong">{index + 1} of {summary.misses.length} · {sample.group} · {miss.wrong.join(', ')}</AppText>
        <AppText>{sample.text}</AppText>
        <AppText variant="label">Expected</AppText>
        <AppText variant="secondary" selectable>{JSON.stringify(sample.expected)}</AppText>
        <AppText variant="label">Received</AppText>
        <AppText variant="secondary" selectable>{JSON.stringify(results[miss.index].parsed)}</AppText>
        <SecondaryButton label="Next missed example" onPress={() => setIndex((index + 1) % summary.misses.length)} />
      </>}
      <SecondaryButton label="Copy test report" onPress={() => void copy()} />
      {copied ? <AppText variant="secondary">{copied}</AppText> : null}
    </AppCard>
  );
}
