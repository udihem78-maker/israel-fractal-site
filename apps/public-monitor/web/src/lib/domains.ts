import type { GovernmentDomains, GovernmentDomainCoverage, GovernmentObservation, PublicBody, BodyDirectory, GovernmentActivitySource } from "@workspace/api-client-react";
import { heCollator } from "./snapshot";

export const COVERAGE: Record<GovernmentDomainCoverage, { label: string; desc: string; cls: string }> = {
  activity_connected: { label: "מחובר לפעילות", desc: "קיים מקור פעילות מתוארך שנאסף בהצלחה.", cls: "border-emerald-300 bg-emerald-50 text-emerald-900" },
  directory_only: { label: "מדריך בלבד", desc: "רק רישום בקטלוג הממשלתי; אין נתוני פעילות.", cls: "border-sky-300 bg-sky-50 text-sky-900" },
  historical: { label: "היסטורי", desc: "יש נתונים מתוארכים ממסמך עבר בלבד; אינם מצב נוכחי.", cls: "border-amber-300 bg-amber-50 text-amber-950" },
  blocked: { label: "חסום", desc: "המקור קיים אך האיסוף נכשל או נחסם.", cls: "border-red-300 bg-red-50 text-red-900" },
  not_connected: { label: "לא מחובר", desc: "לא חובר מקור כלשהו לתחום זה.", cls: "border-slate-300 bg-slate-100 text-slate-800" },
};

export function coverageInfo(c: string | null | undefined) {
  return (c && c in COVERAGE ? COVERAGE[c as GovernmentDomainCoverage] : null) ?? { label: "כיסוי לא ידוע", desc: "ערך כיסוי שאינו מוכר.", cls: "border-slate-300 bg-slate-100 text-slate-800" };
}

export function coverageCounts(d: GovernmentDomains | undefined) {
  const out = Object.fromEntries(Object.keys(COVERAGE).map((k) => [k, 0])) as Record<GovernmentDomainCoverage, number>;
  for (const x of d?.domains ?? []) if (x.coverage in out) out[x.coverage]++;
  return out;
}

export const ALL = "all";
export const UNMAPPED = "__unmapped";

export const REPORT_HISTORY_NOTICE = "מידע היסטורי המבוסס על דיווחי משרדים; אינו אימות עצמאי, אינו דירוג ביצוע ואינו מתאר את המצב היום.";

export interface ReportExportFilters {
  year: string;
  domain: string;
  ministry: string;
  search: string;
}

