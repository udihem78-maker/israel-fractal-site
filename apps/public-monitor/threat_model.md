# Threat Model

## Project Overview

A Hebrew (RTL) read-only public companion app ("ישראל פרקטלית — מעקב ציבורי") that
presents a directory and dated observations of Israeli national officials and
ministries, plus historical Open Knesset vote records. It is intentionally a
**public, read-only data viewer** — there are no payments and no user-generated
content. Clerk sign-in exists but is off unless its keys are configured, and it
grants no access or permissions.

Tech stack:
- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5 (`server`) exposing four read-only public-data `GET` endpoints under `/api`
- DB: PostgreSQL + Drizzle ORM (`lib/db`), a `monitor_sync` row holding the current snapshot, plus
  `body_sources` and `government_sources` with one row per source
- Frontend: React (Vite) data app (`web`)
- Validation: Zod (`lib/api-zod`), generated from an OpenAPI spec

Background schedulers, off by default, collect a fixed list of Open Knesset CSV
files and data.gov.il API resources, validate them, and atomically commit each
source to PostgreSQL. Reads never
trigger upstream traffic.

## Assets

- **Snapshot data integrity** — the stored `monitor_sync.snapshot` is the single source
  of truth served to the public. Its correctness/provenance is the primary asset. There
  is no secret or PII beyond already-public official records.
- **Database connection string** (`DATABASE_URL`) — application secret. Not exposed to clients.
- **Upstream collection pipeline** — the server-side fetch of Open Knesset CSVs. A
  poisoned/oversized upstream response is the main untrusted input.

With sign-in enabled, `CLERK_SECRET_KEY` is a further server-side secret, and Clerk
holds the user accounts and sessions. The app stores no user data.

## Trust Boundaries

- **Browser to API** — data requests are unauthenticated `GET`s for public data, from the
  same origin; broad CORS is not enabled. With sign-in enabled, Clerk session cookies
  and the `/api/__clerk` proxy also cross this boundary.
- **Server to PostgreSQL** — all queries are parameterized; no user input reaches SQL.
- **Server to Open Knesset and data.gov.il** — the untrusted external input. Guarded by a
  fixed URL allowlist, `redirect: "error"`, per-source byte limits, a 10-minute abort
  timeout, content-type checks, CSV schema validation, and post-parse Zod + integrity checks.
- **Scheduler concurrency** — PostgreSQL session advisory lock prevents duplicate workers.

## Scan Anchors

- Production entry points: `server/src/app.ts`, `routes/public-monitor.ts`
  (`GET /api/public-monitor/{snapshot,sync-status,bodies,domains}`),
  `routes/health.ts` (`GET /api/healthz`, `GET /api/readyz`), and, only with Clerk keys,
  `middlewares/clerkProxyMiddleware.ts`.
- Highest-risk code: `lib/monitor-download.ts` (outbound fetch + CSV ingest),
  `lib/monitor-sync.ts` (scheduler + DB writes), `lib/public-snapshot.ts` /
  `lib/monitor-votes.ts` / `lib/monitor-directory.ts` (parse + validation).
- Public vs authenticated vs admin: all data surfaces are public read-only; the optional
  account page shows only the signed-in user's own Clerk profile. There is no admin surface, and no public mutation endpoint.
- Dev-only / ignore unless proven reachable: `*.test.ts(x)` files, `web/e2e`, `lib/api-client-react` auth-token helpers
  (Expo-only; unused by the web app which makes anonymous requests).

## Threat Categories

### Tampering (upstream data poisoning)

The Open Knesset CSVs are untrusted. The pipeline must not let a malicious/oversized
upstream response cause resource exhaustion, SSRF, or acceptance of bogus data.
Current guarantees upheld: fixed path allowlist (no user-supplied URLs), `redirect: "error"`,
per-source byte caps (20MB / 180MB), 10-minute `AbortSignal`, CSV `max_record_size`,
required-column schema checks, strict date/number/URL validation, SHA-256 source hashes,
and a rule that a failed collection never overwrites the last valid snapshot. These
should be preserved on any change to the collection code.

### Denial of Service

Public `GET` endpoints have no rate limiting. Impact is low because they read a single
cached DB row and never trigger upstream traffic; on Replit autoscale/platform limits
apply. If the deployment becomes publicly reachable and abuse is observed, consider
adding rate limiting. Not a current exploitable weakness.

### Information Disclosure

Responses expose only intentionally public official data. The logger redacts
`authorization`/`cookie`/`set-cookie` headers and logs URLs without query strings.
`DATABASE_URL` is server-side only and never shipped to the client. No secrets were
found in client bundles.

### Injection / XSS

All SQL uses parameterized `pg` queries. The React frontend renders data as escaped
text; external links pass through `safeUrl()` (http/https only) with
`rel="noopener noreferrer"`. The only `dangerouslySetInnerHTML` use is the standard
shadcn chart style block driven by static theme config, not user/remote content.

### Elevation of Privilege

There is no role model, no admin surface, and no mutation endpoint, so there is no
privilege boundary to escalate across. The scheduler is internal and guarded by a
PostgreSQL advisory lock.
