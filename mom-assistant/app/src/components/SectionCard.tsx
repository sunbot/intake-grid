import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { layout, palette, space, status, type StatusTone } from '@/design/tokens';

import { AppText } from './AppText';
import { Card } from './Card';
import { Icon, type IconName } from './Icon';

export interface SectionCardProps {
  heading: string;
  icon: IconName;
  /** Semantic tint. Omit for a calm surface card. */
  tone?: StatusTone;
  children: ReactNode;
}

/**
 * A titled explanation section (무엇인가요?, 왜 중요한가요?, 해야 할 일, 하지 마세요 …).
 * The icon sits above the heading rather than beside it, so 28 pt Korean body
 * text gets the full card width on a 390 pt screen.
 */
export function SectionCard({ heading, icon, tone, children }: SectionCardProps) {
  const accent = tone ? status[tone].foreground : palette.brand;
  const iconBg = tone ? palette.surface : status.completed.background;
  return (
    <Card tone={tone}>
      <View style={styles.header} accessibilityRole="header">
        <View style={[styles.iconWell, { backgroundColor: iconBg }]}>
          <Icon name={icon} color={accent} />
        </View>
        <AppText variant="heading" color={tone === 'danger' ? accent : palette.text} style={styles.heading}>
          {heading}
        </AppText>
      </View>
      <View style={styles.body}>{children}</View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  iconWell: {
    minWidth: layout.minTouchTarget - space.xs,
    minHeight: layout.minTouchTarget - space.xs,
    padding: space.xxs,
    borderRadius: layout.buttonRadius - 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { flexShrink: 1 },
  body: { marginTop: space.sm, gap: space.xs },
});
