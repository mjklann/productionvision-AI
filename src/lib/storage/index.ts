import { getConfig } from '@/lib/config';
import { LocalStorageProvider } from '@/lib/storage/local';
import { R2StorageProvider } from '@/lib/storage/r2';
import type { StorageProvider } from '@/lib/storage/types';

const cache = new Map<string, StorageProvider>();

/**
 * Resolve the configured StorageProvider.
 *
 * `local` for development; `r2` (or any S3-compatible endpoint) in production.
 * Selection is automatic once R2 credentials are present — see config.ts.
 */
export function getStorageProvider(): StorageProvider {
  const { provider } = getConfig().storage;

  let instance = cache.get(provider);
  if (!instance) {
    instance = provider === 'r2' ? new R2StorageProvider() : new LocalStorageProvider();
    cache.set(provider, instance);
  }
  return instance;
}

export * from '@/lib/storage/types';
