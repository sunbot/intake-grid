/**
 * Data model for what the UI may claim. The spec's data-integrity rules
 * (section 06) are encoded in these types so a screen cannot overstate facts:
 * unknown amounts stay unknown, autopay is never payment, sender authenticity
 * needs independent verification, and follow-up promises need real monitoring.
 */

/** A known amount in US cents, or null when the source doesn't state it. */
export type Cents = number | null;

/** A calendar date without a time (ISO yyyy-mm-dd), or null when unknown. */
export type IsoDate = string | null;

/**
 * Distinct payment states (section 06: "Distinguish autopay enabled,
 * scheduled, paid and failed"). `autopay_enabled` is NOT proof of payment.
 */
export type PaymentStatus = 'unknown' | 'not_paid' | 'autopay_enabled' | 'autopay_scheduled' | 'paid' | 'failed';

/**
 * How the sender's identity was established. Only `independently_verified`
 * (e.g. a matching trusted sender record, authenticated email headers checked by
 * code, a phone call to a known number) allows "진짜 … 이에요". AI reading of the
 * content alone is `ai_assessment_only`, which the UI shows as unverified.
 */
export type SenderVerification = 'independently_verified' | 'ai_assessment_only' | 'unverified' | 'suspicious';

export type SourceKind = 'email' | 'text_message' | 'photo' | 'letter' | 'voicemail';

export interface Source {
  kind: SourceKind;
  /** Display name of the sender or organization, as stated by the source. */
  senderName: string;
  /** When the item was received or the photo taken. */
  receivedOn: IsoDate;
  /** Original English text. Rendered as plain text only; never linkified. */
  originalText: string;
}

/** What the app is actually set up to do after this screen. */
export interface Capabilities {
  /** True only when a real integration watches for the payment result. */
  paymentMonitoringConfigured: boolean;
}

export interface InsuranceBillExplanation {
  kind: 'insurance_bill';
  source: Source;
  senderVerification: SenderVerification;
  insurerName: string;
  /** e.g. "자동차 보험" */
  policyLabel: string;
  amountDueNowCents: Cents;
  dueDate: IsoDate;
  totalBalanceCents: Cents;
  /** Six-month premium and annual premium are separate fields; never infer one from the other. */
  sixMonthPremiumCents: Cents;
  annualPremiumCents: Cents;
  paymentStatus: PaymentStatus;
  /** Plain-Korean sentences written for this item (해요체). */
  whatIsIt: string[];
  whyItMatters: string[];
}

export type RiskLevel = 'high' | 'medium' | 'low_but_unconfirmed';

export interface ScamWarning {
  kind: 'scam_warning';
  source: Source;
  /** Short conclusion, e.g. "택배 사기 문자일 수 있어요". */
  headline: string;
  risk: RiskLevel;
  doNot: string[];
  whatToDo: string[];
  reasons: string[];
}

export type Explanation = InsuranceBillExplanation | ScamWarning;
