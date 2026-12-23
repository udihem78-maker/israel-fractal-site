import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "wouter";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, RotateCw } from "lucide-react";
import { getGetGovernmentHistoryQueryKey, useGetGovernmentHistory, type GovernmentHistory, type HistoricalGovernment, type HistoricalMinistry } from "@workspace/api-client-react";
import { D, Note, PageHeader } from "@/components/shell";
import { Skeleton } from "@/components/ui/skeleton";
import { heCollator, nf, safeUrl } from "@/lib/snapshot";
import { COMPARISON_ROWS, MAX_COMPARED, WITHHELD, describeChange, duration, governmentName, governmentsCsv, leaderNames, parseSelection, sortGovernments, type SortKey } from "@/lib/governments";

const NA = <span className="text-muted-foreground">אין נתון</span>;
const fieldCls = "rounded-md border border-input bg-card px-3 py-2 text-sm";
const COMPONENTS = [
  { key: "tenure", label: "משך כהונה" },
  { key: "continuity", label: "רציפות שרים" },
  { key: "budget", label: "תקציב מאושר" },
] as const;

function Card({ id, title, children, action }: { id: string; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-4 rounded-xl border bg-card p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 id={id} className="text-xl font-bold">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

function Meter({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-2">
      <bdi className="w-9 shrink-0 font-semibold tabular-nums">{nf.format(value)}</bdi>
      <span className="h-3 min-w-24 flex-1 rounded-sm bg-muted" aria-hidden><span className="block h-full rounded-e bg-[#1F74AD]" style={{ width: `${value}%` }} /></span>
    </span>
  );
}

function CompareTable({ list }: { list: HistoricalGovernment[] }) {
  const cell = (v: ReactNode) => v ?? NA;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm" data-testid="table-compare">
        <caption className="sr-only">השוואה בין הממשלות שנבחרו</caption>
        <thead className="bg-muted/60"><tr><th scope="col" className="p-3 text-start">נתון</th>{list.map((g) => <th key={g.number} scope="col" className="min-w-36 p-3 text-start">{governmentName(g.number)}</th>)}</tr></thead>
        <tbody>
          <tr className="border-t bg-secondary/40 font-semibold"><th scope="row" className="p-3 text-start">מדד יציבות ורציפות</th>
            {list.map((g) => <td key={g.number} className="p-3">{g.index.score === null ? <span className="font-normal text-muted-foreground">{g.index.withheld && WITHHELD[g.index.withheld]}</span> : <bdi>{nf.format(g.index.score)}</bdi>}</td>)}</tr>
          {COMPONENTS.map((c) => (
            <tr key={c.key} className="border-t"><th scope="row" className="p-3 text-start font-medium">{c.label} <span className="text-xs text-muted-foreground">(0 עד 100)</span></th>
              {list.map((g) => { const v = g.index.components[c.key]; return <td key={g.number} className="p-3">{v === null ? NA : <bdi>{nf.format(v)}</bdi>}</td>; })}</tr>
          ))}
          {COMPARISON_ROWS.map((r) => (
            <tr key={r.label} className="border-t"><th scope="row" className="p-3 text-start font-medium">{r.label}{r.note && <span className="block text-xs font-normal text-muted-foreground">{r.note}</span>}</th>
              {list.map((g) => <td key={g.number} className="p-3">{cell(r.value(g))}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Governments({ d, selected, setSelected }: { d: GovernmentHistory; selected: number[]; setSelected: (n: number[]) => void }) {
  const [sort, setSort] = useState<SortKey>("number");
  const list = useMemo(() => sortGovernments(d.governments, sort), [d, sort]);
  const chosen = d.governments.filter((g) => selected.includes(g.number)).sort((a, b) => b.number - a.number);
  const toggle = (n: number) => setSelected(selected.includes(n) ? selected.filter((x) => x !== n) : [...selected, n]);
  const download = () => {
    const url = URL.createObjectURL(new Blob([governmentsCsv(d)], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `governments_${d.country}_${d.as_of}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <>
      <Card id="h-compare" title="השוואה זו מול זו">
        {chosen.length ? <CompareTable list={chosen} /> : <p className="text-sm text-muted-foreground" data-testid="text-no-selection">סמנו ממשלות ברשימה שלמטה כדי להשוות ביניהן.</p>}
      </Card>
      <Card id="h-all" title="כל הממשלות" action={
        <button type="button" onClick={download} data-testid="button-csv" className="inline-flex items-center gap-2 rounded-md border border-primary/30 px-3 py-2 text-sm font-medium text-primary hover:bg-secondary"><Download className="h-4 w-4" aria-hidden /> הורדת הטבלה (CSV)</button>}>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label htmlFor="gsort" className="font-medium">מיון</label>
          <select id="gsort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={fieldCls} data-testid="select-sort">
            <option value="number">מהחדשה לישנה</option><option value="score">לפי המדד</option>
            {COMPONENTS.map((c) => <option key={c.key} value={c.key}>לפי {c.label}</option>)}
          </select>
          <span className="text-muted-foreground" role="status">נבחרו {selected.length} מתוך {MAX_COMPARED}</span>
          {selected.length > 0 && <button type="button" onClick={() => setSelected([])} className="font-medium text-primary underline underline-offset-2">ניקוי הבחירה</button>}
        </div>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm" data-testid="table-governments">
            <caption className="sr-only">מדד יציבות ורציפות ומרכיביו לכל ממשלה</caption>
            <thead className="bg-muted/60"><tr>
              <th scope="col" className="p-3"><span className="sr-only">בחירה להשוואה</span></th>
              <th scope="col" className="p-3 text-start">ממשלה</th><th scope="col" className="p-3 text-start">משך</th>
              <th scope="col" className="min-w-48 p-3 text-start">מדד (0 עד 100)</th>
              {COMPONENTS.map((c) => <th key={c.key} scope="col" className="p-3 text-start">{c.label}</th>)}
            </tr></thead>
            <tbody>{list.map((g) => {
              const on = selected.includes(g.number);
              return (
                <tr key={g.number} className={`border-t ${on ? "bg-secondary/60" : ""}`} data-testid={`row-government-${g.number}`}>
                  <td className="p-3"><input type="checkbox" className="h-4 w-4" checked={on} disabled={!on && selected.length >= MAX_COMPARED} onChange={() => toggle(g.number)} aria-label={`השוואת ${governmentName(g.number)}`} /></td>
                  <th scope="row" className="min-w-52 p-3 text-start font-medium">{governmentName(g.number)}{g.active && <span className="ms-2 rounded-full border bg-card px-2 py-0.5 text-xs">מכהנת</span>}
                    <span className="block text-xs font-normal text-muted-foreground">{leaderNames(g)} · <D v={g.start} /></span></th>
                  <td className="whitespace-nowrap p-3">{duration(g.days)}</td>
                  <td className="p-3">{g.index.score === null ? <span className="text-muted-foreground">{g.index.withheld && WITHHELD[g.index.withheld]}</span> : <Meter value={g.index.score} />}</td>
                  {COMPONENTS.map((c) => { const v = g.index.withheld ? null : g.index.components[c.key]; return <td key={c.key} className="p-3 tabular-nums">{v === null ? <span className="text-muted-foreground" aria-label="אין נתון">–</span> : <bdi>{nf.format(v)}</bdi>}</td>; })}
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function BudgetTip({ active, payload }: { active?: boolean; payload?: { payload: HistoricalMinistry["budget"][number] }[] }) {
  const b = active ? payload?.[0]?.payload : null;
  if (!b) return null;
  return <div dir="rtl" className="rounded-md border bg-card px-3 py-2 text-[13px]"><div className="font-semibold">{b.year} · {b.title}</div><div>{nf.format(b.share_of_state_pct ?? 0)}% מתקציב המדינה</div></div>;
}

const billions = (v: number | null) => (v === null ? NA : <bdi>{nf.format(Number((v / 1e9).toFixed(2)))}</bdi>);

function Ministries({ d, id, setId }: { d: GovernmentHistory; id: number; setId: (n: number) => void }) {
  const list = useMemo(() => [...d.ministries].sort((a, b) => Number(b.active) - Number(a.active) || heCollator.compare(a.name, b.name)), [d]);
  const m = d.ministries.find((x) => x.category_id === id) ?? list[0];
  const terms = d.governments.flatMap((g) => g.ministries.filter((x) => x.category_id === m.category_id).map((x) => ({ g, x }))).reverse();
  const facts: [string, ReactNode][] = [
    ["עמדו בראש המשרד", `${nf.format(m.heads)} שרים`],
    ["כהונה חציונית של שר", m.median_head_days === null ? NA : duration(m.median_head_days)],
    ["רציפות שרים (0 עד 100)", m.continuity === null ? NA : nf.format(m.continuity)],
    [`שאילתות שנענו בתוך ${d.method.answer_window_days} יום`, m.questions.answered_in_window_pct === null ? NA : `${nf.format(m.questions.answered_in_window_pct)}% מתוך ${nf.format(m.questions.questions)}`],
  ];
  return (
    <>
      <Card id="h-ministry" title={`תחום ${m.name}`} action={
        <div className="flex items-center gap-2 text-sm"><label htmlFor="gmin" className="font-medium">תחום</label>
          <select id="gmin" value={m.category_id} onChange={(e) => setId(Number(e.target.value))} className={fieldCls} data-testid="select-ministry">
            <optgroup label="קיימים בממשלה המכהנת">{list.filter((x) => x.active).map((x) => <option key={x.category_id} value={x.category_id}>{x.name}</option>)}</optgroup>
            <optgroup label="היסטוריים">{list.filter((x) => !x.active).map((x) => <option key={x.category_id} value={x.category_id}>{x.name}</option>)}</optgroup>
          </select></div>}>
        <p className="text-sm text-muted-foreground">קיבוץ התחומים והשמות הוא של הכנסת. שר ראשון רשום מ-<D v={m.first} />, בסך הכול {nf.format(m.years)} שנים עם שר בראש המשרד.</p>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{facts.map(([k, v]) => <div key={k} className="rounded-lg border p-3"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-lg font-bold">{v}</dd></div>)}</dl>
      </Card>
      {m.budget.length > 0 && (
        <Card id="h-budget" title="חלק המשרד בתקציב המדינה">
          <p className="text-sm text-muted-foreground">אחוז מהתקציב המעודכן בכל שנה. סעיף המשרד בלבד, בלי תקציבי פיתוח נפרדים. האחוז מאפשר השוואה בין שנים בלי תיקון לאינפלציה.</p>
          <div dir="ltr" className="h-[240px]" aria-hidden>
            <ResponsiveContainer width="100%" height="100%" debounce={0}>
              <BarChart data={m.budget} margin={{ top: 8, left: 0, right: 8 }} barCategoryGap={2}>
                <CartesianGrid stroke="#e1e7f0" vertical={false} />
                <XAxis dataKey="year" tick={{ fontSize: 13, fill: "#3d4a63" }} minTickGap={24} />
                <YAxis tick={{ fontSize: 13, fill: "#3d4a63" }} width={44} unit="%" />
                <Tooltip content={<BudgetTip />} cursor={{ fill: "#e1e7f0", opacity: 0.5 }} isAnimationActive={false} />
                <Bar dataKey="share_of_state_pct" fill="#1F74AD" isAnimationActive={false} maxBarSize={22} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="text-sm"><summary className="cursor-pointer font-medium text-primary">טבלת התקציב, במיליארדי ש"ח נומינליים</summary>
            <div className="mt-2 overflow-x-auto"><table className="w-full border"><caption className="sr-only">תקציב המשרד לפי שנה</caption>
              <thead className="bg-muted/60"><tr>{["שנה", "שם הסעיף", "מקורי", "מעודכן", "ביצוע"].map((h) => <th key={h} scope="col" className="p-2 text-start">{h}</th>)}</tr></thead>
              <tbody>{[...m.budget].reverse().map((b) => <tr key={`${b.year}-${b.code}`} className="border-t"><td className="p-2"><bdi>{b.year}</bdi></td><td className="p-2">{b.title}</td><td className="p-2">{billions(b.allocated)}</td><td className="p-2">{billions(b.revised)}</td><td className="p-2">{billions(b.executed)}</td></tr>)}</tbody></table></div></details>
        </Card>
      )}
      <Card id="h-heads" title="שרים לפי ממשלה">
        <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm" data-testid="table-heads">
          <caption className="sr-only">השרים שעמדו בראש המשרד בכל ממשלה</caption>
          <thead className="bg-muted/60"><tr>{["ממשלה", "שם המשרד", "שרים", "ביצוע תקציב"].map((h) => <th key={h} scope="col" className="p-3 text-start">{h}</th>)}</tr></thead>
          <tbody>{terms.map(({ g, x }) => <tr key={x.id} className="border-t align-top"><th scope="row" className="whitespace-nowrap p-3 text-start font-medium">{governmentName(g.number)}</th><td className="p-3">{x.name}</td>
            <td className="p-3"><ul className="space-y-1">{x.heads.map((h) => <li key={`${h.person_id}-${h.start}`}>{h.name} <span className="text-xs text-muted-foreground"><D v={h.start} /> עד <D v={h.end} fallback="היום" /></span></li>)}</ul></td>
            <td className="p-3">{x.execution_pct === null ? NA : <bdi>{nf.format(x.execution_pct)}%</bdi>}</td></tr>)}</tbody>
        </table></div>
      </Card>
    </>
  );
}

function Method({ d }: { d: GovernmentHistory }) {
  return (
    <Card id="h-method" title="איך המדד מחושב, ומה הוא לא אומר">
      <p>המדד הוא ממוצע פשוט של שלושה מרכיבים, שקיימים לכל הממשלות מ-1949. כל מרכיב נע בין 0 ל-100 לפי סולם קבוע, ולכן ציון של ממשלה לא משתנה כשנוספת ממשלה חדשה.</p>
      <ul className="list-disc space-y-2 ps-5">
        <li><strong>משך כהונה:</strong> ימי הכהונה מתוך קדנציה של ארבע שנים, עד 100. הכהונה נספרת עד השבעת הממשלה הבאה, כולל ממשלת מעבר.</li>
        <li><strong>רציפות שרים:</strong> הסיכוי שמשרד יעבור שנה בלי שיתחלף השר שבראשו, לפי קצב החילופים בפועל. ממלאי מקום ושרים נוספים לא נספרים כחילופים.</li>
        <li><strong>תקציב מאושר:</strong> חלק מימי הכהונה שבהם כבר פורסם ברשומות חוק תקציב לשנה מלאה. תקציב ביניים לא נחשב.</li>
      </ul>
      <Note tone="warn">המדד מתאר יציבות ורציפות. הוא לא מודד את איכות המדיניות, מצב הכלכלה, הביטחון או שביעות הרצון. ממשלה יורשת גם מצב שקודמתה יצרה, למשל שנה שהתחילה בלי תקציב. לממשלה מכהנת המדד מוצג רק אחרי {nf.format(d.method.min_active_days)} ימים.</Note>
      <p className="text-sm text-muted-foreground">צמיחה, אבטלה ואינפלציה מתארות את תקופת הכהונה ולא את השפעת הממשלה: הן מושפעות גם ממשברים עולמיים, ממלחמות ומהחלטות של ממשלות קודמות. לכל שנה יש ערך אחד, ולכן ממשלות שהתחלפו באמצע שנה חולקות אותו לפי ימי הכהונה. הגדרת האבטלה השתנתה לאורך השנים, ולכן השוואה בין תקופות רחוקות היא בקירוב. הנתון מוצג רק כשהוא מכסה לפחות 75% מהכהונה.</p>
      <p className="text-sm text-muted-foreground">ביצוע תקציב ושאילתות מוצגים בנפרד ולא נכנסים למדד, כי אין להם נתונים לכל השנים. נתון חסר מסומן "אין נתון" ולא נספר כאפס.</p>
      <ul className="space-y-1 text-sm">{d.sources.map((s) => { const url = safeUrl(s.url); const licence = safeUrl(s.license_url); return <li key={s.id}>{url ? <a href={url} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2">{s.name}</a> : s.name}: {s.covers}. <span className="text-muted-foreground">תנאי שימוש: {licence ? <a href={licence} target="_blank" rel="license noopener noreferrer" className="underline underline-offset-2">{s.license}</a> : s.license}.</span></li>; })}</ul>
      <p className="text-sm text-muted-foreground">העיבוד, המדד והממוצעים הם של הלוח הזה. מפרסמי הנתונים לא בדקו אותם ולא נתנו להם חסות. מצאתם טעות? <a href="https://github.com/udihem78-maker/israel-fractal-site/issues" target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2">אפשר לדווח כאן</a>.</p>
      <details className="text-sm"><summary className="cursor-pointer font-medium text-primary">תיקונים והערות על נתוני המקור ({nf.format(d.data_notes.length)})</summary><ul dir="ltr" className="mt-2 list-disc space-y-1 ps-5 text-start">{d.data_notes.map((n) => <li key={n}>{n}</li>)}</ul></details>
    </Card>
  );
}

export default function GovernmentsPage() {
  const q = useGetGovernmentHistory({ query: { queryKey: getGetGovernmentHistoryQueryKey(), retryOnMount: false } });
  const d = q.data;
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "ministries" ? "ministries" : "governments";
  const patch = (values: Record<string, string | null>) => setParams((old) => {
    const next = new URLSearchParams(old);
    for (const [k, v] of Object.entries(values)) if (v === null) next.delete(k); else next.set(k, v);
    return next;
  }, { replace: true });
  // First visit: the three latest governments with an index. An explicit empty selection is kept.
  const selected = useMemo(() => {
    if (!d) return [];
    const raw = params.get("compare");
    return raw === null ? d.governments.filter((g) => g.index.score !== null).slice(-3).map((g) => g.number) : parseSelection(raw, d.governments.map((g) => g.number));
  }, [d, params]);

  useEffect(() => {
    const previous = document.title;
    document.title = "השוואת ממשלות ומשרדים · ישראל פרקטלית";
    return () => { document.title = previous; };
  }, []);

  return (
    <>
      <PageHeader eyebrow="השוואה" title="כל ממשלות ישראל ומשרדיהן">
        ממשלות, שרים ומשרדים מ-1948 ועד היום, עם מדד אחיד שמאפשר להשוות ביניהם ונתונים מהכנסת, מתקציב המדינה ומהבנק העולמי.
      </PageHeader>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        {q.isLoading ? <div aria-busy="true" className="space-y-3"><span className="sr-only">טוען…</span><Skeleton className="h-24 w-full" /><Skeleton className="h-96 w-full" /></div>
          : !d ? (
            <div role="alert" className="rounded-xl border border-dashed bg-card p-10 text-center" data-testid="status-governments-error">
              <p className="font-semibold">נתוני הממשלות אינם זמינים כרגע.</p><p className="mt-1 text-sm text-muted-foreground">לא מוצגים נתונים חלופיים.</p>
              <button type="button" onClick={() => void q.refetch()} disabled={q.isFetching} className="mt-4 inline-flex items-center gap-2 rounded-md border border-primary/30 px-3 py-2 text-sm font-medium text-primary"><RotateCw className="h-4 w-4" aria-hidden /> ניסיון נוסף</button>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground" data-testid="text-as-of">הנתונים נכונים ל-<D v={d.as_of} />. שינוי אחרון במקורות זוהה ב-<D v={d.source_changed_on} />.</p>
              <div role="group" aria-label="תצוגה" className="inline-flex rounded-lg border bg-card p-1">
                {([["governments", "ממשלות"], ["ministries", "משרדים"]] as const).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={view === k} onClick={() => patch({ view: k === "governments" ? null : k })} data-testid={`button-view-${k}`}
                    className={`rounded-md px-4 py-2 text-sm font-semibold ${view === k ? "bg-primary text-primary-foreground" : "text-primary hover:bg-secondary"}`}>{label}</button>
                ))}
              </div>
              {view === "governments"
                ? <Governments d={d} selected={selected} setSelected={(n) => patch({ compare: n.join(",") })} />
                : <Ministries d={d} id={Number(params.get("ministry") ?? 28)} setId={(n) => patch({ ministry: String(n) })} />}
              <Method d={d} />
              <Card id="h-changes" title="יומן שינויים">
                {d.changes.length ? <ul className="space-y-2 text-sm">{d.changes.slice(0, 50).map((c, i) => <li key={i}><D v={c.detected_on} />: {describeChange(c)}</li>)}</ul>
                  : <p className="text-sm text-muted-foreground">עדיין לא זוהו שינויים מאז האיסוף הראשון.</p>}
              </Card>
            </>
          )}
      </div>
    </>
  );
}
