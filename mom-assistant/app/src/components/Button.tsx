import { Pressable, StyleSheet, View, type PressableProps } from 'react-native';

import { interaction, layout, palette, space } from '@/design/tokens';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

/**
 * Action hierarchy (spec section 04):
 * - primary: full-width filled forest green; one dominant action per screen (소리로 듣기)
 * - secondary: outlined green (더 물어보기)
 * - protective: filled danger red, scam state only (가족에게 확인하기)
 * - navigation: clearly labeled back/home
 */
export type ButtonVariant = 'primary' | 'secondary' | 'protective' | 'navigation';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  icon?: IconName;
  variant?: ButtonVariant;
  /** Extra context for VoiceOver when the visible label isn't enough. */
  accessibilityHint?: string;
}

export const buttonColors = {
  primary: {
    background: palette.brand,
    border: palette.brand,
    text: palette.onBrand,
    pressed: interaction.brandPressed,
  },
  secondary: {
    background: palette.surface,
    border: palette.brand,
    text: palette.brand,
    pressed: interaction.secondaryPressed,
  },
  protective: {
    background: palette.danger,
    border: palette.danger,
    text: palette.onDanger,
    pressed: interaction.dangerPressed,
  },
  navigation: {
    background: 'transparent',
    border: 'transparent',
    text: palette.text,
    pressed: interaction.navigationPressed,
  },
} as const;

export function Button({ label, icon, variant = 'primary', disabled, accessibilityHint, ...rest }: ButtonProps) {
  const v = buttonColors[variant];
  const isNav = variant === 'navigation';
  const textColor = disabled ? interaction.disabledText : v.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={isNav ? space.xs : undefined}
      style={({ pressed }) => [
        styles.base,
        isNav ? styles.nav : styles.full,
        disabled
          ? { backgroundColor: interaction.disabledBackground, borderColor: interaction.disabledBackground }
          : { backgroundColor: pressed ? v.pressed : v.background, borderColor: v.border },
      ]}
      {...rest}
    >
      <View style={styles.content}>
        {icon ? <Icon name={icon} color={textColor} /> : null}
        <AppText variant="button" color={textColor} style={styles.label}>
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: layout.buttonRadius,
    borderWidth: layout.emphasisBorderWidth,
    justifyContent: 'center',
  },
  full: {
    alignSelf: 'stretch',
    minHeight: layout.primaryButtonHeight,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  nav: {
    alignSelf: 'flex-start',
    minHeight: layout.minTouchTarget,
    minWidth: layout.minTouchTarget,
    paddingHorizontal: space.sm,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  label: { textAlign: 'center', flexShrink: 1 },
});
