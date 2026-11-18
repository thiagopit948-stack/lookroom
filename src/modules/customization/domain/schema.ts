import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { meetsWcagAA } from './contrast';

export const MAX_PROFILE_CUSTOMIZATION_BYTES = 16_384;
export const CURRENT_CUSTOMIZATION_SCHEMA_VERSION = 1 as const;

export const SURFACE_PRESET_BACKGROUNDS = {
  editorial_satin: '#FFFFFF',
  velvet_runway: '#181224',
  rose_quartz: '#FDF2F8',
  amethyst_mist: '#1E1630',
} as const;

export type SurfacePresetId = keyof typeof SURFACE_PRESET_BACKGROUNDS;

const hexColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Cor HEX inválida.');

const safeIdentifierSchema = z
  .string()
  .min(1)
  .max(32)
  .regex(/^[a-z0-9_-]+$/, 'Identificador de bloco contém caracteres não permitidos.');

const profileBlockSchema = z.discriminatedUnion('type', [
  z.object({
    id: safeIdentifierSchema,
    type: z.literal('bio_card'),
    visible: z.boolean(),
  }),
  z.object({
    id: safeIdentifierSchema,
    type: z.literal('featured_looks'),
    postIds: z.array(z.uuid()).max(6),
  }),
  z.object({
    id: safeIdentifierSchema,
    type: z.literal('achievements_shelf'),
    achievementIds: z.array(z.uuid()).max(6),
  }),
  z.object({
    id: safeIdentifierSchema,
    type: z.literal('stats_bar'),
    layout: z.enum(['compact', 'cards']),
  }),
]);

/**
 * Contrato estruturado e versionado (AST v1) do Editor Visual de Perfis.
 * Proíbe HTML, JavaScript, CSS arbitrário, propriedades desconhecidas (.strict()) e URLs externas.
 */
export const profileCustomizationV1Schema = z
  .object({
    schemaVersion: z.literal(CURRENT_CUSTOMIZATION_SCHEMA_VERSION),
    themeMode: z.enum(['light', 'dark', 'runway_preset']),
    palette: z
      .object({
        surfacePresetId: z.enum([
          'editorial_satin',
          'velvet_runway',
          'rose_quartz',
          'amethyst_mist',
        ]),
        accentColorHex: hexColorSchema,
      })
      .strict(),
    identity: z
      .object({
        nameStyleId: z.enum([
          'standard',
          'editorial_serif',
          'luminous_gradient',
          'couture_glow',
        ]),
        activeTitleId: z.uuid().nullable(),
        featuredBadgeIds: z.array(z.uuid()).max(3),
      })
      .strict(),
    backdrop: z
      .object({
        kind: z.enum(['solid', 'preset_gradient', 'cosmetic_asset']),
        cosmeticItemId: z.uuid().nullable(),
        ambientEffectId: z.enum(['none', 'soft_shimmer', 'petal_drift', 'starlight_pulse']),
      })
      .strict(),
    blocks: z.array(profileBlockSchema).min(1).max(6),
  })
  .strict()
  .superRefine((doc, ctx) => {
    const seenBlockIds = new Set<string>();
    for (const block of doc.blocks) {
      if (seenBlockIds.has(block.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['blocks'],
          message: `Bloco duplicado detectado: ${block.id}`,
        });
      }
      seenBlockIds.add(block.id);
    }

    const surfaceHex = SURFACE_PRESET_BACKGROUNDS[doc.palette.surfacePresetId];
    if (!meetsWcagAA(doc.palette.accentColorHex, surfaceHex, { isLargeText: true })) {
      ctx.addIssue({
        code: 'custom',
        path: ['palette', 'accentColorHex'],
        message:
          'A cor de destaque selecionada não possui contraste suficiente com a superfície escolhida (mínimo WCAG 3.0:1).',
      });
    }
  });

export type ProfileCustomizationV1 = z.infer<typeof profileCustomizationV1Schema>;

/**
 * Valida limite físico de bytes, estrutura estrita (AST v1) e regras de contraste.
 */
export function validateProfileCustomizationPayload(rawInput: unknown): ProfileCustomizationV1 {
  const serialized = JSON.stringify(rawInput);
  if (typeof serialized !== 'string') {
    throw new AppError('VALIDATION_ERROR', 'Estrutura de personalização inválida.', 400);
  }

  const byteSize = new TextEncoder().encode(serialized).byteLength;
  if (byteSize > MAX_PROFILE_CUSTOMIZATION_BYTES) {
    throw new AppError(
      'VALIDATION_ERROR',
      'A personalização excede o tamanho máximo permitido de 16 KB.',
      400,
    );
  }

  const parsed = profileCustomizationV1Schema.safeParse(rawInput);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Configuração de personalização inválida.';
    throw new AppError('VALIDATION_ERROR', firstIssue, 400);
  }

  return parsed.data;
}
