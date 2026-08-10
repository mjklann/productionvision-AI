/**
 * StorageProvider interface.
 *
 * Deliberately minimal so an S3 / Supabase Storage / Azure Blob adapter is a
 * ~40-line file. Callers only ever see keys and URLs.
 */

export interface StoredObject {
  key: string;
  /** URL the browser can load. For the local adapter this is an /api/files route. */
  url: string;
  mimeType: string;
  byteSize: number;
}

export interface PutObjectInput {
  /** Logical folder, e.g. `uploads` or `generations`. */
  namespace: string;
  data: Uint8Array;
  mimeType: string;
  /** Used only to derive a file extension; never trusted as a path. */
  filenameHint?: string;
  /**
   * Tenant that owns the object. Keys are prefixed with it, so a bucket
   * listing is already partitioned by account and a future lifecycle or
   * deletion policy can operate per tenant.
   */
  accountId: string;
}

export interface StorageProvider {
  readonly name: string;
  put(input: PutObjectInput): Promise<StoredObject>;
  get(key: string): Promise<{ data: Uint8Array; mimeType: string } | null>;
  /**
   * Direct, time-limited URL to the object, where the backend supports it.
   *
   * Not used yet: images are currently proxied through /api/files/* so there
   * is a single place to enforce authorization once auth lands. Switching to
   * presigned URLs afterwards avoids streaming every image through the app.
   */
  getSignedUrl?(key: string, expiresInSeconds: number): Promise<string | null>;
}

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type SupportedImageMimeType = (typeof SUPPORTED_IMAGE_MIME_TYPES)[number];

export function isSupportedImageMimeType(value: string): value is SupportedImageMimeType {
  return (SUPPORTED_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}

/**
 * Object keys are `<accountId>/<namespace>/<objectId>.<ext>`.
 *
 * Both adapters build and validate keys through these helpers so the tenant
 * prefix cannot drift between them.
 */
export const STORAGE_KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}\/[a-z0-9-]{1,32}\/[A-Za-z0-9_.-]{1,120}$/;

export function isValidStorageKey(key: string): boolean {
  return STORAGE_KEY_PATTERN.test(key) && !key.includes('..');
}

export function buildStorageKey(input: {
  accountId: string;
  namespace: string;
  objectId: string;
  mimeType: string;
}): string {
  return `${input.accountId}/${input.namespace}/${input.objectId}.${extensionForMimeType(
    input.mimeType,
  )}`;
}

export function accountIdFromStorageKey(key: string): string | null {
  if (!isValidStorageKey(key)) return null;
  return key.split('/')[0] ?? null;
}

export function extensionForMimeType(mimeType: string): string {
  switch (mimeType) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/svg+xml':
      return 'svg';
    default:
      return 'bin';
  }
}
