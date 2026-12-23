import type { PublicSnapshot } from "@workspace/api-client-react";
import { D, Note } from "./shell";
import { nf } from "@/lib/snapshot";

export function VotingCoverage({ snap }: { snap: PublicSnapshot }) {
  const v = snap.voting;
  return <Note tone="warn">
    {v ? <>
      הצבעות היסטוריות בכיסוי חלקי בלבד: <D v={v.start} />–<D v={v.end} />.
      {" "}נאספו ב־<D v={v.collected_at} time />; מועד האיסוף אינו מועד ההצבעה.
      {" "}מוצגות עד {v.per_person_limit} הרשומות האחרונות שנקשרו בבטחה לכל אדם ברשימה זו.
      {" "}מתוך {nf.format(v.detail_rows)} שורות פירוט במקור, {nf.format(v.omitted_rows)} הושמטו בשל חוסר בתאריך, בהצבעה תואמת או בקישור מזהים חד־משמעי.
      {" "}אין בכך הבטחת שלמות, כיסוי עדכני או נתוני זמן אמת. {v.primary_status}
    </> : <>
      אין נתוני הצבעות מאומתים בעותק השמור הזה. האיסוף הבא ינסה לחבר את הארכיון ההיסטורי של כנסת פתוחה; אין כאן נתונים חיים.
      {" "}בבדיקה ב־30.10.2026 הממשק הרשמי הפנה לדף חסימה גאוגרפית ולכן לא ניתן היה לאמת מולו את הרשומות.
    </>}
    {" "}היעדר רשומה אינו אפס הצבעות או הוכחה להיעדרות; לא מחושבים ציונים או שיעורי השתתפות.
  </Note>;
}
