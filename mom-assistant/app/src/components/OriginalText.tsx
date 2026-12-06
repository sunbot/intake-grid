import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ko } from '@/copy/ko';
import { layout, palette, space } from '@/design/tokens';

import { AppText } from './AppText';
import { Card } from './Card';
import { Icon } from './Icon';

/**
 * The original English, collapsed by default (spec sections 05 and 08).
 * Rendered as plain, non-selectable text with data detection off, so a
 * suspicious link or phone number can never be tapped.
 */
export function OriginalText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={open ? ko.source.originalHide : ko.source.original}
        onPress={() => setOpen((o) => !o)}
        style={styles.toggle}
      >
        <AppText variant="bodyStrong" style={styles.label}>
          {ko.source.original}
        </AppText>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} />
      </Pressable>
      {open ? (
        <View style={styles.body}>
          <AppText
            variant="source"
            color={palette.textMuted}
            selectable={false}
            dataDetectorType="none"
            testID="original-text"
          >
            {`“${text}”`}
          </AppText>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  toggle: {
    minHeight: layout.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  label: { flexShrink: 1 },
  body: { marginTop: space.xs },
});
