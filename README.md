# ProductionVision AI

**Turn an empty venue into a client-ready event production concept in minutes.**

A client sends an AV/event production company a photograph of an empty venue and describes what
they want to do there. Traditionally, showing them what that could look like costs hours of
Photoshop, rendering, CAD and design labour. ProductionVision AI compresses that into a single
workflow:

```
Upload venue photo
  → Analyze venue
  → Describe event
  → Create production concept
  → Generate realistic visualization
  → Client-facing concept summary
```

This is **not** a generic AI image generator. The image is the hook; the product is the production
intelligence behind it — the answer to *"how could we produce this event?"*, not just *"what could
this room look like?"*

---

## What it does today

| Stage | What happens | Who does it |
| --- | --- | --- |
| 1. Venue analysis | Reads the actual photograph: venue type, camera and perspective, walls, doors, windows, columns, beams, ceiling, floor, fixed objects, surfaces, existing light | `VisionProvider` |
| 2. Geometry anchors | Derives the anchors and preservation rules that must survive image generation | Deterministic |
| 3. Production concept | Layout, lighting, audio, video, scenic — designed against *this* room, guest count and budget register | `LLMProvider` |
| 4. Visualization prompt | Combines venue + anchors + preservation rules + brief + concept + style, preservation first | Deterministic |
| 5. Image generation | Image-to-image edit on the original photograph | `ImageGenerationProvider` |
| 6. Results | Original beside visualization, client summary, full concept, analysis, prompt inspector | — |

### Product rules that are enforced in code, not just prompted

- **Observed vs inferred.** Every architectural feature is tagged with whether it was seen in the
  photograph or reasoned about. The UI shows both counts.
- **No fabricated dimensions.** `dimensionsDeterminable` is only true when a real scale reference is
  visible, and the reference has to be named. Tests assert that qualitative fields carry no
  measurements with units when no reference exists.
- **Unknowns are mandatory.** Structural/rigging capacity, electrical service, fire code, egress and
  floor loading cannot come from a photograph, and the analysis has to say so.
- **Preservation outranks creativity.** Baseline preservation instructions are merged in server-side
  ([`geometry-anchors.ts`](src/lib/production-design/geometry-anchors.ts)) so a model that forgets to
  write them cannot drop them, and they lead the visualization prompt.
- **Mandatory caveats.** Every concept carries the "conceptual until verified on site" disclaimers,
  merged in regardless of model output.
- **Honest labelling.** Generated images are described as *AI-generated conceptual visualization*,
  never as construction-ready or engineering-accurate.

---

## Architecture

```
src/
  app/
    page.tsx                     Server component — reads config, renders the workflow
    api/pipeline/route.ts        POST, streams the run as Server-Sent Events
    api/files/[...path]/route.ts Serves stored uploads and generations
  components/                    Presentation only — no API calls, no provider imports
  lib/
    ai/
      types.ts                   VisionProvider | LLMProvider | ImageGenerationProvider
      registry.ts                The one place a vendor is chosen
      shared/                    Thin REST clients (gemini, openai)
      vision/                    gemini | openai | mock
      llm/                       gemini | openai | mock
      image-generation/          gemini | openai | mock
    storage/                     StorageProvider + local filesystem adapter
    production-design/           Pipeline orchestration, stage vocabulary, geometry anchors
    prompts/                     Venue analysis, production concept, visualization prompt
    schemas/                     Zod schemas — the contract AI output must satisfy
    domain/                      User / Project / VenueImage / VenueAnalysis / EventBrief /
                                 ProductionConcept / Generation + repository interface
    config.ts errors.ts json.ts logging/
tests/                           Vitest — 5 venue categories x 5 event types
```

**Stack:** Next.js 15 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS v4 · Zod.
No AI SDKs — providers are thin `fetch` clients, so nothing pins the app to a vendor's release
cadence.

### Two architectural decisions worth knowing

**No database or Supabase in the prototype.** The spec allows Supabase "if database/auth/storage is
required". It isn't yet: the prototype needs no accounts, and completed runs live in an in-memory
repository behind [`ConceptRunRepository`](src/lib/domain/repository.ts). The domain model in
[`models.ts`](src/lib/domain/models.ts) is already shaped like the eventual Postgres schema, so
adding Supabase later is one adapter, not a redesign. This keeps the prototype free to run, portable
and with no recurring cost.

**Local filesystem storage.** Uploads and generations go to `.data/` (gitignored) behind
[`StorageProvider`](src/lib/storage/types.ts), served through `/api/files/*`. An S3 or Supabase
Storage adapter is a single file registered in [`storage/index.ts`](src/lib/storage/index.ts).

Both are reversible in an afternoon. Neither locks the project into a proprietary service.

---

## Installation

Requires Node 20+ (developed on Node 24).

```bash
npm install
```

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

Open <http://localhost:3000>.

**The app runs with no API keys at all.** Every stage falls back to a demo adapter, the header shows
a demo-mode banner, and the generated "visualization" is an explicitly-labelled placeholder rather
than a fake render. That makes the workflow inspectable before you spend anything.

