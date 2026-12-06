import { ko } from '@/copy/ko';
import { clampTextScale, scaleType } from '@/design/text-scale';
import { type } from '@/design/tokens';
import { formatKoreanDate, formatUsd } from '@/domain/format';
import { insuranceSteps, paymentStatusDisplay } from '@/domain/insurance';
import { sampleCapabilities, sampleInsuranceBill, sampleScamWarning } from '@/domain/sample-data';
import { insuranceScript, scamScript, spokenUsd } from '@/domain/speech-script';
import type { InsuranceBillExplanation } from '@/domain/types';

const bill = (over: Partial<InsuranceBillExplanation>): InsuranceBillExplanation => ({
  ...sampleInsuranceBill,
  ...over,
});

describe('formatting', () => {
  it('formats US amounts and Korean dates', () => {
    expect(formatUsd(14218)).toBe('$142.18');
    expect(formatUsd(200400)).toBe('$2,004.00');
    expect(formatKoreanDate('2026-12-15')).toBe('12월 15일');
    expect(formatKoreanDate('2026-12-15', true)).toBe('2026년 12월 15일');
  });

  it('spells amounts for the Korean voice', () => {
    expect(spokenUsd('$142.18')).toBe('142달러 18센트');
    expect(spokenUsd('$2,004.00')).toBe('2004달러');
  });
});

describe('insurance copy rules (spec section 07)', () => {
  it('never treats autopay enabled as paid', () => {
    expect(paymentStatusDisplay('autopay_enabled').label).toBe(ko.status.autopayEnabled);
    expect(paymentStatusDisplay('autopay_enabled').label).not.toBe(ko.status.paid);
    expect(paymentStatusDisplay('autopay_enabled').tone).not.toBe('completed');
  });

  it('does not promise follow-up when payment monitoring is not configured', () => {
    const s = insuranceSteps(sampleInsuranceBill, { paymentMonitoringConfigured: false });
    expect(s.steps).toEqual([ko.insurance.noActionAutopay, ko.insurance.paymentNotConfirmed]);
    expect(s.steps.join(' ')).not.toContain('알려드릴게요');
  });

  it('promises follow-up only when monitoring is configured', () => {
    const s = insuranceSteps(sampleInsuranceBill, { paymentMonitoringConfigured: true });
    expect(s.steps).toContain('12월 15일 이후에 납부가 되었는지 알려드릴게요.');
  });

  it('does not encourage manual payment when autopay is scheduled', () => {
    const s = insuranceSteps(bill({ paymentStatus: 'autopay_scheduled' }), sampleCapabilities);
    expect(s.steps.join(' ')).not.toMatch(/내야 해요|납부하세요/);
  });

  it('does not say "nothing to do" when payment status is unknown', () => {
    const s = insuranceSteps(bill({ paymentStatus: 'unknown' }), sampleCapabilities);
    expect(s.noActionNeeded).toBe(false);
    expect(s.steps.join(' ')).not.toContain('따로 하실 일은 없어요');
    expect(s.steps).toContain(ko.insurance.askFamilyToCheck);
  });

  it('keeps unknown amounts unknown', () => {
    const s = insuranceSteps(bill({ paymentStatus: 'not_paid', amountDueNowCents: null }), sampleCapabilities);
    expect(s.steps.join(' ')).not.toMatch(/\$/);
  });

  it('reserves danger red for scams', () => {
    expect(insuranceSteps(bill({ paymentStatus: 'failed' }), sampleCapabilities).conclusionTone).not.toBe('danger');
    expect(paymentStatusDisplay('failed').tone).not.toBe('danger');
  });
});

describe('read-aloud scripts (spec section 04)', () => {
  it('starts with the conclusion and repeats the amount and date', () => {
    const script = insuranceScript(sampleInsuranceBill, sampleCapabilities);
    expect(script.startsWith('USAA 자동차 보험 청구서예요.')).toBe(true);
    expect(script).toContain('142달러 18센트예요');
    expect(script).toContain('12월 15일');
    expect(script).not.toContain('$');
    expect(script).not.toContain(sampleInsuranceBill.source.originalText);
  });

  it('puts protective instructions before reasons for scams', () => {
    const script = scamScript(sampleScamWarning);
    expect(script.indexOf('링크를 누르지 마세요')).toBeLessThan(script.indexOf('공식 배송 회사 이름이 없어요'));
    expect(script.startsWith('사기 의심')).toBe(true);
  });
});

describe('text scaling (spec section 03)', () => {
  it('scales up to 200% and never shrinks', () => {
    expect(clampTextScale(0.8)).toBe(1);
    expect(clampTextScale(3.1)).toBe(2);
    expect(scaleType(type.body, 2)).toEqual({ fontSize: 56, lineHeight: 84 });
  });
});
