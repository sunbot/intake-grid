import { StyleSheet, View } from 'react-native';

import { layout, palette, space, status, type StatusTone } from '@/design/tokens';
import { useStackedRows } from '@/design/text-scale';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

/** Icon per state from the spec's semantic-state table. */
export const statusIcon: Record<StatusTone, IconName> = {
  info: 'info',
  completed: 'checkCircle',
  attention: 'clock',
  danger: 'shieldAlert',
  unverified: 'question',
};

export interface StatusBadgeProps {
  tone: StatusTone;
  /** Defaults to the spec label for the tone (안내, 완료, 확인 필요, 사기 의심, 확인되지 않음). */
  label?: string;
  /** "solid" fills with the foreground color (used for 위험도 높음). */
  emphasis?: 'soft' | 'solid';
}

/** A state chip: color + icon + Korean words, never color alone. */
export function StatusBadge({ tone, label, emphasis = 'soft' }: StatusBadgeProps) {
  const s = status[tone];
  const solid = emphasis === 'solid';
  const fg = solid ? palette.onBrand : s.foreground;
  const text = label ?? s.label;
  const stacked = useStackedRows();
  return (
    <View
      accessible
      accessibilityLabel={text}
      style={[styles.badge, stacked && styles.stacked, { backgroundColor: solid ? s.foreground : s.background }]}
    >
      <Icon name={statusIcon[tone]} color={fg} />
      <AppText variant="button" color={fg} style={styles.text}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: 48,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: layout.buttonRadius,
    maxWidth: '100%',
  },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  text: { flexShrink: 1 },
});
