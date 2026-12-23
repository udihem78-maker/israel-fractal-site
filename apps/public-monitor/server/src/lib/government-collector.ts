import { createHash } from "node:crypto";
import { GetGovernmentDomainsResponse, type GovernmentObservation } from "@workspace/api-zod";
import { classifyResponsibleUnit } from "./government-catalog";
import { GOVERNMENT_REPORTS, type GovernmentReport } from "./government-reports";

export const ACTIVITY_KEY = "pmo_tasks_2023";
export const RESOURCE_ID = "5b6cd1b1-c553-4838-af7e-c1132e7234f1";
export const PACKAGE_ID = "6e25cd24-1b68-4298-90ae-8ae447d9016b";
export const ACTIVITY_URL = `https://data.gov.il/dataset/2023/resource/${RESOURCE_ID}`;
export const CONNECTOR_VERSION = "pmo-tasks-2023/1";
const FIELDS = ["_id", "Decision Number ‏", "Task Number ‏", "Name Of Government Decision",
  "Task", "Responsible Unit", "Deadline", "Execution Status", "Date Published"];
type Row = Record<string, unknown>;
function text(row: Row, key: string, required = true): string {
  const value = row[key];
  if (typeof value !== "string" || value.length > 30_000 || (required && !value.trim())) {
    throw new Error(`Invalid activity field: ${key}`);
  }
  return value.trim();
}
function date(row: Row, key: string) {
  const value = text(row, key, false);
  if (!value) return null;
  const day = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/.test(value) ||
      !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) throw new Error(`Invalid date: ${key}`);
  // Upstream has no timezone; preserve calendar date, do not invent an instant.
  return day;
}
export function normalizeActivity(records: Row[]): GovernmentObservation[] {
  const seen = new Set<string>(), rowIds = new Set<number>();
  return records.map((r) => {
    if (!r || !FIELDS.every((f) => Object.hasOwn(r, f))) throw new Error("Activity schema changed");
    const task = text(r, "Task Number ‏");
    const decision = text(r, "Decision Number ‏").replace(/\.0$/, "");
    // Real source IDs include Hebrew suffixes and backslashes (41ב and ב\6).
    // Keep them opaque; a numeric-only parser silently excludes cabinet decisions.
    if (!/^[\dא-ת\\-]{1,80}$/.test(task) || !/^[\dא-ת\\]{1,40}$/.test(decision) ||
        !Number.isSafeInteger(r._id) || Number(r._id) <= 0 ||
        seen.has(task) || rowIds.has(Number(r._id))) throw new Error("Invalid or duplicate activity identity");
    seen.add(task); rowIds.add(Number(r._id));
    const unit = text(r, "Responsible Unit");
    const published = date(r, "Date Published");
    if (!published) throw new Error("Missing activity publication date");
    return {
      id: `${ACTIVITY_KEY}:${task}`, source_key: ACTIVITY_KEY, source_row_id: Number(r._id),
      task_id: task, decision_id: decision, title: text(r, "Name Of Government Decision"),
      description: text(r, "Task"), responsible_unit: unit, ...classifyResponsibleUnit(unit),
      deadline: date(r, "Deadline"), published_at: published, source_updated_at: null,
      period_start: "2023-01-01", period_end: "2023-12-31",
      reported_status: text(r, "Execution Status", false) || null,
      evidence_url: `https://data.gov.il/api/3/action/datastore_search?${new URLSearchParams({
        resource_id: RESOURCE_ID, filters: JSON.stringify({ _id: Number(r._id) }),
      })}`,
    };
  });
}
export async function activityAction(action: "resource_show" | "datastore_search", params: Record<string, string>, signal: AbortSignal, request = fetch) {
  const response = await request(`https://data.gov.il/api/3/action/${action}?${new URLSearchParams(params)}`,
    { signal, redirect: "error", headers: { Accept: "application/json" } });
  if (!response.ok || !response.body || !response.headers.get("content-type")?.includes("application/json")) throw new Error("Activity HTTP/content type rejected");
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4_000_000) throw new Error("Activity size limit exceeded");
      chunks.push(value);
    }
  } finally { await reader.cancel(); }
  const json = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (json.success !== true || !json.result) throw new Error("Activity API error");
  return json.result;
}
export async function collectGovernmentActivity(request = fetch, report: GovernmentReport = GOVERNMENT_REPORTS[0]) {
  const signal = AbortSignal.timeout(120_000);
  const action = (name: "resource_show" | "datastore_search", params: Record<string, string>) => activityAction(name, params, signal, request);
  if (!report.verified) {
    // User requested retaining only the existing 2023 connection.
    // Reject before any network access, including metadata/schema probes.
    throw new Error("Additional government report connections are disabled");
  }
  const before = await action("resource_show", { id: RESOURCE_ID });
  if (before.id !== RESOURCE_ID || before.package_id !== PACKAGE_ID || before.datastore_active !== true) throw new Error("Activity resource identity rejected");
  const rows: Row[] = [];
  let total: number | undefined;
  for (let page = 0; page < 40; page++) {
    const result = await action("datastore_search", { resource_id: RESOURCE_ID, limit: "500",
      offset: String(rows.length), sort: "_id asc", fields: FIELDS.join(",") });
    if (result.resource_id !== RESOURCE_ID || result.total_was_estimated !== false ||
        !Number.isSafeInteger(result.total) || result.total < 1 || result.total > 20_000 ||
        (total !== undefined && total !== result.total) ||
        !Array.isArray(result.records) || !result.records.length || result.records.length > 500 ||
        rows.length + result.records.length > result.total ||
        !Array.isArray(result.fields) || !FIELDS.every((f) => result.fields.some((field: {id: string}) => field.id === f))) {
      throw new Error("Incomplete or changed activity pagination/schema");
    }
    total = result.total;
    rows.push(...result.records);
    if (rows.length === total) break;
  }
  if (rows.length !== total) throw new Error("Activity page limit exceeded");
  const after = await action("resource_show", { id: RESOURCE_ID });
  if (after.id !== before.id || after.package_id !== PACKAGE_ID || after.datastore_active !== true ||
      before.last_modified !== after.last_modified || before.metadata_modified !== after.metadata_modified) throw new Error("Activity changed during collection");
  if (typeof after.last_modified !== "string" || !Number.isFinite(Date.parse(after.last_modified))) throw new Error("Invalid activity modification date");
  const observations = normalizeActivity(rows);
  GetGovernmentDomainsResponse.shape.observations.parse(observations);
  return { observations, fetched_at: new Date().toISOString(), modified_at: after.last_modified as string,
    sha256: createHash("sha256").update(JSON.stringify(rows)).digest("hex"),
    connector_version: CONNECTOR_VERSION, completeness: "complete_resource" as const };
}
export type ActivitySnapshot = Awaited<ReturnType<typeof collectGovernmentActivity>>;
