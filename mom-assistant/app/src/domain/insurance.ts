import { ko } from '@/copy/ko';
import type { StatusTone } from '@/design/tokens';

import { formatKoreanDateOrNull, formatUsdOrNull } from './format';
import type { Capabilities, InsuranceBillExplanation, PaymentStatus } from './types';

export interface PaymentStatusDisplay {
  tone: StatusTone;
  label: string;
}

/** Status chip for a payment state. Autopay enabled is shown as a setting, not as "paid". */
export function paymentStatusDisplay(status: PaymentStatus): PaymentStatusDisplay {
  switch (status) {
    case 'paid':
      return { tone: 'completed', label: ko.status.paid };
    case 'autopay_scheduled':
      return { tone: 'info', label: ko.status.autopayScheduled };
    case 'autopay_enabled':
      return { tone: 'info', label: ko.status.autopayEnabled };
    case 'failed':
      return { tone: 'attention', label: ko.status.paymentFailed };
    case 'not_paid':
      return { tone: 'attention', label: ko.status.notPaid };
    case 'unknown':
      return { tone: 'unverified', label: ko.status.paymentUnknown };
  }
}

export interface InsuranceSteps {
  /** Outstanding steps, rendered as a numbered list (never checkmarks). */
  steps: string[];
  /** True when the conclusion is "nothing to do". */
  noActionNeeded: boolean;
  /**
   * Immediate conclusion (spec section 05, order 1): what this is and whether
   * it needs attention. Used at the top of the screen and first in read-aloud.
   */
  conclusion: string;
  conclusionTone: StatusTone;
}

/**
 * Chooses the "해야 할 일" copy following spec section 07:
 * - "자동 납부가 켜져 있으니 따로 하실 일은 없어요." only when the known arrangement
 *   means no action is required;
 * - "…알려드릴게요." only when payment monitoring is configured;
 * - otherwise say the payment status is not yet confirmed;
 * - never encourage manual payment when autopay is scheduled.
 */
export function insuranceSteps(bill: InsuranceBillExplanation, caps: Capabilities): InsuranceSteps {
  const amount = formatUsdOrNull(bill.amountDueNowCents);
  const due = formatKoreanDateOrNull(bill.dueDate);

  const what = ko.insurance.isBill(bill.insurerName, bill.policyLabel);
  const none = `${what} ${ko.insurance.attentionNone}`;
  const needed = `${what} ${ko.insurance.attentionNeeded}`;

  const followUp = (): string =>
    caps.paymentMonitoringConfigured && due ? ko.insurance.willNotifyAfter(due) : ko.insurance.paymentNotConfirmed;

  switch (bill.paymentStatus) {
    case 'paid':
      return {
        steps: [ko.insurance.alreadyPaid],
        noActionNeeded: true,
        conclusion: none,
        conclusionTone: 'completed',
      };
    case 'autopay_enabled':
    case 'autopay_scheduled':
      return {
        steps: [ko.insurance.noActionAutopay, followUp()],
        noActionNeeded: true,
        conclusion: none,
        conclusionTone: 'info',
      };
    case 'failed':
      return {
        steps: [ko.insurance.failedPayment],
        noActionNeeded: false,
        conclusion: needed,
        // Danger red is reserved for scams (spec: Danger / 사기 의심); see design-decisions D6.
        conclusionTone: 'attention',
      };
    case 'not_paid':
    case 'unknown': {
      const pay = amount
        ? due
          ? ko.insurance.payBy(amount, due)
          : ko.insurance.payByNoDate(amount)
        : ko.insurance.paymentNotConfirmed;
      const steps = bill.paymentStatus === 'unknown' ? [pay, ko.insurance.askFamilyToCheck] : [pay];
      return { steps, noActionNeeded: false, conclusion: needed, conclusionTone: 'attention' };
    }
  }
}
