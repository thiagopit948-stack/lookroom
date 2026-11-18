import { AppError } from '@/lib/errors';

const HEX_COLOR_PATTERN = /^#([0-9A-Fa-f]{6})$/;

export const WCAG_AA_NORMAL_TEXT_RATIO = 4.5;
export const WCAG_AA_LARGE_TEXT_RATIO = 3.0;

/**
 * Converte cor HEX (#RRGGBB) em tupla RGB [0..255].
 */
export function parseHexColor(hex: string): readonly [number, number, number] {
  const match = HEX_COLOR_PATTERN.exec(hex);
  if (!match || !match[1]) {
    throw new AppError('VALIDATION_ERROR', 'Formato de cor hexadecimal inválido.', 400);
  }

  const raw = match[1];
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);

  return [r, g, b] as const;
}

function channelToLinear(channel8Bit: number): number {
  const srgb = channel8Bit / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

/**
 * Calcula luminância relativa conforme especificação oficial WCAG 2.1.
 */
export function calculateRelativeLuminance(hex: string): number {
  const [r, g, b] = parseHexColor(hex);
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

/**
 * Calcula razão de contraste WCAG entre duas cores HEX (1.0 a 21.0).
 */
export function calculateContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const lumA = calculateRelativeLuminance(foregroundHex);
  const lumB = calculateRelativeLuminance(backgroundHex);

  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);

  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * Verifica conformidade mínima WCAG AA (4.5:1 para texto normal; 3.0:1 para texto grande/UI destaque).
 */
export function meetsWcagAA(
  foregroundHex: string,
  backgroundHex: string,
  options?: { readonly isLargeText?: boolean },
): boolean {
  const minRatio = options?.isLargeText ? WCAG_AA_LARGE_TEXT_RATIO : WCAG_AA_NORMAL_TEXT_RATIO;
  return calculateContrastRatio(foregroundHex, backgroundHex) >= minRatio;
}
