import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/ds';
import { useTheme } from '@/theme/ThemeProvider';
import { useServerWaking } from '@/api/wake';

// A slow response can mean a cold start, a busy service or a slow connection.
const title = 'Still connecting…';
const detail = 'The server may be waking up. We’ll keep trying for up to 90 seconds.';

export function ServerWakingBanner() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const waking = useServerWaking();
  if (!waking) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + t.space.sm, left: t.space.md, right: t.space.md, zIndex: 50 }}>
      <View
        accessibilityRole="alert" accessibilityLiveRegion="polite" accessible
        accessibilityLabel={`${title} ${detail}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, padding: t.space.md, borderRadius: t.radii.card, backgroundColor: t.colors.surfaceRaised, borderWidth: 1, borderColor: t.colors.border }}>
        <ActivityIndicator color={t.colors.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="label">{title}</AppText>
          <AppText variant="caption" tone="secondary">{detail}</AppText>
        </View>
      </View>
    </View>
  );
}
