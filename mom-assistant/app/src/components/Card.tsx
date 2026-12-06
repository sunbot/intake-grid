import { StyleSheet, View, type ViewProps } from 'react-native';

import { layout, palette, status, type StatusTone } from '@/design/tokens';

export interface CardProps extends ViewProps {
  /** Tinted background + emphasized border for a semantic state; omit for a plain surface card. */
  tone?: StatusTone;
}

/** Clean surface card (spec: warm cream canvas, clean high-contrast cards). */
export function Card({ tone, style, ...rest }: CardProps) {
  const toned = tone
    ? {
        backgroundColor: status[tone].background,
        borderColor: tone === 'danger' ? status.danger.foreground : status[tone].background,
        borderWidth: tone === 'danger' ? layout.emphasisBorderWidth : layout.borderWidth,
      }
    : null;
  return <View style={[styles.card, toned, style]} {...rest} />;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: palette.surface,
    borderColor: palette.border,
    borderWidth: layout.borderWidth,
    borderRadius: layout.cardRadius,
    padding: layout.cardPadding,
  },
});
