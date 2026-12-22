import assert from "node:assert/strict";
import test from "node:test";
import { assertComplete, budgetCoverage, budgetExecution, buildComparison, countHandovers, dayNumber, diffDatasets, mergeStints, outcomeAverage, questionStats } from "../lib/metrics.mjs";
import { parseSeries } from "../lib/outcomes.mjs";
import { budgetLaws, fiscalYears, stintKind } from "../countries/il.mjs";

const head = (person_id, start, end, extra = {}) => ({ person_id, name: `P${person_id}`, gender: "female", ministry_id: 1, government: 1, kind: "head", title: "שר", start, end, ...extra });
const model = (over = {}) => ({
  governments: [{ number: 1, start: "2000-01-01", end: "2001-12-31", provisional: false }, { number: 2, start: "2001-12-31", end: null, provisional: false }],
  categories: [{ id: 7, name: "בריאות", is_ministry: true }, { id: 2, name: "בלי תיק", is_ministry: false }],
  ministries: [{ id: 1, name: "משרד הבריאות", government: 1, category_id: 7, active: false }, { id: 2, name: "משרד הבריאות", government: 2, category_id: 7, active: true }],
  stints: [
    head(9, "2000-01-01", "2001-12-31", { kind: "leader" }),
    head(1, "2000-01-01", "2000-12-31"),
    head(2, "2000-12-31", "2001-12-31"),
    head(2, "2001-12-31", null, { ministry_id: 2, government: 2 }),
    head(9, "2001-12-31", null, { kind: "leader", ministry_id: 2, government: 2 }),
  ],
  questions: [],
  budget_laws: [{ fiscal_start: "2000-01-01", fiscal_end: "2000-12-31", published: "2000-07-01", status: "published" }],
  outcomes: [], budget_totals: [], budget: [], laws: ["2000-05-01", "2001-12-31"], ...over,
});

test("a tenure split by a new legislature is one tenure", () => {
  assert.equal(mergeStints([head(1, "2000-01-01", "2000-06-01"), head(1, "2000-06-01", "2001-01-01")]).length, 1);
  assert.equal(mergeStints([head(1, "2000-01-01", "2000-06-01"), head(1, "2000-09-01", "2001-01-01")]).length, 2);
});

test("handovers ignore parallel holders and long gaps", () => {
  assert.equal(countHandovers([head(1, "2000-01-01", "2000-06-01"), head(2, "2000-06-01", "2001-01-01")]), 1);
  assert.equal(countHandovers([head(1, "2000-01-01", "2001-01-01"), head(2, "2000-06-01", "2001-01-01")]), 0);
  assert.equal(countHandovers([head(1, "2000-01-01", "2000-06-01"), head(2, "2001-06-01", "2002-01-01")]), 0);
});

test("budget coverage counts days with a published law and skips unknown years", () => {
  const [from, to] = [dayNumber("2001-01-01"), dayNumber("2003-01-01")];
  const laws = [
    { fiscal_start: "2001-01-01", fiscal_end: "2001-12-31", published: "2001-07-02", status: "published" },
    { fiscal_start: "2002-01-01", fiscal_end: "2002-12-31", published: null, status: "unknown" },
  ];
  const partial = budgetCoverage(laws, from, to);
  assert.deepEqual([partial.covered_days, partial.known_days], [183, 365]);
  laws[1].status = "never_passed";
  assert.equal(budgetCoverage(laws, from, to).known_days, 730);
  assert.equal(budgetCoverage([], from, to).share, null);
});

test("recent questions and small samples are not scored", () => {
  const asOf = dayNumber("2024-12-31");
  const q = (submitted, answered) => ({ submitted, answered });
  const rows = [q("2024-01-01", "2024-01-31"), q("2024-01-01", "2024-06-01"), q("2024-01-01", null), q("2024-02-01", "2024-01-01"), q("2024-12-20", null)];
  const stats = questionStats(rows, asOf, 4);
  assert.deepEqual([stats.questions, stats.answered, stats.answered_in_window_pct], [4, 3, 25]);
  assert.equal(questionStats(rows, asOf, 5).answered_in_window_pct, null);
});

test("budget execution is weighted by days in office", () => {
  const rows = [{ year: 2001, revised: 100, executed: 90 }, { year: 2002, revised: 100, executed: 50 }, { year: 2003, revised: 100, executed: null }];
  assert.equal(budgetExecution(rows, dayNumber("2001-01-01"), dayNumber("2004-01-01")).execution_pct, 70);
  assert.equal(budgetExecution(rows, dayNumber("2003-01-01"), dayNumber("2004-01-01")).execution_pct, null);
});

test("the index is withheld for a new government and missing data stays null", () => {
  const { governments: [first, second], ministries: [ministry] } = buildComparison(model(), "2002-02-01");
  assert.equal(first.index.components.budget, 50.3);
  assert.equal(first.indicators.handovers, 1);
  assert.equal(first.indicators.government_laws, 1);
  assert.notEqual(first.index.score, null);
  assert.deepEqual([second.index.score, second.index.withheld, second.leaders[0].end], [null, "too_early", null]);
  assert.equal(second.indicators.budget_execution_pct, null);
  // Minister 2 continued into the next government: one tenure for the ministry.
  assert.deepEqual([ministry.heads, ministry.handovers], [2, 1]);
  const noLaws = buildComparison(model({ budget_laws: [] }), "2002-02-01").governments[0];
  assert.deepEqual([noLaws.index.score, noLaws.index.withheld], [null, "missing_data"]);
});

