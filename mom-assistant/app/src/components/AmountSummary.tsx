import { StyleSheet, View } from 'react-native';

import { ko } from '@/copy/ko';
import { formatKoreanDateOrNull, formatUsdOrNull } from '@/domain/format';
import { paymentStatusDisplay } from '@/domain/insurance';
import type { Cents, IsoDate, PaymentStatus } from '@/domain/types';
import { palette, space } from '@/design/tokens';

import { AppText } from './AppText';
import { Card } from './Card';
import { StatusBadge } from './StatusBadge';

export interface AmountSummaryProps {
  amountDueNowCents: Cents;
  dueDate: IsoDate;
  paymentStatus: PaymentStatus;
  /** Shown as reference only, smaller. Each is its own field; never derived from another. */
  totalBalanceCents?: Cents;
  sixMonthPremiumCents?: Cents;
  annualPremiumCents?: Cents;
}

/**
 * Bill clarity block (spec screens 2 and 6). The amount due now is always the
 * most prominent figure. Unknown values stay visibly unknown ("아직 확인되지
 * 않았어요") instead of being hidden or guessed. Optional reference figures
 * appear only when the source states them.
 */
export function AmountSummary(p: AmountSummaryProps) {
  const due = formatUsdOrNull(p.amountDueNowCents);
  const date = formatKoreanDateOrNull(p.dueDate);
  const status = paymentStatusDisplay(p.paymentStatus);

  const reference: [string, Cents | undefined][] = [
    [ko.insurance.totalBalance, p.totalBalanceCents],
    [ko.insurance.sixMonthPremium, p.sixMonthPremiumCents],
    [ko.insurance.annualPremium, p.annualPremiumCents],
  ];

  return (
    <Card>
      <View accessible accessibilityLabel={`${ko.insurance.amountDueNow} ${due ?? ko.insurance.unknownAmount}`}>
        <AppText variant="bodyStrong">{ko.insurance.amountDueNow}</AppText>
        <AppText variant={due ? 'display' : 'heading'} color={due ? palette.brand : palette.textMuted}>
          {due ?? ko.insurance.unknownAmount}
        </AppText>
      </View>

      <View
        style={styles.row}
        accessible
        accessibilityLabel={`${ko.insurance.dueDate} ${date ?? ko.insurance.unknownAmount}`}
      >
        <AppText variant="heading">{ko.insurance.dueDate}</AppText>
        <AppText variant="heading" color={date ? palette.text : palette.textMuted}>
          {date ?? ko.insurance.unknownAmount}
        </AppText>
      </View>

      {reference
        .filter(([, cents]) => cents !== undefined && cents !== null)
        .map(([label, cents]) => (
          <AppText key={label} variant="metadata" color={palette.textMuted} style={styles.reference}>
            {`${label} ${formatUsdOrNull(cents ?? null)} ${ko.insurance.referenceOnly}`}
          </AppText>
        ))}

      <View style={styles.badge}>
        <StatusBadge tone={status.tone} label={status.label} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm, marginTop: space.xs },
  reference: { marginTop: space.xs },
  badge: { marginTop: space.md },
});
