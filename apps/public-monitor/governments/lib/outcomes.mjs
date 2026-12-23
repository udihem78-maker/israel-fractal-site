// Yearly outcome indicators from the World Bank. The series and definitions are the same for every country.
import { getJson } from "./sources.mjs";

const API = "https://api.worldbank.org/v2";
export const SOURCE = { id: "worldbank", name: "הבנק העולמי, World Development Indicators", url: "https://data.worldbank.org", official: false, covers: "צמיחה לנפש, אבטלה ואינפלציה לפי שנה",
  license: "CC BY 4.0. ערכים שנתיים עוגלו ומוצעו לפי ימי כהונה", license_url: "https://creativecommons.org/licenses/by/4.0/" };
// rate: yearly changes that compound, so they are averaged geometrically. level: averaged arithmetically.
export const OUTCOMES = [
  { id: "gdp_per_capita_growth", code: "NY.GDP.PCAP.KD.ZG", kind: "rate" },
  { id: "unemployment", code: "SL.UEM.TOTL.NE.ZS", kind: "level" },
  { id: "inflation", code: "FP.CPI.TOTL.ZG", kind: "rate" },
];

export function parseSeries(body, code) {
  const [page, rows] = Array.isArray(body) ? body : [];
  if (!Array.isArray(rows) || page.pages !== 1 || rows.length !== page.total || rows.some((r) => r.indicator?.id !== code)) throw new Error(`World Bank ${code}: unexpected response`);
  const values = rows.filter((r) => r.value !== null).map((r) => ({ year: Number(r.date), value: Number(r.value.toFixed(2)) })).sort((a, b) => a.year - b.year);
  if (!values.length) throw new Error(`World Bank ${code}: no values`);
  return values;
}

/** @param iso3 three-letter country code */
export const collectOutcomes = (iso3) => Promise.all(OUTCOMES.map(async ({ id, code, kind }) => ({
  id, code, kind, values: parseSeries(await getJson(`${API}/country/${iso3}/indicator/${code}?format=json&per_page=1000`), code),
})));
