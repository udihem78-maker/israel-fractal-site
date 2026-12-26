import { Link } from "wouter";
import { SnapshotGate } from "@/components/gate";
import { D, Note } from "@/components/shell";
import { hasMeetingData, nf, summarize } from "@/lib/snapshot";
import { SyncStatus } from "@/components/sync-status";

function Stat({ label, value, hint, testid }: { label: string; value: number; hint: string; testid: string }) {
  return (
    <div className="border-b py-4 pe-4 lg:border-b-0 lg:border-e lg:ps-4 lg:first:ps-0 lg:last:border-e-0">
      <dt className="text-sm">{label}</dt>
      <dd className="num mt-1 text-right text-3xl font-medium text-ink" data-testid={testid}>{nf.format(value)}</dd>
      <dd className="text-sm text-muted-foreground">{hint}</dd>
    </div>
  );
}

export default function Overview() {
  return (
    <SnapshotGate>
      {(s) => {
        const sum = summarize(s);
        return (
          <>
            <section className="mx-auto max-w-6xl px-4 pt-10">
              <div className="grid items-start gap-8 border-t-2 border-ink pt-6 md:grid-cols-[auto_1fr] md:gap-14">
                <p className="max-w-[16rem]">
                  <span className="figure block text-[5rem] md:text-[8.5rem]">{nf.format(sum.unique)}</span>
                  <span className="mt-3 block text-sm text-muted-foreground">אנשים בכנסת ובממשלה, לפי העותק השמור. כל אדם נספר פעם אחת.</span>
                </p>
                <div>
                  <h1 className="display text-[2.125rem] md:text-[2.75rem]">מי מכהן בכנסת ובממשלה, ומה הנתונים יכולים לומר</h1>
                  <p className="mt-4 max-w-[60ch]">
                    מדריך פתוח לכל אזרח ואזרחית: חיפוש נבחרי ציבור ומשרדי ממשלה, לצד הסבר על המקור, התאריכים והפערים.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link href="/directory" className="button button-solid" data-testid="link-cta-directory">לחיפוש במדריך <span aria-hidden>←</span></Link>
                    <Link href="/governments" className="button" data-testid="link-cta-governments">להשוואת הממשלות</Link>
                    <Link href="/sources" className="button" data-testid="link-cta-sources">איך נאספו הנתונים</Link>
                  </div>
                </div>
              </div>
            </section>

            <div className="mx-auto max-w-6xl space-y-14 px-4 py-14">
              <section aria-labelledby="h-counts" className="space-y-5">
                <h2 id="h-counts" className="section-title">מה יש בעותק</h2>
                <dl className="!mt-0 grid sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-4 lg:gap-x-0">
                  <Stat label="אנשים ייחודיים" value={sum.unique} hint="כל אדם נספר פעם אחת" testid="text-count-unique" />
                  <Stat label="מסומנים כחברי כנסת" value={sum.mk} hint="לפי הסימון במקור" testid="text-count-mk" />
                  <Stat label="בעלי תפקידים בממשלה" value={sum.gov} hint="שרים וסגנים, לפי הסימון במקור" testid="text-count-gov" />
                  <Stat label="משרדי ממשלה" value={sum.ministries} hint="רשומות משרד בעותק" testid="text-count-ministries" />
                </dl>
                <Note>
                  הקבוצות חופפות: {nf.format(sum.both)} אנשים מסומנים גם כחברי כנסת וגם כבעלי תפקידים בממשלה, ולכן סכום חברי הכנסת ובעלי התפקידים בממשלה
                  ({nf.format(sum.mk + sum.gov)}) אינו מספר האנשים הייחודיים ({nf.format(sum.unique)}).
                </Note>
              </section>

              <section aria-labelledby="h-dates" className="grid gap-8 lg:grid-cols-3">
                <h2 id="h-dates" className="sr-only">תאריכים ומקור</h2>
                <div className="border-t border-ink pt-4">
                  <h3 className="font-bold">לפי דיווח המקור</h3>
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                    <dt className="text-muted-foreground">כנסת</dt><dd className="font-semibold">{s.knesset}</dd>
                    <dt className="text-muted-foreground">ממשלה</dt><dd className="font-semibold">{s.government}</dd>
                  </dl>
                  <p className="mt-3 text-sm text-muted-foreground">אלה מספרי הכנסת והממשלה שהמקור המשני דיווח עליהם — אין בכך אימות שזו הכנסת או הממשלה האחרונה.</p>
                </div>
                <div className="border-t border-ink pt-4">
                  <h3 className="font-bold">חלון תצפית היסטורי</h3>
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                    <dt className="text-muted-foreground">התחלה</dt><dd><D v={s.activity.start} /></dd>
                    <dt className="text-muted-foreground">סיום</dt><dd><D v={s.activity.end} /></dd>
                    <dt className="text-muted-foreground">אירוע אחרון</dt><dd><D v={s.activity.latest_event_at} /></dd>
                  </dl>
                  <p className="mt-3 text-sm text-muted-foreground">{hasMeetingData(s.people)
                    ? "פעילות הוועדות מתועדת רק עד התאריך הזה — מוקדם בהרבה ממועד האיסוף."
                    : `החלון שייך לכנסת קודמת. במקור עדיין אין תצפיות ועדה לכנסת ה־${s.knesset}, ולכן לא מוצגים ערכים.`}</p>
                </div>
                <div className="border-t border-ink pt-4">
                  <h3 className="font-bold">איסוף העותק</h3>
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                    <dt className="text-muted-foreground">נאסף</dt><dd><D v={s.fetched_at} time /></dd>
                    <dt className="text-muted-foreground">יובא למאגר</dt><dd><D v={s.imported_at} time /></dd>
                    <dt className="text-muted-foreground">סנכרון</dt><dd>{s.sync_active ? "פעיל" : "לא פעיל"}</dd>
                  </dl>
                  <p className="mt-3 text-sm text-muted-foreground">תזמון האיסוף פועל רק כשהשרת פועל. Last-Modified של כל קובץ מקור מופיע בעמוד המקורות.</p>
                </div>
              </section>

              <SyncStatus />

              <section aria-labelledby="h-limits">
                <h2 id="h-limits" className="section-title">מה העותק יכול להראות, ומה לא</h2>
                <div className="mt-4 grid gap-6 md:grid-cols-2">
                  <div>
                    <h3 className="font-semibold">יכול להראות</h3>
                    <ul className="mt-2 list-disc space-y-1 pe-0 ps-5 text-sm">
                      <li>מי מופיע במקור כחבר/ת כנסת או כבעל/ת תפקיד בממשלה</li>
                      <li>תפקידים ותאריכי התחלה וסיום כפי שנרשמו</li>
                      <li>שיוך לוועדות ומספר ישיבות ועדה מתועדות בחלון היסטורי מוגדר</li>
                      <li>שיוך נושאי תפקיד למשרדי ממשלה</li>
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-semibold">אינו יכול להראות</h3>
                    <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
                      <li>מינויים נוכחיים מאומתים או מצב בזמן אמת</li>
                      <li>הצבעות עדכניות, נוכחות חיה, שיעורי נוכחות</li>
                      <li>מנכ״לים, ראשי רשויות, ביצוע תקציב ותוצאות שירות</li>
                      <li>מגמות — יש תצפית אחת בלבד</li>
                      <li>דירוג, ציון או הערכת ביצועים של אדם או סיעה</li>
                    </ul>
                  </div>
                </div>
              </section>
            </div>
          </>
        );
      }}
    </SnapshotGate>
  );
}
