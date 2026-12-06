import { StyleSheet, View } from 'react-native';

import { ko } from '@/copy/ko';
import { scamScript } from '@/domain/speech-script';
import type { ScamWarning } from '@/domain/types';
import { space, status } from '@/design/tokens';

import { Button } from './Button';
import { ConclusionBanner } from './ConclusionBanner';
import { ListenControls } from './ListenControls';
import { BulletList, StepList } from './Lists';
import { OriginalText } from './OriginalText';
import { ScreenLayout } from './ScreenLayout';
import { SectionCard } from './SectionCard';
import { SourceLine } from './SourceLine';
import { StatusBadge } from './StatusBadge';

export interface ScamWarningViewProps {
  warning: ScamWarning;
  onBack: () => void;
  onCheckWithFamily: () => void;
}

/**
 * Screen 3, scam warning. Same layout as calm explanations, but danger colors
 * and language. Protective instructions come before reasons (spec section 05);
 * the original text is collapsed and never tappable.
 */
export function ScamWarningView({ warning, onBack, onCheckWithFamily }: ScamWarningViewProps) {
  const riskTone = warning.risk === 'high' ? 'danger' : 'attention';
  return (
    <ScreenLayout
      title={ko.scam.screenTitle}
      onBack={onBack}
      actions={
        <>
          <Button variant="protective" icon="family" label={ko.actions.checkWithFamily} onPress={onCheckWithFamily} />
          <ListenControls script={scamScript(warning)} prominence="secondary" />
        </>
      }
    >
      <ConclusionBanner tone="danger" text={warning.headline}>
        <View style={styles.badges}>
          <StatusBadge
            tone={riskTone}
            emphasis={riskTone === 'danger' ? 'solid' : 'soft'}
            label={`${ko.scam.riskLabel} ${ko.scam.risk[warning.risk]}`}
          />
        </View>
        <SourceLine source={warning.source} />
      </ConclusionBanner>

      <SectionCard heading={ko.scam.doNot} icon="alert" tone="danger">
        <BulletList items={warning.doNot} />
      </SectionCard>

      <SectionCard heading={ko.scam.whatToDo} icon="list">
        <StepList steps={warning.whatToDo} color={status.danger.foreground} />
      </SectionCard>

      <SectionCard heading={ko.scam.why} icon="search">
        <BulletList items={warning.reasons} />
      </SectionCard>

      <OriginalText text={warning.source.originalText} />
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
