/**
 * Cloudflare R2 StorageProvider (S3-compatible).
 *
 * Signed with aws4fetch — a ~5 KB SigV4 signer over `fetch` — rather than the
 * AWS SDK, which would pull a large dependency tree onto the server for three
 * operations. The same adapter works against S3, MinIO or any S3-compatible
 * endpoint by setting R2_ENDPOINT.
 *
 * Railway has no managed object storage, and its volumes are tied to a single
 * service instance, so this is the adapter to use in production.
 */

import { AwsClient } from 'aws4fetch';
import { getConfig } from '@/lib/config';
import { newId } from '@/lib/domain/models';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logging/logger';
import {
  buildStorageKey,
  isValidStorageKey,
  type PutObjectInput,
  type StorageProvider,
  type StoredObject,
} from '@/lib/storage/types';

export class R2StorageProvider implements StorageProvider {
  readonly name = 'r2';

  private client: AwsClient | null = null;

  private config() {
    const { r2 } = getConfig().storage;

    if (!r2.bucket || !r2.accessKeyId || !r2.secretAccessKey) {
      throw new AppError({
        code: 'STORAGE_FAILED',
        message: 'Object storage is selected but not fully configured on the server.',
        recovery: [
          'Set R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY, then redeploy.',
          'Or set STORAGE_PROVIDER=local to fall back to disk.',
        ],
        detail: 'incomplete R2 configuration',
      });
    }

    const endpoint =
      r2.endpoint ??
      (r2.accountId ? `https://${r2.accountId}.r2.cloudflarestorage.com` : undefined);

    if (!endpoint) {
      throw new AppError({
        code: 'STORAGE_FAILED',
        message: 'Object storage is selected but no endpoint could be determined.',
        recovery: ['Set R2_ACCOUNT_ID (for Cloudflare) or R2_ENDPOINT (for S3-compatible hosts).'],
        detail: 'missing R2 endpoint',
      });
    }

    return { ...r2, endpoint: endpoint.replace(/\/+$/, '') };
  }

  private aws(accessKeyId: string, secretAccessKey: string, region: string): AwsClient {
    this.client ??= new AwsClient({
      accessKeyId,
      secretAccessKey,
      service: 's3',
      region,
    });
    return this.client;
  }

  private objectUrl(key: string): string {
    const { endpoint, bucket } = this.config();
    // Path-style addressing: R2 does not support virtual-host style buckets.
    return `${endpoint}/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  async put(input: PutObjectInput): Promise<StoredObject> {
    const { accessKeyId, secretAccessKey, region } = this.config();
    const key = buildStorageKey({
      accountId: input.accountId,
      namespace: input.namespace,
      objectId: newId('obj'),
      mimeType: input.mimeType,
    });

    if (!isValidStorageKey(key)) {
      throw new AppError({
        code: 'STORAGE_FAILED',
        message: 'Could not save the file.',
        detail: `generated an invalid storage key: ${key}`,
      });
    }

    let response: Response;
    try {
      response = await this.aws(accessKeyId!, secretAccessKey!, region).fetch(this.objectUrl(key), {
        method: 'PUT',
        // Copy into a fresh buffer so the body is a plain ArrayBuffer for signing.
        body: input.data.slice().buffer as ArrayBuffer,
        headers: {
          'Content-Type': input.mimeType,
          'Content-Length': String(input.data.byteLength),
        },
      });
    } catch (err) {
      throw new AppError({
        code: 'STORAGE_FAILED',
        message: 'The server could not reach object storage.',
        recovery: ['Check the storage endpoint and network access, then try again.'],
        retryable: true,
        cause: err,
        detail: { key },
      });
    }

    if (!response.ok) {
      throw new AppError({
        code: 'STORAGE_FAILED',
        message: 'Object storage rejected the upload.',
        recovery: [
          'Check that the bucket exists and the access key can write to it.',
          'Try again — transient storage errors are common.',
        ],
        retryable: response.status >= 500,
        detail: { key, status: response.status, body: (await safeText(response)).slice(0, 400) },
      });
    }

    return {
      key,
      // Still served through the app so authorization has one chokepoint.
      url: `/api/files/${key}`,
      mimeType: input.mimeType,
      byteSize: input.data.byteLength,
    };
  }

  async get(key: string): Promise<{ data: Uint8Array; mimeType: string } | null> {
    if (!isValidStorageKey(key)) return null;

    const { accessKeyId, secretAccessKey, region } = this.config();

    try {
      const response = await this.aws(accessKeyId!, secretAccessKey!, region).fetch(
        this.objectUrl(key),
        { method: 'GET' },
      );

      if (response.status === 404) return null;
      if (!response.ok) {
        logger.warn('object storage read failed', { key, status: response.status });
        return null;
      }

      return {
        data: new Uint8Array(await response.arrayBuffer()),
        mimeType: response.headers.get('Content-Type') ?? 'application/octet-stream',
      };
    } catch (err) {
      logger.error('object storage read error', {
        key,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  async getSignedUrl(key: string, expiresInSeconds: number): Promise<string | null> {
    if (!isValidStorageKey(key)) return null;

    const { accessKeyId, secretAccessKey, region } = this.config();
    const url = new URL(this.objectUrl(key));
    url.searchParams.set('X-Amz-Expires', String(expiresInSeconds));

    const signed = await this.aws(accessKeyId!, secretAccessKey!, region).sign(
      new Request(url, { method: 'GET' }),
      { aws: { signQuery: true } },
    );

    return signed.url;
  }
}

async function safeText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '<unreadable body>';
  }
}
