import type { GovernmentDomains, GovernmentObservation } from "@workspace/api-client-react";

// Synthetic test records only. No actual public data or collection is required.
const observation = (id: string, overrides: Partial<GovernmentObservation> = {}): GovernmentObservation => ({
  id, source_key: "fixture", source_row_id: 1, task_id: `task-${id}`, decision_id: `decision-${id}`,
  title: `בדיקת הורדה ${id}`, description: 'תיאור בעברית, עם "מירכאות"\nושורה נוספת',
  responsible_unit: "יחידת בדיקה", ministry_ids: ["m1"], domain_ids: ["health"],
  deadline: null, published_at: "2024-06-01", source_updated_at: null,
  period_start: "2023-01-01", period_end: "2023-12-31", reported_status: null,
  evidence_url: "https://example.org/evidence", ...overrides,
});

export const matching = Array.from({ length: 25 }, (_, i) => observation(`match-${i}`));
export const domainsFixture: GovernmentDomains = {
  catalog_url: "https://example.org/catalog", catalog_observed_on: "2025-01-01", catalog_note: "קטלוג בדיקה",
  domains: [
    { id: "health", name: "בריאות", ministry_ids: ["m1"], source_keys: ["fixture"], coverage: "historical", note: "" },
    { id: "edu", name: "חינוך", ministry_ids: ["m2"], source_keys: ["fixture"], coverage: "historical", note: "" },
  ],
  ministries: [
    { id: "m1", name: "משרד הבריאות", evidence_url: "https://example.org/m1", observed_on: "2025-01-01", valid_from: null, valid_to: null, kind: "ministry", domain_ids: ["health"] },
    { id: "m2", name: "משרד החינוך", evidence_url: "https://example.org/m2", observed_on: "2025-01-01", valid_from: null, valid_to: null, kind: "ministry", domain_ids: ["edu"] },
  ],
  observations: [
    ...matching,
    observation("excluded-year", { period_start: "2022-01-01", period_end: "2022-12-31" }),
    observation("excluded-domain", { domain_ids: ["edu"] }),
    observation("excluded-ministry", { ministry_ids: ["m2"] }),
    observation("excluded-search", { title: "כותרת אחרת" }),
    observation("excluded-unmapped", { domain_ids: [], ministry_ids: [] }),
  ],
  sources: [{
    key: "fixture", title: "דוח בדיקה היסטורי", url: "https://example.org/report", note: "",
    coverage: "historical", last_attempt: null, last_success: null, next_attempt: null,
    error: null, running: false, modified_at: null, period_start: "2023-01-01", period_end: "2023-12-31",
    count: 30, sha256: null, connector_version: "fixture", completeness: "complete_resource", interval_hours: 24,
    report_years: [2023, 2022],
  }],
  scheduler_enabled: false, unmapped_body_ids: [],
};
