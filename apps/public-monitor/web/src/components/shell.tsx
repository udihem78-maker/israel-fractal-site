import { useEffect, useState, type ReactNode } from "react";
import { AuthControls, authEnabled } from "./auth-gate";
import { Link, useLocation } from "wouter";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { getGetPublicSnapshotQueryKey, useGetPublicSnapshot, useGetMonitorSyncStatus, getGetMonitorSyncStatusQueryKey } from "@workspace/api-client-react";
import { fmtDate, isPartialUpdate, safeUrl } from "@/lib/snapshot";

const NAV = [
  { href: "/", label: "סקירה" },
  { href: "/governments", label: "השוואת ממשלות" },
  { href: "/directory", label: "אנשים ומשרדים" },
  { href: "/bodies", label: "גופים ציבוריים" },
  { href: "/domains", label: "תחומי ממשלה" },
  { href: "/analysis", label: "ניתוח כיסוי" },
  { href: "/sources", label: "מקורות ומתודולוגיה" },
];

export function ReloadButton() {
  const qc = useQueryClient();
  // Observe activity without starting a request when the error button mounts.
  const isFetching = useIsFetching({ queryKey: getGetPublicSnapshotQueryKey() }) > 0;
  return (
    <button
      type="button"
      data-testid="button-reload-snapshot"
      onClick={() => { void qc.refetchQueries({ queryKey: getGetPublicSnapshotQueryKey() }); void qc.refetchQueries({ queryKey: getGetMonitorSyncStatusQueryKey() }); }}
      disabled={isFetching}
      title="טוען שוב את העותק התקין האחרון השמור בשרת. אינו מפעיל איסוף מהמקורות החיצוניים."
      className="button"
    >
      טעינה מחדש של העותק השמור
      <span className="sr-only">(אינו מסנכרן מול המקור החיצוני)</span>
    </button>
  );
}

export function CaveatBar() {
  const q = useGetPublicSnapshot();
  const status = useGetMonitorSyncStatus({ query: { queryKey: getGetMonitorSyncStatusQueryKey(), refetchInterval: 30_000 } });
  const s = q.data;
  return (
    <div role="note" data-testid="banner-caveat">
      <p className="py-2 text-xs">
        <strong className="text-signal">עותק נתונים שמור, לא אומת באופן עצמאי.</strong>{" "}
        אין לראות בו רשימת מינויים נוכחית מאומתת.{" "}
        {s && <>נאסף ב-<bdi>{fmtDate(s.fetched_at)}</bdi>.{" "}</>}
        {status.isError && <span role="status">מצב העדכון אינו זמין כרגע.{" "}</span>}
        {status.data?.last_error && <span role="status">{isPartialUpdate(status.data)
          ? "העדכון האחרון חלקי: רישומי ההצבעות לא עודכנו."
          : "העדכון האחרון לא הושלם; נשמר העותק התקין האחרון."}{" "}</span>}
        <Link href="/sources" className="text-link" data-testid="link-caveat-sources">מה הנתונים אינם כוללים</Link>
      </p>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const q = useGetPublicSnapshot();
  const s = q.data;
  const repo = safeUrl(s?.repository);
  useEffect(() => setMenuOpen(false), [loc]);
  return (
    <div className="flex min-h-[100dvh] flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:right-3 focus:top-3 focus:z-[100] focus:bg-ink focus:px-4 focus:py-2 focus:text-background">
        דילוג לתוכן הראשי
      </a>
      <div className="border-b bg-paper">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4">
          <CaveatBar />
          {/* Kept out of the header: beside seven links they do not fit on one row. */}
          {authEnabled && <div className="py-2"><AuthControls /></div>}
        </div>
      </div>
      <header className="sticky top-0 z-40 border-b border-ink bg-background">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-4 lg:flex-nowrap">
          <Link href="/" className="display whitespace-nowrap py-3 text-2xl font-bold" data-testid="link-home">ישראל פרקטלית</Link>
          <button type="button" className="button ms-auto lg:hidden" aria-expanded={menuOpen} aria-controls="main-nav" onClick={() => setMenuOpen(!menuOpen)} data-testid="button-menu">
            {menuOpen ? "סגירה" : "תפריט"}
          </button>
          <nav id="main-nav" aria-label="ניווט ראשי" className={`${menuOpen ? "block" : "hidden"} w-full pb-4 lg:block lg:w-auto lg:flex-1 lg:pb-0`}>
            <ul className="lg:flex lg:justify-end">
              {NAV.map((n) => {
                const active = n.href === "/" ? loc === "/" : loc.startsWith(n.href);
                return (
                  <li key={n.href} className="border-t lg:border-0">
                    <Link
                      href={n.href}
                      onClick={() => setMenuOpen(false)}
                      aria-current={active ? "page" : undefined}
                      data-testid={`link-nav-${n.href.replace("/", "") || "home"}`}
                      className={`block whitespace-nowrap px-3 py-3 text-sm lg:px-2.5 lg:py-1.5 ${active ? "bg-ink font-medium text-background" : "hover:bg-panel"}`}
                    >
                      {n.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <footer className="mt-12 border-t-2 border-ink bg-paper">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 text-sm md:grid-cols-[1fr_auto]">
          <div className="max-w-[68ch] space-y-2">
            <p>
              ישראל פרקטלית היא כלי עיון בלתי מפלגתי. אין כאן המלצות או ציונים לאנשים ולסיעות. מדד השוואת הממשלות מתאר יציבות ורציפות בלבד, לפי שיטה גלויה, ולא את איכות המדיניות.
            </p>
            <p>{authEnabled
              ? "התחברות היא לבחירתכם. הנתונים פתוחים לכולם. אין אנליטיקה; ההתחברות משתמשת בעוגיות חיוניות."
              : "הנתונים פתוחים לכולם, ללא חשבון וללא אנליטיקה."}</p>
            <p className="flex flex-wrap gap-x-5 gap-y-1">
              <Link href="/sources" className="text-link" data-testid="link-footer-sources">מקורות ומתודולוגיה</Link>
              {repo && <a href={repo} target="_blank" rel="noopener noreferrer" className="text-link" data-testid="link-footer-repo">מאגר הקוד והנתונים</a>}
            </p>
          </div>
          <div className="space-y-3">
            {s && <p className="text-muted-foreground">
              עותק האנשים והמשרדים נאסף: <bdi>{fmtDate(s.fetched_at, true)}</bdi><br />
              תזמון איסוף: {s.sync_active ? "יומי, כשהשרת פועל" : "לא פעיל"}
            </p>}
            <ReloadButton />
          </div>
        </div>
      </footer>
    </div>
  );
}

export function PageHeader({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10">
      <div className="border-t-2 border-ink pt-4">
        <p className="text-sm text-muted-foreground">{eyebrow}</p>
        <h1 className="display mt-1 text-[2.125rem] md:text-[2.75rem]">{title}</h1>
        {children && <div className="mt-3 max-w-[68ch]">{children}</div>}
      </div>
    </div>
  );
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <div role="note" className={`max-w-[80ch] border-s-2 py-1 ps-4 text-sm ${tone === "warn" ? "border-signal" : "border-rule"}`}>
      {children}
    </div>
  );
}

export function D({ v, time, fallback = "לא נרשם" }: { v: string | null | undefined; time?: boolean; fallback?: string }) {
  const f = fmtDate(v, time);
  return f ? <bdi>{f}</bdi> : <span className="text-muted-foreground">{fallback}</span>;
}
