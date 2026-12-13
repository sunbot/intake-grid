import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { AppCard, AppText, SecondaryButton } from '@/components/ds';
import { useTheme } from '@/theme/ThemeProvider';

type Report = {
  month: string;
  monthlyLimitUsd: number | null;
  estimatedUsd: number;
  paused: boolean;
  rows: {
    feature: string; model: string; calls: number; failures: number; elapsedMs: number;
    inputTokens: number; outputTokens: number; estimatedUsd: number; unpriced: number;
  }[];
};

const usd = (cost: number) => '$' + cost.toFixed(5);

/** Owner-only, loaded on demand. No requests on the Today path. */
export function AiUsageCard() {
  const t = useTheme();
  const report = useQuery({
    queryKey: ['account', 'ai-usage'], enabled: false,
    queryFn: ({ signal }) => get<Report>('/account/ai-usage', signal),
  });
  const data = report.data;
  return (
    <AppCard style={{ gap: t.space.md }}>
      <AppText variant="cardTitle">AI usage</AppText>
      <AppText variant="secondary" tone="secondary">Monthly totals across all accounts. Estimates use standard Claude API rates.</AppText>
      {report.isError ? (
        <AppText variant="secondary" tone="error">Usage unavailable. Check that the server supports AI reporting.</AppText>
      ) : data ? <>
        <AppText variant="bodyStrong">{data.month.slice(0, 7)} UTC · {usd(data.estimatedUsd)} estimated</AppText>
        <AppText variant="secondary">
          {data.monthlyLimitUsd == null ? 'No monthly threshold set' : 'Monthly threshold ' + usd(data.monthlyLimitUsd)}
          {data.paused ? ' · Cloud AI paused' : ''}
        </AppText>
        {!data.rows.length ? <AppText variant="secondary">No calls recorded this month.</AppText> : null}
        {data.rows.map((row) => (
          <View key={row.feature + row.model} style={{ gap: t.space.xs }}>
            <AppText variant="label">{row.feature} · {usd(row.estimatedUsd)}</AppText>
            <AppText variant="caption" tone="secondary">{row.model}</AppText>
            <AppText variant="secondary">{row.calls} calls · {row.failures} failed · {Math.round(row.elapsedMs / row.calls)} ms average</AppText>
            <AppText variant="secondary">{row.inputTokens} input tokens · {row.outputTokens} output tokens</AppText>
            {row.unpriced ? <AppText variant="caption" tone="secondary">{row.unpriced} calls excluded from the estimate</AppText> : null}
          </View>
        ))}
      </> : null}
      <SecondaryButton label={data ? 'Refresh AI usage' : 'Show AI usage'} onPress={() => void report.refetch()} loading={report.isFetching} />
    </AppCard>
  );
}
