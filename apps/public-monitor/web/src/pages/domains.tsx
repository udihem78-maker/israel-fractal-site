import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, RotateCw, ChevronDown } from "lucide-react";
import {
  useGetGovernmentDomains, getGetGovernmentDomainsQueryKey,
  useGetPublicBodies, getGetPublicBodiesQueryKey,
  type GovernmentObservation, type GovernmentActivitySource,
} from "@workspace/api-client-react";
import { D, Note, PageHeader } from "@/components/shell";
import { nf, safeUrl } from "@/lib/snapshot";
import { clampPage, KIND_LABELS } from "@/lib/bodies";
import {
  ALL, UNMAPPED, COVERAGE, coverageInfo, coverageCounts, filterDomains, filterObservations,
  isUnmappedObservation, retainSelection, sourceWarnings, unmappedBodies,
  selectReportYear, downloadObservationsCsv,
} from "@/lib/domains";

import { ProcurementCoverage } from "@/components/procurement-coverage";

const PAGE = 20;
const POLL = 60_000;
const NA = <span className="text-muted-foreground">לא ידוע</span>;

function Ext({ href, children, testId }: { href: string | null | undefined; children: ReactNode; testId: string }) {
  const safe = safeUrl(href);
  if (!safe) return <span className="text-muted-foreground" data-testid={testId}>קישור לא זמין</span>;
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer" data-testid={testId} className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline">
      {children}<ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden /><span className="sr-only">(נפתח בלשונית חדשה)</span>
    </a>
  );
}

