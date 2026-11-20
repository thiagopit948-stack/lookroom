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
  readonly strippedMetadataSegments: number;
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

function readUint16BE(buf: Uint8Array, offset: number): number {
  return ((buf[offset] ?? 0) << 8) | (buf[offset + 1] ?? 0);
}

function readUint32BE(buf: Uint8Array, offset: number): number {
  return (
    (((buf[offset] ?? 0) << 24) >>> 0) +
    (((buf[offset + 1] ?? 0) << 16) | ((buf[offset + 2] ?? 0) << 8) | (buf[offset + 3] ?? 0))
  );
}

function readUint32LE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] ?? 0) |
      ((buf[offset + 1] ?? 0) << 8) |
      ((buf[offset + 2] ?? 0) << 16) |
      (((buf[offset + 3] ?? 0) << 24) >>> 0)) >>>
    0
  );
}

function writeUint32LE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >>> 8) & 0xff;
  buf[offset + 2] = (value >>> 16) & 0xff;
  buf[offset + 3] = (value >>> 24) & 0xff;
}

function concatChunks(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) {
    total += chunk.byteLength;
  }
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return out;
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

function sanitizeJpeg(buf: Uint8Array): SanitizedImageResult {
  const keptSegments: Uint8Array[] = [buf.subarray(0, 2)]; // SOI (FF D8)
  let offset = 2;
  let width = 0;
  let height = 0;
  let stripped = 0;
  let reachedScanOrEoi = false;

  while (offset < buf.byteLength) {
    if (buf[offset] !== 0xff) {
      throw new AppError('VALIDATION_ERROR', 'Estrutura binária JPEG inválida ou corrompida.', 400);
    }

    while (offset < buf.byteLength && buf[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buf.byteLength) break;

    const marker = buf[offset]!;
    offset += 1;

    // EOI (FF D9)
    if (marker === 0xd9) {
      keptSegments.push(new Uint8Array([0xff, 0xd9]));
      reachedScanOrEoi = true;
      break;
    }

    // Marcadores sem payload (RST0..RST7, TEM)
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      keptSegments.push(new Uint8Array([0xff, marker]));
      continue;
    }

    if (offset + 2 > buf.byteLength) {
      throw new AppError('VALIDATION_ERROR', 'Cabeçalho de segmento JPEG truncado.', 400);
    }

    const segLength = readUint16BE(buf, offset);
    if (segLength < 2 || offset + segLength > buf.byteLength) {
      throw new AppError('VALIDATION_ERROR', 'Tamanho de segmento JPEG inválido.', 400);
    }

    // SOS (Start of Scan): copia o cabeçalho SOS + fluxo comprimido até o fim
    if (marker === 0xda) {
      keptSegments.push(buf.subarray(offset - 2));
      reachedScanOrEoi = true;
      break;
    }

    // Extrai dimensões de marcadores SOFn (C0..CF exceto C4 DHT, C8 JPG, CC DAC)
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      if (segLength < 7) {
        throw new AppError('VALIDATION_ERROR', 'Segmento SOF JPEG malformado.', 400);
      }
      height = readUint16BE(buf, offset + 3);
      width = readUint16BE(buf, offset + 5);
    }

    // Remove EXIF/GPS/XMP (APP1..APP15: E1..EF) e comentários (COM: FE)
    const isPrivacySensitiveMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;

    if (isPrivacySensitiveMetadata) {
      stripped += 1;
    } else {
      keptSegments.push(buf.subarray(offset - 2, offset + segLength));
    }

    offset += segLength;
  }

  if (!reachedScanOrEoi || width === 0 || height === 0) {
    throw new AppError('VALIDATION_ERROR', 'Imagem JPEG incompleta ou sem quadro válido.', 400);
  }

  assertSafeDimensions(width, height);
  const sanitizedBytes = concatChunks(keptSegments);

  return {
    mimeType: 'image/jpeg',
    extension: 'jpg',
    width,
    height,
    sanitizedBytes,
    byteSize: sanitizedBytes.byteLength,
    strippedMetadataSegments: stripped,
  };
}

function sanitizePng(buf: Uint8Array): SanitizedImageResult {
  const STRIPPED_CHUNK_TYPES = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
  const keptChunks: Uint8Array[] = [buf.subarray(0, 8)];
  let offset = 8;
  let width = 0;
  let height = 0;
  let stripped = 0;
  let sawIhdr = false;
  let sawIend = false;

  while (offset + 12 <= buf.byteLength) {
    const length = readUint32BE(buf, offset);
    const totalChunkBytes = 12 + length;

    if (offset + totalChunkBytes > buf.byteLength) {
      throw new AppError('VALIDATION_ERROR', 'Chunk PNG truncado ou inválido.', 400);
    }

    const type = String.fromCharCode(
      buf[offset + 4]!,
      buf[offset + 5]!,
      buf[offset + 6]!,
      buf[offset + 7]!,
    );

    if (type === 'IHDR') {
      if (sawIhdr || length !== 13) {
        throw new AppError('VALIDATION_ERROR', 'Cabeçalho IHDR PNG inválido.', 400);
      }
      width = readUint32BE(buf, offset + 8);
      height = readUint32BE(buf, offset + 12);
      sawIhdr = true;
    }

    if (STRIPPED_CHUNK_TYPES.has(type)) {
      stripped += 1;
    } else {
      keptChunks.push(buf.subarray(offset, offset + totalChunkBytes));
    }

    offset += totalChunkBytes;

    if (type === 'IEND') {
      sawIend = true;
      break;
    }
  }

  if (!sawIhdr || !sawIend) {
    throw new AppError('VALIDATION_ERROR', 'Estrutura PNG incompleta.', 400);
  }

  assertSafeDimensions(width, height);
  const sanitizedBytes = concatChunks(keptChunks);

  return {
    mimeType: 'image/png',
    extension: 'png',
    width,
    height,
    sanitizedBytes,
    byteSize: sanitizedBytes.byteLength,
    strippedMetadataSegments: stripped,
  };
}

