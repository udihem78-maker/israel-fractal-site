import type { ComparisonIndex, GovernmentHistory, HistoricalGovernment, HistoryChange } from "@workspace/api-client-react";
import { fmtDate, nf } from "./snapshot";

export const MAX_COMPARED = 4;
export type SortKey = "number" | "score" | "tenure" | "continuity" | "budget";

export const governmentName = (n: number) => (n === 0 ? "הממשלה הזמנית" : `ממשלה ${n}`);
export const leaderNames = (g: HistoricalGovernment) => [...new Set(g.leaders.map((l) => l.name))].join(", ");

export const WITHHELD: Record<NonNullable<ComparisonIndex["withheld"]>, string> = {
  provisional: "ממשלה זמנית, מחוץ להשוואה",
  too_early: "מוקדם לחשב",
  missing_data: "חסר נתון",
};

export const period = (g: HistoricalGovernment) => `${fmtDate(g.start)} עד ${g.end ? fmtDate(g.end) : "היום"}`;

export function duration(days: number): string {
  if (days < 60) return `${nf.format(days)} ימים`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `${nf.format(months)} חודשים`;
  return `${nf.format(Number((days / 365.25).toFixed(1)))} שנים`;
}

/** Newest first by default; governments without a value always come last. */
export function sortGovernments(list: HistoricalGovernment[], key: SortKey): HistoricalGovernment[] {
  const value = (g: HistoricalGovernment) => (key === "number" ? g.number : key === "score" ? g.index.score : g.index.withheld ? null : g.index.components[key]);
  return [...list].sort((a, b) => (value(b) ?? -1) - (value(a) ?? -1) || b.number - a.number);
}

export function parseSelection(raw: string | null, known: number[]): number[] {
  const picked = (raw ?? "").split(",").filter((v) => /^\d+$/.test(v)).map(Number).filter((n) => known.includes(n));
  return [...new Set(picked)].slice(0, MAX_COMPARED);
}

export const OUTCOME_NAMES: Record<string, string> = {
  gdp_per_capita_growth: "צמיחת התוצר לנפש",
  unemployment: "אבטלה",
  inflation: "אינפלציה",
};

const pct = (v: number | null) => (v === null ? null : `${nf.format(v)}%`);
type ComparisonRow = { label: string; note?: string; text?: boolean; value: (g: HistoricalGovernment) => string | null };
/** Rows by subject. Rows marked `text` hold words; the rest are figures and are set as such. */
export const COMPARISON_GROUPS: { title: string; rows: ComparisonRow[] }[] = [
  { title: "יציבות ורציפות", rows: [
    { label: "משך כהונה", text: true, value: (g) => duration(g.days) },
    { label: "חילופי שרים בראש משרדים", value: (g) => nf.format(g.indicators.handovers) },
    { label: "ימי כהונה עם תקציב שנתי מאושר", text: true, value: (g) => (g.indicators.budget_known_days ? `${nf.format(g.indicators.budget_covered_days)} מתוך ${nf.format(g.indicators.budget_known_days)}` : null) },
  ] },
  { title: "הרכב הממשלה", rows: [
    { label: "שרים", note: "אנשים שונים לאורך הכהונה, כולל שרים בלי תיק", value: (g) => nf.format(g.indicators.ministers) },
    { label: "נשים בין השרים", value: (g) => nf.format(g.indicators.women_ministers) },
    { label: "סגני שרים", value: (g) => nf.format(g.indicators.deputy_ministers) },
    { label: "משרדים עם שר", value: (g) => nf.format(g.indicators.ministries) },
  ] },
  { title: "תקציב ועבודה מול הכנסת", rows: [
    { label: "ביצוע התקציב", note: "ביצוע מתוך התקציב המעודכן, משנת 1997", value: (g) => pct(g.indicators.budget_execution_pct) },
    { label: "שאילתות שנענו בתוך 60 יום", note: "שאילתות רגילות, משנת 2013", value: (g) => pct(g.indicators.questions.answered_in_window_pct) },
    { label: "חוקים ממשלתיים שפורסמו", note: "כמות, לא איכות", value: (g) => nf.format(g.indicators.government_laws) },
  ] },
  { title: "הכלכלה בתקופת הכהונה", rows: [
    { label: "צמיחת התוצר לנפש בתקופה", note: "ממוצע שנתי, משנת 1961", value: (g) => pct(g.indicators.outcomes.gdp_per_capita_growth) },
    { label: "אבטלה בתקופה", note: "ממוצע שנתי, משנת 1969", value: (g) => pct(g.indicators.outcomes.unemployment) },
    { label: "אינפלציה בתקופה", note: "ממוצע שנתי, משנת 1960", value: (g) => pct(g.indicators.outcomes.inflation) },
  ] },
];

