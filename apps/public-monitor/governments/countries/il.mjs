// Israel adapter: Knesset ParliamentInfo OData + the BudgetKey (obudget) copy of the state budget.
import { SOURCE as WORLD_BANK, collectOutcomes } from "../lib/outcomes.mjs";
import { getAll, query } from "../lib/sources.mjs";

const KNESSET = "https://knesset.gov.il/OdataV4/ParliamentInfo";
const BUDGET = "https://next.obudget.org/api/query";
const [MINISTER, LEADER, DEPUTY] = [new Set([39, 57]), 45, new Set([40, 59, 285079, 285080])];
const NOT_MINISTRIES = new Set([1, 2, 4, 51]); // no data, without portfolio, vice PM, alternate PM
const PRIME_MINISTERS_OFFICE = 50;
const day = (s) => (s ? s.slice(0, 10) : null);

// Budget sections that kept one responsible ministry since 1997. Section 36 moved between
// industry and employment, so it is matched by title below instead.
const SECTIONS = { "0004": 50, "0005": 16, "0006": 40, "0007": 5, "0008": 35, "0009": 27, "0015": 19, "0019": 26, "0020": 28,
  "0022": 13, "0023": 42, "0024": 21, "0026": 6, "0029": 20, "0030": 38, "0033": 29, "0034": 17, "0037": 44, "0039": 46, "0040": 43 };
const budgetCategory = ({ code, title }) => SECTIONS[code]
  ?? (code === "0036" ? (/תעסוקה|עבודה/.test(title) && !/תעשי|כלכלה/.test(title) ? 37 : 31) : null);

export function stintKind(row, categoryId) {
  if (row.PositionID === LEADER) return "leader";
  if (DEPUTY.has(row.PositionID)) return "deputy";
  if (!MINISTER.has(row.PositionID)) return "other";
  const title = row.DutyDesc ?? "";
  if (/^ממלאת? מקום/.test(title)) return "acting";
  if (/בלי תיק/.test(title) || categoryId === 2) return "without_portfolio";
  if (/נוספת?|במשרד/.test(title) || categoryId === PRIME_MINISTERS_OFFICE) return "additional";
  return "head";
}

/** Fiscal years named in a budget law. They began on 1 April until the nine-month 1991 budget. */
export function fiscalYears(name) {
  const legacy = name.match(/(\d{4})\/(\d{4})/);
  if (legacy) return [{ fiscal_start: `${legacy[1]}-04-01`, fiscal_end: `${legacy[2]}-03-31` }];
  const short = name.match(/לשנת (\d{4})\/\d{2},/);
  if (short) return [{ fiscal_start: `${short[1]}-04-01`, fiscal_end: `${Number(short[1]) + 1}-03-31` }];
  const title = name.split(",")[0];
  return [...title.matchAll(/\d{4}/g)].map(([y]) => Number(y)).filter((y) => y >= 1972).map((y) => ({
    fiscal_start: y <= 1991 ? `${y}-04-01` : `${y}-01-01`,
    fiscal_end: y < 1991 ? `${y + 1}-03-31` : `${y}-12-31`,
  }));
}

const FULL_YEAR_BUDGET = /^חוק התקציב לשנ(ת|ות) (הכספים |התקציב )?\d{4}/;

/**
 * First full-year budget act of each fiscal year. KNS_IsraelLaw dates a budget by the first act
 * linked to it, which until 1982 was often a three-month interim budget, so the act itself
 * (KNS_Bill) is preferred. Amendments, supplementary and second budgets are not first approvals.
 */
