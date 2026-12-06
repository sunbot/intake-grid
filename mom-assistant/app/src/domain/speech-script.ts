import { ko } from '@/copy/ko';

import { formatKoreanDate, formatKoreanDateOrNull, formatUsdOrNull } from './format';
import { insuranceSteps } from './insurance';
import type { Capabilities, InsuranceBillExplanation, ScamWarning, Source } from './types';

/**
 * Read-aloud scripts. Spec section 04: summarize the conclusion first and repeat
 * important dates and amounts. Section 05: for dangerous messages, protective
 * instructions come before reasons. The English original is never read aloud.
 */

function sourceSentence(source: Source): string {
  const kind = ko.source.kinds[source.kind];
  const when = source.receivedOn ? `, ${formatKoreanDate(source.receivedOn)}` : '';
  return `${ko.source.label}: ${source.senderName} ${kind}${when}.`;
}

/** Dollar amounts are spelled for the Korean voice, e.g. "142달러 18센트". */
export function spokenUsd(text: string): string {
  const m = /^(-?)\$([\d,]+)\.(\d{2})$/.exec(text);
  if (!m) return text;
  const [, sign, dollars, cents] = m;
  const d = `${dollars.replace(/,/g, '')}달러`;
  const c = Number(cents) > 0 ? ` ${Number(cents)}센트` : '';
  return `${sign ? '마이너스 ' : ''}${d}${c}`;
}

/**
 * Spoken amounts end in 달러/센트 (no final consonant), so a particle written for
 * the displayed "$142.18" must switch form: 이에요→예요, 을→를, 은→는.
 */
function speakAmounts(sentence: string): string {
  return sentence.replace(/(-?\$[\d,]+\.\d{2})(이에요|을|은)?/g, (_m, amount: string, particle?: string) => {
    const spoken = spokenUsd(amount);
    const fixed = particle === '이에요' ? '예요' : particle === '을' ? '를' : particle === '은' ? '는' : '';
    return spoken + fixed;
  });
}

export function insuranceScript(bill: InsuranceBillExplanation, caps: Capabilities): string {
  const s = insuranceSteps(bill, caps);
  const amount = formatUsdOrNull(bill.amountDueNowCents);
  const due = formatKoreanDateOrNull(bill.dueDate);
  const parts = [
    s.conclusion,
    amount
      ? `${ko.insurance.amountDueNow}은 ${amount}이에요.`
      : `${ko.insurance.amountDueNow}은 ${ko.insurance.unknownAmount}`,
    due ? `${ko.insurance.dueDate}은 ${due}이에요.` : '',
    ...s.steps,
    ...bill.whatIsIt,
    ...bill.whyItMatters,
    sourceSentence(bill.source),
  ];
  return parts.filter(Boolean).map(speakAmounts).join(' ');
}

export function scamScript(w: ScamWarning): string {
  const parts = [
    `${ko.scam.screenTitle}. ${w.headline}.`,
    `${ko.scam.riskLabel} ${ko.scam.risk[w.risk]}.`,
    `${ko.scam.doNot}. ${w.doNot.join(' ')}`,
    `${ko.scam.whatToDo} ${w.whatToDo.join(' ')}`,
    `${ko.scam.why} ${w.reasons.join(' ')}`,
    sourceSentence(w.source),
  ];
  return parts.join(' ');
}
