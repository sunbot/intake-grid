import { StyleSheet, View } from 'react-native';

import { ko } from '@/copy/ko';
import { formatKoreanDate } from '@/domain/format';
import type { Source } from '@/domain/types';
import { palette, space } from '@/design/tokens';
import { useStackedRows } from '@/design/text-scale';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

const kindIcon: Record<Source['kind'], IconName> = {
  email: 'document',
  text_message: 'chat',
  photo: 'camera',
  letter: 'document',
  voicemail: 'phone',
};

export function sourceText(source: Source): string {
  const when = source.receivedOn ? `, ${formatKoreanDate(source.receivedOn)}` : '';
  return `${ko.source.label}: ${source.senderName} ${ko.source.kinds[source.kind]}${when}`;
}

/**
 * Source attribution, e.g. "출처: USAA 이메일, 11월 28일". Kept visible near the
 * conclusion even when the original is collapsed (spec section 05). A photographed
 * bill must use kind "photo", not "email".
 */
export function SourceLine({ source }: { source: Source }) {
  const text = sourceText(source);
  const stacked = useStackedRows();
  return (
    <View style={[styles.row, stacked && styles.stacked]} accessible accessibilityLabel={text}>
      <Icon name={kindIcon[source.kind]} color={palette.textMuted} />
      <AppText variant="metadata" color={palette.textMuted} style={styles.text}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  text: { flexShrink: 1 },
});
