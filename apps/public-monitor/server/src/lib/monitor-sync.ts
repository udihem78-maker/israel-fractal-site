import { pool } from "@workspace/db";
import { logger } from "./logger";
import { loadPinnedSnapshot, sealSnapshot, validateSnapshot } from "./public-snapshot";
import { VOTE_SOURCES, withSources } from "./monitor-download";
import { buildDirectory, addObservations } from "./monitor-directory";
import { contentFreshness } from "./monitor-freshness";
import { collectVotes } from "./monitor-votes";

const DAY = 86400_000;
const RETRY = 3600_000;
const LOCK = 7364921;
const iso = (value: Date | null) => value?.toISOString() ?? null;

// Each worker owns its in-process state. Dependencies let regression tests exercise
// the same SQL against an isolated PostgreSQL schema without upstream requests.
export function createMonitorSync(
  dependencies: {
    pool?: typeof pool;
    withSources?: typeof withSources;
    buildDirectory?: typeof buildDirectory;
    addObservations?: typeof addObservations;
    collectVotes?: typeof collectVotes;
    loadPinnedSnapshot?: typeof loadPinnedSnapshot;
    lockKey?: number;
  } = {},
) {
  const {
    pool: database = pool,
    withSources: collectSources = withSources,
    buildDirectory: collectDirectory = buildDirectory,
    addObservations: collectObservations = addObservations,
    collectVotes: collectVoting = collectVotes,
    loadPinnedSnapshot: pinnedSnapshot = loadPinnedSnapshot,
    lockKey = LOCK,
  } = dependencies;
  let enabled = false;
  let busy = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  async function getSyncStatus() {
    const {
      rows: [state],
    } = await database.query(
      "SELECT last_attempt, last_success, next_attempt, last_error, running, snapshot FROM monitor_sync WHERE id = 1",
    );
    const snapshot = state?.snapshot
      ? validateSnapshot(state.snapshot)
      : await pinnedSnapshot();
    return {
      enabled,
      running: !!state?.running,
      interval_hours: 24,
      retry_hours: 1,
      last_attempt: iso(state?.last_attempt),
      last_success: iso(state?.last_success),
      next_attempt: iso(state?.next_attempt),
      last_error: state?.last_error ?? null,
      freshness: contentFreshness(snapshot),
    };
  }

  async function loadPublicSnapshot() {
    const {
      rows: [state],
    } = await database.query("SELECT snapshot FROM monitor_sync WHERE id = 1");
    const snapshot = state?.snapshot
      ? validateSnapshot(state.snapshot)
      : await pinnedSnapshot();
    return { ...snapshot, sync_active: enabled };
  }

  // Due-time check inside a session advisory lock prevents duplicate workers across processes.
  // The PostgreSQL session releases the lock on crash. No public mutation endpoint.
  async function tick() {
    if (busy) return;
    busy = true;
    let client;
    let locked = false;
    try {
      client = await database.connect();
      locked = (
        await client.query("SELECT pg_try_advisory_lock($1) AS locked", [
          lockKey,
        ])
      ).rows[0].locked;
      if (!locked) return;
      await client.query(
        "INSERT INTO monitor_sync (id) VALUES (1) ON CONFLICT DO NOTHING",
      );
      const state = (
        await client.query("SELECT * FROM monitor_sync WHERE id = 1")
      ).rows[0];
      // A stale running flag means the previous process stopped before completion.
      if (state.running) {
        await client.query(
          "UPDATE monitor_sync SET running = false, last_error = $1 WHERE id = 1",
          ["האיסוף הקודם נקטע בעת עצירת השרת. העותק התקין האחרון נשמר."],
        );
      }
      // Upgrade legacy snapshots early, but respect failed/interrupted retry deadlines.
      const needsVoting = !state.snapshot?.voting && !state.last_error && !state.running;
      if (state.next_attempt && state.next_attempt.getTime() > Date.now() && !needsVoting)
        return;
      const attempt = new Date();
      await client.query(
        "UPDATE monitor_sync SET running = true, last_attempt = $1, next_attempt = $2 WHERE id = 1",
        [attempt, new Date(attempt.getTime() + RETRY)],
      );
      try {
        const prior = state.snapshot
          ? validateSnapshot(state.snapshot)
          : await pinnedSnapshot();
        // What the source did not have; recorded with the successful collection.
        const missing: string[] = [];
        const collected = await collectSources(async (files, sources, votesAvailable) => {
          if (!votesAvailable) missing.push("קובצי ההצבעות ההיסטוריים לא היו זמינים במקור, ולכן רישומי ההצבעות לא עודכנו.");
          const now = new Date().toISOString();
          const directory = await collectDirectory(files, now.slice(0, 10));
          const activity = await collectObservations(
            files.attendance,
            directory,
            now.slice(0, 10),
          );
          if (activity.awaiting_first_events) missing.push(`במקור עדיין אין תצפיות ועדה לכנסת ה־${directory.knesset}.`);
          // Without the archive keep the votes already stored, with their own
          // collection date and sources. A person with none stays without a list.
          const voting = votesAvailable
            ? await collectVoting(files, directory.people.map((p) => p.id), now)
            : {
                votes: new Map(prior.people.flatMap((p) => p.votes ? [[p.id, p.votes] as const] : [])),
                coverage: prior.voting,
              };
          const priorVoteSources = votesAvailable ? {} : Object.fromEntries(
            VOTE_SOURCES.flatMap((key) => prior.sources[key] ? [[key, prior.sources[key]]] : []),
          );
          if (
            Date.parse(activity.end) < Date.parse(prior.activity.end) ||
            directory.knesset < prior.knesset ||
            directory.government < prior.government
          ) {
            throw new Error(
              "Upstream regressed behind the last valid collection",
            );
          }
          const entry = {
            date: now.slice(0, 10),
            fetched_at: now,
            source_activity_end: activity.end,
            mk_count: directory.people.filter((p) => p.is_mk).length,
            ministry_count: directory.ministries.length,
          };
          const history = [
            ...prior.history.filter((h) => h.date !== entry.date),
            entry,
          ]
            .sort((a, b) => a.date.localeCompare(b.date))
            .slice(-90);
          const raw = {
            ...directory,
            activity,
            sources: { ...sources, ...priorVoteSources },
            fetched_at: now,
            coverage: prior.coverage,
            people: directory.people.map((p) => ({ ...p, votes: voting.votes.get(p.id) ?? (votesAvailable ? [] : undefined) })),
            voting: voting.coverage,
            roster_status: "secondary_source_not_independently_verified",
          };
          const result = sealSnapshot({
            ...raw,
            history,
            repository: prior.repository,
            revision: prior.revision,
            snapshot_sha256: "",
            history_sha256: "",
            imported_at: new Date().toISOString(),
            sync_active: true,
            dataset_origin: "direct_collection",
          });
          validateSnapshot(result);
          return result;
        });
        const success = new Date();
        // Data, history and success metadata switch together; failures never overwrite the old snapshot.
        await client.query(
          "UPDATE monitor_sync SET snapshot = $1::jsonb, last_success = $2, next_attempt = $3, last_error = $4, running = false WHERE id = 1",
          [
            JSON.stringify(collected),
            success,
            new Date(success.getTime() + DAY),
            // Also stops the early recollection of snapshots without votes.
            missing.length ? ["רשימת האנשים והמשרדים עודכנה.", ...missing].join(" ") : null,
          ],
        );
        logger.info(
          {
            people: collected.people.length,
            ministries: collected.ministries.length,
            activityEnd: collected.activity.end,
          },
          "Public source collection validated and committed",
        );
      } catch (err) {
        logger.error(
          { err },
          "Public source collection failed; preserving last valid snapshot",
        );
        await client.query(
          "UPDATE monitor_sync SET running = false, last_error = $1, next_attempt = $2 WHERE id = 1",
          [
            "משיכת המקורות או אימותם נכשלו. העותק התקין האחרון נשמר; ניסיון נוסף בעוד כשעה.",
            new Date(Date.now() + RETRY),
          ],
        );
      }
    } catch (err) {
      logger.error({ err }, "Public monitor scheduler unavailable");
    } finally {
      if (locked)
        await client
          ?.query("SELECT pg_advisory_unlock($1)", [lockKey])
          .catch((err) =>
            logger.error({ err }, "Collector lock release failed"),
          );
      client?.release();
      busy = false;
    }
  }

  function startMonitorSync() {
    if (enabled) return;
    if (process.env.MONITOR_SYNC_ENABLED !== "true") {
      logger.info("Collector disabled; set MONITOR_SYNC_ENABLED=true only for the authoritative worker");
      return;
    }
    enabled = true;
    void tick();
    timer = setInterval(() => void tick(), 60_000);
    timer.unref();
  }

  function stopMonitorSync() {
    if (timer) clearInterval(timer);
    timer = undefined;
    enabled = false;
  }

  return { getSyncStatus, loadPublicSnapshot, startMonitorSync, stopMonitorSync, tick };
}

export const {
  getSyncStatus,
  loadPublicSnapshot,
  startMonitorSync,
  stopMonitorSync,
  tick: runCollectionIfDue,
} = createMonitorSync();
