/** Fixed official resources; a catalog entry is not evidence of usable records. */
export const GOVERNMENT_REPORTS = [
  {
    key: "pmo_tasks_2023", resourceId: "5b6cd1b1-c553-4838-af7e-c1132e7234f1",
    packageId: "6e25cd24-1b68-4298-90ae-8ae447d9016b", years: [2023],
    title: "משרד ראש הממשלה — משימות החלטות ממשלה 2023",
    version: "pmo-tasks-2023/1", verified: true,
    note: "דיווח היסטורי לשנת 2023, שפורסם ב־24.6.2024. מצב הביצוע הוא דיווח המקור, לא אימות עצמאי ולא דירוג ביצועים.",
  },
  {
    key: "pmo_tasks_2016", resourceId: "51cedc53-c8ac-4e96-88f4-8a18db0bdebf",
    packageId: "185d994b-8817-40b0-ba4a-50b5477c7b1f", years: [2016],
    title: "משרד ראש הממשלה — דוח מסכם 2016 (יעדים לשנים 2015–2016)",
    version: "pmo-tasks-2016/probe-1", verified: false,
    note: "דוח היסטורי ליעדי 2015–2016. אין מאגר רשומות פעיל והורדת XLSX החזירה חסימת HTTP 403 בבדיקה. מזהי המשימות ותקופות הרשומות טרם אומתו; אין נתוני פעילות מחוברים.",
  },
  {
    key: "pmo_tasks_2017", resourceId: "f8d22c3d-6d28-4166-aee4-3d023fa337f3",
    packageId: "e1c3d05f-35af-4756-ac71-47af149b8292", years: [2017],
    title: "משרד ראש הממשלה — דוח מסכם 2017",
    version: "pmo-tasks-2017/probe-1", verified: false,
    note: "דוח היסטורי. אין מאגר רשומות פעיל והורדת XLSX החזירה חסימת HTTP 403 בבדיקה. מזהי המשימות ותקופות הרשומות טרם אומתו; אין נתוני פעילות מחוברים.",
  },
  {
    key: "pmo_tasks_2015_2023", resourceId: "80a52931-dd5a-42a5-a998-e8b5991b948f",
    packageId: "6e25cd24-1b68-4298-90ae-8ae447d9016b", years: [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023],
    title: "משרד ראש הממשלה — משאב משולב 2015–2023",
    version: "pmo-tasks-combined/probe-1", verified: false,
    note: "טווח השנים הוא כותרת המשאב, לא שנות דיווח מאומתות לכל רשומה. המאגר החזיר שבע שורות ללא שדות משימה והורדת XLSX נחסמה. אין להסיק רציפות מזהים או לאחד עם דוח 2023. אין נתוני פעילות מחוברים.",
  },
];
export type GovernmentReport = typeof GOVERNMENT_REPORTS[number];
export const reportUrl = (report: GovernmentReport) =>
  `https://data.gov.il/dataset/${report.packageId}/resource/${report.resourceId}`;
