import type { ProviderUsage } from '@/lib/ai/types';

/**
 * Combine usage across calls.
 *
 * A stage can make more than one provider call — the JSON repair pass is the
 * common case — and every one of them is billed. Summing here keeps the meter
 * honest rather than under-reporting the retry.
 */
export function sumUsage(...parts: (ProviderUsage | undefined)[]): ProviderUsage {
  const total: ProviderUsage = {};

  for (const part of parts) {
    if (!part) continue;
    for (const key of ['inputTokens', 'outputTokens', 'totalTokens', 'images'] as const) {
      const value = part[key];
      if (typeof value === 'number') total[key] = (total[key] ?? 0) + value;
    }
  }

  return total;
}

/** True when a usage record carries nothing worth billing or logging. */
export function isUsageEmpty(usage: ProviderUsage | undefined): boolean {
  return !usage || Object.values(usage).every((value) => value === undefined);
}