/** Quote every cell and neutralize spreadsheet formulas, including whitespace-prefixed ones. */
function csvCell(value: string | number | null | undefined): string {
  const text = value == null || value === "" ? "לא ידוע" : String(value);
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/u.test(text) || /^[\t\r\n]/u.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** The caller supplies the displayed filtered set, before pagination. No network access. */
export function observationsCsv(
  observations: GovernmentObservation[], data: GovernmentDomains, filters: ReportExportFilters,
  exportedAt = new Date(),
): string {
  const sources = new Map(data.sources.map((s) => [s.key, s]));
  const ministries = new Map(data.ministries.map((m) => [m.id, m.name]));
  const domains = new Map(data.domains.map((d) => [d.id, d.name]));
  // One timestamp per file, not a collection date or a reporting-period boundary.
  const exportContext = [
    filters.year === ALL ? "כל השנים" : filters.year,
    filters.domain === ALL ? "כל התחומים" : filters.domain === UNMAPPED ? "ללא שיוך לתחום" : (domains.get(filters.domain) ?? filters.domain),
    filters.domain,
    filters.ministry === ALL ? "כל המשרדים" : filters.ministry === UNMAPPED ? "ללא שיוך למשרד" : (ministries.get(filters.ministry) ?? filters.ministry),
    filters.ministry,
    filters.search.trim() ? "חיפוש חופשי" : "ללא חיפוש",
    filters.search || "ללא חיפוש",
    exportedAt.toISOString(),
  ];
  const headers = [
    "מזהה רשומה", "מזהה מקור", "מקור", "קישור מקור", "קישור ראיה", "שורה במקור",
    "מזהה משימה", "מספר החלטה", "כותרת", "תיאור", "גורם אחראי", "משרדים", "תחומים",
    "סטטוס מדווח", "תחילת תקופת דיווח", "סוף תקופת דיווח", "מועד יעד", "תאריך פרסום",
    "עדכון הרשומה במקור", "שינוי קובץ המקור", "איסוף מוצלח אחרון", "הבהרה",
    "סינון — שנת דוח", "סינון — תחום", "סינון — מזהה תחום",
    "סינון — משרד", "סינון — מזהה משרד", "סינון — מצב חיפוש", "סינון — טקסט חיפוש",
    "מועד ייצוא (UTC; אינו מועד איסוף או תקופת דיווח)",
  ];
  const rows = observations.map((o) => {
    const s = sources.get(o.source_key);
    return [
      o.id, o.source_key, s?.title, s?.url, o.evidence_url, o.source_row_id,
      o.task_id, o.decision_id, o.title, o.description, o.responsible_unit,
      o.ministry_ids.map((id) => ministries.get(id) ?? id).join(" · ") || "לא משויך למשרד",
      o.domain_ids.map((id) => domains.get(id) ?? id).join(" · ") || "לא משויך לתחום",
      o.reported_status, o.period_start, o.period_end, o.deadline, o.published_at,
      o.source_updated_at, s?.modified_at, s?.last_success, REPORT_HISTORY_NOTICE,
      ...exportContext,
    ].map(csvCell).join(",");
  });
  // UTF-8 BOM enables Hebrew detection in Excel; CRLF and quoting preserve multiline fields.
  return "\uFEFF" + [headers.map(csvCell).join(","), ...rows].join("\r\n") + "\r\n";
}

export function downloadObservationsCsv(observations: GovernmentObservation[], data: GovernmentDomains, filters: ReportExportFilters): void {
  if (!observations.length) return;
  const url = URL.createObjectURL(new Blob([observationsCsv(observations, data, filters)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `government-report-historical-${observations.length}-records.csv`;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Give the browser time to start consuming the download before releasing its URL.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function selectReportYear(d: GovernmentDomains | undefined, year: string): GovernmentDomains | undefined {
  if (!d || year === ALL) return d;
  const observations = d.observations.filter((o) =>
    o.period_start.slice(0, 4) === year && o.period_end.slice(0, 4) === year);
  return {
    ...d, observations,
    sources: d.sources.filter((s) => s.report_years?.includes(Number(year)) ||
      (!s.report_years && s.period_start?.slice(0, 4) === year)),
    domains: d.domains.map((domain) => {
      const source_keys = [...new Set(observations.filter((o) => o.domain_ids.includes(domain.id)).map((o) => o.source_key))];
      return { ...domain, source_keys, coverage: source_keys.length ? "historical" : "directory_only",
        note: source_keys.length ? "דיווח היסטורי לשנה שנבחרה בלבד; אינו מצב עדכני." : "אין רשומות מאומתות לשנה שנבחרה; אין להסיק שאין פעילות." };
    }),
  };
}

/** Observations without any domain or ministry mapping. Shown separately, never silently dropped. */
export function isUnmappedObservation(o: GovernmentObservation) {
  return o.domain_ids.length === 0 || o.ministry_ids.length === 0;
}

export function filterObservations(d: GovernmentDomains | undefined, domain: string, ministry: string, q = ""): GovernmentObservation[] {
  const t = q.trim().toLocaleLowerCase("he");
  return (d?.observations ?? [])
    .filter((o) => (domain === ALL ? true : domain === UNMAPPED ? o.domain_ids.length === 0 : o.domain_ids.includes(domain)))
    .filter((o) => (ministry === ALL ? true : ministry === UNMAPPED ? o.ministry_ids.length === 0 : o.ministry_ids.includes(ministry)))
    .filter((o) => !t || [o.title, o.description, o.responsible_unit, o.decision_id, o.task_id].some((s) => (s ?? "").toLocaleLowerCase("he").includes(t)))
    .sort((a, b) => (b.period_end ?? "").localeCompare(a.period_end ?? "") || heCollator.compare(a.title, b.title));
}

export function filterDomains(d: GovernmentDomains | undefined, ministry: string) {
  return (d?.domains ?? []).filter((x) => ministry === ALL || ministry === UNMAPPED || x.ministry_ids.includes(ministry));
}

/** Keep a selection only while it still exists in the refreshed data. */
export function retainSelection(value: string, valid: string[]) {
  return value === ALL || value === UNMAPPED || valid.includes(value) ? value : ALL;
}

export function unmappedBodies(d: GovernmentDomains | undefined, dir: BodyDirectory | undefined): { known: PublicBody[]; missing: string[] } {
  const ids = d?.unmapped_body_ids ?? [];
  const byId = new Map((dir?.bodies ?? []).map((b) => [b.id, b]));
  const known: PublicBody[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    const b = byId.get(id);
    if (b) known.push(b); else missing.push(id);
  }
  known.sort((a, b) => heCollator.compare(a.name, b.name));
  return { known, missing };
}

export function sourceWarnings(s: GovernmentActivitySource): string[] {
  const w: string[] = ["מקור ממשלתי רשמי המבוסס על דיווחי משרדים; אינו אימות עצמאי."];
  if (s.error) w.push(`האיסוף האחרון נכשל: ${s.error}`);
  if (s.completeness === "unavailable") w.push("המשאב המלא אינו זמין; ייתכן שהנתונים חלקיים או חסרים.");
  if (s.coverage === "historical") w.push("הנתונים היסטוריים ואינם מתארים מצב נוכחי.");
  if (s.coverage === "blocked") w.push("המקור חסום לאיסוף כרגע.");
  if (!s.last_success) w.push("טרם נרשם איסוף מוצלח.");
  return w;
}