export function budgetLaws(israelLaws, bills, throughYear) {
  const found = new Map();
  const notes = [];
  const collectFrom = (rows, source, accept) => {
    const own = new Map();
    for (const r of rows) {
      if (!accept(r.Name)) continue;
      for (const fy of fiscalYears(r.Name)) {
        const published = day(r.PublicationDate);
        if (!own.has(fy.fiscal_start) || published < own.get(fy.fiscal_start).published) own.set(fy.fiscal_start, { ...fy, published, source, status: "published" });
      }
    }
    return own;
  };
  const acts = collectFrom(bills, "KNS_Bill", (n) => FULL_YEAR_BUDGET.test(n) && !/תיקון|מס'/.test(n));
  for (const [key, law] of collectFrom(israelLaws, "KNS_IsraelLaw", (n) => n.startsWith("תקציב המדינה"))) {
    const act = acts.get(key);
    if (act && act.published !== law.published) notes.push(`Budget ${key}: used the full-year act of ${act.published}; the law register lists ${law.published}`);
    if (!act) notes.push(`Budget ${key}: dated from the law register only (${law.published})`);
    found.set(key, act ?? law);
  }
  for (const [key, act] of acts) if (!found.has(key)) found.set(key, act);
  const laws = [...found.values()];
  for (let y = 1949; y <= throughYear; y++) {
    const fiscal_start = y <= 1991 ? `${y}-04-01` : `${y}-01-01`;
    if (found.has(fiscal_start)) continue;
    // 2020 ended without a budget law. Any other gap is missing source data, not a missing budget.
    const status = y === 2020 ? "never_passed" : "unknown";
    laws.push({ fiscal_start, fiscal_end: y < 1991 ? `${y + 1}-03-31` : `${y}-12-31`, published: null, source: null, status });
    notes.push(`Budget ${fiscal_start}: ${status}`);
  }
  return { laws: laws.sort((a, b) => a.fiscal_start.localeCompare(b.fiscal_start)), notes };
}

export function normalize(raw, asOf) {
  const notes = [];
  const starts = new Map();
  for (const r of raw.roles) {
    const s = day(r.StartDate);
    if (!starts.has(r.GovernmentNum) || s < starts.get(r.GovernmentNum)) starts.set(r.GovernmentNum, s);
  }
  const numbers = [...starts.keys()].sort((a, b) => a - b);
  // A government serves until its successor is sworn in; some source end dates run past that day.
  const governments = numbers.map((n, i) => ({ number: n, start: starts.get(n), end: starts.get(numbers[i + 1]) ?? null, provisional: n === 0 }));
  numbers.forEach((n, i) => { if (n !== i) throw new Error(`Government numbering gap before ${n}`); });
  const endOf = new Map(governments.map((g) => [g.number, g.end]));

  const offices = raw.ministries.filter((m) => m.GovID != null);
  const ministries = offices.map((m) => ({ id: m.Id, name: m.Name, government: m.GovID, category_id: m.CategoryID, active: m.IsActive }));
  const byId = new Map(ministries.map((m) => [m.id, m]));
  const categories = [...new Map(offices.map((m) => [m.CategoryID, { id: m.CategoryID, name: m.CategoryName, is_ministry: !NOT_MINISTRIES.has(m.CategoryID) }])).values()].sort((a, b) => a.id - b.id);

  const stints = raw.roles.map((r) => {
    const office = byId.get(r.GovMinistryID);
    let kind = stintKind(r, office?.category_id);
    if (!office && kind !== "leader") kind = "other";
    const limit = endOf.get(r.GovernmentNum);
    let end = day(r.FinishDate);
    if (limit && (!end || end > limit)) {
      notes.push(`Role ${r.Id} (government ${r.GovernmentNum}) ended ${end}, clipped to ${limit}`);
      end = limit;
    }
    return { person_id: r.PersonID, name: `${r.KNS_Person.FirstName} ${r.KNS_Person.LastName}`.trim(), gender: r.KNS_Person.GenderID === 250 ? "female" : r.KNS_Person.GenderID === 251 ? "male" : null,
      ministry_id: r.GovMinistryID, government: r.GovernmentNum, kind, title: r.DutyDesc, start: day(r.StartDate), end };
  });
  // The Prime Minister heads the Prime Minister's Office.
  for (const s of stints.filter((x) => x.kind === "leader")) {
    const office = byId.get(s.ministry_id);
    if (office?.category_id === PRIME_MINISTERS_OFFICE) stints.push({ ...s, kind: "head" });
  }

  const questions = raw.questions.filter((q) => q.SubmitDate).map((q) => {
    const submitted = day(q.SubmitDate);
    return { ministry_id: q.GovMinistryID, submitted, answered: day(q.ReplyMinisterDate),
      government: governments.findLast((g) => g.start <= submitted)?.number };
  });
  const negative = questions.filter((q) => q.answered && q.answered < q.submitted).length;
  if (negative) notes.push(`${negative} questions have a reply dated before submission; counted as asked, not as answered in time`);

  const { laws, notes: lawNotes } = budgetLaws(raw.israelLaws, raw.bills, Number(asOf.slice(0, 4)));
  const number = (v) => (v == null ? null : Number(v));
  const money = (r) => ({ year: r.year, code: r.code, title: r.title, allocated: number(r.net_allocated), revised: number(r.net_revised), executed: number(r.net_executed) });
  return {
    governments, categories, ministries, stints, questions, budget_laws: laws,
    budget_totals: raw.budget.filter((r) => r.code === "00").map(money),
    budget: raw.budget.filter((r) => r.code !== "00").map((r) => ({ ...money(r), category_id: budgetCategory(r) })).filter((r) => r.category_id),
    laws: raw.bills.map((b) => day(b.PublicationDate)).filter(Boolean),
    notes: [...notes, ...lawNotes],
  };
}

export async function collect(asOf) {
  const [ministries, roles, questions, bills, israelLaws, budget, outcomes] = await Promise.all([
    getAll(KNESSET, "KNS_GovMinistry"),
    getAll(KNESSET, "KNS_PersonToPosition", { $filter: "GovernmentNum ne null",
      $select: "Id,PersonID,PositionID,StartDate,FinishDate,GovMinistryID,DutyDesc,GovernmentNum", $expand: "KNS_Person($select=Id,FirstName,LastName,GenderID)" }),
    // Submission dates exist from the 19th Knesset (2013) onward.
    getAll(KNESSET, "KNS_Query", { $filter: "KnessetNum ge 19 and TypeDesc eq 'רגילה'", $select: "Id,GovMinistryID,SubmitDate,ReplyMinisterDate" }),
    getAll(KNESSET, "KNS_Bill", { $filter: "SubTypeID eq 53 and StatusID eq 118", $select: "Id,Name,PublicationDate" }),
    getAll(KNESSET, "KNS_IsraelLaw", { $filter: "IsBudgetLaw eq true", $select: "Id,Name,PublicationDate" }),
    query(BUDGET, "select code,title,year,net_allocated,net_revised,net_executed from raw_budget where code='00' or code ~ '^00[0-4][0-9]$' order by year,code"),
    collectOutcomes("ISR"),
  ]);
  return { ...normalize({ ministries, roles, questions, bills, israelLaws, budget }, asOf), outcomes };
}

export const meta = {
  country: "IL", name: "ישראל", currency: "ILS",
  sources: [
    { id: "knesset", name: "הכנסת, ParliamentInfo OData", url: KNESSET, official: true, covers: "ממשלות, שרים, משרדים, שאילתות וחוקים",
      license: "Other (Open), לפי רישום המאגר ב-data.gov.il", license_url: "https://data.gov.il/dataset/odata" },
    { id: "obudget", name: "מפתח התקציב (הסדנא לידע ציבורי), עותק של נתוני משרד האוצר", url: BUDGET, official: false, covers: "תקציב המדינה וביצועו מ-1997",
      license: "CC BY-SA 4.0. הסכומים חושבו לאחוזים ולממוצעים, והעיבוד זמין באותו רישיון", license_url: "https://creativecommons.org/licenses/by-sa/4.0/" },
    WORLD_BANK,
  ],
};
