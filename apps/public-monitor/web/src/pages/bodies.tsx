import { useEffect, useMemo, useRef, useState } from "react";
import { useSearch } from "wouter";
import { useGetPublicBodies, getGetPublicBodiesQueryKey } from "@workspace/api-client-react";
import type { BodySource, PublicBody } from "@workspace/api-client-react";
import { Search, RotateCcw, RotateCw, ChevronLeft, ChevronRight, ExternalLink, X, Landmark } from "lucide-react";
import { PageHeader, Note, D } from "@/components/shell";
import { Skeleton } from "@/components/ui/skeleton";
import { nf, safeUrl } from "@/lib/snapshot";
import { KINDS, KIND_LABELS, KIND_CAVEATS, STATE_LABELS, clampPage, filterBodies, sourceState } from "@/lib/bodies";

const PAGE = 15;
const fieldCls = "w-full rounded-md border border-input bg-card px-3 py-2 text-sm";
const NA = <span className="text-muted-foreground">לא זמין במקור</span>;

function ExtLink({ url, children, testId }: { url: string | null | undefined; children: React.ReactNode; testId: string }) {
  const safe = safeUrl(url);
  if (!safe) return <span className="text-muted-foreground" data-testid={testId}>קישור לא זמין</span>;
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer" data-testid={testId} className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline">
      {children} <ExternalLink className="h-3.5 w-3.5" aria-hidden /><span className="sr-only">(נפתח בחלון חדש)</span>
    </a>
  );
}

function SourceCard({ s }: { s: BodySource }) {
  const st = STATE_LABELS[sourceState(s)];
  return (
    <li className="space-y-2 rounded-xl border bg-card p-4" data-testid={`card-source-${s.key}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-bold">{s.title}</h3>
        <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${st.cls}`} data-testid={`status-source-${s.key}`}>{st.label}</span>
      </div>
      <p className="rounded-md bg-secondary/60 p-2 text-sm text-secondary-foreground" data-testid={`text-source-note-${s.key}`}>{s.note}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted-foreground">רשומות בתצוגה</dt><dd data-testid={`text-source-count-${s.key}`}>{s.fetched_at ? nf.format(s.count) : NA}</dd>
        <dt className="text-muted-foreground">רשומות שנקראו</dt><dd>{s.source_rows === null ? NA : nf.format(s.source_rows)}</dd>
        <dt className="text-muted-foreground">נאסף</dt><dd><D v={s.fetched_at} time fallback="טרם נאסף" /></dd>
        <dt className="text-muted-foreground">עודכן במקור</dt><dd><D v={s.modified_at} time fallback="לא דווח" /></dd>
        <dt className="text-muted-foreground">ניסיון אחרון</dt><dd><D v={s.last_attempt} time /></dd>
        <dt className="text-muted-foreground">ניסיון הבא</dt><dd><D v={s.next_attempt} time fallback="לא מתוזמן" /></dd>
        <dt className="text-muted-foreground">SHA-256</dt><dd className="hash text-xs">{s.sha256 ?? "—"}</dd>
      </dl>
      {s.error && <p role="status" className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive"><span className="font-semibold">שגיאת איסוף: </span><bdi className="hash">{s.error}</bdi></p>}
      <ExtLink url={s.url} testId={`link-source-${s.key}`}>למקור</ExtLink>
    </li>
  );
}

function DetailPanel({ body, source, missing, onClose }: { body: PublicBody | null; source: BodySource | undefined; missing: boolean; onClose: () => void }) {
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headRef.current?.focus(); }, [body?.id, missing]);
  return (
    <aside aria-labelledby="body-detail-title" className="rounded-xl border-2 border-primary/30 bg-card p-5 lg:sticky lg:top-24" data-testid="panel-body-detail"
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <h2 id="body-detail-title" ref={headRef} tabIndex={-1} className="text-xl font-extrabold outline-none">
          {missing || !body ? "הרשומה אינה זמינה" : body.name}
        </h2>
        <button type="button" onClick={onClose} aria-label="סגירת פרטי הגוף" className="rounded-md p-1 hover:bg-muted" data-testid="button-close-detail"><X className="h-5 w-5" aria-hidden /></button>
      </div>
      {missing || !body ? (
        <p role="status" className="text-sm text-muted-foreground" data-testid="status-body-missing">הגוף שנבחר אינו מופיע בנתונים שנטענו כעת. לא מוצגים פרטים ישנים.</p>
      ) : (
        <div className="space-y-4 text-sm">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
            <dt className="text-muted-foreground">סוג</dt><dd>{KIND_LABELS[body.kind]}</dd>
            <dt className="text-muted-foreground">רשות / גוף אם</dt><dd>{body.authority ?? NA}</dd>
            <dt className="text-muted-foreground">סטטוס במקור</dt><dd>{body.status ?? NA}</dd>
            <dt className="text-muted-foreground">שנת נתונים</dt><dd>{body.data_year === null ? NA : <bdi>{body.data_year}</bdi>}</dd>
            <dt className="text-muted-foreground">תיאור</dt><dd>{body.description ?? NA}</dd>
            <dt className="text-muted-foreground">אתר</dt><dd><ExtLink url={body.website} testId="link-body-website">אתר הגוף</ExtLink></dd>
          </dl>
          <Note tone="warn">{KIND_CAVEATS[body.kind]}</Note>
          <section aria-label="מקור הרשומה" className="space-y-2 border-t pt-3">
            <h3 className="font-bold">מקור הרשומה</h3>
            {source ? (
              <>
                <p className="font-medium">{source.title}</p>
                <p className="rounded-md bg-secondary/60 p-2 text-secondary-foreground" data-testid="text-detail-source-note">{source.note}</p>
                <p>נאסף: <D v={source.fetched_at} time fallback="טרם נאסף" /> · עודכן במקור: <D v={source.modified_at} time fallback="לא דווח" /></p>
                <ExtLink url={source.url} testId="link-detail-source">למקור</ExtLink>
              </>
            ) : <p className="text-muted-foreground">פרטי המקור (<bdi className="hash">{body.source_key}</bdi>) אינם זמינים.</p>}
          </section>
          <p className="text-xs text-muted-foreground">לא מוצגים כאן נתונים כספיים, דירקטורים או דירוגי ביצוע — אלה טרם חוברו.</p>
        </div>
      )}
    </aside>
  );
}

