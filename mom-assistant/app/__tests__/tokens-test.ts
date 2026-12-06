import { buttonColors } from '@/components/Button';
import { contrastRatio } from '@/design/contrast';
import { familyType, interaction, layout, palette, status, type } from '@/design/tokens';

/** Spec section 02 contrast table and section 08 checklist. */
describe('Warm Clarity tokens', () => {
  it('matches the spec semantic-state contrast ratios', () => {
    const expected = { info: 7.61, completed: 7.2, attention: 6.32, danger: 6.31, unverified: 5.91 } as const;
    for (const [tone, ratio] of Object.entries(expected)) {
      const s = status[tone as keyof typeof status];
      expect(contrastRatio(s.foreground, s.background)).toBeCloseTo(ratio, 1);
    }
  });

  it('matches the spec core contrast checks', () => {
    expect(contrastRatio(palette.text, palette.canvas)).toBeCloseTo(13.89, 1);
    expect(contrastRatio(palette.textMuted, palette.canvas)).toBeCloseTo(6.46, 1);
    expect(contrastRatio(palette.onBrand, palette.brand)).toBeCloseTo(8.42, 1);
    expect(contrastRatio(palette.onDanger, palette.danger)).toBeCloseTo(7.44, 1);
  });

  it('keeps every button state (default, pressed, disabled) at >= 4.5:1 text contrast', () => {
    for (const [name, c] of Object.entries(buttonColors)) {
      const bg = c.background === 'transparent' ? palette.canvas : c.background;
      expect([name, contrastRatio(c.text, bg) >= 4.5]).toEqual([name, true]);
      expect([name, contrastRatio(c.text, c.pressed) >= 4.5]).toEqual([name, true]);
    }
    expect(contrastRatio(interaction.disabledText, interaction.disabledBackground)).toBeGreaterThanOrEqual(4.5);
  });

  it('gives control boundaries >= 3:1 against the canvas', () => {
    expect(contrastRatio(palette.brand, palette.canvas)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(palette.danger, palette.canvas)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(interaction.focusRing, palette.canvas)).toBeGreaterThanOrEqual(3);
  });

  it('keeps solid badges readable (white on each status foreground)', () => {
    for (const s of Object.values(status)) {
      expect(contrastRatio(palette.onBrand, s.foreground)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('uses the spec type scale; mother-facing body is >= 28', () => {
    expect(type.body).toMatchObject({ fontSize: 28, lineHeight: 42 });
    expect(type.display).toMatchObject({ fontSize: 48, lineHeight: 60 });
    expect(type.title).toMatchObject({ fontSize: 36, lineHeight: 48 });
    expect(type.heading).toMatchObject({ fontSize: 30, lineHeight: 42 });
    expect(type.button).toMatchObject({ fontSize: 26, lineHeight: 36 });
    expect(type.metadata).toMatchObject({ fontSize: 22, lineHeight: 32 });
    expect(type.source).toMatchObject({ fontSize: 20, lineHeight: 30 });
    expect(familyType.body.fontSize).toBeGreaterThanOrEqual(14);
    expect(familyType.body.fontSize).toBeLessThanOrEqual(16);
  });

  it('meets the layout minimums', () => {
    expect(layout.minTouchTarget).toBeGreaterThanOrEqual(60);
    expect(layout.primaryButtonHeight).toBeGreaterThanOrEqual(72);
    expect(layout.homeActionHeight).toBeGreaterThanOrEqual(88);
    expect(layout.homeActionHeight).toBeLessThanOrEqual(104);
    expect(layout.screenMargin).toBe(20);
    expect(layout.maxTextScale).toBe(2);
  });
});
