/**
 * Local filesystem StorageProvider.
 *
 * Writes under LOCAL_STORAGE_DIR (default `.data`, gitignored) and serves
 * through /api/files/<key>. Keys are generated server-side and validated on
 * read, so a crafted key cannot escape the storage root.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getConfig } from '@/lib/config';
import { AppError } from '@/lib/errors';
import { newId } from '@/lib/domain/models';
import {
  buildStorageKey,
  isValidStorageKey,
  type PutObjectInput,
  type StorageProvider,
  type StoredObject,
} from '@/lib/storage/types';

const NAMESPACE_PATTERN = /^[a-z0-9-]{1,32}$/;

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

export class LocalStorageProvider implements StorageProvider {
  readonly name = 'local';

  private get root(): string {
    return path.resolve(process.cwd(), getConfig().storage.dir);
  }

  async put(input: PutObjectInput): Promise<StoredObject> {
    if (!NAMESPACE_PATTERN.test(input.namespace)) {
      throw new AppError({
        code: 'STORAGE_FAILED',
        message: 'Could not save the file.',
        detail: `invalid namespace: ${input.namespace}`,
      });
    }

    const key = buildStorageKey({
      accountId: input.accountId,
      namespace: input.namespace,
      objectId: newId('obj'),
      mimeType: input.mimeType,
    });
    const absolute = this.resolveKey(key);

    try {
      await mkdir(path.dirname(absolute), { recursive: true });
      await writeFile(absolute, input.data);
    } catch (err) {
      throw new AppError({
        code: 'STORAGE_FAILED',
        message: 'The server could not save the image to local storage.',
        recovery: [
          'Check that the app has write permission to its .data directory.',
          'Free up disk space and try again.',
        ],
        cause: err,
        detail: { key },
      });
    }

    return {
      key,
      url: `/api/files/${key}`,
      mimeType: input.mimeType,
      byteSize: input.data.byteLength,
    };
  }

  async get(key: string): Promise<{ data: Uint8Array; mimeType: string } | null> {
    if (!isValidStorageKey(key)) return null;

    let absolute: string;
    try {
      absolute = this.resolveKey(key);
    } catch {
      return null;
    }

    try {
      const data = await readFile(absolute);
      const extension = path.extname(absolute).slice(1).toLowerCase();
      return {
        data: new Uint8Array(data),
        mimeType: MIME_BY_EXTENSION[extension] ?? 'application/octet-stream',
      };
    } catch {
      return null;
    }
  }

  /** Resolve a key inside the storage root, refusing anything that escapes it. */
  private resolveKey(key: string): string {
    const root = this.root;
    const absolute = path.resolve(root, key);
    const relative = path.relative(root, absolute);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new AppError({
        code: 'STORAGE_FAILED',
        message: 'Could not read the requested file.',
        detail: `key escapes storage root: ${key}`,
      });
    }
    return absolute;
  }
}