---

## Environment variables

Everything is server-side. No key is ever read by client code, serialised into a page, or included
in an error sent to the browser.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | For real runs | — | Vision, concept design and image generation |
| `OPENAI_API_KEY` | Optional | — | Alternative for any of the three interfaces |
| `VISION_PROVIDER` | No | auto | `gemini` \| `openai` \| `mock` |
| `LLM_PROVIDER` | No | auto | `gemini` \| `openai` \| `mock` |
| `IMAGE_PROVIDER` | No | auto | `gemini` \| `openai` \| `mock` |
| `GEMINI_VISION_MODEL` | No | `gemini-2.5-flash` | Multimodal analysis model |
| `GEMINI_LLM_MODEL` | No | `gemini-2.5-flash` | Production design model |
| `GEMINI_IMAGE_MODEL` | No | `gemini-2.5-flash-image` | Image-to-image model |
| `OPENAI_VISION_MODEL` | No | `gpt-4o-mini` | |
| `OPENAI_LLM_MODEL` | No | `gpt-4o-mini` | |
| `OPENAI_IMAGE_MODEL` | No | `gpt-image-1` | Image edits endpoint |
| `STORAGE_PROVIDER` | No | `local` | |
| `LOCAL_STORAGE_DIR` | No | `.data` | |
| `MAX_UPLOAD_MB` | No | `12` | |
| `LOG_LEVEL` | No | `info` | `debug` \| `info` \| `warn` \| `error` |

Provider selection is auto-detected from whichever key is present, so pasting a single
`GEMINI_API_KEY` is enough to run the whole pipeline for real. Set a `*_PROVIDER` variable
explicitly to override, including forcing `mock` on one stage while the others run live.

### AI provider setup

**Gemini** (recommended first — cheapest path to a real run). Create a key at
<https://aistudio.google.com/apikey>, then set `GEMINI_API_KEY` in `.env.local`.

Edit the file in a text editor rather than appending from a shell. On Windows,
PowerShell's `>>` writes **UTF-16**, which dotenv cannot parse — the key is then
silently ignored and the app stays in demo mode. If you must do it from
PowerShell, force the encoding:

```bash
Add-Content -Path .env.local -Value "GEMINI_API_KEY=your-key-here" -Encoding utf8
```

To confirm the key was picked up, check `/api/health` — `providers.vision`
should read `gemini/...` rather than `mock/...`.

**OpenAI.** Create a key at <https://platform.openai.com/api-keys>, add `OPENAI_API_KEY`, then set
whichever interfaces you want it to serve, e.g. `LLM_PROVIDER=openai`.

Restart the dev server after changing `.env.local`.

---

## Running locally

```bash
npm run dev
```

```bash
npm run build
```

```bash
npm run start
```

The pipeline route streams Server-Sent Events, so the progress display reflects real server stage
transitions. There are no synthetic progress percentages anywhere in the app.

---

## Testing

```bash
npm test
```

357 tests across the AI workflow, run entirely against the mock adapters — no network, no cost, no
flakiness. Coverage matrix: **5 venue categories** (industrial warehouse, ballroom, theatre,
conference room, outdoor venue) × **5 event types** (corporate gala, wedding, concert, product
launch, private party).

What is asserted:

- venue analysis is schema-valid and identifies visible architecture
- observed vs inferred is populated and meaningful
- unknowns always cover rigging/structural, electrical and fire-code/egress
- no measurements with units appear when no scale reference was found
- geometry anchors are generated and deduplicated, and always mention the camera
- baseline preservation instructions survive even if a model returns none
- production concepts answer every discipline, reflect the guest count, respond to the room's
  recorded constraints, and never state a price or unverified engineering
- visualization prompts contain the preservation instructions, and state them *before* style
- malformed AI responses (code fences, prose wrappers, trailing commas, braces inside strings) are
  recovered; unrecoverable ones raise a typed error that leaks nothing to the client
- the full pipeline runs every stage in order and emits a `failed` event with recovery actions on a
  bad upload

```bash
npm run typecheck
```

---

## Replacing an AI provider

1. Implement the interface from [`src/lib/ai/types.ts`](src/lib/ai/types.ts) —
   `VisionProvider`, `LLMProvider` or `ImageGenerationProvider`. Each is a single method.
2. Drop the file into the matching folder (`vision/`, `llm/`, `image-generation/`).
3. Add one `case` to the relevant function in [`registry.ts`](src/lib/ai/registry.ts).
4. Add the model/key names to [`config.ts`](src/lib/config.ts) and `.env.example`.

Nothing outside `src/lib/ai/` imports a concrete provider, and no React component makes an API call,
so no other file changes. The three seams are independent: image generation can move vendors while
vision and concept design stay where they are.

Every generation records provider, model and provider-side generation ID, so outputs from different
models stay comparable.

### Adding a database or object store

- **Database:** Postgres ships in [`postgres-repository.ts`](src/lib/domain/postgres-repository.ts)
  and activates automatically when `DATABASE_URL` is set; without it the app falls back to the
  in-memory repository so local development needs no services. To use a different engine, implement
  `ConceptRunRepository` and return it from `getConceptRunRepository()`.
