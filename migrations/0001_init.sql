-- ProductionVision AI — initial schema.
--
-- Multi-tenancy rule: every table carries account_id, and every foreign key is
-- COMPOSITE on (account_id, id). That makes a cross-tenant reference a
-- constraint violation rather than something an application bug can produce.
-- Each table therefore also has a UNIQUE (account_id, id) so it can be the
-- target of one of those composite keys.
--
-- Large model outputs (venue analysis, production concept, event brief) are
-- stored as JSONB and validated with the existing Zod schemas on read. Scalar
-- columns exist only for the fields we filter, sort or bill on.

CREATE TABLE accounts (
  id          TEXT PRIMARY KEY,
  name        TEXT        NOT NULL,
  -- Billing hooks. No plan logic is implemented yet; the columns exist so
  -- usage history is attributable from the first run.
  plan        TEXT        NOT NULL DEFAULT 'trial',
  status      TEXT        NOT NULL DEFAULT 'active'
                CHECK (status IN ('active', 'suspended', 'cancelled')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  account_id    TEXT        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  email         TEXT        NOT NULL,
  display_name  TEXT        NOT NULL,
  role          TEXT        NOT NULL DEFAULT 'member'
                  CHECK (role IN ('owner', 'admin', 'member')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, id),
  -- Auth is not wired up yet; this keeps the column honest in the meantime.
  UNIQUE (email)
);
CREATE INDEX users_account_idx ON users (account_id);

CREATE TABLE projects (
  id           TEXT PRIMARY KEY,
  account_id   TEXT        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  user_id      TEXT,
  name         TEXT        NOT NULL,
  client_name  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, user_id) REFERENCES users (account_id, id) ON DELETE SET NULL
);
CREATE INDEX projects_account_created_idx ON projects (account_id, created_at DESC);

CREATE TABLE venue_images (
  id                 TEXT PRIMARY KEY,
  account_id         TEXT        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  project_id         TEXT        NOT NULL,
  storage_key        TEXT        NOT NULL,
  mime_type          TEXT        NOT NULL,
  byte_size          BIGINT      NOT NULL,
  original_filename  TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, project_id) REFERENCES projects (account_id, id) ON DELETE CASCADE
);
CREATE INDEX venue_images_project_idx ON venue_images (account_id, project_id);

CREATE TABLE venue_analyses (
  id              TEXT PRIMARY KEY,
  account_id      TEXT        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  venue_image_id  TEXT        NOT NULL,
  provider        TEXT        NOT NULL,
  model           TEXT        NOT NULL,
  analysis        JSONB       NOT NULL,
  duration_ms     INTEGER     NOT NULL,
  is_demo         BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, venue_image_id) REFERENCES venue_images (account_id, id) ON DELETE CASCADE
);
CREATE INDEX venue_analyses_image_idx ON venue_analyses (account_id, venue_image_id);

CREATE TABLE event_briefs (
  id          TEXT PRIMARY KEY,
  account_id  TEXT        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  project_id  TEXT        NOT NULL,
  brief       JSONB       NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, project_id) REFERENCES projects (account_id, id) ON DELETE CASCADE
);
CREATE INDEX event_briefs_project_idx ON event_briefs (account_id, project_id);

CREATE TABLE production_concepts (
  id                 TEXT PRIMARY KEY,
  account_id         TEXT        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  event_brief_id     TEXT        NOT NULL,
  venue_analysis_id  TEXT        NOT NULL,
  provider           TEXT        NOT NULL,
  model              TEXT        NOT NULL,
  concept            JSONB       NOT NULL,
  duration_ms        INTEGER     NOT NULL,
  is_demo            BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, event_brief_id) REFERENCES event_briefs (account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, venue_analysis_id) REFERENCES venue_analyses (account_id, id) ON DELETE CASCADE
);
CREATE INDEX production_concepts_brief_idx ON production_concepts (account_id, event_brief_id);

CREATE TABLE generations (
  id                      TEXT PRIMARY KEY,
  account_id              TEXT        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  production_concept_id   TEXT        NOT NULL,
  venue_image_id          TEXT        NOT NULL,
  provider                TEXT        NOT NULL,
  model                   TEXT        NOT NULL,
  -- Recorded on every row so different models stay comparable later.
  provider_generation_id  TEXT,
  visualization_prompt    TEXT        NOT NULL,
  negative_prompt         TEXT,
  storage_key             TEXT        NOT NULL,
  mime_type               TEXT        NOT NULL,
  duration_ms             INTEGER     NOT NULL,
  is_demo                 BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, production_concept_id) REFERENCES production_concepts (account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, venue_image_id) REFERENCES venue_images (account_id, id) ON DELETE CASCADE
);
CREATE INDEX generations_concept_idx ON generations (account_id, production_concept_id);

-- A run is the durable unit of work. Today the pipeline executes inline and
-- writes the row at the end; the columns are shaped so execution can move to a
-- worker without changing the client contract.
CREATE TABLE runs (
  id                     TEXT PRIMARY KEY,
  account_id             TEXT        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  project_id             TEXT        NOT NULL,
  status                 TEXT        NOT NULL DEFAULT 'queued'
                           CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  -- Last stage reached; on failure this is where it stopped.
  stage                  TEXT,
  error                  JSONB,
  venue_image_id         TEXT,
  venue_analysis_id      TEXT,
  event_brief_id         TEXT,
  production_concept_id  TEXT,
  generation_id          TEXT,
  total_duration_ms      INTEGER,
  started_at             TIMESTAMPTZ,
  completed_at           TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, project_id) REFERENCES projects (account_id, id) ON DELETE CASCADE
);
CREATE INDEX runs_account_created_idx ON runs (account_id, created_at DESC);
CREATE INDEX runs_status_idx ON runs (status) WHERE status IN ('queued', 'running');

-- Metering ledger. One row per billable provider call. This is append-only and
-- is the thing a subscription or pay-as-you-go model will price off, so it is
-- recorded from the first run rather than retrofitted.
CREATE TABLE usage_events (
  id                  TEXT PRIMARY KEY,
  account_id          TEXT        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  run_id              TEXT,
  stage               TEXT        NOT NULL,
  provider            TEXT        NOT NULL,
  model               TEXT        NOT NULL,
  -- { inputTokens, outputTokens, totalTokens, images } — shape varies by provider.
  units               JSONB       NOT NULL DEFAULT '{}'::jsonb,
  duration_ms         INTEGER     NOT NULL DEFAULT 0,
  is_demo             BOOLEAN     NOT NULL DEFAULT FALSE,
  -- Left NULL until per-model rate cards are configured. Never guessed.
  estimated_cost_usd  NUMERIC(12, 6),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, run_id) REFERENCES runs (account_id, id) ON DELETE SET NULL
);
CREATE INDEX usage_events_account_created_idx ON usage_events (account_id, created_at DESC);
CREATE INDEX usage_events_run_idx ON usage_events (account_id, run_id);

-- Single-tenant bootstrap account used until authentication lands. Every query
-- is already scoped by account_id, so adding auth means resolving a real
-- account from the session instead of this constant.
INSERT INTO accounts (id, name, plan)
VALUES ('acct_default', 'Default Account', 'trial')
ON CONFLICT (id) DO NOTHING;
