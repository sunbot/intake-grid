import { router } from 'expo-router';

import { InsuranceExplanation } from '@/components';
import { sampleCapabilities, sampleInsuranceBill } from '@/domain/sample-data';

/** Screen 2 with SAMPLE data until the explanation backend exists. */
export default function InsuranceSample() {
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <InsuranceExplanation
      bill={sampleInsuranceBill}
      capabilities={sampleCapabilities}
      onBack={back}
      onAskMore={() => router.push('/not-ready?feature=ask-more')}
    />
  );
}
