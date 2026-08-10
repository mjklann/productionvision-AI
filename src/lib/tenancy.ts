/**
 * Tenant scope.
 *
 * Every repository method takes a `TenantScope`. That is deliberate: it makes
 * an unscoped query a type error rather than a code-review question, which is
 * the part of multi-tenancy that is genuinely expensive to retrofit.
 *
 * Authentication is not wired up yet, so `getTenantScope()` currently resolves
 * to the bootstrap account created by migration 0001. When auth lands, this is
 * the single function that changes — it reads the account from the session and
 * nothing downstream moves.
 */

import { logger } from '@/lib/logging/logger';

export interface TenantScope {
  accountId: string;
  /** Populated once authentication exists; used for attribution, not access control. */
  userId: string | null;
}

/** Account row seeded by migration 0001. */
export const BOOTSTRAP_ACCOUNT_ID = 'acct_default';

let warned = false;

export async function getTenantScope(): Promise<TenantScope> {
  // TODO(auth): resolve the session, look up the account, and reject when absent.
  if (!warned && process.env.NODE_ENV === 'production') {
    warned = true;
    logger.warn('running unauthenticated: all work is attributed to the bootstrap account', {
      accountId: BOOTSTRAP_ACCOUNT_ID,
    });
  }

  return { accountId: BOOTSTRAP_ACCOUNT_ID, userId: null };
}