test("changes are reported and data loss is refused", () => {
  const published = (m, asOf) => ({ ...buildComparison(m, asOf), budget_laws: [], outcomes: m.outcomes });
  const before = published(model(), "2002-02-01");
  const next = model();
  next.stints[3].end = "2002-03-01";
  next.stints.push(head(3, "2002-03-01", null, { ministry_id: 2, government: 2 }));
  const after = published(next, "2002-04-01");
  assert.deepEqual(diffDatasets(before, after, "2002-04-01").map((e) => [e.type, e.person]), [["head_end_changed", "P2"], ["head_added", "P3"]]);
  assert.deepEqual(diffDatasets(before, published(model(), "2002-04-01"), "2002-04-01"), []);
  assert.doesNotThrow(() => assertComplete(before, after));
  assert.throws(() => assertComplete(before, { ...after, governments: after.governments.slice(1) }), /Fewer governments/);
});

test("outcomes are averaged by days in office, and rates compound", () => {
  const [from, to] = [dayNumber("2001-01-01"), dayNumber("2003-01-01")];
  const values = [{ year: 2001, value: 100 }, { year: 2002, value: -50 }];
  assert.equal(outcomeAverage({ kind: "rate", values }, from, to), 0);
  assert.equal(outcomeAverage({ kind: "level", values }, from, to), 25);
  assert.equal(outcomeAverage({ kind: "level", values }, from, dayNumber("2004-01-01")), null);
  assert.equal(outcomeAverage({ kind: "level", values }, dayNumber("2002-10-01"), to), null);
});

test("a new or revised year is logged, a shorter series is refused", () => {
  const dataset = (values) => ({ ...buildComparison(model(), "2002-02-01"), budget_laws: [], outcomes: [{ id: "inflation", kind: "rate", values }] });
  const [a, b, c] = [{ year: 2000, value: 1 }, { year: 2001, value: 2 }, { year: 2001, value: 2.5 }];
  const events = (x, y) => diffDatasets(x, y, "2002-02-01").map((e) => [e.type, e.years]);
  assert.deepEqual(events(dataset([a]), dataset([a, b])), [["outcome_added", [2001]]]);
  assert.deepEqual(events(dataset([a, b]), dataset([a, c])), [["outcome_revised", [2001]]]);
  assert.deepEqual(events({ ...dataset([a]), outcomes: undefined }, dataset([a])), []);
  assert.throws(() => assertComplete(dataset([a, b]), dataset([a])), /Fewer years of inflation/);
});

test("a World Bank error body is refused", () => {
  assert.throws(() => parseSeries([{ message: [{ id: "120" }] }], "X"), /unexpected response/);
  const row = (date, value) => ({ indicator: { id: "X" }, date, value });
  assert.deepEqual(parseSeries([{ pages: 1, total: 2 }, [row("2001", 1.234), row("2000", null)]], "X"), [{ year: 2001, value: 1.23 }]);
});

test("Israeli fiscal years and full-year budget acts", () => {
  assert.deepEqual(fiscalYears("חוק התקציב לשנת 1950/51, התש\"י-1950"), [{ fiscal_start: "1950-04-01", fiscal_end: "1951-03-31" }]);
  assert.deepEqual(fiscalYears("תקציב המדינה לשנת הכספים 1991"), [{ fiscal_start: "1991-04-01", fiscal_end: "1991-12-31" }]);
  assert.equal(fiscalYears("חוק התקציב לשנות הכספים 2009 ו-2010, התש\"ע-2009").length, 2);
  const row = (Name, PublicationDate) => ({ Name, PublicationDate });
  const { laws } = budgetLaws(
    [row("תקציב המדינה לשנת הכספים 1977", "1977-03-31"), row("תקציב נוסף לשנת הכספים 2023", "2023-01-02")],
    [row("חוק התקציב לתקופת המעבר אפריל-יולי 1977, התשל\"ז-1977", "1977-03-31"), row("חוק התקציב לשנת הכספים 1977, התשל\"ח-1977", "1977-10-10")],
    2023,
  );
  const at = (start) => laws.find((l) => l.fiscal_start === start);
  assert.equal(at("1977-04-01").published, "1977-10-10");
  assert.equal(at("2020-01-01").status, "never_passed");
  assert.equal(at("2023-01-01").status, "unknown");
});

test("only full ministers head a ministry", () => {
  const kind = (PositionID, DutyDesc, category = 21) => stintKind({ PositionID, DutyDesc }, category);
  assert.equal(kind(39, "שר הבריאות"), "head");
  assert.equal(kind(39, "ממלא מקום שר הבריאות"), "acting");
  assert.equal(kind(39, "שר נוסף במשרד האוצר"), "additional");
  assert.equal(kind(57, "שרה בלי תיק במשרד ראש הממשלה"), "without_portfolio");
  assert.equal(kind(45, "ראש הממשלה", 50), "leader");
});
