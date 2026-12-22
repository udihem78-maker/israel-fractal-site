import { pool } from "@workspace/db";
import { GetPublicBodiesResponse } from "@workspace/api-zod";
import { logger } from "./logger";
import { loadPublicSnapshot, getSyncStatus } from "./monitor-sync";
import { BODY_FEEDS, collectBodyFeed, type CollectedBodies, type Directory, type Source } from "./body-collector";

const DAY = 86_400_000, RETRY = 3_600_000;
const iso = (v: Date | null | undefined) => v?.toISOString() ?? null;

export function createBodySync(database = pool, collect = collectBodyFeed, lockKey = 7364924) {
  let busy = false, enabled = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  async function tick() {
    if (busy) return;
    busy = true;
    let client;
    let locked = false;
    try {
      client = await database.connect();
      locked = (await client.query("SELECT pg_try_advisory_lock($1) AS locked", [lockKey])).rows[0].locked;
      if (!locked) return;
      for (const feed of BODY_FEEDS) {
        await client.query("INSERT INTO body_sources (key) VALUES ($1) ON CONFLICT DO NOTHING", [feed.key]);
        const state = (await client.query("SELECT * FROM body_sources WHERE key = $1", [feed.key])).rows[0];
        if (state.running) await client.query("UPDATE body_sources SET running = false, error = $2 WHERE key = $1",
          [feed.key, "האיסוף הקודם נקטע. העותק הקודם נשמר; הניסיון הבא יתבצע במועד המתוכנן."]);
        if (state.next_attempt && state.next_attempt.getTime() > Date.now()) continue;
        await client.query("UPDATE body_sources SET running = true, last_attempt = $2, next_attempt = $3 WHERE key = $1",
          [feed.key, new Date(), new Date(Date.now() + RETRY)]);
        try {
          const snapshot = await collect(feed);
          const prior = state.snapshot as CollectedBodies | null;
          if (prior?.modified_at && snapshot.modified_at && Date.parse(snapshot.modified_at) < Date.parse(prior.modified_at)) throw new Error("Resource modification date regressed");
          // Refuse large unexplained feed collapses rather than replace valid coverage silently.
          if (prior && snapshot.bodies.length < prior.bodies.length * 0.75) throw new Error("Source coverage unexpectedly collapsed");
          const source: Source = { ...feedStatus(feed.key), ...snapshot, count: snapshot.bodies.length };
          GetPublicBodiesResponse.parse({ bodies: snapshot.bodies, sources: [source], interval_hours: 24, scheduler_enabled: enabled });
          await client.query("UPDATE body_sources SET snapshot = $2::jsonb, next_attempt = $3, error = NULL, running = false WHERE key = $1",
            [feed.key, JSON.stringify(snapshot), new Date(Date.now() + DAY)]);
          logger.info({ source: feed.key, count: snapshot.bodies.length }, "Public bodies collected and validated");
        } catch (err) {
          logger.error({ err, source: feed.key }, "Body collection failed; retaining last good source");
          await client.query("UPDATE body_sources SET running = false, error = $2, next_attempt = $3 WHERE key = $1",
            [feed.key, "משיכת המקור או אימותו נכשלו. אם קיים עותק תקין קודם הוא נשמר; ניסיון נוסף בעוד כשעה.", new Date(Date.now() + RETRY)]);
        }
      }
    } catch (err) {
      logger.error({ err }, "Body source scheduler unavailable");
    } finally {
      if (locked) await client?.query("SELECT pg_advisory_unlock($1)", [lockKey]).catch((err) => logger.error({ err }, "Body lock release failed"));
      client?.release();
      busy = false;
    }
  }
  function start() {
    if (enabled) return;
    enabled = true;
    void tick();
    timer = setInterval(() => void tick(), 60_000);
    timer.unref();
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = undefined;
    enabled = false;
  }
  async function load(): Promise<Directory> {
    const { rows } = await database.query("SELECT * FROM body_sources");
    const bodies: Directory["bodies"] = [];
    const sources: Source[] = BODY_FEEDS.map((feed) => {
      const state = rows.find((s) => s.key === feed.key);
      const snapshot = state?.snapshot as CollectedBodies | undefined;
      if (snapshot) bodies.push(...snapshot.bodies);
      return { ...feedStatus(feed.key), fetched_at: snapshot?.fetched_at ?? null, modified_at: snapshot?.modified_at ?? null,
        sha256: snapshot?.sha256 ?? null, source_rows: snapshot?.source_rows ?? null, count: snapshot?.bodies.length ?? 0,
        error: state?.error ?? null, running: !!state?.running, last_attempt: iso(state?.last_attempt), next_attempt: iso(state?.next_attempt) };
    });
    // Existing ministries retain their separate secondary provenance and collector.
    const ministrySource: Source = {
      key: "ministries", title: "כנסת פתוחה — משרדי ממשלה", url: "https://oknesset.org/index.html",
      note: "מקור משני לפי הכנסת והממשלה המדווחות במקור, לא אימות עצמאי של המשרדים הנוכחיים. מנגנון האיסוף המקורי נפרד; מצבו המפורט בעמוד המקורות.",
      fetched_at: null, modified_at: null, last_attempt: null, next_attempt: null, error: null,
      running: false, count: 0, source_rows: null, sha256: null,
    };
    try {
      const [snapshot, status] = await Promise.all([loadPublicSnapshot(), getSyncStatus()]);
      bodies.push(...snapshot.ministries.map((m) => ({
        id: `ministry:${m.id}`, name: m.name, kind: "ministry" as const, source_key: "ministries",
        authority: `ממשלה ${m.government} לפי המקור`, website: null, description: null, status: null, data_year: null,
      })));
      Object.assign(ministrySource, {
        url: snapshot.sources.ministries?.url ?? ministrySource.url, fetched_at: snapshot.fetched_at,
        modified_at: snapshot.sources.ministries?.last_modified ?? null,
        sha256: snapshot.sources.ministries?.sha256 ?? null, count: snapshot.ministries.length,
        last_attempt: status.last_attempt, next_attempt: status.next_attempt,
        error: status.last_error, running: status.running,
      });
    } catch (err) {
      logger.warn({ err }, "Ministry snapshot unavailable in bodies directory");
      ministrySource.error = "עותק משרדי הממשלה אינו זמין כרגע. שאר מקורות הגופים מוצגים בנפרד.";
    }
    sources.push(ministrySource);
    return GetPublicBodiesResponse.parse({ bodies, sources, interval_hours: 24, scheduler_enabled: enabled });
  }
  return { tick, start, stop, load };
}

function feedStatus(key: string): Source {
  const feed = BODY_FEEDS.find((f) => f.key === key)!;
  return { key, title: feed.title, note: `${feed.note} הגיבוב חושב מרשומות ה־API שנקראו, לא מקובץ CSV מקורי.${key === "local_authorities" ? " מספר הרשומות שנקראו הוא מספר צירופי קוד רשות, שם ושנת דוח ייחודיים — לא מספר התאים הכספיים במאגר." : ""}`,
    url: `https://data.gov.il/api/3/action/resource_show?id=${feed.resource}`,
    fetched_at: null, modified_at: null, last_attempt: null, next_attempt: null, error: null,
    running: false, count: 0, source_rows: null, sha256: null };
}
export const bodySync = createBodySync();
