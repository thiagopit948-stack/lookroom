import { describe, expect, it } from 'vitest';
import { calculateContrastRatio, meetsWcagAA } from '@/modules/customization/domain/contrast';
import {
  MAX_PROFILE_CUSTOMIZATION_BYTES,
  validateProfileCustomizationPayload,
} from '@/modules/customization/domain/schema';

const VALID_PAYLOAD = {
  schemaVersion: 1 as const,
  themeMode: 'runway_preset' as const,
  palette: {
    surfacePresetId: 'editorial_satin' as const,
    accentColorHex: '#7C3AED',
  },
  identity: {
    nameStyleId: 'editorial_serif' as const,
    activeTitleId: null,
    featuredBadgeIds: ['550e8400-e29b-41d4-a716-446655440000'],
  },
  backdrop: {
    kind: 'preset_gradient' as const,
    cosmeticItemId: null,
    ambientEffectId: 'soft_shimmer' as const,
  },
  blocks: [
    { id: 'bio-main', type: 'bio_card' as const, visible: true },
    { id: 'stats-top', type: 'stats_bar' as const, layout: 'cards' as const },
  ],
};

describe('Visual Profile Editor AST v1 & WCAG Accessibility', () => {
  it('computes accurate WCAG contrast ratios', () => {
    expect(calculateContrastRatio('#000000', '#FFFFFF')).toBe(21);
    expect(meetsWcagAA('#7C3AED', '#FFFFFF')).toBe(true);
    expect(meetsWcagAA('#FAF7FC', '#FFFFFF')).toBe(false);
  });

  it('accepts a valid structured customization payload', () => {
    const parsed = validateProfileCustomizationPayload(VALID_PAYLOAD);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.blocks).toHaveLength(2);
  });

  it('rejects CSS/XSS injection attempts and unknown fields', () => {
    expect(() =>
      validateProfileCustomizationPayload({
        ...VALID_PAYLOAD,
        palette: {
          surfacePresetId: 'editorial_satin',
          accentColorHex: '#fff; background:url(javascript:alert(1))',
        },
      }),
    ).toThrow();

    expect(() =>
      validateProfileCustomizationPayload({
        ...VALID_PAYLOAD,
        customCss: 'body { display: none !important; }',
      }),
    ).toThrow();
  });

  it('rejects low-contrast accent colors that harm legibility', () => {
    expect(() =>
      validateProfileCustomizationPayload({
        ...VALID_PAYLOAD,
        palette: {
          surfacePresetId: 'editorial_satin',
          accentColorHex: '#F9F9FB',
        },
      }),
    ).toThrow(/contraste suficiente/);
  });

  it('rejects duplicate block IDs and oversized payloads (> 16 KB)', () => {
    expect(() =>
      validateProfileCustomizationPayload({
        ...VALID_PAYLOAD,
        blocks: [
          { id: 'dup-id', type: 'bio_card', visible: true },
          { id: 'dup-id', type: 'stats_bar', layout: 'compact' },
        ],
      }),
    ).toThrow(/Bloco duplicado/);

    const hugeString = 'a'.repeat(MAX_PROFILE_CUSTOMIZATION_BYTES + 256);
    expect(() =>
      validateProfileCustomizationPayload({
        ...VALID_PAYLOAD,
        injectedPadding: hugeString,
      }),
    ).toThrow(/16 KB/);
  });
});
