import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { layout, space, status, type StatusTone } from '@/design/tokens';
import { useStackedRows } from '@/design/text-scale';

import { AppText } from './AppText';
import { Card } from './Card';
import { Icon } from './Icon';
import { statusIcon } from './StatusBadge';

export interface ConclusionBannerProps {
  tone: StatusTone;
  /** The immediate conclusion: what is this, does it need attention? */
  text: string;
  /** Badges or a source line placed directly under the conclusion. */
  children?: ReactNode;
}

/**
 * First element of every explanation (spec section 05, order 1).
 * The tone's icon and color reinforce, but never replace, the words.
 */
export function ConclusionBanner({ tone, text, children }: ConclusionBannerProps) {
  const s = status[tone];
  const stacked = useStackedRows();
  return (
    <Card tone={tone}>
      <View
        style={[styles.row, stacked && styles.stacked]}
        accessible
        accessibilityRole="header"
        accessibilityLabel={text}
      >
        <Icon name={statusIcon[tone]} size={layout.criticalIconSize} color={s.foreground} />
        <AppText variant="heading" style={styles.text}>
          {text}
        </AppText>
      </View>
      {children ? <View style={styles.extra}>{children}</View> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  text: { flexShrink: 1 },
  extra: { marginTop: space.sm, gap: space.sm },
});
