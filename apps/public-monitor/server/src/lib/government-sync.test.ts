import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { RESOURCE_ID, PACKAGE_ID, normalizeActivity, collectGovernmentActivity, activityAction, CONNECTOR_VERSION, type ActivitySnapshot } from "./government-collector";
import { createGovernmentSync } from "./government-sync";
import { ministries, DOMAIN_NAMES } from "./government-catalog";
import { GOVERNMENT_REPORTS } from "./government-reports";

const row = (id = 1) => ({ _id: id, "Decision Number ‏": "14.0", "Task Number ‏": `${id}-14-37`,
  "Name Of Government Decision": "החלטת בדיקה", Task: "משימת בדיקה",
  "Responsible Unit": "משרד הבריאות", Deadline: "2023-12-31 02:00:00",
  "Execution Status": "דיווח המקור", "Date Published": "2024-06-24 00:00:00" });
const metadata = { id: RESOURCE_ID, package_id: PACKAGE_ID, datastore_active: true,
  last_modified: "2024-08-07T08:56:36.137302", metadata_modified: "2024-08-07T08:56:36.187221" };
function mockFetch(change?: (action: string, result: any, url: URL) => any): typeof fetch {
  return (async (input) => {
    const url = new URL(String(input)), action = url.pathname.split("/").at(-1)!;
    const offset = Number(url.searchParams.get("offset"));
    const result = action === "resource_show" ? { ...metadata } : {
      resource_id: RESOURCE_ID, total: 501, total_was_estimated: false,
      records: offset === 0 ? Array.from({ length: 500 }, (_, i) => row(i + 1)) : [row(501)],
      fields: Object.keys(row()).map((id) => ({ id })),
    };
    return new Response(JSON.stringify({ success: true, result: change ? change(action, result, url) : result }),
      { headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
}
test("catalog covers every listed ministry and domain, allows multiple domains; ambiguous labels stay unmapped", () => {
  assert.equal(ministries.length, 31);
  for (const id of Object.keys(DOMAIN_NAMES)) assert.ok(ministries.some((m) => m.domain_ids.includes(id)));
  assert.equal(ministries.find((m) => m.id === "jerusalem-and-jewish-tradition")?.domain_ids.length, 2);
  const known = normalizeActivity([row()])[0];
  assert.deepEqual(known.domain_ids, ["health"]);
  assert.equal(known.published_at, "2024-06-24");
  assert.equal(known.source_updated_at, null);
  for (const unit of ["משרד הבריאות?", "משרד החקלאות ופיתוח הכפר", "אגף התקציבים במשרד האוצר"]) {
    assert.deepEqual(normalizeActivity([{ ...row(), "Responsible Unit": unit }])[0].ministry_ids, []);
  }
  assert.equal(normalizeActivity([{ ...row(), "Decision Number ‏": "ב\\6", "Task Number ‏": "2-ב\\6-37" }])[0].decision_id, "ב\\6");
  assert.throws(() => normalizeActivity([row(), row()]));
  assert.throws(() => normalizeActivity([{ ...row(), Deadline: "2023-02-30" }]));
  assert.throws(() => normalizeActivity([{ ...row(), Task: null }]));
});
test("collector verifies pagination and official resource contract", async () => {
  const result = await collectGovernmentActivity(mockFetch());
  assert.equal(result.observations.length, 501);
  assert.equal(result.completeness, "complete_resource");
  for (const mutate of [
    (a: string, r: any) => a === "resource_show" ? { ...r, package_id: "wrong" } : r,
    (a: string, r: any) => a === "datastore_search" ? { ...r, fields: [] } : r,
    (a: string, r: any, u: URL) => a === "datastore_search" && u.searchParams.get("offset") !== "0" ? { ...r, total: 502 } : r,
    (a: string, r: any, u: URL) => a === "datastore_search" && u.searchParams.get("offset") !== "0" ? { ...r, records: [] } : r,
    (a: string, r: any, u: URL) => a === "datastore_search" && u.searchParams.get("offset") !== "0" ? { ...r, records: [row()] } : r,
  ]) await assert.rejects(() => collectGovernmentActivity(mockFetch(mutate)));
  let metaCalls = 0;
  await assert.rejects(() => collectGovernmentActivity(mockFetch((a, r) => {
    if (a === "resource_show" && ++metaCalls === 2) return { ...r, last_modified: "2025-01-01" };
    return r;
  })));
});
test("HTML blocks, oversized payloads and API errors are rejected", async () => {
  for (const response of [
    new Response("<html>Access denied</html>", { headers: { "content-type": "text/html" } }),
    new Response("x".repeat(4_000_001), { headers: { "content-type": "application/json" } }),
    new Response(JSON.stringify({ success: false }), { headers: { "content-type": "application/json" } }),
    new Response("{}", { status: 503, headers: { "content-type": "application/json" } }),
  ]) {
    await assert.rejects(() => activityAction("resource_show", { id: RESOURCE_ID }, AbortSignal.timeout(1000),
      (async () => response) as typeof fetch));
  }
});
test("unverified annual and combined reports never become observations", async () => {
  for (const report of GOVERNMENT_REPORTS.slice(1)) {
    let requests = 0;
    const request = (async () => { requests++; throw new Error("Unexpected network access"); }) as typeof fetch;
    await assert.rejects(() => collectGovernmentActivity(request, report), /connections are disabled/);
    assert.equal(requests, 0);
  }
});
test("durable schedule, failure retention, backoff, recovery, interrupted restart and overlap", async () => {
  const schema = `activity_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
  const lock = -randomInt(1, 2 ** 30);
  let calls = 0, failed = false, regress = false;
  const collect = async (): Promise<ActivitySnapshot> => {
    calls++;
    if (failed) throw new Error("fixture outage");
    return { observations: normalizeActivity([row()]), fetched_at: new Date().toISOString(),
      modified_at: regress ? "2020-01-01" : metadata.last_modified,
      sha256: "a".repeat(64), connector_version: CONNECTOR_VERSION, completeness: "complete_resource" };
  };
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await db.query("CREATE TABLE government_sources (key text PRIMARY KEY, snapshot jsonb, last_attempt timestamptz, next_attempt timestamptz, error text, failures integer NOT NULL DEFAULT 0, running boolean NOT NULL DEFAULT false)");
    const worker = createGovernmentSync(db, collect, lock, [GOVERNMENT_REPORTS[0]]);
    await Promise.all([worker.tick(), worker.tick(), createGovernmentSync(db, collect, lock, [GOVERNMENT_REPORTS[0]]).tick()]);
    assert.equal(calls, 1);
    const prior = (await db.query("SELECT * FROM government_sources")).rows[0];
    await createGovernmentSync(db, collect, lock, [GOVERNMENT_REPORTS[0]]).tick();
    assert.equal(calls, 1);
    failed = true;
    for (let attempt = 1; attempt <= 4; attempt++) {
      await db.query("UPDATE government_sources SET next_attempt=now()-interval '1 minute'");
      await worker.tick();
      const state = (await db.query("SELECT * FROM government_sources")).rows[0];
      assert.deepEqual(state.snapshot, prior.snapshot);
      assert.equal(state.failures, attempt);
      assert.equal(state.running, false);
      assert.ok(state.error);
      const hours = (state.next_attempt.getTime() - Date.now()) / 3_600_000;
      assert.ok(hours > (attempt === 4 ? 23.9 : 2 ** (attempt - 1) - 0.1));
    }
    await db.query("UPDATE government_sources SET running=true");
    const before = calls;
    await createGovernmentSync(db, collect, lock, [GOVERNMENT_REPORTS[0]]).tick();
    assert.equal(calls, before, "interruption must respect persisted retry deadline");
    assert.equal((await db.query("SELECT running FROM government_sources")).rows[0].running, false);
    failed = false; regress = true;
    await db.query("UPDATE government_sources SET next_attempt=now()-interval '1 minute'");
    await worker.tick();
    assert.deepEqual((await db.query("SELECT snapshot FROM government_sources")).rows[0].snapshot, prior.snapshot);
    regress = false;
    await db.query("UPDATE government_sources SET next_attempt=now()-interval '1 minute'");
    await worker.tick();
    const recovered = (await db.query("SELECT * FROM government_sources")).rows[0];
    assert.equal(recovered.error, null);
    assert.equal(recovered.failures, 0);
    assert.ok(recovered.next_attempt.getTime() - Date.now() > 6.9 * 86_400_000);
    // Only the existing 2023 connection is authorized. Other reports remain
    // static discovery metadata and must never enter the collection schedule.
    const attempted: string[] = [];
    await createGovernmentSync(db, async (_request, report) => {
      attempted.push(report!.key);
      throw new Error("Unverified source");
    }, lock).tick();
    assert.deepEqual(attempted, []);
    const states = (await db.query("SELECT * FROM government_sources ORDER BY key")).rows;
    assert.equal(states.length, 1);
    assert.deepEqual(states.find((s) => s.key === "pmo_tasks_2023").snapshot, recovered.snapshot);
  } finally {
    await db.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
