import { StyleSheet, View } from 'react-native';

import { ko } from '@/copy/ko';
import { canPause, useSpeech } from '@/hooks/use-speech';
import { layout, palette, space, status } from '@/design/tokens';

import { AppText } from './AppText';
import { Button } from './Button';

export interface ListenControlsProps {
  /** The text read aloud; conclusion first (see domain/speech-script). */
  script: string;
  /**
   * "primary": the screen's dominant action (calm explanations).
   * "secondary": outlined, when a protective action leads (scam warnings).
   */
  prominence?: 'primary' | 'secondary';
}

/**
 * 소리로 듣기 and its large pause / resume / replay controls (spec section 04).
 * While speaking, the status is announced in words, not only by icon.
 */
export function ListenControls({ script, prominence = 'primary' }: ListenControlsProps) {
  const { state, play, pause, resume, replay, stop } = useSpeech(script);
  const variant = prominence === 'primary' ? 'primary' : 'secondary';

  if (state === 'idle' || state === 'error') {
    return (
      <View style={styles.group}>
        {state === 'error' ? (
          <AppText variant="metadata" color={status.attention.foreground} accessibilityLiveRegion="polite">
            {ko.states.speechUnavailable}
          </AppText>
        ) : null}
        <Button
          variant={variant}
          icon="speaker"
          label={state === 'error' ? ko.actions.retry : ko.actions.listen}
          onPress={play}
        />
      </View>
    );
  }

  const speaking = state === 'speaking';
  return (
    <View style={styles.group}>
      <View style={styles.status} accessibilityLiveRegion="polite">
        <AppText variant="metadata" color={palette.brand}>
          {speaking ? ko.speech.playing : ko.speech.paused}
        </AppText>
      </View>
      {canPause ? (
        <Button
          variant={variant}
          icon={speaking ? 'pause' : 'play'}
          label={speaking ? ko.actions.pause : ko.actions.resume}
          onPress={speaking ? pause : resume}
        />
      ) : (
        <Button variant={variant} icon="stop" label={ko.actions.stop} onPress={stop} />
      )}
      <Button variant="secondary" icon="replay" label={ko.actions.replay} onPress={replay} />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: layout.buttonGap },
  status: { alignItems: 'center', paddingVertical: space.xxs },
});
