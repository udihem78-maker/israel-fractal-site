import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  getGetGovernmentDomainsQueryKey, getGetPublicBodiesQueryKey,
  type GovernmentDomains, type BodyDirectory, type GovernmentObservation,
} from "@workspace/api-client-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coverageCounts, filterObservations, retainSelection, unmappedBodies, observationsCsv, REPORT_HISTORY_NOTICE, ALL, UNMAPPED } from "@/lib/domains";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import DomainsPage from "./domains";
import BodiesPage from "./bodies";

const obs = (id: string, domain_ids: string[], ministry_ids: string[]): GovernmentObservation => ({
  id, source_key: "pmo", source_row_id: 1, task_id: `t-${id}`, decision_id: `d-${id}`, title: `תצפית ${id}`,
  description: "", responsible_unit: "יחידה", ministry_ids, domain_ids, deadline: null, published_at: "2024-06-01",
  source_updated_at: null, period_start: "2023-01-01", period_end: "2023-12-31", reported_status: null,
  evidence_url: "https://example.org/e",
});

const base: GovernmentDomains = {
  catalog_url: "https://www.gov.il/he/departments", catalog_observed_on: "2025-01-01", catalog_note: "הערת קטלוג",
  domains: [
    { id: "health", name: "בריאות", ministry_ids: ["m1"], source_keys: ["pmo"], coverage: "historical", note: "" },
    { id: "edu", name: "חינוך", ministry_ids: ["m2"], source_keys: [], coverage: "directory_only", note: "" },
    { id: "env", name: "סביבה", ministry_ids: [], source_keys: [], coverage: "not_connected", note: "" },
  ],
  ministries: [
    { id: "m1", name: "משרד הבריאות", evidence_url: "https://example.org/m1", observed_on: "2025-01-01", valid_from: null, valid_to: null, kind: "ministry", domain_ids: ["health"] },
    { id: "m2", name: "משרד החינוך", evidence_url: "https://example.org/m2", observed_on: "2025-01-01", valid_from: null, valid_to: null, kind: "ministry", domain_ids: ["edu"] },
  ],
  observations: [obs("a", ["health"], ["m1"]), obs("b", ["edu"], ["m2"]), obs("u", [], [])],
  sources: [{
    key: "pmo", title: "דוח ביצוע החלטות 2023", url: "https://example.org/pmo", note: "", coverage: "historical",
    last_attempt: null, last_success: null, next_attempt: null, error: null, running: false, modified_at: null,
    period_start: "2023-01-01", period_end: "2023-12-31", count: null, sha256: null, connector_version: "1",
    completeness: "complete_resource", interval_hours: 24,
  }],
  scheduler_enabled: true,
  unmapped_body_ids: ["b1", "ghost"],
};
const bodies: BodyDirectory = {
  bodies: [{ id: "b1", name: "תאגיד בדיקה", kind: "municipal_corporation", source_key: "x", authority: null, website: null, description: null, status: null, data_year: null }],
  sources: [], interval_hours: 24, scheduler_enabled: true,
};

function readCsv(csv: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  for (const match of csv.slice(1).matchAll(/"((?:[^"]|"")*)"(,|\r\n)/g)) {
    row.push(match[1].replace(/""/g, '"'));
    if (match[2] === "\r\n") { rows.push(row); row = []; }
  }
  return rows;
}

const allFilters = { year: ALL, domain: ALL, ministry: ALL, search: "" };
const exportDateHeader = "מועד ייצוא (UTC; אינו מועד איסוף או תקופת דיווח)";

