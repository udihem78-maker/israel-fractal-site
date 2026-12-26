import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { before, after, beforeEach, test, type TestContext } from "node:test";
import pg from "pg";
import { createMonitorSync } from "./monitor-sync";
import { sealSnapshot, validateSnapshot } from "./public-snapshot";
import { contentFreshness } from "./monitor-freshness";
import type { SourceKey } from "./monitor-download";
import type { buildDirectory } from "./monitor-directory";

// Real PostgreSQL, never the application's table or advisory lock. DATABASE_URL
// must point to development/test, with CREATE SCHEMA permission. Missing DB fails.
const schema = `monitor_test_${randomUUID().replaceAll("-", "")}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const database = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  options: `-c search_path=${schema}`,
});
const lockKey = -randomInt(1, 2 ** 30);
const now = new Date("2026-10-31T12:00:00Z");
const priorSuccess = new Date("2026-10-01T12:00:00Z");
const hour = 3_600_000;
const day = 24 * hour;
type Snapshot = ReturnType<typeof validateSnapshot>;
let prior: Snapshot;
let downloads = 0;
let pinnedReads = 0;
let mode:
  "success" | "no-votes" | "download" | "invalid" | "activity" | "knesset" | "government";
let duringCollection: (() => Promise<void>) | undefined;

function worker() {
  return createMonitorSync({
    pool: database,
    lockKey,
    loadPinnedSnapshot: async () => {
      pinnedReads++;
      return structuredClone(prior);
    },
    withSources: async (consume) => {
      downloads++;
      await duringCollection?.();
      if (mode === "download") throw new Error("Simulated upstream outage");
      const files = Object.fromEntries(
        Object.keys(prior.sources).map((key) => [key, key]),
      ) as Record<SourceKey, string>;
      const sources = structuredClone(prior.sources);
      for (const source of Object.values(sources))
        source.last_modified = now.toUTCString();
      return consume(files, sources, mode !== "no-votes");
    },
    buildDirectory: async () => {
      const snapshot = structuredClone(prior);
      if (mode === "invalid")
        snapshot.people[0].source_url = "https://untrusted.example";
      if (mode === "knesset") snapshot.knesset--;
      if (mode === "government") snapshot.government--;
      // The pinned JSON includes the directory's extra nullable metric fields,
      // which the public response parser intentionally strips.
      return snapshot as unknown as Awaited<ReturnType<typeof buildDirectory>>;
    },
    addObservations: async () => ({
      ...prior.activity, awaiting_first_events: false,
      ...(mode === "activity" ? { end: "2000-01-01" } : {}),
    }),
    collectVotes: async (_files, ids, collectedAt) => ({
      votes: new Map(ids.map((id) => [id, []])),
      coverage: {
        status: "historical_partial",
        collected_at: collectedAt,
        start: "2003-10-20", end: "2021-07-13",
        header_rows: 1, detail_rows: 1, omitted_rows: 0, per_person_limit: 50,
        primary_status: "Test fixture — unavailable",
        primary_url: "https://knesset.gov.il/Odata/ParliamentInfo.svc/$metadata",
        secondary_url: "https://production.oknesset.org/pipelines/data/votes/",
      },
    }),
  });
}

async function state() {
  return (await database.query("SELECT * FROM monitor_sync WHERE id = 1"))
    .rows[0];
}

before(async () => {
  assert.ok(
    process.env.DATABASE_URL,
    "DATABASE_URL is required for PostgreSQL regression tests",
  );
  const fixture = async (name: string) =>
    JSON.parse(
      await readFile(
        new URL(`../../data/public-monitor/${name}.json`, import.meta.url),
        "utf8",
      ),
    );
  const raw = sealSnapshot({
    ...(await fixture("national")),
    ...(await fixture("manifest")),
    history: await fixture("history"),
  });
  validateSnapshot(raw);
  // Store the raw collector shape, not the API projection. Normalize object
  // ordering through JSONB so freshness source arrays match database reads.
  prior = (
    await admin.query("SELECT $1::jsonb AS snapshot", [JSON.stringify(raw)])
  ).rows[0].snapshot;
  // Make source ages unambiguously old, unlike the simulated new collection.
  prior.fetched_at = priorSuccess.toISOString();
  for (const source of Object.values(prior.sources))
    source.last_modified = priorSuccess.toUTCString();
  prior = sealSnapshot(prior);
  await admin.query(`CREATE SCHEMA "${schema}"`);
  await database.query(`
    CREATE TABLE monitor_sync (
      id integer PRIMARY KEY, snapshot jsonb, last_attempt timestamptz,
      last_success timestamptz, next_attempt timestamptz, last_error text,
      running boolean NOT NULL DEFAULT false
    );
    CREATE TABLE commits (old_row jsonb NOT NULL, new_row jsonb NOT NULL);
    CREATE FUNCTION audit_commit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.snapshot IS DISTINCT FROM OLD.snapshot THEN
        INSERT INTO commits VALUES (to_jsonb(OLD), to_jsonb(NEW));
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER audit_commit AFTER UPDATE ON monitor_sync
      FOR EACH ROW EXECUTE FUNCTION audit_commit();
  `);
});

after(async () => {
  await database.end();
  try {
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  } finally {
    await admin.end();
  }
});

beforeEach(async (context) => {
  const t = context as TestContext;
  t.mock.timers.enable({ apis: ["Date"], now });
  downloads = 0;
  pinnedReads = 0;
  mode = "success";
  duringCollection = undefined;
  await database.query("DROP TRIGGER IF EXISTS reject_commit ON monitor_sync");
  await database.query("TRUNCATE monitor_sync, commits");
  await database.query(
    `INSERT INTO monitor_sync (id, snapshot, last_attempt, last_success, next_attempt, last_error)
     VALUES (1, $1::jsonb, $2, $2, $3, 'previous failure')`,
    [JSON.stringify(prior), priorSuccess, now],
  );
});

async function assertRetained(sync: ReturnType<typeof worker>) {
  const saved = await state();
  assert.deepEqual(saved.snapshot, prior);
  assert.deepEqual(saved.last_success, priorSuccess);
  assert.equal(saved.running, false);
  assert.deepEqual(await sync.loadPublicSnapshot(), {
    ...validateSnapshot(prior),
    sync_active: false,
  });
  const status = await sync.getSyncStatus();
  assert.equal(status.last_success, priorSuccess.toISOString());
  assert.deepEqual(status.freshness, contentFreshness(prior, now));
  assert.equal(
    status.freshness.sources.find((s) => s.key === "attendance")?.activity
      .status,
    "stale",
  );
  assert.equal(status.freshness.sources[0].http_modified.status, "stale");
  assert.equal(
    pinnedReads,
    0,
    "stored data, not pinned fallback, must drive freshness",
  );
  assert.equal((await database.query("SELECT * FROM commits")).rowCount, 0);
}

for (const failure of [
  "download",
  "invalid",
  "activity",
  "knesset",
  "government",
] as const) {
  test(`${failure} failure preserves snapshot, history, last_success and freshness; retries after one hour`, async (t) => {
    mode = failure;
    const sync = worker();
    // Model time passing during a failed request: retry is relative to failure,
    // not the start of the attempt.
    duringCollection = async () => {
      t.mock.timers.setTime(now.getTime() + 5_000);
    };
    await sync.tick();
    const failed = await state();
    assert.deepEqual(failed.last_attempt, now);
    assert.deepEqual(
      failed.next_attempt,
      new Date(now.getTime() + 5_000 + hour),
    );
    assert.match(failed.last_error, /ניסיון נוסף/);
    t.mock.timers.setTime(now.getTime());
    await assertRetained(sync);
    t.mock.timers.setTime(failed.next_attempt.getTime() - 1);
    await sync.tick();
    assert.equal(downloads, 1, "must not retry early");
    t.mock.timers.setTime(failed.next_attempt.getTime());
    mode = "success";
    duringCollection = undefined;
    await sync.tick();
    assert.equal(
      downloads,
      2,
      "retry must run at the exact due time and release busy/lock",
    );
    assert.deepEqual((await state()).last_success, failed.next_attempt);
  });
}

test("a missing voting archive still updates the roster, says so, and waits a day", async () => {
  mode = "no-votes";
  const sync = worker();
  await sync.tick();
  const saved = await state();
  const snapshot = validateSnapshot(saved.snapshot);
  assert.equal(snapshot.fetched_at, now.toISOString());
  assert.equal(snapshot.voting, undefined);
  assert.ok(snapshot.people.every((p) => p.votes === undefined), "missing votes must not look like an empty record");
  assert.deepEqual(saved.last_success, now);
  assert.deepEqual(saved.next_attempt, new Date(now.getTime() + day));
  assert.match(saved.last_error, /הצבעות/);
  await sync.tick();
  assert.equal(downloads, 1, "a snapshot without votes must not be recollected every minute");
});

test("a voting archive that disappears keeps the stored votes with their own date and sources", async (t) => {
  const sync = worker();
  await sync.tick();
  const first = validateSnapshot((await state()).snapshot);
  t.mock.timers.setTime(now.getTime() + day);
  mode = "no-votes";
  await sync.tick();
  const second = validateSnapshot((await state()).snapshot);
  assert.equal(downloads, 2);
  assert.equal(second.fetched_at, new Date(now.getTime() + day).toISOString());
  assert.equal(second.voting?.collected_at, now.toISOString());
  assert.deepEqual(second.voting, first.voting);
  assert.deepEqual(second.people.map((p) => p.votes), first.people.map((p) => p.votes));
});

test("interrupted worker with a future retry clears running without changing retained data or schedule", async () => {
  const next = new Date(now.getTime() + hour);
  await database.query(
    "UPDATE monitor_sync SET running = true, next_attempt = $1",
    [next],
  );
  const sync = worker(); // fresh process-local worker state
  await sync.tick();
  await assertRetained(sync);
  const recovered = await state();
  assert.match(recovered.last_error, /נקטע/);
  assert.deepEqual(recovered.last_attempt, priorSuccess);
  assert.deepEqual(recovered.next_attempt, next);
  assert.equal(downloads, 0);
});

test("interrupted worker that is due retries, and a repeated failure still retains the last success", async () => {
  await database.query("UPDATE monitor_sync SET running = true");
  mode = "download";
  const sync = worker();
  await sync.tick();
  await assertRetained(sync);
  assert.equal(downloads, 1);
  assert.deepEqual(
    (await state()).next_attempt,
    new Date(now.getTime() + hour),
  );
});

test("success exposes old data during collection, then commits snapshot, history and success metadata together", async (t) => {
  const sync = worker();
  duringCollection = async () => {
    const inFlight = await state(); // separate connection from worker's lock session
    assert.equal(inFlight.running, true);
    assert.deepEqual(inFlight.snapshot, prior);
    assert.deepEqual(inFlight.last_success, priorSuccess);
    assert.deepEqual(inFlight.next_attempt, new Date(now.getTime() + hour));
    assert.deepEqual(
      (await sync.getSyncStatus()).freshness,
      contentFreshness(prior, now),
    );
    await sync.tick(); // same worker is busy
    await worker().tick(); // second worker cannot acquire the advisory lock
    assert.equal(downloads, 1);
    t.mock.timers.setTime(now.getTime() + 10_000);
  };
  await sync.tick();
  const success = new Date(now.getTime() + 10_000);
  const saved = await state();
  const snapshot = validateSnapshot(saved.snapshot);
  assert.equal(saved.running, false);
  assert.equal(saved.last_error, null);
  assert.deepEqual(saved.last_success, success);
  assert.deepEqual(saved.last_attempt, now);
  assert.deepEqual(saved.next_attempt, new Date(success.getTime() + day));
  assert.equal(snapshot.dataset_origin, "direct_collection");
  assert.equal(snapshot.fetched_at, success.toISOString());
  const entry = snapshot.history.find((h) => h.date === "2026-10-31");
  assert.equal(entry?.fetched_at, success.toISOString());
  assert.equal(entry?.source_activity_end, prior.activity.end);
  assert.deepEqual(
    snapshot.history.filter((h) => h.date !== "2026-10-31"),
    validateSnapshot(prior)
      .history.filter((h) => h.date !== "2026-10-31")
      .slice(-89),
  );
  assert.match(snapshot.history_sha256, /^[a-f0-9]{64}$/);
  assert.notEqual(snapshot.history_sha256, prior.history_sha256);
  const commits = (await database.query("SELECT * FROM commits")).rows;
  assert.equal(commits.length, 1);
  // A row trigger records exactly what PostgreSQL saw at the data switch, not
  // just the final state (which could conceal separate non-atomic updates).
  assert.deepEqual(commits[0].old_row.snapshot, prior);
  assert.deepEqual(commits[0].new_row.snapshot, saved.snapshot);
  assert.equal(Date.parse(commits[0].new_row.last_success), success.getTime());
  assert.equal(
    Date.parse(commits[0].new_row.next_attempt),
    success.getTime() + day,
  );
  assert.equal(commits[0].new_row.last_error, null);
  assert.equal(commits[0].new_row.running, false);
  assert.deepEqual(await sync.loadPublicSnapshot(), {
    ...snapshot,
    sync_active: false,
  });
  assert.deepEqual(
    (await sync.getSyncStatus()).freshness,
    contentFreshness(snapshot, success),
  );
  duringCollection = undefined;
  await worker().tick();
  assert.equal(
    downloads,
    1,
    "a fresh worker must respect the persisted daily schedule",
  );
});

test("PostgreSQL rejection of a success commit rolls back all snapshot/history changes and schedules a retry", async () => {
  await database.query(`
    CREATE OR REPLACE FUNCTION reject_commit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.snapshot IS DISTINCT FROM OLD.snapshot THEN
        RAISE EXCEPTION 'simulated storage failure';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER reject_commit AFTER UPDATE ON monitor_sync
      FOR EACH ROW EXECUTE FUNCTION reject_commit();
  `);
  const sync = worker();
  await sync.tick();
  await assertRetained(sync);
  assert.deepEqual(
    (await state()).next_attempt,
    new Date(now.getTime() + hour),
  );
  assert.match((await state()).last_error, /ניסיון נוסף/);
});

test("first-ever failed collection keeps last_success null and serves pinned snapshot freshness", async () => {
  await database.query("DELETE FROM monitor_sync");
  mode = "download";
  const sync = worker();
  await sync.tick();
  const saved = await state();
  assert.equal(saved.snapshot, null);
  assert.equal(saved.last_success, null);
  assert.equal(saved.running, false);
  assert.deepEqual(saved.next_attempt, new Date(now.getTime() + hour));
  assert.deepEqual(await sync.loadPublicSnapshot(), {
    ...prior,
    sync_active: false,
  });
  assert.deepEqual(
    (await sync.getSyncStatus()).freshness,
    contentFreshness(prior, now),
  );
});
