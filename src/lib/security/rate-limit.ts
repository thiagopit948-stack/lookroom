import { AppError } from '@/lib/errors';

interface RateLimitBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitBucket>();

export interface RateLimitOptions {
  readonly key: string;
  readonly maxRequests: number;
  readonly windowMs: number;
}

/**
 * Limitador de taxa em janela deslizante (defesa contra força bruta e abuso em Server Actions).
 */
export function enforceRateLimit({ key, maxRequests, windowMs }: RateLimitOptions): void {
  const now = Date.now();
  const cutoff = now - windowMs;

  const existing = buckets.get(key);
  const activeTimestamps = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (activeTimestamps.length >= maxRequests) {
    throw new AppError(
      'RATE_LIMITED',
      'Muitas tentativas em sequência. Aguarde alguns instantes antes de tentar novamente.',
      429,
    );
  }

  activeTimestamps.push(now);
  buckets.set(key, { timestamps: activeTimestamps });

  // Limpeza preventiva de memória caso o mapa cresça
  if (buckets.size > 5_000) {
    for (const [bucketKey, bucket] of buckets.entries()) {
      const valid = bucket.timestamps.filter((ts) => ts > cutoff);
      if (valid.length === 0) {
        buckets.delete(bucketKey);
      } else {
        bucket.timestamps = valid;
      }
    }
  }
}

export function resetRateLimitBucketsForTesting(): void {
  buckets.clear();
}
