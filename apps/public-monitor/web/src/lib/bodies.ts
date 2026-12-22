import type { BodyDirectory, BodySource, PublicBody, PublicBodyKind } from "@workspace/api-client-react";
import { heCollator } from "@/lib/snapshot";

export const KIND_LABELS: Record<PublicBodyKind, string> = {
  local_authority: "רשות מקומית",
  government_company: "חברה ממשלתית",
  municipal_corporation: "תאגיד עירוני",
  ministry: "משרד ממשלתי",
};

/** Fixed, factual caveats per kind; shown alongside the source's own note. */
export const KIND_CAVEATS: Record<PublicBodyKind, string> = {
  local_authority: "זוהתה מתוך דוחות כספיים מבוקרים לשנת 2024. אין זו רשימה מלאה ועדכנית של כל הרשויות המקומיות.",
  government_company: "מקור רשמי. רשומה שנאספה אינה בהכרח מצב נוכחי מאומת.",
  municipal_corporation: "בעת חיבור המאגר דווח על עדכון מ־2023; התאריך המדווח בכל איסוף מוצג בפרטי המקור. הרשומות מאוחדות לפי שם תאגיד ורשות, ואינן מפקד גופים פעילים או ספירת בעלי תפקידים.",
  ministry: "מקור משני: Open Knesset. אינו רשומה רשמית של הממשלה.",
};

export const KINDS = Object.keys(KIND_LABELS) as PublicBodyKind[];

export type SourceState = "running" | "initial" | "error" | "empty" | "partial" | "ok";

export function sourceState(s: BodySource): SourceState {
  if (s.running) return "running";
  if (!s.fetched_at) return s.error ? "error" : "initial";
  if (s.error) return "partial";
  if (s.count === 0) return "empty";
  return "ok";
}

export const STATE_LABELS: Record<SourceState, { label: string; cls: string }> = {
  running: { label: "איסוף מתבצע כעת", cls: "border-primary/30 bg-secondary text-primary" },
  initial: { label: "טרם נאסף", cls: "border-border bg-muted text-muted-foreground" },
  error: { label: "לא זמין — האיסוף נכשל", cls: "border-destructive/40 bg-destructive/10 text-destructive" },
  partial: { label: "מוצג עותק קודם; העדכון האחרון נכשל", cls: "border-amber-400 bg-amber-50 text-amber-950" },
  empty: { label: "נאסף, ללא רשומות תקינות", cls: "border-amber-400 bg-amber-50 text-amber-950" },
  ok: { label: "נאסף", cls: "border-emerald-300 bg-emerald-50 text-emerald-900" },
};

export function filterBodies(d: BodyDirectory | undefined, q: string, kind: string): PublicBody[] {
  if (!d) return [];
  const t = q.trim().toLocaleLowerCase("he");
  return d.bodies
    .filter((b) => kind === "all" || b.kind === kind)
    .filter((b) => !t || b.name.toLocaleLowerCase("he").includes(t) || (b.authority ?? "").toLocaleLowerCase("he").includes(t))
    .sort((a, b) => heCollator.compare(a.name, b.name) || heCollator.compare(a.authority ?? "", b.authority ?? ""));
}

export function clampPage(page: number, total: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  return Math.min(Math.max(0, page), pages - 1);
}
