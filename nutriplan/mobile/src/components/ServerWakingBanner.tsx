import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/ds';
import { useTheme } from '@/theme/ThemeProvider';
import { useServerWaking } from '@/api/wake';

/**
 * Shown while a read has been waiting a few seconds, which on free hosting usually means the server (and then the database)
 * is waking up. It retries by itself, so there is nothing to tap; it never blocks the screen underneath.
 */
export function ServerWakingBanner() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const waking = useServerWaking();
  if (!waking) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + t.space.sm, left: t.space.md, right: t.space.md, zIndex: 50 }}>
      <View
        accessibilityRole="alert" accessibilityLiveRegion="polite" accessible
        accessibilityLabel="Waking the server up. It sleeps when idle, so this can take up to a minute. The app will keep trying."
        style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, padding: t.space.md, borderRadius: t.radii.card, backgroundColor: t.colors.surfaceRaised, borderWidth: 1, borderColor: t.colors.border }}>
        <ActivityIndicator color={t.colors.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="label">Waking the server up…</AppText>
          <AppText variant="caption" tone="secondary">It sleeps when idle, so this can take up to a minute. Trying again automatically.</AppText>
        </View>
      </View>
    </View>
  );
}