describe("historical report CSV", () => {
  it("preserves Hebrew, quotes, commas, newlines, provenance and distinct dates", () => {
    const o = { ...base.observations[0], title: 'דוח "ממשלה", בעברית\nשורה נוספת',
      source_updated_at: "2024-07-01", deadline: null };
    const data = { ...base, sources: [{ ...base.sources[0], modified_at: "2024-08-01", last_success: "2026-11-01" }] };
    const csv = observationsCsv([o], data, allFilters, new Date("2026-11-24T10:11:12.000Z"));
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const [headers, row] = readCsv(csv);
    const record = Object.fromEntries(headers.map((h, i) => [h, row[i]]));
    expect(row).toHaveLength(headers.length);
    expect(record).toMatchObject({
      "כותרת": o.title, "מקור": data.sources[0].title, "קישור מקור": data.sources[0].url,
      "קישור ראיה": o.evidence_url, "תחילת תקופת דיווח": "2023-01-01", "סוף תקופת דיווח": "2023-12-31",
      "תאריך פרסום": "2024-06-01", "עדכון הרשומה במקור": "2024-07-01",
      "שינוי קובץ המקור": "2024-08-01", "איסוף מוצלח אחרון": "2026-11-01",
      "מועד יעד": "לא ידוע", "סטטוס מדווח": "לא ידוע", "הבהרה": REPORT_HISTORY_NOTICE,
      "סינון — שנת דוח": "כל השנים", "סינון — תחום": "כל התחומים", "סינון — משרד": "כל המשרדים",
      "סינון — מצב חיפוש": "ללא חיפוש", "סינון — טקסט חיפוש": "ללא חיפוש",
      [exportDateHeader]: "2026-11-24T10:11:12.000Z",
    });
  });

  it.each(["=1+1", "+SUM(1)", "-1+1", "@SUM(1)", " \t=1", "\ttext", "\r=1", "\n=1", '\uFEFF=HYPERLINK("url")'])(
    "neutralizes formula-like cells: %j", (value) => {
      const [headers, row] = readCsv(observationsCsv([{ ...base.observations[0], title: value }], base, { ...allFilters, search: value }));
      expect(row[headers.indexOf("כותרת")]).toBe(`'${value}`);
      expect(row[headers.indexOf("סינון — טקסט חיפוש")]).toBe(`'${value}`);
    },
  );

  it("neutralizes source fields too, retains unknown sources and exports headers for no matches", () => {
    const [headers, row] = readCsv(observationsCsv(base.observations.slice(0, 1),
      { ...base, sources: [{ ...base.sources[0], title: "=1" }] }, allFilters));
    expect(row[headers.indexOf("מקור")]).toBe("'=1");
    expect(readCsv(observationsCsv([{ ...base.observations[0], source_key: "missing" }], base, allFilters))[1][2]).toBe("לא ידוע");
    expect(readCsv(observationsCsv([], base, allFilters))).toHaveLength(1);
  });

  it("preserves unmapped selections and exact multiline search without adding records", () => {
    const search = '  דוח "בדיקה",\nשורה נוספת  ';
    const rows = readCsv(observationsCsv(base.observations, base, {
      year: "2023", domain: UNMAPPED, ministry: UNMAPPED, search,
    }));
    expect(rows).toHaveLength(base.observations.length + 1);
    for (const row of rows.slice(1)) {
      expect(row).toHaveLength(rows[0].length);
      const record = Object.fromEntries(rows[0].map((h, i) => [h, row[i]]));
      expect(record).toMatchObject({
        "סינון — שנת דוח": "2023", "סינון — תחום": "ללא שיוך לתחום", "סינון — מזהה תחום": UNMAPPED,
        "סינון — משרד": "ללא שיוך למשרד", "סינון — מזהה משרד": UNMAPPED,
        "סינון — מצב חיפוש": "חיפוש חופשי", "סינון — טקסט חיפוש": search,
        [exportDateHeader]: rows[1][rows[0].indexOf(exportDateHeader)],
      });
    }
  });
});

describe("domain helpers", () => {
  it("counts every coverage state including zeros", () => {
    expect(coverageCounts(base)).toEqual({ activity_connected: 0, directory_only: 1, historical: 1, blocked: 0, not_connected: 1 });
  });
  it("filters by domain, ministry and unmapped", () => {
    expect(filterObservations(base, "health", ALL).map((o) => o.id)).toEqual(["a"]);
    expect(filterObservations(base, ALL, "m2").map((o) => o.id)).toEqual(["b"]);
    expect(filterObservations(base, UNMAPPED, ALL).map((o) => o.id)).toEqual(["u"]);
    expect(retainSelection("gone", ["health"])).toBe(ALL);
  });
  it("separates unmapped bodies found and missing", () => {
    const r = unmappedBodies(base, bodies);
    expect(r.known.map((b) => b.id)).toEqual(["b1"]);
    expect(r.missing).toEqual(["ghost"]);
  });
});

