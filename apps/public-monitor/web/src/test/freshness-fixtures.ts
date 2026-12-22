import type { MonitorSyncStatus, PublicSnapshot } from "@workspace/api-client-react";

// Deliberately historical activity paired with a newly downloaded file.
export function syncStatus(): MonitorSyncStatus {
  return {
    enabled: true, running: false, interval_hours: 24, retry_hours: 1,
    last_attempt: "2026-10-31T10:00:00Z",
    last_success: "2026-10-31T10:00:00Z",
    next_attempt: "2026-11-01T10:00:00Z", last_error: null,
    freshness: {
      evaluated_at: "2026-10-31T10:05:00Z",
      snapshot_fetched_at: "2026-10-31T10:00:00Z",
      sources: [
        {
          key: "attendance",
          activity: { date: "2026-09-01", age_days: 60, threshold_days: 30, status: "stale" },
          http_modified: { date: "2026-10-31T08:00:00Z", age_days: 0, threshold_days: 7, status: "within_threshold" },
        },
        ...["people", "roles", "positions", "ministries"].map((key) => ({
          key,
          activity: { date: null, age_days: null, threshold_days: 30, status: "unknown" as const },
          http_modified: { date: null, age_days: null, threshold_days: 7, status: "unknown" as const },
        })),
      ],
    },
  };
}

export const snapshot: PublicSnapshot = {
  fetched_at: "2026-10-31T10:00:00Z", imported_at: "2026-10-31T10:00:01Z",
  knesset: 25, government: 37, roster_status: "source_reported",
  activity: { status: "historical", start: "2026-09-01", end: "2026-09-01", latest_event_at: "2026-09-01" },
  people: [], ministries: [], sources: {}, coverage: {}, history: [],
  repository: "https://example.org/test-fixture", revision: "fixture",
  snapshot_sha256: "fixture", history_sha256: "fixture",
  sync_active: true, dataset_origin: "direct_collection",
};
