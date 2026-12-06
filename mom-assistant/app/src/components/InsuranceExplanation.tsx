import { ko } from '@/copy/ko';
import { insuranceSteps } from '@/domain/insurance';
import { insuranceScript } from '@/domain/speech-script';
import type { Capabilities, InsuranceBillExplanation } from '@/domain/types';

import { AmountSummary } from './AmountSummary';
import { AppText } from './AppText';
import { Button } from './Button';
import { ConclusionBanner } from './ConclusionBanner';
import { ListenControls } from './ListenControls';
import { StepList } from './Lists';
import { OriginalText } from './OriginalText';
import { ScreenLayout } from './ScreenLayout';
import { SectionCard } from './SectionCard';
import { SenderCheck } from './SenderCheck';
import { SourceLine } from './SourceLine';

export interface InsuranceExplanationProps {
  bill: InsuranceBillExplanation;
  capabilities: Capabilities;
  onBack: () => void;
  onAskMore: () => void;
}

/**
 * Screen 2, "Explain this" for an insurance bill, in the spec's explanation
 * order (section 05): conclusion + source → amount/date → what to do →
 * what is it / why it matters → collapsed original → listen, ask more.
 */
export function InsuranceExplanation({ bill, capabilities, onBack, onAskMore }: InsuranceExplanationProps) {
  const s = insuranceSteps(bill, capabilities);
  return (
    <ScreenLayout
      title={ko.insurance.title}
      onBack={onBack}
      actions={
        <>
          <ListenControls script={insuranceScript(bill, capabilities)} />
          <Button variant="secondary" icon="chat" label={ko.actions.askMore} onPress={onAskMore} />
        </>
      }
    >
      <ConclusionBanner tone={s.conclusionTone} text={s.conclusion}>
        <SenderCheck verification={bill.senderVerification} source={bill.source} />
        <SourceLine source={bill.source} />
      </ConclusionBanner>

      <AmountSummary
        amountDueNowCents={bill.amountDueNowCents}
        dueDate={bill.dueDate}
        paymentStatus={bill.paymentStatus}
        totalBalanceCents={bill.totalBalanceCents}
        sixMonthPremiumCents={bill.sixMonthPremiumCents}
        annualPremiumCents={bill.annualPremiumCents}
      />

      <SectionCard heading={ko.insurance.whatToDo} icon="list">
        <StepList steps={s.steps} />
      </SectionCard>

      <SectionCard heading={ko.insurance.whatIsIt} icon="document">
        {bill.whatIsIt.map((line, i) => (
          <AppText key={i}>{line}</AppText>
        ))}
      </SectionCard>

      <SectionCard heading={ko.insurance.whyItMatters} icon="car">
        {bill.whyItMatters.map((line, i) => (
          <AppText key={i}>{line}</AppText>
        ))}
      </SectionCard>

      <OriginalText text={bill.source.originalText} />
    </ScreenLayout>
  );
}
