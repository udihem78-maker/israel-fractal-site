import type { CatalogMinistry } from "@workspace/api-zod";

export const CATALOG_URL = "https://www.gov.il/he/departments/govil-landing-page";
export const CATALOG_DATE = "2026-11-23";
// Editorial subject taxonomy, NOT a government classification or a current legal roster.
export const DOMAIN_NAMES: Record<string, string> = {
  governance: "ממשל, תיאום ואסדרה", security: "ביטחון ומודיעין",
  public_safety: "ביטחון פנים וחירום", environment: "סביבה ואקלים",
  equality: "שוויון חברתי ומעמד האישה", religion: "שירותי דת ומסורת",
  foreign: "יחסי חוץ ושיתוף פעולה אזורי", finance: "אוצר וכספי ציבור",
  energy: "אנרגיה, מים ותשתיות", housing: "דיור, מקרקעין ותכנון",
  health: "בריאות", settlement: "התיישבות ומשימות לאומיות",
  science: "מדע, חדשנות וטכנולוגיה", education: "חינוך והשכלה",
  agriculture: "חקלאות וביטחון מזון", economy: "כלכלה ותעשייה",
  justice: "משפט וזכויות", regions: "פיתוח אזורי וירושלים",
  employment: "עבודה ותעסוקה", immigration: "עלייה וקליטה",
  local: "שלטון מקומי ואוכלוסין", welfare: "רווחה וביטחון חברתי",
  transport: "תחבורה ובטיחות בדרכים", tourism: "תיירות",
  diaspora: "תפוצות ומאבק באנטישמיות", communications: "תקשורת ודיגיטל",
  culture: "תרבות, ספורט ומורשת",
};
const entries: [string, string, string[]][] = [
  ["prime_ministers_office", "משרד ראש הממשלה", ["governance"]],
  ["ministry_of_public_security", "המשרד לביטחון לאומי", ["public_safety"]],
  ["ministry_of_environmental_protection", "המשרד להגנת הסביבה", ["environment"]],
  ["ministry_for_social_equality", "המשרד לשוויון חברתי וקידום מעמד האישה", ["equality"]],
  ["ministry_of_religious_services", "המשרד לשירותי דת", ["religion"]],
  ["the_ministry_for_regional_cooperation", "המשרד לשיתוף פעולה אזורי", ["foreign"]],
  ["ministry_of_finance", "משרד האוצר", ["finance"]],
  ["ministry_of_energy", "משרד האנרגיה והתשתיות", ["energy"]],
  ["ministry_of_defense", "משרד הביטחון", ["security"]],
  ["ministry_of_construction_and_housing", "משרד הבינוי והשיכון", ["housing"]],
  ["ministry_of_health", "משרד הבריאות", ["health"]],
  ["ministry_of_community_affairs", "משרד ההתיישבות והמשימות הלאומיות", ["settlement"]],
  ["ministry_of_science_and_technology", "משרד החדשנות, המדע והטכנולוגיה", ["science"]],
  ["ministry_of_foreign_affairs", "משרד החוץ", ["foreign"]],
  ["ministry-of-education", "משרד החינוך", ["education"]],
  ["ministry_of_agriculture_and_food_security", "משרד החקלאות וביטחון המזון", ["agriculture"]],
  ["ministry_of_economy", "משרד הכלכלה והתעשייה", ["economy"]],
  ["ministry-of-intelligence", "משרד המודיעין", ["security"]],
  ["ministry_of_justice", "משרד המשפטים", ["justice"]],
  ["ministry_for_the_development_of_the_negev_and_galilee", "משרד הנגב, הגליל והחוסן הלאומי", ["regions"]],
  ["labor", "משרד העבודה", ["employment"]],
  ["ministry_of_aliyah_and_integration", "משרד העלייה והקליטה", ["immigration"]],
  ["ministry_of_interior", "משרד הפנים", ["local"]],
  ["molsa", "משרד הרווחה והביטחון החברתי", ["welfare"]],
  ["ministry_of_transport_and_road_safety", "משרד התחבורה והבטיחות בדרכים", ["transport"]],
  ["ministry_of_tourism", "משרד התיירות", ["tourism"]],
  ["ministry_of_diaspora", "משרד התפוצות והמאבק באנטישמיות", ["diaspora"]],
  ["ministry_of_communications", "משרד התקשורת", ["communications"]],
  ["ministry_of_culture_and_sport", "משרד התרבות והספורט", ["culture"]],
  ["ministry_of_heritage", "משרד המורשת", ["culture"]],
  ["jerusalem-and-jewish-tradition", "משרד ירושלים ומסורת ישראל", ["regions", "religion"]],
];
export const ministries: CatalogMinistry[] = entries.map(([id, name, domain_ids]) => ({
  id, name, domain_ids, kind: "ministry", evidence_url: `https://www.gov.il/he/departments/${id}`,
  observed_on: CATALOG_DATE, valid_from: null, valid_to: null,
}));
// Explicit reviewed source-label crosswalk for this report only. No fuzzy joins,
// no aliases across renamed ministries and no linkage to Open Knesset/body IDs.
// The report establishes responsibility in its reporting period, not legal continuity.
export function classifyResponsibleUnit(unit: string) {
  const m = ministries.find((entry) => entry.name === unit);
  return { ministry_ids: m ? [m.id] : [], domain_ids: m?.domain_ids ?? [] };
}
