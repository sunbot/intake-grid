import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ko } from '@/copy/ko';
import { layout, palette, space } from '@/design/tokens';

import { AppText } from './AppText';
import { Button } from './Button';

export interface ScreenLayoutProps {
  /** Page title (36 pt). Omit on Home. */
  title?: string;
  /** Called by the labeled back action. Omit only on Home. */
  onBack?: () => void;
  /** Main content, scrolls vertically. */
  children: ReactNode;
  /** Up to two stacked actions pinned below the content (e.g. 소리로 듣기, 더 물어보기). */
  actions?: ReactNode;
}

/**
 * Every mother-facing screen uses this frame: cream canvas, safe areas,
 * vertical scrolling (text may grow to 200%), and a clearly labeled back
 * action. No tab bar or hamburger menu (spec section 05).
 *
 * Actions are part of the scroll content, not a fixed footer: at 200% text a
 * fixed footer would cover most of a 390 × 844 screen.
 */
export function ScreenLayout({ title, onBack, children, actions }: ScreenLayoutProps) {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {onBack ? <Button variant="navigation" icon="back" label={ko.nav.back} onPress={onBack} /> : null}
        {title ? (
          <AppText variant="title" accessibilityRole="header" style={styles.title}>
            {title}
          </AppText>
        ) : null}
        <View style={styles.content}>{children}</View>
        {actions ? <View style={styles.actions}>{actions}</View> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.canvas },
  scroll: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: space.xs,
    paddingBottom: space.xxl,
    gap: space.md,
  },
  title: { marginBottom: space.xs },
  content: { gap: layout.cardGap },
  actions: { gap: layout.buttonGap, marginTop: space.lg },
});
