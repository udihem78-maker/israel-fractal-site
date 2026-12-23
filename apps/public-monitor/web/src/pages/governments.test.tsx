import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getGetGovernmentHistoryQueryKey, type GovernmentHistory } from "@workspace/api-client-react";
import { beforeEach, expect, it, vi } from "vitest";
import { governmentsCsv, parseSelection, sortGovernments } from "@/lib/governments";
import GovernmentsPage from "./governments";

const file = path.resolve(import.meta.dirname, "../../../governments/data/il.json");
const history: GovernmentHistory = { ...JSON.parse(readFileSync(file, "utf8")), changes: [{ detected_on: "2026-12-23", type: "head_added", government: 38, ministry: "משרד הבריאות", person: "שם בדיקה", date: "2026-12-23" }] };

function open(search = "") {
  window.history.replaceState(null, "", `/governments${search}`);
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(getGetGovernmentHistoryQueryKey(), history);
  return render(<QueryClientProvider client={client}><GovernmentsPage /></QueryClientProvider>);
}
beforeEach(() => {
  window.history.replaceState(null, "", "/governments");
  // jsdom has no layout; recharts only needs the observer to exist.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

it("lists every government and never scores the provisional one", () => {
  open();
  expect(within(screen.getByTestId("table-governments")).getAllByRole("row")).toHaveLength(history.governments.length + 1);
  expect(screen.getByTestId("row-government-0")).toHaveTextContent("ממשלה זמנית, מחוץ להשוואה");
  expect(screen.getByText(/שם בדיקה נכנס/)).toBeInTheDocument();
});

it("keeps the compared governments in the address and stops at four", () => {
  open("?compare=36,35");
  const compare = screen.getByTestId("table-compare");
  expect(within(compare).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["נתון", "ממשלה 36", "ממשלה 35"]);
  fireEvent.click(screen.getByLabelText("השוואת ממשלה 34"));
  fireEvent.click(screen.getByLabelText("השוואת ממשלה 1"));
  expect(new URLSearchParams(window.location.search).get("compare")).toBe("36,35,34,1");
  expect(screen.getByLabelText("השוואת ממשלה 2")).toBeDisabled();
});

it("shows a ministry across governments with missing budget years marked", () => {
  open("?view=ministries&ministry=21");
  const heads = screen.getByTestId("table-heads");
  expect(heads).toHaveTextContent("הממשלה הזמנית");
  expect(within(heads).getAllByText("אין נתון").length).toBeGreaterThan(20);
});

it("sorts missing scores last, ignores unknown selections and exports blanks for missing values", () => {
  expect(sortGovernments(history.governments, "score").at(-1)?.index.score).toBeNull();
  expect(parseSelection("36,36,999,x,-1,35", [35, 36])).toEqual([36, 35]);
  const provisional = governmentsCsv(history).split("\r\n")[1];
  expect(provisional.split(",")[5]).toBe('""');
});
