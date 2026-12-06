import { Pressable, StyleSheet, View } from 'react-native';

import { interaction, layout, palette, space, status } from '@/design/tokens';
import { useStackedRows } from '@/design/text-scale';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export interface HomeActionProps {
  label: string;
  icon: IconName;
  onPress: () => void;
}

/** One of the four large Home actions (spec: 88–104 pt minimum height, labeled). */
export function HomeAction({ label, icon, onPress }: HomeActionProps) {
  const stacked = useStackedRows();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        stacked && styles.stacked,
        { backgroundColor: pressed ? interaction.secondaryPressed : palette.surface },
      ]}
    >
      <View style={styles.iconWell}>
        <Icon name={icon} size={layout.criticalIconSize} color={palette.brand} />
      </View>
      <AppText variant="heading" style={styles.label}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  action: {
    minHeight: layout.homeActionHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: layout.cardRadius,
    borderWidth: layout.emphasisBorderWidth,
    borderColor: palette.brand,
  },
  iconWell: {
    minWidth: 64,
    minHeight: 64,
    padding: space.xs,
    borderRadius: layout.buttonRadius,
    backgroundColor: status.completed.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  label: { flexShrink: 1 },
});
