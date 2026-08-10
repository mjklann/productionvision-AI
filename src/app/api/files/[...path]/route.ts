/**
 * GET /api/files/<accountId>/<namespace>/<object>
 *
 * The single authorization chokepoint for stored objects. Keys are tenant-
 * prefixed, and a request is only served when the key's account matches the
 * caller's scope — so an object key leaking (shared URL, log, screenshot)
 * does not expose another customer's venue photographs.
 *
 * Once presigned URLs replace proxying, this check moves to URL issuance.
 */

import { getStorageProvider, accountIdFromStorageKey } from '@/lib/storage';
import { getTenantScope } from '@/lib/tenancy';
import { logger } from '@/lib/logging/logger';

export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await context.params;
  const key = path.join('/');

  const keyAccountId = accountIdFromStorageKey(key);
  if (!keyAccountId) return notFound();

  const scope = await getTenantScope();
  if (keyAccountId !== scope.accountId) {
    // Deliberately indistinguishable from a missing object: a 403 would confirm
    // the key exists under another account.
    logger.warn('cross-tenant object request refused', {
      requestedAccountId: keyAccountId,
      scopeAccountId: scope.accountId,
    });
    return notFound();
  }

  const object = await getStorageProvider().get(key);
  if (!object) return notFound();

  return new Response(new Uint8Array(object.data) as BodyInit, {
    headers: {
      'Content-Type': object.mimeType,
      'Content-Length': String(object.data.byteLength),
      // Keys are unique per upload, so the bytes never change under a key.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:;",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function notFound(): Response {
  return new Response('Not found', { status: 404 });
}