- **Object store:** Cloudflare R2 ships in [`r2.ts`](src/lib/storage/r2.ts) and activates when its
  credentials are present. Any S3-compatible host works via `R2_ENDPOINT`.

The schema is plain SQL in [`migrations/`](migrations), applied at boot under a Postgres advisory
lock so concurrent instances cannot race. Set `MIGRATE_ON_BOOT=false` to move them to a Railway
pre-deploy command instead. There is no ORM: model output is stored as JSONB and re-validated with
the same Zod schemas on read, so a historical row that no longer satisfies the contract fails
loudly rather than silently.

---

## Deployment (Railway)

The app ships with a `Dockerfile` (Next.js standalone output) and a `railway.json`. Railway runs
long-lived containers rather than serverless functions, which suits this app: the SSE pipeline is
not fighting a function timeout.

**Use a separate Railway project**, not another service inside an existing one. The project is
Railway's isolation boundary for environment variables, private networking and deploy history, and
private networking (`*.railway.internal`) only works within a project.

Target shape:

```
Railway project: productionvision
  ├─ web       (this repo, built from Dockerfile)
  ├─ postgres  (its own instance — do not share with another product)
  └─ worker    (later, when runs move off the request path)
Cloudflare R2  → venue photographs + generated visualizations
```

### Steps

1. Push this repo to GitHub.
2. Create a new Railway project and add this repo as a service. It will detect `railway.json` and
   build from the `Dockerfile`.
3. Add a **Postgres** service to the same project. Railway injects `DATABASE_URL` automatically;
   migrations then run on first boot.
4. Create a **Cloudflare R2** bucket and set `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and
   `R2_SECRET_ACCESS_KEY`. Object storage switches over automatically once those are present.
5. Set `GEMINI_API_KEY` (and any model overrides) as Railway variables.
6. Health check is already configured at `/api/health`; it returns 503 when a configured database is
   unreachable, so Railway will not route traffic to an instance that cannot persist.

### Before real customers

- **Authentication.** There is none yet. Everything is attributed to the bootstrap account in
  [`tenancy.ts`](src/lib/tenancy.ts). Deploying publicly with a real provider key and no auth means
  anyone who finds the URL can spend your credits.
- **Rate limiting** per account and per IP.
- **Postgres backups.** Turn them on before there is data worth losing.
- **Move runs off the request path.** A client disconnect still loses in-flight work you have
  already paid for. The `runs` table is shaped for a worker to pick up.

### Multi-tenancy

Every table carries `account_id`, and every foreign key is composite on `(account_id, id)` — a
cross-tenant reference is a constraint violation, not something an application bug can produce.
`ConceptRunRepository` requires a `TenantScope` on every method, so an unscoped query is a type
error. Object keys are `<accountId>/<namespace>/<object>` and `/api/files/*` refuses any key whose
account does not match the caller's scope, returning 404 rather than 403 so it cannot be used to
probe for another tenant's objects.

### Usage metering

Every billable provider call writes a row to `usage_events` with provider, model, token counts and
image counts. `estimated_cost_usd` is deliberately left `NULL` until per-model rate cards are
configured — the units are recorded truthfully rather than priced by guesswork. This is the data a
subscription or pay-as-you-go model prices off, and it cannot be backfilled, which is why it is
captured from the first run.

### Other platforms

Nothing here is Railway-specific. The Dockerfile runs anywhere; on a serverless platform check the
function timeout against `maxDuration` on the pipeline route (300s) since image generation is slow.

---

## Logging

Structured JSON to stdout, prefixed `[pv-ai]`, with `requestId`, `stage`, `provider`, `model`,
`durationMs` and error detail. Keys, tokens and credentials are redacted by field name before
anything is written, and long values are truncated. Client-facing errors carry only a safe message
plus recovery actions — provider payloads and stack traces stay server-side.

Set `LOG_LEVEL=debug` for per-stage detail.

---

## Deliberately not built yet

Payments, subscriptions, team management, CRM integration, customer portals, permissions, quoting,
inventory, CAD export, rigging or engineering calculations, scheduling, native mobile, marketing
automation.

The architecture leaves room for the real business opportunity — production intelligence (equipment
and package recommendations, labour assumptions, budget ranges), sales tooling (branded proposals,
presentation mode, PDF export, revision history), inventory integration, and estimating — but none
of it matters until the core experience is excellent:

> A professional AV salesperson receives a photo of an empty venue, enters the event requirements,
> and within minutes has a compelling, production-aware concept they could use to start a client
> conversation.

---

## Limitations

- Architectural accuracy is **not guaranteed**. No image model preserves geometry perfectly; the
  prompt is built to make preservation the dominant instruction, but output must be reviewed before
  it goes to a client.
- Analysis quality depends on the photograph. A wide, well-lit shot of the empty space works best.
- Nothing here is verified engineering. Structural, rigging, electrical, fire-code and egress
  capacity all require a qualified professional on site.
