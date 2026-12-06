import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ko } from '@/copy/ko';
import { layout, palette, space, status } from '@/design/tokens';
import { useStackedRows } from '@/design/text-scale';

import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';
import { Icon } from './Icon';

export type StateKind = 'loading' | 'offline' | 'error' | 'notReady';

export interface StateViewProps {
  kind: StateKind;
  /** Retry for offline/error. Every failure offers a way forward (spec section 04). */
  onRetry?: () => void;
  /** Overrides the default Korean message. */
  message?: string;
}

const defaults: Record<StateKind, { message: string; detail?: string }> = {
  loading: { message: ko.states.loading },
  offline: { message: ko.states.offline },
  error: { message: ko.states.error },
  notReady: { message: ko.states.notReady, detail: ko.states.notReadyDetail },
};

/** Korean loading, offline, error and not-yet-built states. */
export function StateView({ kind, onRetry, message }: StateViewProps) {
  const d = defaults[kind];
  const stacked = useStackedRows();
  const tone = kind === 'loading' ? 'info' : kind === 'notReady' ? 'unverified' : 'attention';
  return (
    <Card tone={tone}>
      <View
        style={[styles.row, stacked && styles.stacked]}
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={message ?? d.message}
      >
        {kind === 'loading' ? (
          <ActivityIndicator size="large" color={palette.brand} />
        ) : (
          <Icon
            name={kind === 'offline' ? 'offline' : kind === 'notReady' ? 'clock' : 'alert'}
            size={layout.criticalIconSize}
            color={status[tone].foreground}
          />
        )}
        <AppText style={styles.text}>{message ?? d.message}</AppText>
      </View>
      {d.detail ? (
        <AppText color={palette.textMuted} style={styles.detail}>
          {d.detail}
        </AppText>
      ) : null}
      {onRetry && (kind === 'offline' || kind === 'error') ? (
        <View style={styles.retry}>
          <Button variant="secondary" icon="retry" label={ko.actions.retry} onPress={onRetry} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  text: { flexShrink: 1 },
  detail: { marginTop: space.sm },
  retry: { marginTop: space.md },
});
