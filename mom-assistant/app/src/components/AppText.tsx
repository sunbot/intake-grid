import { Platform, Text, type TextProps, type TextStyle } from 'react-native';

import { fontFor } from '@/design/fonts';
import { scaleType, useTextScale } from '@/design/text-scale';
import { palette, type, type TypeVariant } from '@/design/tokens';

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  /** Defaults to primary text. Use token values only. */
  color?: string;
}

/**
 * Korean wraps between words, not inside them (설명해드|릴게요 is hard to read).
 * iOS: lineBreakStrategyIOS "hangul-word". Web: CSS word-break keep-all
 * (react-native-web passes `wordBreak` through; RN's types don't list it).
 * Android has no equivalent in React Native; see design-decisions D11.
 */
const webWordBreak = (Platform.OS === 'web' ? { wordBreak: 'keep-all', overflowWrap: 'anywhere' } : {}) as TextStyle;

/**
 * The only text primitive for mother-facing screens. Applies the type scale,
 * system text scaling (up to 200%) and Pretendard. It never shrinks to fit
 * (no adjustsFontSizeToFit, no numberOfLines truncation by default).
 */
export function AppText({ variant = 'body', color = palette.text, style, ...rest }: AppTextProps) {
  const scale = useTextScale();
  const t = type[variant];
  return (
    <Text
      allowFontScaling={false /* scaling is applied explicitly via useTextScale */}
      lineBreakStrategyIOS="hangul-word"
      style={[{ ...scaleType(t, scale), fontFamily: fontFor(t.weight), color }, webWordBreak, style]}
      {...rest}
    />
  );
}
