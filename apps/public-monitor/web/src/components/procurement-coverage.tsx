// Manually dated investigation, deliberately separate from connected API sources.
// Do not turn a sampled resource total into imported or ministry-level coverage.
export function ProcurementCoverage() {
  return (
    <section aria-labelledby="h-procurement" className="space-y-3 rounded-xl border bg-card p-4" data-testid="procurement-coverage">
      <h2 id="h-procurement" className="text-xl font-bold">התקשרויות ורכש — מקור שנבדק, לא מחובר</h2>
      <p className="text-sm">
        דוח התקשרויות בפטור והליכים תחרותיים של מינהל הרכש הממשלתי נבדק ב־23.11.2026.
        מועד שינוי המשאב המדווח הוא 16.2.2021 — לא מקור לרכש עדכני.
      </p>
      <p className="text-sm text-muted-foreground">
        במקור מופיעים שמות משרדים וגופים, אך אין שדה מזהה משרד רשמי. טרם אומתו שיוך למשרדים,
        שלמות הרשומות ומשמעות תאריכי התקשרות חריגים. לכן לא יובאו רשומות ולא נוספו נתוני רכש למפת הכיסוי.
      </p>
      <p className="text-sm font-semibold">
        היקף הרכש, מספר ההתקשרויות והתקופות לכל משרד: לא ידוע — אין לפרש זאת כאפס.
        לא יובאו פרטי ספקים או מידע אישי, ולא הוסקו קשרי בעלות.
      </p>
      <a href="https://data.gov.il/dataset/exemptions/resource/65c8fced-c50c-400e-94fb-ef1a208c43e5"
        target="_blank" rel="noopener noreferrer" className="inline-block text-sm font-medium text-primary underline">
        המקור הרשמי שנבדק<span className="sr-only"> (נפתח בלשונית חדשה)</span>
      </a>
      <p className="text-xs text-muted-foreground">זו בדיקה ידנית מתוארכת; אין איסוף אוטומטי מתוזמן למקור זה.</p>
    </section>
  );
}
