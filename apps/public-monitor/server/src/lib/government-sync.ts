import { pool } from "@workspace/db";
import { GetGovernmentDomainsResponse, type GovernmentActivitySource } from "@workspace/api-zod";
import { logger } from "./logger";
import { bodySync } from "./body-sync";
import { CATALOG_URL, CATALOG_DATE, DOMAIN_NAMES, ministries } from "./government-catalog";
import { CONNECTOR_VERSION, collectGovernmentActivity, type ActivitySnapshot } from "./government-collector";
import { GOVERNMENT_REPORTS, reportUrl, type GovernmentReport } from "./government-reports";

const DAY = 86_400_000;
const iso = (v: Date | null | undefined) => v?.toISOString() ?? null;
export function validateActivitySnapshot(snapshot: ActivitySnapshot) {
  GetGovernmentDomainsResponse.shape.observations.parse(snapshot.observations);
  if (!snapshot.observations.length || snapshot.observations.length > 20_000 ||
      !Number.isFinite(Date.parse(snapshot.fetched_at)) || !Number.isFinite(Date.parse(snapshot.modified_at)) ||
      !/^[a-f0-9]{64}$/.test(snapshot.sha256) || snapshot.connector_version !== CONNECTOR_VERSION ||
      snapshot.completeness !== "complete_resource" ||
      new Set(snapshot.observations.map((r) => r.id)).size !== snapshot.observations.length) throw new Error("Invalid stored activity");
  return snapshot;
}
export function createGovernmentSync(database = pool, collect = collectGovernmentActivity, lockKey = 7364923, reports: GovernmentReport[] = GOVERNMENT_REPORTS) {
  let enabled = false, busy = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  async function tick() {
    if (busy) return;
    busy = true;
    let client, locked = false;
    try {
      client = await database.connect();
      locked = (await client.query("SELECT pg_try_advisory_lock($1) AS locked", [lockKey])).rows[0].locked;
      if (!locked) return;
      for (const report of reports) {
      if (!report.verified) continue;
      const ACTIVITY_KEY = report.key;
      await client.query("INSERT INTO government_sources (key) VALUES ($1) ON CONFLICT DO NOTHING", [ACTIVITY_KEY]);
      const state = (await client.query("SELECT * FROM government_sources WHERE key=$1", [ACTIVITY_KEY])).rows[0];
      if (state.running) await client.query("UPDATE government_sources SET running=false, error=$2 WHERE key=$1",
        [ACTIVITY_KEY, "האיסוף נקטע בעת עצירת השרת; העותק התקין נשמר."]);
      if (state.next_attempt && state.next_attempt.getTime() > Date.now()) continue;
      await client.query("UPDATE government_sources SET running=true, last_attempt=$2, next_attempt=$3 WHERE key=$1",
        [ACTIVITY_KEY, new Date(), new Date(Date.now() + 3_600_000)]);
      try {
        const snapshot = validateActivitySnapshot(await collect(fetch, report));
        if (!report.verified || snapshot.observations.some((o) => o.source_key !== report.key)) throw new Error("Report snapshot attribution rejected");
        const prior = state.snapshot as ActivitySnapshot | null;
        if (prior && (snapshot.observations.length < prior.observations.length * 0.75 ||
            Date.parse(snapshot.modified_at) < Date.parse(prior.modified_at))) throw new Error("Activity regressed");
        await client.query("UPDATE government_sources SET snapshot=$2::jsonb, running=false, error=NULL, failures=0, next_attempt=$3 WHERE key=$1",
          [ACTIVITY_KEY, JSON.stringify(snapshot), new Date(Date.now() + 7 * DAY)]);
        logger.info({ source: ACTIVITY_KEY, count: snapshot.observations.length }, "Historical government activity collected");
      } catch (err) {
        logger.error({ err, source: ACTIVITY_KEY }, "Activity collection failed; retaining last good copy");
        // Bounded retry cadence: 1h, 2h, 4h, then daily, no tight retry loop.
        const failures = Math.min(Number(state.failures) + 1, 4);
        const retry = failures >= 4 ? DAY : 3_600_000 * 2 ** (failures - 1);
        await client.query("UPDATE government_sources SET running=false, failures=$2, error=$3, next_attempt=$4 WHERE key=$1",
          [ACTIVITY_KEY, failures, report.verified ? "משיכת המקור או אימותו נכשלו. העותק התקין הקודם נשמר; ראו מועד ניסיון הבא." : `${report.note} נדרש אימות לפני ייבוא רשומות.`, new Date(Date.now() + retry)]);
      }
      }
    } catch (err) {
      logger.error({ err }, "Government activity scheduler unavailable");
    } finally {
      if (locked) await client?.query("SELECT pg_advisory_unlock($1)", [lockKey]).catch((err) => logger.error({ err }, "Activity lock release failed"));
      client?.release(); busy = false;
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
  async function load() {
    const { rows } = await database.query("SELECT * FROM government_sources WHERE key = ANY($1::text[])", [reports.map((r) => r.key)]);
    const observations: ActivitySnapshot["observations"] = [];
    const sources: GovernmentActivitySource[] = reports.map((report) => {
    // Old probe state can remain stored, but must not advertise an active retry.
    const state = report.verified ? rows.find((r) => r.key === report.key) : undefined;
    const snapshot = report.verified && state?.snapshot ? validateActivitySnapshot(state.snapshot) : null;
    if (snapshot?.observations.some((o) => o.source_key !== report.key)) throw new Error("Stored report attribution rejected");
    observations.push(...(snapshot?.observations ?? []));
    return {
      key: report.key, title: report.title, report_years: report.years,
      url: reportUrl(report), note: `${report.note} ${report.verified ? "איסוף מתוזמן; הצלחה אינה מעידה על מידע עדכני." : "מידע מבדיקה חד־פעמית בלבד; אין חיבור, איסוף או בדיקה אוטומטית למקור זה."}`,
      coverage: snapshot ? "historical" : state?.error ? "blocked" : "not_connected",
      last_attempt: iso(state?.last_attempt), last_success: snapshot?.fetched_at ?? null,
      next_attempt: iso(state?.next_attempt), error: state?.error ?? null, running: !!state?.running,
      modified_at: snapshot?.modified_at ?? null, period_start: snapshot?.observations[0].period_start ?? null,
      period_end: snapshot?.observations[0].period_end ?? null, count: snapshot?.observations.length ?? null,
      sha256: snapshot?.sha256 ?? null, connector_version: report.version,
      completeness: snapshot?.completeness ?? "unavailable", interval_hours: report.verified ? 168 : 0,
    };
    });
    const bodies = await bodySync.load();
    return GetGovernmentDomainsResponse.parse({
      catalog_url: CATALOG_URL, catalog_observed_on: CATALOG_DATE,
      catalog_note: "קטלוג נושאי עריכתי מול 31 ערכי משרדים במדריך gov.il שנבדק ב־23.11.2026; אינו סיווג ממשלתי רשמי או אישור שהמשרדים פעילים כיום (המדריך כולל גם את משרד המודיעין). תוקף משפטי ושינויי מבנה לא אומתו. נתיב הוא גוף נפרד, לא משרד נוסף. השיוך בדוח מבוסס רק על תוויות אחריות זהות שנבדקו; שמות היסטוריים ויחידות שלא אומתו נשארים ללא שיוך. אין איחוד עם מזהי כנסת פתוחה או גופים על סמך שמות. אין מקור פעילות עדכני מחובר לאף תחום; היעדר מידע אינו אפס. קישורי המדריך אינם מחברי נתונים. האיסוף נעצר כשהשרת כבוי.",
      domains: Object.entries(DOMAIN_NAMES).map(([id, name]) => {
        const hasData = observations.some((r) => r.domain_ids.includes(id));
        return { id, name, ministry_ids: ministries.filter((m) => m.domain_ids.includes(id)).map((m) => m.id),
          source_keys: [...new Set(observations.filter((r) => r.domain_ids.includes(id)).map((r) => r.source_key))],
          coverage: hasData ? "historical" : "directory_only",
          note: hasData ? "מחובר דיווח פעילות היסטורי בלבד; לא חובר מקור לפעילות עדכנית." : "מדריך משרדים בלבד. טרם חוברו ואומתו נתוני פעילות לתחום; זו אינה עדות שאין פעילות." };
      }),
      ministries, observations, sources, scheduler_enabled: enabled,
      unmapped_body_ids: bodies.bodies.map((b) => b.id),
    });
  }
  return { tick, start, stop, load };
}
export const governmentSync = createGovernmentSync();
