import { useFonts } from 'expo-font';
import { Stack, useGlobalSearchParams } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { fontSources } from '@/design/fonts';
import { TextScaleProvider } from '@/design/text-scale';
import { palette } from '@/design/tokens';

void SplashScreen.preventAutoHideAsync();

/** Dev/preview only: `?textScale=2` renders at 200% text to check layouts. */
function PreviewTextScale({ children }: { children: ReactNode }) {
  const { textScale } = useGlobalSearchParams<{ textScale?: string }>();
  const scale = __DEV__ || process.env.EXPO_PUBLIC_PREVIEW === '1' ? Number(textScale) : NaN;
  return Number.isFinite(scale) ? <TextScaleProvider scale={scale}>{children}</TextScaleProvider> : <>{children}</>;
}

export default function RootLayout() {
  const [loaded, error] = useFonts(fontSources);

  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync();
  }, [loaded, error]);

  // If fonts fail, continue with system Korean fonts rather than blocking the app.
  if (!loaded && !error) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <PreviewTextScale>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.canvas } }} />
      </PreviewTextScale>
    </SafeAreaProvider>
  );
}
