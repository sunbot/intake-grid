import { StyleSheet, View } from 'react-native';

import { useTextScale } from '@/design/text-scale';
import { palette, space, type as typeScale } from '@/design/tokens';

import { AppText } from './AppText';

/**
 * Outstanding steps use numbered circles, never checkmarks: a checkmark reads
 * as "already done" (spec section 07).
 */
export function StepList({ steps, color = palette.brand }: { steps: string[]; color?: string }) {
  const scale = useTextScale();
  const size = Math.round(36 * scale);
  return (
    <View style={styles.list}>
      {steps.map((step, i) => (
        <View key={i} style={styles.row} accessible accessibilityLabel={`${i + 1}. ${step}`}>
          <View
            style={[
              styles.circle,
              // Center the circle on the first text line.
              { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
              { marginTop: Math.max(0, (typeScale.body.lineHeight * scale - size) / 2) },
            ]}
          >
            <AppText variant="button" color={palette.onBrand}>
              {i + 1}
            </AppText>
          </View>
          <AppText style={styles.text}>{step}</AppText>
        </View>
      ))}
    </View>
  );
}

/** Plain bullet list for reasons and "don't" instructions. */
export function BulletList({ items, color = palette.text }: { items: string[]; color?: string }) {
  return (
    <View style={styles.list}>
      {items.map((item, i) => (
        <View key={i} style={styles.row} accessible accessibilityLabel={item}>
          <AppText color={color} accessible={false}>
            •
          </AppText>
          <AppText color={color} style={styles.text}>
            {item}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  circle: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
});
