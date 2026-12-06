/**
 * Warm Clarity design tokens: the single source of truth for every visual
 * value in the app. Values come from the Warm Clarity Design Specification
 * v1.0 (docs/design-spec.md, sections 02-04). Components must read from here;
 * no screen-specific colors, sizes or spacing.
 *
 * All sizes are logical points (dp on Android, CSS px on web), not physical pixels.
 */

/** Section 02: base palette. */
export const palette = {
  canvas: '#FAF6EE',
  surface: '#FFFEFB',
  border: '#E2DBD0',
  text: '#242823',
  textMuted: '#555B55',
  brand: '#14583E',
  onBrand: '#FFFFFF',
  danger: '#A32323',
  onDanger: '#FFFFFF',
} as const;

/**
 * Interaction states. Not given as hex in the spec; section 02 requires pressed,
 * focus and disabled states to keep contrast, which tests/tokens-test verifies.
 * See docs/design-decisions.md (D8).
 */
export const interaction = {
  brandPressed: '#0E4430',
  dangerPressed: '#821B1B',
  secondaryPressed: '#E6F0E5',
  navigationPressed: '#EEE8DD',
  focusRing: '#14583E',
  /** Disabled controls keep readable text; they are dimmed by color, not opacity. */
  disabledBackground: '#E9E4DA',
  disabledText: '#555B55',
} as const;

/**
 * Section 02: semantic states. Color never carries meaning alone; every
 * state also has a Korean label and an icon (see components/StatusBadge).
 */
export type StatusTone = 'info' | 'completed' | 'attention' | 'danger' | 'unverified';

export const status: Record<StatusTone, { foreground: string; background: string; label: string }> = {
  info: { foreground: '#234D73', background: '#E8EFF6', label: '안내' },
  completed: { foreground: '#14583E', background: '#E6F0E5', label: '완료' },
  attention: { foreground: '#78500B', background: '#FFF0D1', label: '확인 필요' },
  danger: { foreground: '#A32323', background: '#FCE8E5', label: '사기 의심' },
  unverified: { foreground: '#555B55', background: '#EEECE8', label: '확인되지 않음' },
};

/** Section 03: font families. Pretendard is bundled; system fallbacks are listed for web. */
export const fontFamily = {
  regular: 'Pretendard-Regular',
  medium: 'Pretendard-Medium',
  semibold: 'Pretendard-SemiBold',
  bold: 'Pretendard-Bold',
  /** Web CSS fallback stack after the bundled face. */
  webFallback: '"Apple SD Gothic Neo", "Noto Sans KR", sans-serif',
} as const;

export type FontWeightName = keyof Omit<typeof fontFamily, 'webFallback'>;

export interface TypeStyle {
  fontSize: number;
  lineHeight: number;
  weight: FontWeightName;
}

/** Section 03: mother-facing type scale. Body is never below 28. */
export const type = {
  display: { fontSize: 48, lineHeight: 60, weight: 'bold' },
  title: { fontSize: 36, lineHeight: 48, weight: 'bold' },
  heading: { fontSize: 30, lineHeight: 42, weight: 'semibold' },
  body: { fontSize: 28, lineHeight: 42, weight: 'regular' },
  bodyStrong: { fontSize: 28, lineHeight: 42, weight: 'medium' },
  button: { fontSize: 26, lineHeight: 36, weight: 'semibold' },
  metadata: { fontSize: 22, lineHeight: 32, weight: 'regular' },
  source: { fontSize: 20, lineHeight: 30, weight: 'regular' },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof type;

/**
 * Section 05 (Family interface): caregiver surfaces use moderate density,
 * 14-16 pt body, same status semantics. Values beyond "14-16 pt body" are
 * not in the spec; see docs/design-decisions.md (D9).
 */
export const familyType = {
  title: { fontSize: 24, lineHeight: 32, weight: 'bold' },
  heading: { fontSize: 18, lineHeight: 26, weight: 'semibold' },
  body: { fontSize: 16, lineHeight: 24, weight: 'regular' },
  small: { fontSize: 14, lineHeight: 20, weight: 'regular' },
} as const satisfies Record<string, TypeStyle>;

/** Section 03: spacing scale 4, 8, 12, 16, 24, 32, 48, 64. */
export const space = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  xxxl: 64,
} as const;

/** Section 03: layout tokens. */
export const layout = {
  screenMargin: 20,
  cardPadding: 24,
  cardGap: 16,
  sectionGap: 32,
  buttonGap: 12,
  minTouchTarget: 60,
  primaryButtonHeight: 72,
  homeActionHeight: 96,
  cardRadius: 18,
  buttonRadius: 16,
  borderWidth: 1,
  emphasisBorderWidth: 2,
  iconSize: 28,
  criticalIconSize: 44,
  /** iPhone 12 portrait, logical points. */
  referenceViewport: { width: 390, height: 844 },
  /** Accessibility: support system text up to 200%. Never shrink below 100%. */
  maxTextScale: 2,
} as const;

/** Section 04: speech defaults ("slightly slower default speech"). */
export const speech = {
  language: 'ko-KR',
  rate: 0.85,
} as const;

export const tokens = { palette, interaction, status, fontFamily, type, familyType, space, layout, speech };
export default tokens;
