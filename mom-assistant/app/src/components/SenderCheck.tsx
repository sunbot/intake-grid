import { ko } from '@/copy/ko';
import type { SenderVerification, Source } from '@/domain/types';

import { StatusBadge } from './StatusBadge';

/**
 * Sender authenticity (spec section 06): "진짜 … 이에요" appears ONLY when the
 * sender was independently verified. An AI reading of the content is not
 * verification and is shown as unverified.
 */
export function SenderCheck({ verification, source }: { verification: SenderVerification; source: Source }) {
  switch (verification) {
    case 'independently_verified':
      return (
        <StatusBadge
          tone="completed"
          label={
            source.kind === 'email'
              ? ko.sender.verified(source.senderName)
              : ko.sender.verifiedGeneric(source.senderName, ko.source.kinds[source.kind])
          }
        />
      );
    case 'suspicious':
      return <StatusBadge tone="danger" label={ko.status.scam} />;
    case 'ai_assessment_only':
    case 'unverified':
      return <StatusBadge tone="unverified" label={ko.sender.notVerified} />;
  }
}
