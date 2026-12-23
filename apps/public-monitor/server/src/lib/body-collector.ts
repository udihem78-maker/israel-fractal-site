import { createHash } from "node:crypto";
import { GetPublicBodiesResponse } from "@workspace/api-zod";

export type Directory = ReturnType<typeof GetPublicBodiesResponse.parse>;
export type Body = Directory["bodies"][number];
export type Source = Directory["sources"][number];
type Row = Record<string, unknown>;
export const BODY_FEEDS = [
  { key: "government_companies", resource: "2d5abbad-4809-4900-b74f-b2f8b40bcfb8",
    title: "רשות החברות — רשימת חברות ממשלתיות", kind: "government_company",
    fields: ["COMPANY_NAME", "COMPANY_SITE", "PRIMARY_OCCUPATION", "STATUS", "GOVERMENT_OFFICE"],
    note: "רשימת חברות לפי דיווח רשות החברות. כוללת סיווגי בעלות שונים; אינה מוגבלת לחברות פעילות בלבד. מועד האיסוף אינו מועד אימות עצמאי של הבעלות. אין כאן מדדי ביצוע או רשימת דירקטורים." },
  { key: "municipal_corporations", resource: "4d7e9bb8-2457-46f9-9eb3-0c0acf5cd766",
    title: "משרד הפנים — תאגידים עירוניים", kind: "municipal_corporation",
    fields: ["corporation", "supervisor"],
    note: "רשימה היסטורית: עדכון המשאב המדווח בעת חיבורו היה באפריל 2023. רשומות בעלי תפקידים אוחדו לפי שם תאגיד ורשות מפקחת; אין זה מרשם נוכחי מלא או זיהוי משפטי לפי ח״פ. פרטי האנשים אינם מיובאים." },
  { key: "local_authorities", resource: "6e153ddd-d4d4-4450-a78c-20f594a7986a",
    title: "משרד הפנים — רשויות בדוחות כספיים מבוקרים 2024", kind: "local_authority",
    fields: ["קוד_למס", "שם_רשות", "שנת_דוח"],
    note: "רשויות שהופיעו בדוחות הכספיים המבוקרים לשנת 2024, ובהן עיריות ומועצות. זו אינה רשימת עיריות נוכחית מלאה. סוג הרשות, בעלי תפקידים ומדדים כספיים לא יובאו. שנת הדוח שונה מתאריך עדכון המשאב." },
] as const;
export type Feed = typeof BODY_FEEDS[number];
const API = "https://data.gov.il/api/3/action/";
const text = (v: unknown) => typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
export const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
export function safeWebsite(v: unknown) {
  try {
    const url = new URL(text(v));
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
function required(r: Row, key: string) {
  const s = text(r[key]);
  if (!s) throw new Error(`Missing field: ${key}`);
  return s;
}

export function normalizeBodies(feed: Feed, records: Row[]): Body[] {
  const bodies = new Map<string, Body>();
  for (const r of records) {
    if (!feed.fields.every((f) => Object.hasOwn(r, f))) throw new Error(`Invalid ${feed.key} fields`);
    let name: string, authority: string | null = null, key: string, year: number | null = null;
    if (feed.key === "government_companies") {
      name = required(r, "COMPANY_NAME");
      authority = text(r.GOVERMENT_OFFICE) || null;
      key = name;
    } else if (feed.key === "municipal_corporations") {
      name = required(r, "corporation");
      authority = text(r.supervisor) || null;
      key = JSON.stringify([name, authority]);
    } else {
      name = required(r, "שם_רשות");
      const code = String(r["קוד_למס"] ?? "").trim();
      if (!/^\d+$/.test(code) || Number(code) <= 0 || Number(r["שנת_דוח"]) !== 2024) throw new Error("Invalid authority code/report year");
      key = code;
      year = 2024;
    }
    const id = `${feed.key}:${feed.key === "local_authorities" ? key : digest(key).slice(0, 24)}`;
    const body: Body = {
      id, name, kind: feed.kind, source_key: feed.key, authority,
      website: feed.key === "government_companies" ? safeWebsite(r.COMPANY_SITE) : null,
      description: feed.key === "government_companies" ? text(r.PRIMARY_OCCUPATION) || null : null,
      status: feed.key === "government_companies" ? text(r.STATUS) || null : null,
      data_year: year,
    };
    const previous = bodies.get(id);
    if (previous && JSON.stringify(previous) !== JSON.stringify(body)) throw new Error("Conflicting records for same body identity");
    bodies.set(id, body);
  }
  if (!bodies.size) throw new Error("Source returned no bodies");
  return [...bodies.values()].sort((a, b) => a.name.localeCompare(b.name, "he") || (a.authority ?? "").localeCompare(b.authority ?? "", "he"));
}

async function action(actionName: string, params: Record<string, string>, signal: AbortSignal) {
  const url = `${API}${actionName}?${new URLSearchParams(params)}`;
  const response = await fetch(url, { redirect: "error", signal, headers: { Accept: "application/json" } });
  if (!response.ok || !response.body) throw new Error(`Data.gov HTTP ${response.status}`);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 4_000_000) throw new Error("Data.gov response exceeds safety limit");
      chunks.push(value);
    }
  } finally { await reader.cancel(); }
  const json = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (json.success !== true || !json.result) throw new Error("Data.gov returned an error or non-API payload");
  return json.result;
}

