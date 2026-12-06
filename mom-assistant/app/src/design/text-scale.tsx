import { createContext, useContext, type ReactNode } from 'react';
import { PixelRatio, Platform } from 'react-native';

import { layout, type TypeStyle } from './tokens';

/**
 * Text scaling (spec section 03): honor the system text size up to 200%,
 * never shrink below the specified size, and never shrink text to fit.
 *
 * Scaling is applied explicitly (font size AND line height) instead of relying
 * on React Native's automatic scaling, so the line height always grows with the
 * text and enlarged Korean glyphs are never clipped. On web the browser's own
 * zoom handles scaling, so the system factor there is 1.
 */
const TextScaleContext = createContext<number | null>(null);

export function clampTextScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(Math.max(scale, 1), layout.maxTextScale);
}

/** Override for previews and tests (e.g. render a screen at 200%). */
export function TextScaleProvider({ scale, children }: { scale: number; children: ReactNode }) {
  return <TextScaleContext.Provider value={clampTextScale(scale)}>{children}</TextScaleContext.Provider>;
}

export function useTextScale(): number {
  const override = useContext(TextScaleContext);
  if (override !== null) return override;
  const system = Platform.OS === 'web' ? 1 : PixelRatio.getFontScale();
  return clampTextScale(system);
}

export function scaleType(style: TypeStyle, scale: number) {
  return {
    fontSize: Math.round(style.fontSize * scale),
    lineHeight: Math.round(style.lineHeight * scale),
  };
}

/**
 * At large text sizes, icon-beside-text rows waste scarce width on a 390 pt
 * screen; components stack the icon above the text instead.
 */
export const STACK_AT_SCALE = 1.5;

export function useStackedRows(): boolean {
  return useTextScale() >= STACK_AT_SCALE;
}
