import { csvRows, type SourceKey, type Row } from "./monitor-download";
import type { VoteRecord, VotingCoverage } from "@workspace/api-zod";

export const VOTE_LIMIT = 50;
const secondaryUrl = "https://production.oknesset.org/pipelines/data/votes/";
const primaryUrl = "https://knesset.gov.il/Odata/ParliamentInfo.svc/$metadata";

// Keep identifiers as strings: VIP ids contain significant leading zeroes.
function uniqueMapping(rows: Row[], from: string, to: string) {
  const map = new Map<string, string | null>();
  for (const r of rows) {
    if (!r[from] || !r[to]) continue;
    if (map.has(r[from]) && map.get(r[from]) !== r[to]) map.set(r[from], null);
    else if (!map.has(r[from])) map.set(r[from], r[to]);
  }
  return map;
}

export async function collectVotes(files: Record<SourceKey, string>, personIds: string[], collectedAt: string) {
  const read = async (key: SourceKey) => {
    const rows: Row[] = [];
    for await (const r of csvRows(files[key], key)) rows.push(r);
    return rows;
  };
  const [headers, members, persons, resultTypes] = await Promise.all(
    (["vote_headers", "vote_members", "people", "vote_labels"] as SourceKey[]).map(read),
  );
  if (![headers, members, persons, resultTypes].every((rows) => rows.length)) throw new Error("Empty voting source");
  const vipToLegacy = uniqueMapping(members, "vip_id", "mk_individual_id");
  const legacyToPerson = uniqueMapping(persons, "mk_individual_id", "PersonID");
  if (!legacyToPerson.size) throw new Error("Missing voting person crosswalk");
  const labels = uniqueMapping(resultTypes, "result_type_id", "result_type_name");
  const byVote = new Map<string, Row>();
  const dates: string[] = [];
  for (const r of headers) {
    if (!r.vote_id || byVote.has(r.vote_id)) throw new Error("Duplicate or missing vote id");
    const date = r.vote_date?.slice(0, 10);
    if (!date) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date || date > collectedAt.slice(0, 10)) {
      throw new Error("Invalid voting date");
    }
    if (!/^\d+$/.test(r.knesset_num) || Number(r.knesset_num) < 1) throw new Error("Invalid voting term");
    byVote.set(r.vote_id, r);
    dates.push(date);
  }
  if (!dates.length) throw new Error("No dated voting records");
  dates.sort();
  const votes = new Map(personIds.map((id) => [id, [] as VoteRecord[]]));
  let detailRows = 0;
  let omittedRows = 0;
  const seen = new Set<string>();
  for await (const row of csvRows(files.vote_details, "vote_details")) {
    detailRows++;
    const header = byVote.get(row.vote_id);
    const legacy = vipToLegacy.get(row.kmmbr_id);
    const person = legacy ? legacyToPerson.get(legacy) : null;
    if (!header || !person || row.knesset_num !== header.knesset_num) { omittedRows++; continue; }
    const list = votes.get(person);
    if (!list) continue;
    const key = `${person}:${row.vote_id}`;
    // Ambiguous duplicate individual results must not silently win by file order.
    if (seen.has(key)) throw new Error("Duplicate individual vote");
    seen.add(key);
    list.push({
      id: row.vote_id, date: header.vote_date.slice(0, 10), knesset: Number(header.knesset_num),
      title: [header.sess_item_dscr, header.vote_item_dscr].filter(Boolean).join(" — ") || null,
      result: row.vote_result ? labels.get(row.vote_result) ?? null : null,
      result_code: row.vote_result || null,
      secondary_url: `${secondaryUrl}vote_rslts_kmmbr_shadow/vote_rslts_kmmbr_shadow.csv`,
      primary_url: null,
    });
    list.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id, "en", { numeric: true }));
    if (list.length > VOTE_LIMIT) list.length = VOTE_LIMIT;
  }
  if (!detailRows) throw new Error("Empty individual voting source");
  const coverage: VotingCoverage = {
    status: "historical_partial", collected_at: collectedAt, start: dates[0], end: dates.at(-1)!,
    header_rows: headers.length, detail_rows: detailRows, omitted_rows: omittedRows, per_person_limit: VOTE_LIMIT,
    primary_status: "לא אומת: בבדיקה ב־30.10.2026 הממשק הרשמי הפנה לדף חסימה גאוגרפית. זו בדיקת נגישות מתוארכת, לא בדיקה חיה.",
    primary_url: primaryUrl, secondary_url: secondaryUrl,
  };
  return { votes, coverage };
}
