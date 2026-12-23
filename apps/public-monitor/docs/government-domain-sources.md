# Government domain catalog and activity connector

## Verified on 2026-11-23

The catalog is an **editorial navigation taxonomy**, not an official government
classification, current legal roster, or assessment of performance.
Its reference is the official [government directory](https://www.gov.il/he/departments/govil-landing-page).
The readable official page was retrieved through the research fetch service.
A direct server request returned HTTP 403; the application therefore does **not**
claim to refresh this catalog automatically. Its observation date is explicit.

All 31 ministry entries before the directory's Nativ entry are represented.
Nativ is a body, not an additional government ministry. The directory includes
the Ministry of Intelligence; inclusion does not establish present operation.
No effective start/end dates were established, so both remain null.
Roles (minister, deputy minister, etc.) are not catalog entities.
The 27 subject groups cover governance, defense/intelligence, public safety,
environment, equality, religion, foreign relations, public finance, energy/water,
housing/planning, health, settlement, science, education, agriculture, economy,
justice, regional development/Jerusalem, employment, immigration, local government,
welfare, transport, tourism, diaspora, communications/digital, and culture/sport/heritage.
Jerusalem and Jewish Tradition has two subject assignments.

The catalog-to-report crosswalk was reviewed against the actual `Responsible Unit`
values and the directory entries. Only identical full ministry labels are admitted.
This is **report responsibility classification**, not entity resolution or a claim
of legal continuity from 2023 to 2026. A source-label match does not link a ministry
to Open Knesset's IDs or any company. Historical names, divisions, and ambiguous
units stay unmapped (678 of the 2,243 rows at verification). In particular, the old
agriculture and equality ministry names and the Finance Budget Division are not
silently renamed or attributed. All existing body-directory records remain
accessible in the unmapped section until an independently evidenced identifier
crosswalk exists; there are no guessed ownership relationships.

## Connected official activity source

- Publisher: PMO, organization key `pmo`.
- [Package](https://data.gov.il/api/3/action/package_show?id=2023):
  `6e25cd24-1b68-4298-90ae-8ae447d9016b`.
- Resource: `5b6cd1b1-c553-4838-af7e-c1132e7234f1`,
  “כלל הנתונים - משימות 2023”.
- [Resource metadata](https://data.gov.il/api/3/action/resource_show?id=5b6cd1b1-c553-4838-af7e-c1132e7234f1).
- Anonymous HTTPS CKAN API; no credentials, payment, access bypass, or scraping.
  Package license reports `other-open` / “Other (Open)” with no license URL.
  Retain attribution and links; do not infer a more specific license.
- Annual report on implementation tasks arising from government decisions in
  **2023**, not an archive of all decisions, real-time status, or all ministry work.
- Verified full resource: **2,243** unique task IDs, publication date
  **2024-06-24**, resource last modification **2024-08-07T08:56:36.137302**.
- Limited verification collection completed **2026-11-23T09:44:47.494Z**.
  SHA-256 of projected API records:
  `c540e17eb0f8a6dc2dacab3236ed1d253a939488b62674570e3224c08b8cd975`.
  This is not the original XLSX checksum.

### Contract and collection

`resource_show` is checked before and after collection for resource and package
identity, active datastore, and unchanged modification metadata.
`datastore_search` uses `resource_id`, `limit=500`, ascending `_id`, and an
explicit offset; five pages were required. Exact non-estimated totals and fields
are checked on every page. Projection:

`_id`, `Decision Number ‏`, `Task Number ‏`, `Name Of Government Decision`,
`Task`, `Responsible Unit`, `Deadline`, `Execution Status`, `Date Published`.

The invisible right-to-left mark in two field names is part of the actual schema.
Task IDs are opaque and include Hebrew/backslash forms, notably `1-41ב-36` and
`2-ב\6-37`. The source row ID is kept separately for evidence queries and is not
treated as a lasting legal identifier. Duplicate task or row IDs reject the run.
Blank dates/status remain null; malformed dates reject it.
Dates without timezone retain calendar precision; no timezone is invented.
There is no per-row update timestamp; that field stays null.
The reported execution status is shown as source text, not converted to a score.
Financial fields and explanatory free text are not imported.

Only a fixed official API host/resource is fetched; redirects, non-JSON responses,
HTML blocks, changed schemas, over-4MB pages, over-20,000 rows, invalid identity,
truncation and totals that change mid-pagination fail closed. Total run timeout
is 120 seconds. Large unexplained collapses (>25%) and regressed modification
dates preserve the last good snapshot. Connector version and completeness
are stored with the snapshot.

## Coverage gaps

Every catalog domain has an explicit coverage row. The connected report contributes
**historical** coverage only where a reviewed responsibility label matches.
Otherwise the status is **directory only**. No domain claims contemporary
activity coverage. Missing coverage means “not connected”, not “no activity”.
Collector blockage is separately shown at source level and never erases the
historical coverage or makes its data current.

Other investigated candidates:

| Candidate | Observed result | Connection status |
| --- | --- | --- |
| PMO combined 2015–2023 resource `80a52931-dd5a-42a5-a998-e8b5991b948f` | Seven null payload rows, no task fields; XLSX download blocked | Static discovery entry only; no automatic connection |
| Procurement exemptions resource `65c8fced-c50c-400e-94fb-ef1a208c43e5` | Anonymous API and projected sample verified; no ministry identifier; historical resource modified 2021-02-16 | Not connected: identifier and temporal validation gates failed; see investigation below |
| Central procurement supplier directory `https://mr.gov.il/ilgstorefront/he/supplier` | HTTP 200 HTML directory | Directory only; not a validated activity API |
| Direct gov.il directory access from server | HTTP 403 | Automated catalog refresh blocked; research-readable catalog is manually dated |

These are not substitute connections or promises about accessibility of other
endpoints. The application makes no claim to have validated arbitrary ministries'
feeds, nor does it invent URLs for them.

## Procurement investigation — 2026-11-23

Decision: **do not enable a procurement collector**. This is a completed candidate
assessment, not a completed procurement integration. No procurement observations,
ministry totals, supplier details or ownership relationships were imported.
Existing activity snapshots, catalog mappings and collection schedules are untouched.
The domains page exposes this gap separately from connected activity sources.

### Identity, access and terms

- Anonymous HTTPS GET to `https://data.gov.il/api/3/action/resource_show`
  with `id=65c8fced-c50c-400e-94fb-ef1a208c43e5` returned JSON successfully.
- Package `5c02b77d-9295-4d4d-91c8-7e06e18e1a5d`, name `exemptions`,
  publisher `governmentprocurementadministration` (מינהל הרכש הממשלתי).
  Verified using `package_show?id=5c02b77d-9295-4d4d-91c8-7e06e18e1a5d`.
- License: `other-open`, title `Other (Open)`, license URL null.
  No more specific reuse license, API rate limit or service SLA was established.
  No credentials, payment, access bypass or bulk CSV download was used.
- Metadata: active datastore, CSV, source size 90,434,284 bytes,
  manual updates (`how_update=Manual`), frequency `NotConstant`,
  `last_modified=2021-02-16T16:11:39.707319`.
  The package description says annual report; that is not evidence of annual
  updates to this particular resource or coverage through today.

### Reproducible bounded probes

Use `datastore_search` on the same official API with:

```text
resource_id=65c8fced-c50c-400e-94fb-ef1a208c43e5
limit=5
offset=0  (repeat with 500 and 165700)
sort=_id asc
total_estimation_threshold=200000
fields=_id,שם המשרד,תאריך פרסום,תאריך עדכון,תאריך תחילת תקופת התקשרות,תאריך סיום תקופת התקשרות
```

Encode query parameters with `URLSearchParams` or equivalent. Each returned five
records with row IDs 1–5, 501–505 and 165701–165705 respectively, total **165705**,
`total_was_estimated=false`. An initial `limit=0` schema-only probe returned the
same total but `total_was_estimated=true`; do not trust a default estimated total
as completeness evidence. Offsets and sort work in these probes; this does **not**
verify all pages, publication uniqueness, stable ordering across a full run or
resource immutability. The existing 20,000-row PMO collector cannot be reused.
No row content was saved to application storage.

### Contract and gates that did not pass

The full schema exposes `_id`, publication/procedure numbers, ministry name,
publishing unit name, procedure type/title, text links, regulation, status,
decision description, approving party, publication/update dates, objection
deadline/time, supplier name/number, financial extent/currency, contract dates
and topics. It has **no ministry identifier field**. `_id` is a resource row ID;
publication/procedure numbers are not ministry IDs. `שם המשרד` includes ministries,
hospitals, historical names and other authorities. No independently evidenced
crosswalk to the catalog was found in this contract. Do not apply the PMO
responsibility-label classifier to procurement, or infer supplier legal identity
or government ownership from names.

Dates are text in `DD.MM.YYYY`, with nulls. Sample publication dates include
2005 and 2021; they are **not verified minimum/maximum coverage dates**.
Sample contract dates include `01.01.1901` and end dates in 2070. The former may
be a sentinel, but its meaning was not established; the latter is not evidence
of future activity or freshness. A sample update date precedes publication.
Contract duration, publication date, row update and resource modification must
remain different concepts. No reporting period or ministry-level coverage is
established by this investigation.

Only the six explicitly projected non-personal columns above were requested.
Supplier names/numbers, approving parties, descriptions, procedure titles and
linked documents were not retrieved: these can contain personal information.
Do not download the full CSV to bypass that projection.

Before a future connection: obtain official ministry identifier evidence (or
explicit approval for a separately labeled unassigned historical archive),
establish date/sentinel semantics and publication identity, validate a complete
privacy-safe projection across all pages, then implement an independent bounded
collector and durable last-good snapshot with regression checks. Unknown
per-ministry counts, amounts and periods must remain null, not zero.

## Operation and verification

The new source has its own PostgreSQL state and advisory lock, independent of the
national/secondary collector and the three body sources. A server timer checks
durable due times every minute. Success schedules seven days later, suitable for
a historical annual report. Failures back off 1h, 2h, 4h, then 24h between attempts.
No request retries inside a run. All public routes read storage only.
The browser polls read-only data every minute and retains filters.

Collection runs **only while the API server runs**. When stopped it does not collect;
restart respects saved retry times and resumes overdue work. This task does not
publish, enable a paid scheduler, or guarantee 24/7 operation.

Development schema: `pnpm --filter @workspace/db run push`.
The post-merge script uses this exact workspace name so the new table is applied.
Tests inject mocked upstream responses and isolate PostgreSQL tables **and locks**
in uniquely named schemas:

- `pnpm --filter @workspace/api-server run test:government`
- `pnpm --filter @workspace/api-server run test:monitor`
- `pnpm --filter @workspace/api-server run test:bodies`
- `pnpm --filter @workspace/israel-public-monitor run test`
- `pnpm run typecheck`

## Multi-year investigation and user-approved scope (2026-11-23)

Reproducible discovery: CKAN `package_search?fq=organization:pmo&rows=100`
and `package_search?q=דיווחי ביצוע&rows=100`. These identified the 2023
decision-task package and two older annual packages:

| Report | Package UUID | Resource UUID | Result |
| --- | --- | --- | --- |
| 2016 (targets in 2015–2016) | `185d994b-8817-40b0-ba4a-50b5477c7b1f` | `51cedc53-c8ac-4e96-88f4-8a18db0bdebf` | XLSX, datastore inactive |
| 2017 | `e1c3d05f-35af-4756-ac71-47af149b8292` | `f8d22c3d-6d28-4166-aee4-3d023fa337f3` | XLSX, datastore inactive |
| Combined 2015–2023 | `6e25cd24-1b68-4298-90ae-8ae447d9016b` | `80a52931-dd5a-42a5-a998-e8b5991b948f` | Datastore active flag is misleading; no usable tasks |

The original upload URLs returned HTML “403 ERROR / Request blocked” for all
three XLSX files. No access restriction was bypassed. Work-plan packages for
2023, 2024 and 2025 were also found, but they are a different reporting series,
not interchangeable annual decision-task reports.

The combined `datastore_search` request with `limit=500&offset=0&sort=_id asc`
returned exact, non-estimated total **7**, unique `_id` values 1–7, and only
`_id` plus `pmo_publication:sBCzKVSw3qFkmEDo29w/jcTo5coJAjrFK2j2X1t6gwPKAU0`.
All seven values of that payload column were null. This is the complete
datastore response, **not** a complete task dataset. No task identifiers, report
years, deadlines, statuses or responsibility fields can be validated from it.
Cross-year ID stability and annual/combined overlap therefore remain **unknown**.
Do not treat `_id` as a task ID or the advertised year range as per-row periods.

After the investigation, the user explicitly chose to keep the existing 2023
connection and remove automatic checks for additional sources. Only 2023 is
scheduled. Other resources remain static discovery entries, with no network
requests (including metadata probes), no retry deadline and `interval_hours: 0`
(not scheduled). Any old probe state is ignored in public source status and is
never resumed. The existing 2023 snapshot and source-qualified identifiers remain.
Additional annual imports and cross-year identity verification are outside the
revised scope. This is **not successful import of additional annual records**.

The API exposes optional `report_years` as discovery metadata for compatibility
with older clients. The year selector includes unavailable years explicitly,
filters observations by their verified annual period, filters source diagnostics,
and recomputes domain coverage for the selection. Combined-resource year labels
are not represented as independently verified annual reports. Empty selected
years mean “no verified records”, never “no government activity”.