function sanitizeWebp(buf: Uint8Array): SanitizedImageResult {
  const headerChunks: Uint8Array[] = [];
  let offset = 12;
  let width = 0;
  let height = 0;
  let stripped = 0;

  while (offset + 8 <= buf.byteLength) {
    const fourCC = String.fromCharCode(
      buf[offset]!,
      buf[offset + 1]!,
      buf[offset + 2]!,
      buf[offset + 3]!,
    );
    const chunkSize = readUint32LE(buf, offset + 4);
    const paddedSize = chunkSize + (chunkSize % 2);

    if (offset + 8 + paddedSize > buf.byteLength) {
      throw new AppError('VALIDATION_ERROR', 'Chunk RIFF/WebP truncado ou inválido.', 400);
    }

    const payloadStart = offset + 8;

    if (fourCC === 'VP8X' && chunkSize >= 10) {
      width = 1 + ((buf[payloadStart + 4]! | (buf[payloadStart + 5]! << 8) | (buf[payloadStart + 6]! << 16)) >>> 0);
      height = 1 + ((buf[payloadStart + 7]! | (buf[payloadStart + 8]! << 8) | (buf[payloadStart + 9]! << 16)) >>> 0);

      // Copia VP8X zerando os bits de flag EXIF (0x08) e XMP (0x04)
      const vp8xCopy = new Uint8Array(buf.subarray(offset, offset + 8 + paddedSize));
      vp8xCopy[8] = vp8xCopy[8]! & ~0x0c;
      headerChunks.push(vp8xCopy);
    } else if (fourCC === 'VP8 ' && chunkSize >= 10 && width === 0) {
      if (
        buf[payloadStart + 3] === 0x9d &&
        buf[payloadStart + 4] === 0x01 &&
        buf[payloadStart + 5] === 0x2a
      ) {
        width = (buf[payloadStart + 6]! | (buf[payloadStart + 7]! << 8)) & 0x3fff;
        height = (buf[payloadStart + 8]! | (buf[payloadStart + 9]! << 8)) & 0x3fff;
      }
      headerChunks.push(buf.subarray(offset, offset + 8 + paddedSize));
    } else if (fourCC === 'VP8L' && chunkSize >= 5 && width === 0) {
      if (buf[payloadStart] === 0x2f) {
        const b1 = buf[payloadStart + 1]!;
        const b2 = buf[payloadStart + 2]!;
        const b3 = buf[payloadStart + 3]!;
        const b4 = buf[payloadStart + 4]!;
        width = 1 + (((b2 & 0x3f) << 8) | b1);
        height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >>> 6));
      }
      headerChunks.push(buf.subarray(offset, offset + 8 + paddedSize));
    } else if (fourCC === 'EXIF' || fourCC === 'XMP ') {
      stripped += 1;
    } else {
      headerChunks.push(buf.subarray(offset, offset + 8 + paddedSize));
    }

    offset += 8 + paddedSize;
  }

  if (width === 0 || height === 0) {
    throw new AppError('VALIDATION_ERROR', 'Não foi possível validar as dimensões do arquivo WebP.', 400);
  }

  assertSafeDimensions(width, height);

  const bodyBytes = concatChunks(headerChunks);
  const riffHeader = new Uint8Array(12);
  riffHeader.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  writeUint32LE(riffHeader, 4, 4 + bodyBytes.byteLength);
  riffHeader.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP

  const sanitizedBytes = concatChunks([riffHeader, bodyBytes]);

  return {
    mimeType: 'image/webp',
    extension: 'webp',
    width,
    height,
    sanitizedBytes,
    byteSize: sanitizedBytes.byteLength,
    strippedMetadataSegments: stripped,
  };
}

/**
 * Valida assinatura binária real (magic bytes), tamanho máximo, limites contra
 * bombas de descompressão e remove metadados EXIF/GPS/XMP antes de enviar ao Storage.
 */
export function validateAndSanitizeImageBuffer(
  rawBytes: Uint8Array,
  maxBytes: number = MAX_LOOK_IMAGE_BYTES,
): SanitizedImageResult {
  if (!rawBytes || rawBytes.byteLength === 0) {
    throw new AppError('VALIDATION_ERROR', 'Arquivo de imagem vazio.', 400);
  }

  if (rawBytes.byteLength > maxBytes) {
    const mb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new AppError(
      'VALIDATION_ERROR',
      `A imagem excede o limite máximo permitido de ${mb} MB.`,
      400,
    );
  }

  const detectedMime = detectFormatByMagicBytes(rawBytes);
  if (!detectedMime) {
    throw new AppError(
      'VALIDATION_ERROR',
      'Formato de arquivo não permitido. Envie apenas imagens JPEG, PNG ou WebP legítimas.',
      400,
    );
  }

  if (detectedMime === 'image/jpeg') {
    return sanitizeJpeg(rawBytes);
  }

  if (detectedMime === 'image/png') {
    return sanitizePng(rawBytes);
  }

  return sanitizeWebp(rawBytes);
}
