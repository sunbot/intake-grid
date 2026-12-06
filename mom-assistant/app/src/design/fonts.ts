import { Platform } from 'react-native';

import { fontFamily, type FontWeightName } from './tokens';

/** Font sources for expo-font's useFonts(); keys must match tokens.fontFamily. */
export const fontSources = {
  [fontFamily.regular]: require('../../assets/fonts/Pretendard-Regular.otf'),
  [fontFamily.medium]: require('../../assets/fonts/Pretendard-Medium.otf'),
  [fontFamily.semibold]: require('../../assets/fonts/Pretendard-SemiBold.otf'),
  [fontFamily.bold]: require('../../assets/fonts/Pretendard-Bold.otf'),
};

/** Resolve a weight token to a fontFamily value, with system fallbacks on web. */
export function fontFor(weight: FontWeightName): string {
  const face = fontFamily[weight];
  return Platform.OS === 'web' ? `"${face}", ${fontFamily.webFallback}` : face;
}
