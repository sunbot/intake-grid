import { router } from 'expo-router';

import { Button, ScreenLayout, StateView } from '@/components';
import { ko } from '@/copy/ko';

/**
 * Honest placeholder for features without a backend yet. It never claims an
 * action happened (e.g. that family was notified). See design-decisions D7.
 */
export default function NotReady() {
  const goHome = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <ScreenLayout
      onBack={goHome}
      actions={<Button variant="secondary" icon="home" label={ko.nav.home} onPress={() => router.replace('/')} />}
    >
      <StateView kind="notReady" />
    </ScreenLayout>
  );
}
