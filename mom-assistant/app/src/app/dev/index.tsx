import { router } from 'expo-router';

import { AppText, Button, ScreenLayout, StateView } from '@/components';

/**
 * Developer gallery (not linked from Home): reference screens and shared
 * states for design review. Add `?textScale=2` to any route to preview 200% text.
 */
export default function DevGallery() {
  return (
    <ScreenLayout title="Design gallery" onBack={() => router.replace('/')}>
      <AppText variant="metadata">Sample data only. Not real bills or messages.</AppText>
      <Button variant="secondary" label="Screen 2 · 보험 청구서" onPress={() => router.push('/explain/insurance')} />
      <Button variant="secondary" label="Screen 3 · 사기 의심" onPress={() => router.push('/explain/scam')} />
      <StateView kind="loading" />
      <StateView kind="offline" onRetry={() => {}} />
      <StateView kind="error" onRetry={() => {}} />
      <StateView kind="notReady" />
    </ScreenLayout>
  );
}
