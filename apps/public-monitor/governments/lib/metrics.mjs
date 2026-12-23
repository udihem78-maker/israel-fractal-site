// Country-neutral comparison metrics. Input is the normalized model documented in README.md;
// nothing here knows about Israel, Hebrew titles or a specific API.

export const METHOD_VERSION = 1;
export const FULL_TERM_DAYS = 1461;
export const MIN_ACTIVE_DAYS = 180;
export const ANSWER_WINDOW_DAYS = 60;
const MIN_QUESTIONS = { government: 30, ministry: 20 };
const HANDOVER_GAP_DAYS = 120;
const MIN_OUTCOME_SHARE = 0.75;
const DAY = 86400_000;

export const dayNumber = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);
const round = (n, digits = 1) => (n == null ? null : Number(n.toFixed(digits)));
const median = (values) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
/** Days shared by two [start, end) ranges. */
const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));

/** Joins adjacent records of one holder; sources split a tenure when a new legislature opens. */
export function mergeStints(stints) {
  const groups = new Map();
  for (const s of stints) {
    const key = `${s.person_id}|${s.ministry_id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ person_id: s.person_id, name: s.name, title: s.title, start: s.start, end: s.end });
  }
  const merged = [];
  for (const group of groups.values()) {
    group.sort((a, b) => a.start.localeCompare(b.start));
    let last = null;
    for (const s of group) {
      if (last && dayNumber(s.start) - dayNumber(last.end) <= 1) {
        if (s.end > last.end) last.end = s.end;
      } else merged.push((last = s));
    }
  }
  return merged.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

/** A handover is a new holder starting within 120 days after a different holder left. */
export function countHandovers(heads) {
  return heads.filter((h) => heads.some((p) => p.person_id !== h.person_id && p.start < h.start
    && p.end <= h.start && dayNumber(h.start) - dayNumber(p.end) <= HANDOVER_GAP_DAYS)).length;
}

const spanYears = (heads) => {
  if (!heads.length) return 0;
  const start = Math.min(...heads.map((h) => dayNumber(h.start)));
  const end = Math.max(...heads.map((h) => dayNumber(h.end)));
  return (end - start) / 365.25;
};

/** Chance, at the observed handover rate, that a ministry goes one year without a new head. */
const continuity = (handovers, years) => (years > 0 ? 100 * Math.exp(-handovers / years) : null);

export function budgetCoverage(laws, start, end) {
  let known = 0;
  let covered = 0;
  for (const law of laws) {
    if (law.status === "unknown") continue;
    const [from, to] = [dayNumber(law.fiscal_start), dayNumber(law.fiscal_end) + 1];
    known += overlap(start, end, from, to);
    if (law.published) covered += overlap(start, end, Math.max(from, dayNumber(law.published)), to);
  }
  return { known_days: known, covered_days: covered, share: known ? (100 * covered) / known : null };
}

export function questionStats(questions, asOf, minimum) {
  const cutoff = asOf - ANSWER_WINDOW_DAYS;
  const due = questions.filter((q) => dayNumber(q.submitted) <= cutoff);
  const waits = due.filter((q) => q.answered).map((q) => dayNumber(q.answered) - dayNumber(q.submitted)).filter((d) => d >= 0);
  const enough = due.length >= minimum;
  return {
    questions: due.length,
    answered: due.filter((q) => q.answered).length,
    answered_in_window_pct: enough ? round((100 * waits.filter((d) => d <= ANSWER_WINDOW_DAYS).length) / due.length) : null,
    median_days: enough ? median(waits) : null,
  };
}

/** Execution weighted by the days of each budget year that fall in the range. */
export function budgetExecution(rows, start, end) {
  let revised = 0;
  let executed = 0;
  const years = [];
  for (const r of rows) {
    if (!(r.revised > 0) || r.executed == null) continue;
    const [from, to] = [dayNumber(`${r.year}-01-01`), dayNumber(`${r.year + 1}-01-01`)];
    const share = overlap(start, end, from, to) / (to - from);
    if (!share) continue;
    years.push({ year: r.year, share });
    revised += r.revised * share;
    executed += r.executed * share;
  }
  const days = years.reduce((n, y) => n + y.share * 365.25, 0);
  return { execution_pct: days >= MIN_ACTIVE_DAYS && revised > 0 ? round((100 * executed) / revised) : null, years: years.map((y) => y.year) };
}

/**
 * Yearly values averaged over the days in office that fall in each calendar year. A year has one value, so a
 * government sworn in mid-year shares it with its predecessor. Null when the series covers too little of the term.
 */
export function outcomeAverage({ kind, values }, start, end) {
  let known = 0;
  let sum = 0;
  for (const { year, value } of values) {
    const days = overlap(start, end, dayNumber(`${year}-01-01`), dayNumber(`${year + 1}-01-01`));
    known += days;
    sum += days * (kind === "rate" ? Math.log(1 + value / 100) : value);
  }
  if (known < MIN_ACTIVE_DAYS || known < MIN_OUTCOME_SHARE * (end - start)) return null;
  return round(kind === "rate" ? 100 * (Math.exp(sum / known) - 1) : sum / known);
}

export function buildComparison(model, asOfIso) {
  const asOf = dayNumber(asOfIso);
  const ministriesById = new Map(model.ministries.map((m) => [m.id, m]));
  const excluded = new Set(model.categories.filter((c) => !c.is_ministry).map((c) => c.id));
  const heads = model.stints.filter((s) => s.kind === "head" && !excluded.has(ministriesById.get(s.ministry_id).category_id));

  const governments = model.governments.map((g) => {
    const start = dayNumber(g.start);
    const end = g.end ? dayNumber(g.end) : asOf;
    const days = end - start;
    const own = heads.filter((s) => s.government === g.number);
    const ministries = model.ministries.filter((m) => m.government === g.number && !excluded.has(m.category_id)).map((m) => {
      const holders = mergeStints(own.filter((s) => s.ministry_id === m.id).map((s) => ({ ...s, end: s.end ?? asOfIso })));
      return {
        id: m.id, category_id: m.category_id, name: m.name,
        heads: holders.map((h) => ({ ...h, end: !g.end && h.end === asOfIso ? null : h.end })),
        handovers: countHandovers(holders), years: spanYears(holders),
        questions: questionStats(model.questions.filter((q) => q.ministry_id === m.id), asOf, MIN_QUESTIONS.ministry),
        execution_pct: budgetExecution(model.budget.filter((b) => b.category_id === m.category_id), start, end).execution_pct,
      };
    }).filter((m) => m.heads.length);
    const handovers = ministries.reduce((n, m) => n + m.handovers, 0);
    const ministryYears = ministries.reduce((n, m) => n + m.years, 0);
    const coverage = budgetCoverage(model.budget_laws, start, end);
    const execution = budgetExecution(model.budget_totals, start, end);
    const active = !g.end;
    const tooEarly = active && days < MIN_ACTIVE_DAYS;
    const components = {
      tenure: round(Math.min(100, (100 * days) / FULL_TERM_DAYS)),
      continuity: round(continuity(handovers, ministryYears)),
      budget: round(coverage.share),
    };
    const values = Object.values(components);
    const withheld = g.provisional ? "provisional" : tooEarly ? "too_early" : values.includes(null) ? "missing_data" : null;
    const ministers = model.stints.filter((s) => s.government === g.number && ["head", "leader", "additional", "without_portfolio"].includes(s.kind));
    const people = new Map(ministers.map((s) => [s.person_id, s]));
    return {
      number: g.number, start: g.start, end: g.end, active, provisional: g.provisional, days,
      leaders: mergeStints(model.stints.filter((s) => s.government === g.number && s.kind === "leader").map((s) => ({ ...s, end: s.end ?? asOfIso })))
        .map(({ person_id, name, start: from, end: to }) => ({ person_id, name, start: from, end: active && to === asOfIso ? null : to })),
      index: { score: withheld ? null : round(values.reduce((a, b) => a + b, 0) / values.length), withheld, components },
      indicators: {
        ministers: people.size,
        women_ministers: [...people.values()].filter((p) => p.gender === "female").length,
        deputy_ministers: new Set(model.stints.filter((s) => s.government === g.number && s.kind === "deputy").map((s) => s.person_id)).size,
        ministries: ministries.length,
        handovers,
        handovers_per_ministry_year: round(ministryYears ? handovers / ministryYears : null, 2),
        budget_covered_days: coverage.covered_days, budget_known_days: coverage.known_days,
        budget_execution_pct: execution.execution_pct, budget_execution_years: execution.years,
        questions: questionStats(model.questions.filter((q) => q.government === g.number), asOf, MIN_QUESTIONS.government),
        government_laws: model.laws.filter((d) => dayNumber(d) >= start && dayNumber(d) < end).length,
        outcomes: Object.fromEntries(model.outcomes.map((o) => [o.id, outcomeAverage(o, start, end)])),
      },
      ministries: ministries.map(({ years, ...m }) => m),
    };
  });

  const ministries = model.categories.filter((c) => c.is_ministry).map((c) => {
    const ids = new Set(model.ministries.filter((m) => m.category_id === c.id).map((m) => m.id));
    // A ministry outlives a government, so the same head across two governments is one tenure here.
    const holders = mergeStints(heads.filter((s) => ids.has(s.ministry_id)).map((s) => ({ ...s, ministry_id: c.id, end: s.end ?? asOfIso })));
    if (!holders.length) return null;
    const daysHeld = new Set();
    for (const h of holders) for (let d = dayNumber(h.start); d < dayNumber(h.end); d++) daysHeld.add(d);
    const years = daysHeld.size / 365.25;
    const handovers = countHandovers(holders);
    return {
      category_id: c.id, name: c.name, first: holders[0].start,
      active: model.ministries.some((m) => m.category_id === c.id && m.active),
      governments: [...new Set(model.ministries.filter((m) => ids.has(m.id) && heads.some((s) => s.ministry_id === m.id)).map((m) => m.government))],
      years: round(years), heads: new Set(holders.map((h) => h.person_id)).size, handovers,
      continuity: round(continuity(handovers, years)),
      median_head_days: median(holders.map((h) => dayNumber(h.end) - dayNumber(h.start))),
      questions: questionStats(model.questions.filter((q) => ids.has(q.ministry_id)), asOf, MIN_QUESTIONS.ministry),
      budget: model.budget.filter((b) => b.category_id === c.id).map((b) => {
        const total = model.budget_totals.find((t) => t.year === b.year);
        return { year: b.year, code: b.code, title: b.title, allocated: b.allocated, revised: b.revised, executed: b.executed,
          share_of_state_pct: total?.revised > 0 && b.revised != null ? round((100 * b.revised) / total.revised, 2) : null };
      }),
    };
  }).filter(Boolean);
  return { governments, ministries };
}

/** Human-reviewable events between two published datasets. */
export function diffDatasets(before, after, detectedOn) {
  if (!before) return [];
  const events = [];
  const add = (type, detail) => events.push({ detected_on: detectedOn, type, ...detail });
  const governments = new Map(before.governments.map((g) => [g.number, g]));
  for (const g of after.governments) {
    const old = governments.get(g.number);
    if (!old) { add("government_added", { government: g.number }); continue; }
    if (!old.end && g.end) add("government_ended", { government: g.number, date: g.end });
    for (const m of g.ministries) {
      const oldMinistry = old.ministries.find((x) => x.id === m.id);
      if (!oldMinistry) { add("ministry_added", { government: g.number, ministry: m.name }); continue; }
      for (const h of m.heads) {
        const match = oldMinistry.heads.find((x) => x.person_id === h.person_id && x.start === h.start);
        if (!match) add("head_added", { government: g.number, ministry: m.name, person: h.name, date: h.start });
        else if (match.end !== h.end) add("head_end_changed", { government: g.number, ministry: m.name, person: h.name, before: match.end, date: h.end });
      }
      for (const h of oldMinistry.heads) {
        if (!m.heads.some((x) => x.person_id === h.person_id && x.start === h.start)) add("head_removed", { government: g.number, ministry: m.name, person: h.name, date: h.start });
      }
    }
    for (const m of old.ministries) if (!g.ministries.some((x) => x.id === m.id)) add("ministry_removed", { government: g.number, ministry: m.name });
  }
  const law = (l) => `${l.fiscal_start}|${l.published}`;
  const oldLaws = new Set(before.budget_laws.map(law));
  for (const l of after.budget_laws) if (!oldLaws.has(law(l))) add("budget_law_changed", { fiscal_start: l.fiscal_start, date: l.published });
  // The first collection of a series is not a change in the world, so it is not logged.
  for (const o of after.outcomes) {
    const old = before.outcomes?.find((x) => x.id === o.id);
    if (!old) continue;
    const known = new Map(old.values.map((v) => [v.year, v.value]));
    const added = o.values.filter((v) => !known.has(v.year)).map((v) => v.year);
    const revised = o.values.filter((v) => known.has(v.year) && known.get(v.year) !== v.value).map((v) => v.year);
    if (added.length) add("outcome_added", { outcome: o.id, years: added });
    if (revised.length) add("outcome_revised", { outcome: o.id, years: revised });
  }
  return events;
}

/** Rejects a collection that lost data the previous one had. */
export function assertComplete(before, after) {
  const count = (d) => d.governments.reduce((n, g) => n + g.ministries.reduce((k, m) => k + m.heads.length, 0), 0);
  if (after.governments.length < (before?.governments.length ?? 1)) throw new Error("Fewer governments than the stored dataset");
  if (before && count(after) < count(before) * 0.98) throw new Error(`Ministerial tenures fell from ${count(before)} to ${count(after)}`);
  if (before && after.budget_laws.length < before.budget_laws.length) throw new Error("Fewer budget laws than the stored dataset");
  for (const o of before?.outcomes ?? []) if ((after.outcomes.find((x) => x.id === o.id)?.values.length ?? 0) < o.values.length) throw new Error(`Fewer years of ${o.id} than the stored dataset`);
  if (after.governments.filter((g) => g.active).length !== 1) throw new Error("Expected exactly one government in office");
  for (const g of after.governments) if (g.days < 0 || !g.leaders.length) throw new Error(`Government ${g.number} has invalid dates or no leader`);
}
