import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { BODY_FEEDS, normalizeBodies, safeWebsite, type Feed, type CollectedBodies } from "./body-collector";
import { createBodySync } from "./body-sync";

test("municipal rows are grouped by normalized name and authority, not personnel rows", () => {
  const feed = BODY_FEEDS[1];
  const rows = [{ corporation: " חברת  בדיקה ", supervisor: "רשות א" },
    { corporation: "חברת בדיקה", supervisor: "רשות א" }, { corporation: "חברת בדיקה", supervisor: "רשות ב" }];
  const result = normalizeBodies(feed, rows);
  assert.equal(result.length, 2);
  assert.equal(result[0].website, null);
  assert.equal(result[0].data_year, null);
  assert.equal(normalizeBodies(feed, [...rows].reverse())[0].id, result[0].id);
  assert.throws(() => normalizeBodies(feed, [{ corporation: "", supervisor: "רשות א" }]));
  assert.throws(() => normalizeBodies(feed, []));
});

test("authority year and identity validated; unsafe websites excluded", () => {
  const feed = BODY_FEEDS[2];
  assert.equal(normalizeBodies(feed, [{ "קוד_למס": 99, "שם_רשות": "רשות בדיקה", "שנת_דוח": 2024 }])[0].data_year, 2024);
  assert.throws(() => normalizeBodies(feed, [{ "קוד_למס": 99, "שם_רשות": "רשות בדיקה", "שנת_דוח": 2023 }]));
  assert.equal(safeWebsite("javascript:alert(1)"), null);
  assert.equal(safeWebsite("https://user:password@example.com"), null);
  assert.equal(safeWebsite("https://example.com"), "https://example.com/");
});

test("per-source commits survive failures and restart; independent feeds continue", async () => {
  const schema = `body_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const database = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
  const lock = -randomInt(1, 2 ** 30);
  let failed = false, calls = 0;
  const collect = async (feed: Feed): Promise<CollectedBodies> => {
    calls++;
    if (failed && feed.key === "government_companies") throw new Error("Simulated source outage");
    return { bodies: [{ id: `${feed.key}:fixture`, name: "רשומת בדיקה", kind: feed.kind, source_key: feed.key,
      authority: null, website: null, description: null, status: null, data_year: feed.key === "local_authorities" ? 2024 : null }],
      fetched_at: new Date().toISOString(), modified_at: "2023-04-24T07:23:25.374427", source_rows: 1, sha256: "0".repeat(64) };
  };
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await database.query("CREATE TABLE body_sources (key text PRIMARY KEY, snapshot jsonb, last_attempt timestamptz, next_attempt timestamptz, error text, running boolean NOT NULL DEFAULT false)");
    const worker = createBodySync(database, collect, lock);
    await worker.tick();
    const prior = (await database.query("SELECT * FROM body_sources WHERE key = 'government_companies'")).rows[0];
    assert.equal(calls, 3);
    await createBodySync(database, collect, lock).tick();
    assert.equal(calls, 3, "new worker honors durable next-attempt deadlines");
    await database.query("UPDATE body_sources SET next_attempt = now() - interval '1 minute'");
    failed = true;
    await worker.tick();
    const rows = (await database.query("SELECT * FROM body_sources")).rows;
    const company = rows.find((r) => r.key === "government_companies");
    assert.deepEqual(company.snapshot, prior.snapshot, "failed source cannot overwrite saved data");
    assert.ok(company.error);
    assert.equal(company.running, false);
    assert.ok(company.next_attempt.getTime() > Date.now());
    assert.equal(calls, 6, "other sources still run when one fails");
    assert.equal(rows.find((r) => r.key === "municipal_corporations").error, null);
    assert.ok(Date.parse(rows.find((r) => r.key === "local_authorities").snapshot.fetched_at) >= Date.parse(prior.snapshot.fetched_at));
  } finally {
    await database.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