describe("domains page refresh", () => {
  let client: QueryClient;
  let domains: GovernmentDomains;
  let fail = false;
  beforeEach(() => {
    window.history.replaceState(null, "", "/domains");
    domains = base; fail = false;
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const u = String(input);
      if (u === getGetGovernmentDomainsQueryKey()[0]) return fail ? Response.json({}, { status: 503 }) : Response.json(domains);
      if (u === getGetPublicBodiesQueryKey()[0]) return Response.json(bodies);
      throw new Error(u);
    }));
  });
  afterEach(() => { client.clear(); vi.unstubAllGlobals(); });

  const ui = () => render(<QueryClientProvider client={client}><DomainsPage /></QueryClientProvider>);

  it("downloads all filtered loaded rows across pages without requesting data", async () => {
    domains = { ...base, observations: [
      ...Array.from({ length: 25 }, (_, i) => obs(`match${i}`, ["health"], ["m1"])),
      obs("other", ["edu"], ["m2"]), obs("unmapped", [], []),
      { ...obs("old", ["health"], ["m1"]), period_start: "2022-01-01", period_end: "2022-12-31" },
    ] };
    let downloaded: Blob | undefined;
    const create = vi.fn((blob: Blob) => { downloaded = blob; return "blob:report"; });
    const revoke = vi.fn();
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      ui();
      fireEvent.change(await screen.findByTestId("select-report-year"), { target: { value: "2023" } });
      fireEvent.change(screen.getByTestId("select-domain"), { target: { value: "health" } });
      fireEvent.change(screen.getByTestId("select-ministry"), { target: { value: "m1" } });
      fireEvent.change(screen.getByTestId("input-domain-search"), { target: { value: "match" } });
      fireEvent.click(screen.getByTestId("button-obs-next"));
      expect(screen.getAllByTestId(/^card-observation-/)).toHaveLength(5);
      expect(screen.getByTestId("button-export-observations")).toHaveTextContent("25");
      const requests = vi.mocked(fetch).mock.calls.length;
      fireEvent.click(screen.getByTestId("button-export-observations"));
      expect(vi.mocked(fetch).mock.calls).toHaveLength(requests);
      expect(click).toHaveBeenCalledOnce();
      expect(downloaded?.type).toBe("text/csv;charset=utf-8");
      const csv = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsText(downloaded!);
      });
      // FileReader removes the UTF-8 BOM.
      const rows = readCsv("\uFEFF" + csv.replace(/^\uFEFF/, ""));
      expect(rows).toHaveLength(26);
      expect(rows.slice(1).map((r) => r[0]).sort()).toEqual(domains.observations.slice(0, 25).map((o) => o.id).sort());
      for (const row of rows.slice(1)) {
        const record = Object.fromEntries(rows[0].map((h, i) => [h, row[i]]));
        expect(record).toMatchObject({
          "סינון — שנת דוח": "2023", "סינון — תחום": "בריאות", "סינון — מזהה תחום": "health",
          "סינון — משרד": "משרד הבריאות", "סינון — מזהה משרד": "m1",
          "סינון — טקסט חיפוש": "match",
        });
        expect(record[exportDateHeader]).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
      }
      await waitFor(() => expect(revoke).toHaveBeenCalledWith("blob:report"), { timeout: 2000 });
      fireEvent.change(screen.getByTestId("input-domain-search"), { target: { value: "no matches" } });
      expect(screen.getByTestId("button-export-observations")).toBeDisabled();
    } finally {
      click.mockRestore();
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });

  it("restores a shared link on initial load and after remount with a fresh cache", async () => {
    window.history.replaceState(null, "", "/domains?year=2023&domain=health&ministry=m1");
    const first = ui();
    expect(await screen.findByTestId("select-report-year")).toHaveValue("2023");
    expect(screen.getByTestId("select-domain")).toHaveValue("health");
    expect(screen.getByTestId("select-ministry")).toHaveValue("m1");
    expect(screen.getByTestId("text-observation-count")).toHaveTextContent("1");
    first.unmount();
    client.clear();
    ui();
    expect(await screen.findByTestId("select-domain")).toHaveValue("health");
    expect(screen.getByTestId("select-report-year")).toHaveValue("2023");
    expect(screen.getByTestId("select-ministry")).toHaveValue("m1");
    expect(screen.getByTestId("card-observation-a")).toBeInTheDocument();
  });

  it.each([
    "?year=9999&domain=missing&ministry=missing",
    "?year=2023oops&domain=&ministry=",
    "?year=__unmapped&domain=all&ministry=all",
  ])("repairs invalid parameters without adding history: %s", async (search) => {
    window.history.replaceState(null, "", `/domains${search}&keep=yes`);
    const length = window.history.length;
    ui();
    expect(await screen.findByTestId("select-report-year")).toHaveValue(ALL);
    expect(screen.getByTestId("select-domain")).toHaveValue(ALL);
    expect(screen.getByTestId("select-ministry")).toHaveValue(ALL);
    await waitFor(() => expect(window.location.search).toBe("?keep=yes"));
    expect(window.history.length).toBe(length);
  });

  it("writes selects and domain cards to the URL and restores back/forward navigation", async () => {
    ui();
    fireEvent.change(await screen.findByTestId("select-report-year"), { target: { value: "2023" } });
    fireEvent.click(screen.getByTestId("button-domain-health"));
    fireEvent.change(screen.getByTestId("select-ministry"), { target: { value: "m1" } });
    expect(window.location.search).toBe("?year=2023&domain=health&ministry=m1");
    fireEvent.change(screen.getByTestId("select-domain"), { target: { value: UNMAPPED } });
    expect(screen.getByTestId("empty-observations")).toBeInTheDocument();
    act(() => window.history.back());
    await waitFor(() => expect(screen.getByTestId("select-domain")).toHaveValue("health"));
    expect(screen.getByTestId("card-observation-a")).toBeInTheDocument();
    act(() => window.history.forward());
    await waitFor(() => expect(screen.getByTestId("select-domain")).toHaveValue(UNMAPPED));
    fireEvent.change(screen.getByTestId("select-ministry"), { target: { value: UNMAPPED } });
    expect(screen.getByTestId("card-observation-u")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("select-domain"), { target: { value: ALL } });
    fireEvent.change(screen.getByTestId("select-ministry"), { target: { value: ALL } });
    fireEvent.change(screen.getByTestId("select-report-year"), { target: { value: ALL } });
    expect(window.location.search).toBe("");
  });

  it("keeps link parameters on initial failure and validates them after retry", async () => {
    window.history.replaceState(null, "", "/domains?year=2023&domain=health&ministry=m1");
    fail = true;
    ui();
    await screen.findByTestId("status-domains-error");
    expect(window.location.search).toBe("?year=2023&domain=health&ministry=m1");
    fail = false;
    fireEvent.click(screen.getByTestId("button-domains-retry"));
    expect(await screen.findByTestId("select-domain")).toHaveValue("health");
    expect(screen.getByTestId("text-observation-count")).toHaveTextContent("1");
  });

  it("removes selections that disappear on refresh without a new history entry", async () => {
    window.history.replaceState(null, "", "/domains?year=2023&domain=health&ministry=m1");
    ui();
    await screen.findByTestId("select-domain");
    const length = window.history.length;
    domains = { ...base, domains: [], ministries: [], sources: [], observations: [] };
    await act(async () => { await client.refetchQueries({ queryKey: getGetGovernmentDomainsQueryKey() }); });
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(window.history.length).toBe(length);
    expect(screen.getByTestId("select-report-year")).toHaveValue(ALL);
    expect(screen.getByTestId("select-domain")).toHaveValue(ALL);
    expect(screen.getByTestId("select-ministry")).toHaveValue(ALL);
  });

  it("filters report years including unavailable years without reusing 2023 coverage", async () => {
    domains = { ...base, sources: [
      { ...base.sources[0], report_years: [2023] },
      { ...base.sources[0], key: "combined", title: "משאב משולב", report_years: [2016, 2023],
        coverage: "blocked", completeness: "unavailable", count: null, period_start: null, period_end: null },
    ] };
    ui();
    fireEvent.change(await screen.findByTestId("select-report-year"), { target: { value: "2016" } });
    expect(screen.getByTestId("text-observation-count")).toHaveTextContent("0");
    expect(screen.queryByTestId("row-unmapped-observation-u")).not.toBeInTheDocument();
    expect(screen.getByTestId("status-domain-coverage-health")).toHaveTextContent("מדריך בלבד");
    expect(screen.queryByTestId("row-domain-source-pmo")).not.toBeInTheDocument();
    expect(screen.getByTestId("status-domain-source-combined")).toHaveTextContent("חסום");
    await act(async () => { await client.refetchQueries({ queryKey: getGetGovernmentDomainsQueryKey() }); });
    expect(screen.getByTestId("select-report-year")).toHaveValue("2016");
    fireEvent.change(screen.getByTestId("select-report-year"), { target: { value: "2023" } });
    expect(screen.getByTestId("text-observation-count")).toHaveTextContent("3");
    expect(screen.getByTestId("row-unmapped-observation-u")).toBeInTheDocument();
    expect(screen.getByTestId("status-domain-coverage-health")).toHaveTextContent("היסטורי");
  });

  it("shows coverage for every domain and unmapped records separately", async () => {
    ui();
    for (const id of ["health", "edu", "env"]) expect(await screen.findByTestId(`status-domain-coverage-${id}`)).toBeInTheDocument();
    expect(screen.getByTestId("status-domain-coverage-env")).toHaveTextContent("לא מחובר");
    expect(screen.getByTestId("row-unmapped-observation-u")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("row-unmapped-body-b1")).toBeInTheDocument());
    expect(screen.getByTestId("text-unmapped-missing")).toBeInTheDocument();
    expect(screen.getByTestId("text-domain-source-count-pmo")).toHaveTextContent("לא ידוע");
  });

  it("keeps the filter across refreshed data and retains data on failed refresh", async () => {
    ui();
    const select = await screen.findByTestId("select-domain");
    fireEvent.change(select, { target: { value: "health" } });
    expect(screen.getByTestId("text-observation-count")).toHaveTextContent("1");

    domains = { ...base, observations: [...base.observations, obs("c", ["health"], ["m1"])] };
    await act(async () => { await client.refetchQueries({ queryKey: getGetGovernmentDomainsQueryKey() }); });
    expect((screen.getByTestId("select-domain") as HTMLSelectElement).value).toBe("health");
    await waitFor(() => expect(screen.getByTestId("text-observation-count")).toHaveTextContent("2"));

    fail = true;
    await act(async () => { await client.refetchQueries({ queryKey: getGetGovernmentDomainsQueryKey() }); });
    expect(await screen.findByTestId("status-domains-refresh-error")).toBeInTheDocument();
    expect(within(screen.getByTestId("card-domain-health")).getByText("בריאות")).toBeInTheDocument();
    expect((screen.getByTestId("select-domain") as HTMLSelectElement).value).toBe("health");
  });

  it("polls automatically every 60 seconds without explicit refetch", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      ui();
      await screen.findByTestId("select-domain");
      fireEvent.change(screen.getByTestId("select-domain"), { target: { value: "health" } });
      domains = { ...base, observations: [...base.observations, obs("t", ["health"], ["m1"])] };
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      await waitFor(() => expect(screen.getByTestId("text-observation-count")).toHaveTextContent("2"));
      expect((screen.getByTestId("select-domain") as HTMLSelectElement).value).toBe("health");
    } finally { vi.useRealTimers(); }
  });

  it("clamps unmapped pagination when the refreshed list shrinks", async () => {
    domains = { ...base, observations: Array.from({ length: 45 }, (_, i) => obs(`u${i}`, [], [])) };
    ui();
    fireEvent.click(await screen.findByTestId("button-unmapped-next"));
    fireEvent.click(screen.getByTestId("button-unmapped-next"));
    expect(screen.getByTestId("text-unmapped-page")).toHaveTextContent("3");
    expect(screen.getAllByTestId(/^row-unmapped-observation-/)).toHaveLength(5);
    domains = { ...base, observations: Array.from({ length: 25 }, (_, i) => obs(`u${i}`, [], [])) };
    await act(async () => { await client.refetchQueries({ queryKey: getGetGovernmentDomainsQueryKey() }); });
    await waitFor(() => expect(screen.getByTestId("text-unmapped-page")).toHaveTextContent("2"));
    expect(screen.getAllByTestId(/^row-unmapped-observation-/)).toHaveLength(5);
  });

  it("links unmapped bodies to their detail and the bodies page opens it", async () => {
    ui();
    const link = await screen.findByTestId("link-unmapped-body-b1");
    expect(link.getAttribute("href")).toBe("/bodies?body=b1");
    client.clear();
    const { hook, searchHook } = memoryLocation({ path: "/bodies?body=b1" });
    render(<QueryClientProvider client={client}><Router hook={hook} searchHook={searchHook}><BodiesPage /></Router></QueryClientProvider>);
    const panels = await screen.findAllByTestId("panel-body-detail");
    expect(within(panels[panels.length - 1]).getAllByText("תאגיד בדיקה").length).toBeGreaterThan(0);
  });
});