export async function collectBodyFeed(feed: Feed) {
  const signal = AbortSignal.timeout(180_000);
  const before = await action("resource_show", { id: feed.resource }, signal);
  if (before.id !== feed.resource || !before.datastore_active) throw new Error("Resource identity or datastore unavailable");
  const records: Row[] = [];
  let sourceRows = 0;
  if (feed.key === "local_authorities") {
    // Fixed identifier/query, never user input. Fetch distinct identities, not a million financial cells.
    const sql = `SELECT DISTINCT "קוד_למס", "שם_רשות", "שנת_דוח" FROM "${feed.resource}" ORDER BY "קוד_למס" LIMIT 5000`;
    const result = await action("datastore_search_sql", { sql }, signal);
    if (!Array.isArray(result.records) || result.records.length >= 5000) throw new Error("Invalid or truncated authority projection");
    records.push(...result.records);
    sourceRows = records.length; // Count of distinct projected source identities, not financial cells.
  } else {
    let total: number | undefined;
    for (let offset = 0; ; offset = records.length) {
      const result = await action("datastore_search", { resource_id: feed.resource,
        fields: feed.fields.join(","), limit: "500", offset: String(offset), sort: "_id asc" }, signal);
      if (!Array.isArray(result.records) || !Number.isInteger(result.total) || result.total < 1 || result.total > 20_000) throw new Error("Invalid source total");
      if (total !== undefined && total !== result.total) throw new Error("Source changed during pagination");
      total = result.total;
      if (!result.records.length || records.length + result.records.length > total!) throw new Error("Incomplete pagination");
      records.push(...result.records);
      if (records.length === total) break;
    }
    sourceRows = records.length;
  }
  const after = await action("resource_show", { id: feed.resource }, signal);
  if (before.last_modified !== after.last_modified) throw new Error("Source modified during collection");
  const bodies = normalizeBodies(feed, records);
  const fetchedAt = new Date().toISOString();
  const modifiedAt = typeof after.last_modified === "string" ? after.last_modified : null;
  if (modifiedAt && !Number.isFinite(Date.parse(modifiedAt))) throw new Error("Invalid resource modification timestamp");
  const source = { fetched_at: fetchedAt, modified_at: modifiedAt,
    source_rows: sourceRows, sha256: digest(records) };
  return { bodies, ...source };
}

export type CollectedBodies = Awaited<ReturnType<typeof collectBodyFeed>>;
