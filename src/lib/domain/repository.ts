/**
 * Run repository.
 *
 * Every method takes a `TenantScope`. That is the point: an unscoped read is a
 * type error, not something a reviewer has to notice. The Postgres
 * implementation additionally filters by account_id in SQL, and the schema's
 * composite foreign keys make a cross-tenant row impossible to write.
 *
 * The in-memory implementation is kept for local development and the test
 * suite, so the app still runs with no DATABASE_URL.
 */

import type { ConceptRun, Id } from '@/lib/domain/models';
import type { TenantScope } from '@/lib/tenancy';
import { isDatabaseConfigured } from '@/lib/db/pool';
import { PostgresConceptRunRepository } from '@/lib/domain/postgres-repository';

export interface ConceptRunRepository {
  readonly name: string;
  save(run: ConceptRun, scope: TenantScope): Promise<void>;
  get(id: Id, scope: TenantScope): Promise<ConceptRun | null>;
  listRecent(limit: number, scope: TenantScope): Promise<ConceptRun[]>;
}

const MAX_RETAINED_RUNS = 25;

export class InMemoryConceptRunRepository implements ConceptRunRepository {
  readonly name = 'memory';

  private readonly runs = new Map<Id, ConceptRun>();

  async save(run: ConceptRun, scope: TenantScope): Promise<void> {
    this.runs.set(run.runId, { ...run, accountId: scope.accountId });
    // Bound memory: the map is insertion-ordered, so the oldest key is first.
    while (this.runs.size > MAX_RETAINED_RUNS) {
      const oldest = this.runs.keys().next();
      if (oldest.done) break;
      this.runs.delete(oldest.value);
    }
  }

  async get(id: Id, scope: TenantScope): Promise<ConceptRun | null> {
    const run = this.runs.get(id);
    // Scoped even in memory so the two implementations behave identically.
    return run && run.accountId === scope.accountId ? run : null;
  }

  async listRecent(limit: number, scope: TenantScope): Promise<ConceptRun[]> {
    return [...this.runs.values()]
      .filter((run) => run.accountId === scope.accountId)
      .reverse()
      .slice(0, limit);
  }
}

// Survive Next.js dev-server module reloads.
const globalStore = globalThis as typeof globalThis & {
  __pvConceptRunRepository?: ConceptRunRepository;
};

export function getConceptRunRepository(): ConceptRunRepository {
  globalStore.__pvConceptRunRepository ??= isDatabaseConfigured()
    ? new PostgresConceptRunRepository()
    : new InMemoryConceptRunRepository();

  return globalStore.__pvConceptRunRepository;
}
