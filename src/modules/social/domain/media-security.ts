import 'server-only';

import sharp from 'sharp';
import { AppError } from '@/lib/errors';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const MAX_LOOK_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PROFILE_MEDIA_BYTES = 3 * 1024 * 1024; // 3 MB
export const MIN_IMAGE_DIMENSION_PX = 64;
export const MAX_IMAGE_DIMENSION_PX = 4096;
export const MAX_IMAGE_TOTAL_PIXELS = 12_000_000; // 12 MP (proteção anti-pixel-flood)

export interface SanitizedImageResult {
  readonly mimeType: AllowedImageMimeType;
  readonly extension: 'jpg' | 'png' | 'webp';
  readonly width: number;
  readonly height: number;
  readonly sanitizedBytes: Uint8Array;
  readonly byteSize: number;
}

function assertSafeDimensions(width: number, height: number): void {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < MIN_IMAGE_DIMENSION_PX ||
    height < MIN_IMAGE_DIMENSION_PX ||
    width > MAX_IMAGE_DIMENSION_PX ||
    height > MAX_IMAGE_DIMENSION_PX ||
    width * height > MAX_IMAGE_TOTAL_PIXELS
  ) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Dimensões da imagem fora dos limites seguros (${MIN_IMAGE_DIMENSION_PX}px a ${MAX_IMAGE_DIMENSION_PX}px, máx. 12 MP).`,
      400,
    );
  }
}

function detectFormatByMagicBytes(buf: Uint8Array): AllowedImageMimeType | null {
  // JPEG: FF D8 FF
  if (buf.byteLength >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.byteLength >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buf.byteLength >= 20 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

const formats = {
  'image/jpeg': { decoder: 'jpeg', extension: 'jpg' },
  'image/png': { decoder: 'png', extension: 'png' },
  'image/webp': { decoder: 'webp', extension: 'webp' },
} as const;

export async function validateAndSanitizeImageBuffer(
  rawBytes: Uint8Array,
  maxBytes: number = MAX_LOOK_IMAGE_BYTES,
): Promise<SanitizedImageResult> {
  if (rawBytes.byteLength === 0 || rawBytes.byteLength > maxBytes) {
    throw new AppError('VALIDATION_ERROR', 'Tamanho de arquivo inválido.', 400);
  }

  const mimeType = detectFormatByMagicBytes(rawBytes);
  if (!mimeType) {
    throw new AppError('VALIDATION_ERROR', 'Envie apenas imagens JPEG, PNG ou WebP.', 400);
  }

  const { decoder, extension } = formats[mimeType];
  try {
    const image = sharp(rawBytes, {
      failOn: 'warning',
      limitInputPixels: MAX_IMAGE_TOTAL_PIXELS,
    });
    const metadata = await image.metadata();
    if (metadata.format !== decoder || (metadata.pages ?? 1) > 1) {
      throw new AppError('VALIDATION_ERROR', 'Formato inválido ou imagem animada.', 400);
    }
    assertSafeDimensions(metadata.width, metadata.height);

    // Reencode pixels without carrying forward EXIF, XMP, or the input container.
    const { data, info } = await image.autoOrient().toFormat(decoder).toBuffer({
      resolveWithObject: true,
    });
    if (data.byteLength > maxBytes) {
      throw new AppError('VALIDATION_ERROR', 'A imagem processada excede o tamanho permitido.', 400);
    }

    return {
      mimeType,
      extension,
      width: info.width,
      height: info.height,
      sanitizedBytes: data,
      byteSize: data.byteLength,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError('VALIDATION_ERROR', 'Não foi possível decodificar a imagem.', 400);
  }
}