export function describeChange(c: HistoryChange): string {
  const where = `${c.ministry ?? ""} (${governmentName(c.government ?? 0)})`;
  const date = fmtDate(c.date) ?? "ללא תאריך";
  switch (c.type) {
    case "government_added": return `נוספה ${governmentName(c.government ?? 0)}`;
    case "government_ended": return `${governmentName(c.government ?? 0)} סיימה את כהונתה ב-${date}`;
    case "ministry_added": return `נוסף משרד: ${where}`;
    case "ministry_removed": return `הוסר מהמקור משרד: ${where}`;
    case "head_added": return `${c.person} נכנס/ה לתפקיד ב-${where}, ${date}`;
    case "head_end_changed": return `עודכן מועד הסיום של ${c.person} ב-${where}: ${date}`;
    case "head_removed": return `הוסר מהמקור הרישום של ${c.person} ב-${where}`;
    case "budget_law_changed": return `עודכן חוק התקציב לשנה שמתחילה ב-${fmtDate(c.fiscal_start)}: ${c.date ? `פורסם ב-${date}` : "אין תאריך פרסום"}`;
    case "outcome_added": return `נוסף נתון ${OUTCOME_NAMES[c.outcome ?? ""] ?? ""} לשנים: ${c.years?.join(", ")}`;
    case "outcome_revised": return `הבנק העולמי עדכן בדיעבד את נתוני ${OUTCOME_NAMES[c.outcome ?? ""] ?? ""} לשנים: ${c.years?.join(", ")}`;
    default: return "שינוי במקור";
  }
}

export function governmentsCsv(d: GovernmentHistory): string {
  const header = ["ממשלה", "ראש הממשלה", "תחילה", "סיום", "ימים", "מדד", "סיבה שאין מדד", "משך כהונה (0-100)", "רציפות שרים (0-100)", "תקציב מאושר (0-100)",
    "חילופי שרים", "שרים", "נשים בין השרים", "סגני שרים", "משרדים", "ביצוע תקציב %", "שאילתות", "נענו בתוך 60 יום %", "חוקים ממשלתיים", "צמיחת תוצר לנפש %", "אבטלה %", "אינפלציה %", "נכון לתאריך"];
  const rows = d.governments.map((g) => [g.number, leaderNames(g), g.start, g.end, g.days, g.index.score, g.index.withheld && WITHHELD[g.index.withheld],
    g.index.components.tenure, g.index.components.continuity, g.index.components.budget, g.indicators.handovers, g.indicators.ministers, g.indicators.women_ministers,
    g.indicators.deputy_ministers, g.indicators.ministries, g.indicators.budget_execution_pct, g.indicators.questions.questions, g.indicators.questions.answered_in_window_pct, g.indicators.government_laws,
    g.indicators.outcomes.gdp_per_capita_growth, g.indicators.outcomes.unemployment, g.indicators.outcomes.inflation, d.as_of]);
  // The file travels without the page, so it carries the credits its data requires.
  const credits = d.sources.map((s) => ["מקור", s.name, s.url, s.license, s.license_url]);
  // Missing values stay empty; they are not zero.
  return `\uFEFF${[header, ...rows, [], ...credits].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n")}\r\n`;
}