function CoverageBadge({ c, testId }: { c: string; testId: string }) {
  const i = coverageInfo(c);
  return <span title={i.desc} data-testid={testId} className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${i.cls}`}>{i.label}</span>;
}

function Num({ v }: { v: number | null | undefined }) {
  return v == null ? NA : <bdi>{nf.format(v)}</bdi>;
}

function ObservationRow({ o, ministryName, domainName }: { o: GovernmentObservation; ministryName: (id: string) => string; domainName: (id: string) => string }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-xl border bg-card" data-testid={`card-observation-${o.id}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={`button-observation-${o.id}`}
        className="flex w-full items-start gap-3 p-4 text-start hover:bg-muted/50">
        <div className="flex-1 space-y-1">
          <p className="font-semibold">{o.title}</p>
          <p className="text-xs text-muted-foreground">
            החלטה <bdi className="hash">{o.decision_id}</bdi> · תקופת דיווח <D v={o.period_start} />–<D v={o.period_end} />
          </p>
        </div>
        <span className="shrink-0 rounded-md border bg-secondary/60 px-2 py-0.5 text-xs" data-testid={`text-reported-status-${o.id}`}>
          {o.reported_status ? <>סטטוס מדווח: {o.reported_status}</> : "סטטוס מדווח: לא ידוע"}
        </span>
        <ChevronDown className={`mt-1 h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="space-y-3 border-t p-4 text-sm" data-testid={`detail-observation-${o.id}`}>
          <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-950">
            זהו סטטוס היסטורי לתקופת <D v={o.period_start} />–<D v={o.period_end} /> — אינו דירוג ביצוע ואינו אימות של המצב היום.
          </p>
          {o.description && <p className="whitespace-pre-line">{o.description}</p>}
          <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
            <dt className="text-muted-foreground">גורם אחראי</dt><dd>{o.responsible_unit || NA}</dd>
            <dt className="text-muted-foreground">משימה</dt><dd><bdi className="hash">{o.task_id}</bdi> (שורה <bdi>{o.source_row_id}</bdi>)</dd>
            <dt className="text-muted-foreground">מזהה מקור</dt><dd><bdi>{o.source_key}</bdi></dd>
            <dt className="text-muted-foreground">מועד יעד</dt><dd><D v={o.deadline} fallback="לא ידוע" /></dd>
            <dt className="text-muted-foreground">פורסם</dt><dd><D v={o.published_at} fallback="לא ידוע" /></dd>
            <dt className="text-muted-foreground">עודכן במקור</dt><dd><D v={o.source_updated_at} time fallback="לא ידוע" /></dd>
            <dt className="text-muted-foreground">משרדים</dt>
            <dd>{o.ministry_ids.length ? o.ministry_ids.map(ministryName).join(" · ") : <span className="font-semibold text-amber-900">לא משויך למשרד</span>}</dd>
            <dt className="text-muted-foreground">תחומים</dt>
            <dd>{o.domain_ids.length ? o.domain_ids.map(domainName).join(" · ") : <span className="font-semibold text-amber-900">לא משויך לתחום</span>}</dd>
          </dl>
          <Ext href={o.evidence_url} testId={`link-observation-evidence-${o.id}`}>ראיה במקור</Ext>
        </div>
      )}
    </li>
  );
}

function SourceTable({ sources, schedulerEnabled }: { sources: GovernmentActivitySource[]; schedulerEnabled: boolean }) {
  return (
    <div className="relative overflow-x-auto rounded-xl border bg-card">
      <table className="w-full min-w-[1100px] text-sm" data-testid="table-domain-sources">
        <caption className="p-3 text-start text-sm text-muted-foreground">
          כיסוי מקורות הפעילות. התזמון {schedulerEnabled ? "פעיל" : "אינו פעיל"}, והוא רץ רק כל עוד השרת פועל — כשהשרת כבוי לא מתבצע איסוף, ו״ניסיון הבא״ עשוי לחלוף ללא איסוף.
        </caption>
        <thead className="bg-secondary/60 text-start">
          <tr>
            {["מקור", "כיסוי", "ניסיון אחרון", "הצלחה אחרונה", "ניסיון הבא", "מרווח", "שינוי בקובץ", "תקופה", "רשומות", "שלמות", "שגיאה", "גרסה / SHA-256"].map((h) => (
              <th key={h} scope="col" className="p-2 text-start font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sources.map((s) => (
            <tr key={s.key} className="border-t align-top" data-testid={`row-domain-source-${s.key}`}>
              <th scope="row" className="p-2 text-start font-medium">
                <Ext href={s.url} testId={`link-domain-source-${s.key}`}>{s.title}</Ext>
                {s.running && <span className="ms-2 text-xs text-primary" role="status">באיסוף כעת</span>}
              </th>
              <td className="p-2"><CoverageBadge c={s.coverage} testId={`status-domain-source-${s.key}`} /></td>
              <td className="p-2"><D v={s.last_attempt} time /></td>
              <td className="p-2"><D v={s.last_success} time fallback="טרם הצליח" /></td>
              <td className="p-2"><D v={s.next_attempt} time fallback="לא מתוזמן" /></td>
              <td className="p-2">{s.interval_hours > 0 ? <>כל <bdi>{nf.format(s.interval_hours)}</bdi> שעות</> : "לא מתוזמן"}</td>
              <td className="p-2"><D v={s.modified_at} time fallback="לא ידוע" /></td>
              <td className="p-2">{s.period_start || s.period_end ? <><D v={s.period_start} fallback="?" />–<D v={s.period_end} fallback="?" /></> : NA}</td>
              <td className="p-2" data-testid={`text-domain-source-count-${s.key}`}><Num v={s.count} /></td>
              <td className="p-2">{s.completeness === "complete_resource" ? "משאב מלא" : "לא זמין"}</td>
              <td className="p-2 text-red-800" data-testid={`text-domain-source-error-${s.key}`}>{s.error ?? <span className="text-muted-foreground">אין</span>}</td>
              <td className="p-2 text-xs"><bdi className="hash">{s.connector_version}</bdi><br />{s.sha256 ? <span className="hash">{s.sha256}</span> : NA}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-8" aria-busy="true" data-testid="status-domains-loading">
      {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />)}
    </div>
  );
}

export default function DomainsPage() {
  const qc = useQueryClient();
  const q = useGetGovernmentDomains({ query: { queryKey: getGetGovernmentDomainsQueryKey(), refetchInterval: POLL } });
  const bq = useGetPublicBodies({ query: { queryKey: getGetPublicBodiesQueryKey(), refetchInterval: POLL } });
  const [params, setParams] = useSearchParams();
  const requestedYear = params.get("year") ?? ALL;
  const domain = params.get("domain") ?? ALL;
  const ministry = params.get("ministry") ?? ALL;
  const years = useMemo(() => [...new Set((q.data?.sources ?? []).flatMap((s) => s.report_years ??
    (s.period_start ? [Number(s.period_start.slice(0, 4))] : [])))].sort((a, b) => b - a), [q.data]);
  const year = !q.data || years.some((y) => String(y) === requestedYear) ? requestedYear : ALL;
  const d = useMemo(() => selectReportYear(q.data, year), [q.data, year]);
  const [text, setText] = useState("");
  const [page, setPage] = useState(0);
  const [bodyPage, setBodyPage] = useState(0);
  const [unPage, setUnPage] = useState(0);

  const domainIds = useMemo(() => (d?.domains ?? []).map((x) => x.id), [d]);
  const ministryIds = useMemo(() => (d?.ministries ?? []).map((x) => x.id), [d]);
  const effDomain = d ? retainSelection(domain, domainIds) : domain;
  const effMinistry = d ? retainSelection(ministry, ministryIds) : ministry;

  // Validate only once the catalog is available; loading or a failed initial
  // request must not discard a shared link. Repairs replace, user choices push.
  useEffect(() => {
    if (!q.data) return;
    const next = new URLSearchParams(params);
    for (const [key, value] of [["year", year], ["domain", effDomain], ["ministry", effMinistry]]) {
      if (value === ALL) next.delete(key);
      else next.set(key, value);
    }
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }, [q.data, params, year, effDomain, effMinistry, setParams]);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value === ALL) next.delete(key);
    else next.set(key, value);
    if (next.toString() !== params.toString()) setParams(next);
  };
  const setYear = (value: string) => setFilter("year", value);
  const setDomain = (value: string) => setFilter("domain", value);
  const setMinistry = (value: string) => setFilter("ministry", value);
  // History navigation changes filters too, not just select events.
  useEffect(() => { setPage(0); setUnPage(0); }, [year, effDomain, effMinistry]);

  const names = useMemo(() => {
    const m = new Map((d?.ministries ?? []).map((x) => [x.id, x.name]));
    const dm = new Map((d?.domains ?? []).map((x) => [x.id, x.name]));
    return { m: (id: string) => m.get(id) ?? `מזהה ${id} (לא בקטלוג)`, d: (id: string) => dm.get(id) ?? `מזהה ${id}` };
  }, [d]);

  const obs = useMemo(() => filterObservations(d, effDomain, effMinistry, text), [d, effDomain, effMinistry, text]);
  const domains = useMemo(() => filterDomains(d, effMinistry), [d, effMinistry]);
  const counts = useMemo(() => coverageCounts(d), [d]);
  const unmappedObs = useMemo(() => (d?.observations ?? []).filter(isUnmappedObservation), [d]);
  const ub = useMemo(() => unmappedBodies(d, bq.data), [d, bq.data]);

  const safePage = clampPage(page, obs.length, PAGE);
  const safeBodyPage = clampPage(bodyPage, ub.known.length, PAGE);
  useEffect(() => { if (safePage !== page) setPage(safePage); }, [safePage, page]);
  const safeUnPage = clampPage(unPage, unmappedObs.length, PAGE);
  useEffect(() => { if (safeUnPage !== unPage) setUnPage(safeUnPage); }, [safeUnPage, unPage]);
  useEffect(() => { if (safeBodyPage !== bodyPage) setBodyPage(safeBodyPage); }, [safeBodyPage, bodyPage]);

  const refresh = () => { void qc.refetchQueries({ queryKey: getGetGovernmentDomainsQueryKey() }); void qc.refetchQueries({ queryKey: getGetPublicBodiesQueryKey() }); };

  const header = (
    <PageHeader eyebrow="מעקב לפי תחום" title="תחומי ממשלה ומקורות">
      לכל תחום מוצג מה מחובר אליו בפועל: פעילות מתוארכת, רישום בקטלוג בלבד, נתון היסטורי, מקור חסום או כלום. אין כאן ציונים — רק ראיות עם תאריך.{" "}
      <Link href="/sources" className="font-semibold text-primary underline" data-testid="link-domains-sources">מקורות ומתודולוגיה</Link>
      {" · "}
      <Link href="/bodies" className="font-semibold text-primary underline" data-testid="link-domains-bodies">מדריך הגופים</Link>
    </PageHeader>
  );

  if (q.isLoading) return <>{header}<Skeleton /></>;
  if (!d) {
    return (
      <>{header}
        <div className="mx-auto max-w-6xl px-4 py-8">
          <div role="alert" className="space-y-3 rounded-xl border border-red-300 bg-red-50 p-5 text-red-900" data-testid="status-domains-error">
            <p className="font-semibold">לא ניתן לטעון את נתוני התחומים.</p>
            <button type="button" onClick={refresh} data-testid="button-domains-retry" className="inline-flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm font-medium text-primary">
              <RotateCw className="h-4 w-4" aria-hidden />ניסיון חוזר
            </button>
          </div>
        </div>
      </>
    );
  }

  const pageObs = obs.slice(safePage * PAGE, safePage * PAGE + PAGE);
  const pageBodies = ub.known.slice(safeBodyPage * PAGE, safeBodyPage * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(obs.length / PAGE));
  const pageUn = unmappedObs.slice(safeUnPage * PAGE, safeUnPage * PAGE + PAGE);
  const unPages = Math.max(1, Math.ceil(unmappedObs.length / PAGE));
  const bodyPages = Math.max(1, Math.ceil(ub.known.length / PAGE));

  return (
    <>
      {header}
      <div className="mx-auto max-w-6xl space-y-10 px-4 py-8">
        {(q.isError || bq.isError) && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900" data-testid="status-domains-refresh-error">
            <AlertTriangle className="h-4 w-4" aria-hidden />
            {q.isError ? "רענון נתוני התחומים נכשל; מוצגים הנתונים האחרונים שנטענו." : "רענון מדריך הגופים נכשל; מוצגים הנתונים האחרונים שנטענו."}
            <button type="button" onClick={refresh} className="font-semibold underline" data-testid="button-domains-refresh">ניסיון חוזר</button>
          </div>
        )}

        <Note tone="warn">
          דוחות משרד ראש הממשלה הם מקורות היסטוריים בלבד. חיבור הנתונים היחיד הוא לדוח 2023 (פורסם ביוני 2024); יתר הדוחות מוצגים כמידע על חוסרים בלבד, ללא איסוף או בדיקה אוטומטית. הסטטוס המוצג הוא מה שדווח אז — לא דירוג ביצוע ולא אימות עדכני.
          ערך חסר מוצג כ״לא ידוע״, ולעולם אינו אפס. הדף נטען מחדש כל 60 שניות מהשרת; האיסוף מהמקורות מתבצע רק בזמן שהשרת פועל.
        </Note>

        <ProcurementCoverage />

        <section aria-labelledby="h-coverage" className="space-y-3">
          <h2 id="h-coverage" className="text-xl font-bold">מפת כיסוי</h2>
          <ul className="flex flex-wrap gap-2" data-testid="list-coverage-counts">
            {(Object.keys(COVERAGE) as (keyof typeof COVERAGE)[]).map((k) => (
              <li key={k} className={`rounded-lg border px-3 py-2 text-sm ${COVERAGE[k].cls}`} data-testid={`count-coverage-${k}`}>
                <span className="font-semibold">{COVERAGE[k].label}</span> · <bdi>{nf.format(counts[k])}</bdi> תחומים
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="h-filters" className="space-y-3 rounded-xl border bg-card p-4">
          <h2 id="h-filters" className="text-lg font-bold">סינון</h2>
          <p className="text-xs text-muted-foreground">לשיתוף בחירת השנה, התחום והמשרד, העתיקו את כתובת הדף. החיפוש החופשי ומספר העמוד אינם נכללים בקישור.</p>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">שנת דוח</span>
            <select value={year} onChange={(e) => { setYear(e.target.value); setPage(0); setUnPage(0); }}
              data-testid="select-report-year" className="w-full rounded-md border bg-background p-2">
              <option value={ALL}>כל השנים — מידע היסטורי</option>
              {years.map((y) => <option key={y} value={String(y)}>{y}{q.data?.observations.some((o) => o.period_start.startsWith(String(y)) && o.period_end.startsWith(String(y))) ? "" : " — אין רשומות מאומתות"}</option>)}
            </select>
          </label>
          <p className="text-xs text-muted-foreground">שנים המופיעות רק בכותרת המשאב המשולב אינן מעידות על דוח שנתי נפרד. מזהי משימות אינם מאוחדים בין מקורות או שנים.</p>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="space-y-1 text-sm">
              <span className="font-medium">תחום</span>
              <select value={effDomain} onChange={(e) => { setDomain(e.target.value); setPage(0); }} data-testid="select-domain" className="w-full rounded-md border bg-background p-2">
                <option value={ALL}>כל התחומים</option>
                {d.domains.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                <option value={UNMAPPED}>רשומות ללא תחום</option>
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">משרד (מזהה קטלוג)</span>
              <select value={effMinistry} onChange={(e) => { setMinistry(e.target.value); setPage(0); }} data-testid="select-ministry" className="w-full rounded-md border bg-background p-2">
                <option value={ALL}>כל המשרדים</option>
                {d.ministries.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                <option value={UNMAPPED}>רשומות ללא משרד</option>
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">חיפוש בכותרת, תיאור או מספר החלטה</span>
              <input type="search" value={text} onChange={(e) => { setText(e.target.value); setPage(0); }} data-testid="input-domain-search" className="w-full rounded-md border bg-background p-2" />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">מזהי המשרדים כאן לקוחים מקטלוג משרדי הממשלה ואינם זהים למזהי המשרדים במדריך האנשים (המבוסס על מקור משני).</p>
        </section>

        <section aria-labelledby="h-domains" className="space-y-3">
          <h2 id="h-domains" className="text-xl font-bold">תחומים <span className="text-base font-normal text-muted-foreground">({nf.format(domains.length)})</span></h2>
          {domains.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground" data-testid="empty-domains">אין תחומים תואמים לסינון.</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {domains.map((x) => (
                <li key={x.id} className={`space-y-2 rounded-xl border bg-card p-4 ${effDomain === x.id ? "ring-2 ring-primary" : ""}`} data-testid={`card-domain-${x.id}`}>
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" className="text-start font-bold hover:underline" onClick={() => { setDomain(x.id); setPage(0); }} data-testid={`button-domain-${x.id}`}>{x.name}</button>
                    <CoverageBadge c={x.coverage} testId={`status-domain-coverage-${x.id}`} />
                  </div>
                  <p className="text-sm text-muted-foreground">{x.note}</p>
                  <p className="text-xs">משרדים: {x.ministry_ids.length ? x.ministry_ids.map(names.m).join(" · ") : <span className="text-muted-foreground">אין שיוך</span>}</p>
                  <p className="text-xs">מקורות: {x.source_keys.length ? x.source_keys.map((k, i) => {
                    const src = d.sources.find((s) => s.key === k);
                    return <span key={k}>{i > 0 && " · "}{src ? <Ext href={src.url} testId={`link-domain-${x.id}-source-${k}`}>{src.title}</Ext> : <span className="text-muted-foreground">מקור לא מתואר</span>}</span>;
                  }) : <span className="text-muted-foreground">אין מקור מחובר</span>}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="h-obs" className="space-y-3">
          <h2 id="h-obs" className="text-xl font-bold">תצפיות היסטוריות <span className="text-base font-normal text-muted-foreground" data-testid="text-observation-count">({nf.format(obs.length)})</span></h2>
          <button type="button" disabled={obs.length === 0} onClick={() => downloadObservationsCsv(obs, q.data!, {
            year, domain: effDomain, ministry: effMinistry, search: text,
          })}
            data-testid="button-export-observations" aria-describedby="export-observations-note"
            className="rounded-md border bg-card px-3 py-2 text-sm font-medium text-primary disabled:cursor-not-allowed disabled:opacity-50">
            הורדת CSV — {nf.format(obs.length)} רשומות
          </button>
          <p id="export-observations-note" className="text-xs text-muted-foreground">
            כל הרשומות המסוננות שכבר נטענו, מכל העמודים — ללא איסוף נוסף. הקובץ כולל מקורות, קישורי ראיה ותאריכים, ובכל שורה גם את תנאי הסינון (שנה, תחום, משרד וחיפוש) ומועד הייצוא ב־UTC. מועד הייצוא אינו מועד האיסוף או תקופת הדיווח. המידע היסטורי ואינו אימות של המצב היום; תאריך איסוף אינו תאריך הפעילות.
          </p>
          {obs.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground" data-testid="empty-observations">אין תצפיות מתוארכות לסינון הנוכחי. היעדר תצפית אינו מעיד על היעדר פעילות.</p>
          ) : (
            <>
              <ul className="space-y-2">{pageObs.map((o) => <ObservationRow key={o.id} o={o} ministryName={names.m} domainName={names.d} />)}</ul>
              <nav aria-label="דפדוף תצפיות" className="flex items-center justify-center gap-3 text-sm">
                <button type="button" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} className="rounded-md border px-3 py-1 disabled:opacity-50" data-testid="button-obs-prev">הקודם</button>
                <span data-testid="text-obs-page">עמוד <bdi>{safePage + 1}</bdi> מתוך <bdi>{pages}</bdi></span>
                <button type="button" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)} className="rounded-md border px-3 py-1 disabled:opacity-50" data-testid="button-obs-next">הבא</button>
              </nav>
            </>
          )}
        </section>

        <section aria-labelledby="h-unmapped" className="space-y-3 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/40 p-4">
          <h2 id="h-unmapped" className="text-xl font-bold">לא משויכים</h2>
          <p className="text-sm text-muted-foreground">רשומות וגופים שלא שויכו לתחום או למשרד. השיוך נעשה רק לאחר אימות מזהים — לכן גופי המדריך הקיימים נותרים כאן בכוונה.</p>
          <h3 className="font-semibold">תצפיות ללא שיוך <span data-testid="text-unmapped-observation-count">({nf.format(unmappedObs.length)})</span></h3>
          {unmappedObs.length === 0 ? <p className="text-sm text-muted-foreground">אין.</p> : (
            <ul className="space-y-1 text-sm" data-testid="list-unmapped-observations">
              {pageUn.map((o) => <li key={o.id} data-testid={`row-unmapped-observation-${o.id}`}>{o.title} · <Ext href={o.evidence_url} testId={`link-unmapped-evidence-${o.id}`}>ראיה</Ext></li>)}
            </ul>
          )}
          {unPages > 1 && (
            <nav aria-label="דפדוף תצפיות ללא שיוך" className="flex items-center gap-3 text-sm">
              <button type="button" disabled={safeUnPage === 0} onClick={() => setUnPage(safeUnPage - 1)} className="rounded-md border px-3 py-1 disabled:opacity-50" data-testid="button-unmapped-prev">הקודם</button>
              <span data-testid="text-unmapped-page">עמוד <bdi>{safeUnPage + 1}</bdi> מתוך <bdi>{unPages}</bdi></span>
              <button type="button" disabled={safeUnPage >= unPages - 1} onClick={() => setUnPage(safeUnPage + 1)} className="rounded-md border px-3 py-1 disabled:opacity-50" data-testid="button-unmapped-next">הבא</button>
            </nav>
          )}
          <h3 className="font-semibold">גופים ללא שיוך <span data-testid="text-unmapped-body-count">({nf.format(d.unmapped_body_ids.length)})</span></h3>
          {bq.isLoading ? <div className="h-16 animate-pulse rounded-md bg-muted" /> : (
            <>
              {pageBodies.length > 0 && (
                <ul className="grid gap-1 text-sm sm:grid-cols-2" data-testid="list-unmapped-bodies">
                  {pageBodies.map((b) => (
                    <li key={b.id} data-testid={`row-unmapped-body-${b.id}`}>
                      <Link href={`/bodies?body=${encodeURIComponent(b.id)}`} className="text-primary hover:underline" data-testid={`link-unmapped-body-${b.id}`}>{b.name}</Link>
                      <span className="text-muted-foreground"> · {KIND_LABELS[b.kind] ?? b.kind}</span>
                    </li>
                  ))}
                </ul>
              )}
              {bodyPages > 1 && (
                <nav aria-label="דפדוף גופים" className="flex items-center gap-3 text-sm">
                  <button type="button" disabled={safeBodyPage === 0} onClick={() => setBodyPage(safeBodyPage - 1)} className="rounded-md border px-3 py-1 disabled:opacity-50" data-testid="button-bodies-prev">הקודם</button>
                  <span>עמוד <bdi>{safeBodyPage + 1}</bdi> מתוך <bdi>{bodyPages}</bdi></span>
                  <button type="button" disabled={safeBodyPage >= bodyPages - 1} onClick={() => setBodyPage(safeBodyPage + 1)} className="rounded-md border px-3 py-1 disabled:opacity-50" data-testid="button-bodies-next">הבא</button>
                </nav>
              )}
              {ub.missing.length > 0 && (
                <p className="text-sm text-amber-900" data-testid="text-unmapped-missing">{nf.format(ub.missing.length)} מזהים אינם נמצאים במדריך הגופים שנטען כעת.</p>
              )}
            </>
          )}
          <Link href="/bodies" className="inline-block text-sm font-semibold text-primary underline" data-testid="link-unmapped-bodies">לעיון במדריך הגופים</Link>
        </section>

        <section aria-labelledby="h-sources" className="space-y-3">
          <h2 id="h-sources" className="text-xl font-bold">מקורות פעילות</h2>
          <SourceTable sources={d.sources} schedulerEnabled={d.scheduler_enabled} />
          {d.sources.map((s) => (
            <div key={s.key} className="space-y-1" data-testid={`warnings-source-${s.key}`}>
              <p className="text-sm font-semibold">{s.title}</p>
              <p className="text-sm text-muted-foreground">{s.note}</p>
              <ul className="list-inside list-disc text-sm text-amber-950">{sourceWarnings(s).map((w) => <li key={w}>{w}</li>)}</ul>
            </div>
          ))}
          {bq.data && (
            <details className="rounded-xl border bg-card p-3 text-sm">
              <summary className="cursor-pointer font-semibold">מצב מקורות מדריך הגופים</summary>
              <ul className="mt-2 space-y-1">
                {bq.data.sources.map((s) => (
                  <li key={s.key} data-testid={`row-body-source-${s.key}`}>
                    <Ext href={s.url} testId={`link-body-source-${s.key}`}>{s.title}</Ext> · ניסיון אחרון <D v={s.last_attempt} time /> · נאסף <D v={s.fetched_at} time fallback="טרם" /> · הבא <D v={s.next_attempt} time fallback="לא מתוזמן" />
                    {s.error && <span className="text-red-800"> · שגיאה: {s.error}</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section aria-labelledby="h-catalog" className="space-y-3">
          <h2 id="h-catalog" className="text-xl font-bold">מקור הקטלוג</h2>
          <p className="text-sm">
            <Ext href={d.catalog_url} testId="link-catalog">קטלוג משרדי הממשלה</Ext> · נצפה ב־<D v={d.catalog_observed_on} />
          </p>
          <p className="text-sm text-muted-foreground" data-testid="text-catalog-note">{d.catalog_note}</p>
          <div className="relative overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[700px] text-sm" data-testid="table-catalog-ministries">
              <caption className="sr-only">משרדים וגופים בקטלוג</caption>
              <thead className="bg-secondary/60"><tr>{["שם", "סוג", "נצפה", "בתוקף מ", "בתוקף עד", "ראיה"].map((h) => <th key={h} scope="col" className="p-2 text-start">{h}</th>)}</tr></thead>
              <tbody>
                {d.ministries.map((m) => (
                  <tr key={m.id} className="border-t" data-testid={`row-catalog-${m.id}`}>
                    <th scope="row" className="p-2 text-start font-medium">{m.name}</th>
                    <td className="p-2">{m.kind === "ministry" ? "משרד" : "גוף"}</td>
                    <td className="p-2"><D v={m.observed_on} /></td>
                    <td className="p-2"><D v={m.valid_from} fallback="לא ידוע" /></td>
                    <td className="p-2"><D v={m.valid_to} fallback="לא ידוע" /></td>
                    <td className="p-2"><Ext href={m.evidence_url} testId={`link-ministry-evidence-${m.id}`}>עמוד רשמי</Ext></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