export default function BodiesPage() {
  const q = useGetPublicBodies({ query: { queryKey: getGetPublicBodiesQueryKey(), retryOnMount: false } });
  const d = q.data;
  const [text, setText] = useState("");
  const [kind, setKind] = useState("all");
  const [page, setPage] = useState(0);
  const [selId, setSelId] = useState<string | null>(null);
  // Deep link: ?body=<encoded id>. Applied only when the query value changes, so manual selections are kept.
  const search = useSearch();
  const linkedBody = new URLSearchParams(search).get("body");
  useEffect(() => { if (linkedBody) setSelId(linkedBody); }, [linkedBody]);

  useEffect(() => {
    const prev = document.title;
    document.title = "מדריך גופים ציבוריים · ישראל פרקטלית";
    const meta = document.querySelector('meta[name="description"]');
    const prevDesc = meta?.getAttribute("content") ?? null;
    meta?.setAttribute("content", "מדריך גופים ציבוריים: רשויות מקומיות, חברות ממשלתיות, תאגידים עירוניים ומשרדים — עם מקור, תאריכים וגבולות הכיסוי.");
    return () => { document.title = prev; if (meta && prevDesc !== null) meta.setAttribute("content", prevDesc); };
  }, []);

  const list = useMemo(() => filterBodies(d, text, kind), [d, text, kind]);
  const cur = clampPage(page, list.length, PAGE);
  useEffect(() => { if (cur !== page) setPage(cur); }, [cur, page]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const sourceByKey = useMemo(() => new Map((d?.sources ?? []).map((s) => [s.key, s])), [d]);
  const kindCounts = useMemo(() => {
    const m = new Map<string, number>();
    d?.bodies.forEach((b) => m.set(b.kind, (m.get(b.kind) ?? 0) + 1));
    return m;
  }, [d]);
  const selected = selId ? d?.bodies.find((b) => b.id === selId) ?? null : null;
  const reset = () => { setText(""); setKind("all"); setPage(0); };
  const closeDetails = () => {
    const trigger = selId ? document.querySelector<HTMLButtonElement>(`[data-testid="row-body-${selId}"]`) : null;
    setSelId(null);
    if (trigger) trigger.focus();
    else document.getElementById("bq")?.focus();
  };
  const refreshing = q.isFetching;

  const refreshBtn = (
    <button type="button" onClick={() => void q.refetch()} disabled={refreshing} data-testid="button-refresh-bodies"
      title="קורא שוב את הנתונים השמורים בשרת. אינו מפעיל איסוף מהמקורות."
      className="inline-flex items-center gap-2 rounded-md border border-primary/30 bg-card px-3 py-2 text-sm font-medium text-primary hover:bg-secondary disabled:opacity-60">
      <RotateCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden /> קריאה מחדש של הנתונים השמורים
    </button>
  );

  return (
    <>
      <PageHeader eyebrow="מדריך" title="מדריך גופים ציבוריים">
        רשויות מקומיות, חברות ממשלתיות, תאגידים עירוניים ומשרדי ממשלה — כפי שהם מופיעים במקורות שנאספו. גבולות כל מקור מוצגים לצד הרשומות.
      </PageHeader>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground" data-testid="text-scheduler">
            {d ? (d.scheduler_enabled ? `איסוף אוטומטי כל ${nf.format(d.interval_hours)} שעות, רק כל עוד השרת פועל.` : "איסוף אוטומטי אינו פעיל.") : "מצב תזמון האיסוף אינו ידוע."}
          </p>
          {refreshBtn}
        </div>

        {q.isLoading ? (
          <div aria-busy="true" className="space-y-3"><span className="sr-only">טוען…</span>
            <Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>
        ) : !d ? (
          <div role="alert" className="rounded-xl border border-dashed bg-card p-10 text-center" data-testid="status-bodies-error">
            <Landmark className="mx-auto mb-3 h-8 w-8 text-primary" aria-hidden />
            <p className="font-semibold">מדריך הגופים אינו זמין כרגע.</p>
            <p className="mt-1 text-sm text-muted-foreground">לא מוצגים נתונים חלופיים או לדוגמה.</p>
            <div className="mt-4 flex justify-center">{refreshBtn}</div>
          </div>
        ) : (
          <>
            {q.isError && (
              <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-950" data-testid="status-bodies-cached">
                הקריאה מחדש נכשלה. מוצגים הנתונים שנטענו קודם; ייתכן שאינם מעודכנים. הסינון נשמר.
              </p>
            )}
            <Note>כרגע אין במדריך מדדים כספיים, ייבוא דירקטורים או בעלי תפקידים, ואין דירוגי ביצוע. מספר הרשומות משקף את מה שנאסף, לא מפקד מלא.</Note>

            <section aria-labelledby="h-cov" className="space-y-3">
              <h2 id="h-cov" className="text-xl font-bold">כיסוי ומצב לפי מקור</h2>
              {d.sources.length === 0 ? <p className="text-sm text-muted-foreground">לא דווחו מקורות.</p> : (
                <ul className="grid gap-3 md:grid-cols-2">{d.sources.map((s) => <SourceCard key={s.key} s={s} />)}</ul>
              )}
            </section>

            <div className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-[2fr_1fr_auto] md:items-end">
              <div>
                <label htmlFor="bq" className="mb-1 block text-sm font-medium">חיפוש לפי שם או רשות</label>
                <div className="relative">
                  <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
                  <input id="bq" type="search" value={text} onChange={(e) => { setText(e.target.value); setPage(0); }} className={`${fieldCls} pr-9`} data-testid="input-search-bodies" />
                </div>
              </div>
              <div>
                <label htmlFor="bkind" className="mb-1 block text-sm font-medium">סוג גוף</label>
                <select id="bkind" value={kind} onChange={(e) => { setKind(e.target.value); setPage(0); }} className={fieldCls} data-testid="select-body-kind">
                  <option value="all">כל הסוגים ({nf.format(d.bodies.length)})</option>
                  {KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]} ({nf.format(kindCounts.get(k) ?? 0)})</option>)}
                </select>
              </div>
              <button type="button" onClick={reset} className="inline-flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted" data-testid="button-reset-bodies">
                <RotateCcw className="h-4 w-4" aria-hidden /> איפוס
              </button>
            </div>
            {kind !== "all" && <Note tone="warn">{KIND_CAVEATS[kind as keyof typeof KIND_CAVEATS]}</Note>}

            <div className={`grid gap-6 ${selId ? "lg:grid-cols-[1fr_380px]" : ""}`}>
              <div className="space-y-4">
                {list.length === 0 ? (
                  <div className="rounded-xl border border-dashed bg-card p-10 text-center" data-testid="status-bodies-empty">
                    <p className="font-semibold">{d.bodies.length === 0 ? "טרם נאספו גופים מהמקורות." : "לא נמצאו גופים התואמים לסינון."}</p>
                    {d.bodies.length > 0 && <button type="button" onClick={reset} className="mt-3 text-sm font-medium text-primary underline" data-testid="button-reset-bodies-empty">איפוס הסינון</button>}
                  </div>
                ) : (
                  <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                    {list.slice(cur * PAGE, cur * PAGE + PAGE).map((b) => (
                      <li key={b.id}>
                        <button type="button" onClick={() => setSelId(b.id)} aria-pressed={selId === b.id} data-testid={`row-body-${b.id}`}
                          className={`flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-right transition hover:bg-muted ${selId === b.id ? "bg-secondary" : ""}`}>
                          <span>
                            <span className="block font-semibold">{b.name}</span>
                            <span className="block text-xs text-muted-foreground">{b.authority ?? "רשות לא צוינה"}{b.data_year !== null && <> · <bdi>{b.data_year}</bdi></>}</span>
                          </span>
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">{KIND_LABELS[b.kind]}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <nav aria-label="עימוד גופים" className="flex flex-wrap items-center justify-between gap-3 text-sm">
                  <p aria-live="polite" data-testid="text-bodies-count">{nf.format(list.length)} תוצאות · עמוד {nf.format(cur + 1)} מתוך {nf.format(pages)}</p>
                  <div className="flex gap-2">
                    <button type="button" disabled={cur === 0} onClick={() => setPage(cur - 1)} className="inline-flex items-center gap-1 rounded-md border bg-card px-3 py-1.5 disabled:opacity-40" data-testid="button-prev-bodies"><ChevronRight className="h-4 w-4" aria-hidden /> הקודם</button>
                    <button type="button" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} className="inline-flex items-center gap-1 rounded-md border bg-card px-3 py-1.5 disabled:opacity-40" data-testid="button-next-bodies">הבא <ChevronLeft className="h-4 w-4" aria-hidden /></button>
                  </div>
                </nav>
              </div>
              {selId && (
                <DetailPanel body={selected} missing={!selected} source={selected ? sourceByKey.get(selected.source_key) : undefined} onClose={closeDetails} />
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}
