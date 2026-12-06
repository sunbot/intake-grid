import { router } from 'expo-router';

import { ScamWarningView } from '@/components';
import { sampleScamWarning } from '@/domain/sample-data';

/** Screen 3 with SAMPLE data until message analysis exists. */
export default function ScamSample() {
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <ScamWarningView
      warning={sampleScamWarning}
      onBack={back}
      onCheckWithFamily={() => router.push('/not-ready?feature=family-help')}
    />
  );
}
