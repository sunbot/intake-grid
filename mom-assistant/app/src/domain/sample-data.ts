import type { Capabilities, InsuranceBillExplanation, ScamWarning } from './types';

/**
 * SAMPLE DATA ONLY: the figures from the spec's reference mockups
 * ($142.18, December 15, $2,004 six-month premium). Not a real bill.
 *
 * Defaults are deliberately conservative: the sender is NOT independently
 * verified and payment monitoring is NOT configured, because neither exists yet.
 */
export const sampleCapabilities: Capabilities = {
  paymentMonitoringConfigured: false,
};

export const sampleInsuranceBill: InsuranceBillExplanation = {
  kind: 'insurance_bill',
  source: {
    kind: 'email',
    senderName: 'USAA',
    receivedOn: '2026-11-28',
    originalText: 'Your auto insurance premium is $2,004.00 for the next 6 months. Amount due: $142.18 by Dec 15.',
  },
  senderVerification: 'ai_assessment_only',
  insurerName: 'USAA',
  policyLabel: '자동차 보험',
  amountDueNowCents: 14218,
  dueDate: '2026-12-15',
  totalBalanceCents: null,
  sixMonthPremiumCents: 200400,
  annualPremiumCents: null,
  paymentStatus: 'autopay_enabled',
  whatIsIt: ['USAA 자동차 보험 청구서예요.', '지금 내야 할 금액은 $142.18이에요.'],
  whyItMatters: ['보험료가 제때 처리되어야', '자동차 보험이 계속 유지돼요.'],
};

export const sampleScamWarning: ScamWarning = {
  kind: 'scam_warning',
  source: {
    kind: 'text_message',
    senderName: '모르는 번호',
    receivedOn: '2026-12-05',
    originalText: 'Your package is on hold. Confirm your address here: track-delivery-now.com',
  },
  headline: '택배 사기 문자일 수 있어요',
  risk: 'high',
  doNot: ['링크를 누르지 마세요.', '답장하지 마세요.'],
  whatToDo: ['가족에게 먼저 보여주세요.', '공식 택배 회사 앱이나 홈페이지에서 직접 확인하세요.'],
  reasons: ['공식 배송 회사 이름이 없어요.', '낯선 링크를 누르게 해요.', '급하게 확인하라고 재촉해요.'],
};
