import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getGetMonitorSyncStatusQueryKey, getGetPublicSnapshotQueryKey } from "@workspace/api-client-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Overview from "@/pages/overview";
import Sources from "@/pages/sources";
import { ReloadButton } from "./shell";
import { ContentFreshnessNotice } from "./content-freshness";
import { snapshot, syncStatus } from "@/test/freshness-fixtures";

const successLabel = "המשיכה האחרונה הושלמה ועברה בדיקות תקינות.";
const unknownLabel = "לא ידוע — אין תאריך תקף זמין; אין להסיק עדכניות או היעדר פעילות.";
const staleLabel = /פעילות: אזהרה — התאריך ישן/;

function expectWarnings() {
  const notice = within(screen.getByTestId("content-freshness"));
  expect(notice.getByRole("heading", { name: "עדכניות התוכן — בנפרד מהצלחת האיסוף" })).toBeVisible();
  const attendance = within(notice.getByTestId("freshness-attendance"));
  expect(attendance.getByText(staleLabel)).toHaveTextContent("לפני 60 ימים; סף: 30 ימים");
  expect(attendance.getByText(/שינוי קובץ HTTP:/)).toHaveTextContent("התאריך בתוך סף האזהרה");
  expect(attendance.getByText(/שינוי קובץ HTTP:/)).toHaveTextContent("לפני 0 ימים; סף: 7 ימים");
  for (const key of ["people", "roles", "positions", "ministries"]) {
    const source = within(notice.getByTestId(`freshness-${key}`));
    expect(source.getByText(`פעילות: ${unknownLabel}`)).toBeVisible();
    expect(source.getByText(`שינוי קובץ HTTP: ${unknownLabel}`)).toBeVisible();
    expect(source.queryByText(/לפני 0 ימים|אזהרה — התאריך ישן/)).not.toBeInTheDocument();
  }
  expect(notice.getByText(/לא התחייבות של המקור ולא דירוג ביצועים/)).toBeVisible();
  expect(notice.getByText(/לא היעדר פעילות של אדם, שיעור נוכחות או איכות ביצועיו/)).toBeVisible();
  expect(notice.getByText(/שינוי קובץ אינו מעיד על אירוע חדש/)).toBeVisible();
}

it("renders stale activity, unknown dates and a genuine zero-day HTTP age distinctly", () => {
  render(<ContentFreshnessNotice freshness={syncStatus().freshness} />);
  expectWarnings();
});

// Exercise real pages, generated hooks, fetch parsing, and React Query caching.
// Only the HTTP boundary is replaced; no hook/component mocks hide regressions.
describe.each([
  ["overview", Overview],
  ["sources", Sources],
] as const)("%s freshness regression", (_name, Page) => {
  let client: QueryClient;
  let status: ReturnType<typeof syncStatus>;
  let failStatus: boolean;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-31T10:05:00Z"));
    status = syncStatus();
    failStatus = false;
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe("GET");
      if (String(input) === getGetMonitorSyncStatusQueryKey()[0]) {
        return Response.json(failStatus ? { error: "unavailable" } : status, { status: failStatus ? 503 : 200 });
      }
      if (String(input) === getGetPublicSnapshotQueryKey()[0]) return Response.json(snapshot);
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => client.clear());

  const settle = async () => {
    // Flush fetch promises and React Query's scheduled notifications, not polling.
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
  };
  const mount = () => render(
    <QueryClientProvider client={client}><Page /><ReloadButton /></QueryClientProvider>,
  );
  const statusCalls = () => fetchMock.mock.calls.filter(([url]) => url === getGetMonitorSyncStatusQueryKey()[0]).length;

  it("keeps stale warnings beside collection success after manual reload and a cold remount", async () => {
    const view = mount();
    await settle();
    expect(screen.getByText(successLabel)).toBeVisible();
    expectWarnings();
    const calls = statusCalls();
    fireEvent.click(screen.getByTestId("button-reload-snapshot"));
    await settle();
    expect(statusCalls()).toBeGreaterThan(calls);
    expect(screen.getByText(successLabel)).toBeVisible();
    expectWarnings();

    view.unmount();
    client.clear(); // A full reload has no in-memory query cache.
    mount();
    await settle();
    expect(statusCalls()).toBeGreaterThan(calls + 1);
    expect(screen.getByText(successLabel)).toBeVisible();
    expectWarnings();
    expect(screen.getByText(/איסוף חדש אינו הוכחה למינוי חדש או לפעילות חדשה/)).toBeVisible();
  });

  it("polls after 30 seconds and updates freshness even without a new collection", async () => {
    status.freshness.sources[0].activity = {
      date: "2026-10-01", age_days: 30, threshold_days: 30, status: "within_threshold",
    };
    mount();
    await settle();
    expect(within(screen.getByTestId("freshness-attendance")).queryByText(staleLabel)).not.toBeInTheDocument();
    const calls = statusCalls();
    await act(async () => { await vi.advanceTimersByTimeAsync(29_000); });
    expect(statusCalls()).toBe(calls);
    status = syncStatus(); // Same last_success; freshly evaluated historical data.
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    await settle();
    expect(statusCalls()).toBe(calls + 1);
    expectWarnings();
    expect(screen.getByText(successLabel)).toBeVisible();
  });

  it("retains cached freshness warnings on failed status polling and recovers", async () => {
    mount();
    await settle();
    expectWarnings();
    failStatus = true;
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("לא ניתן לברר כרגע את מצב האיסוף. אין להסיק שהנתונים מעודכנים.");
    expect(screen.queryByText(successLabel)).not.toBeInTheDocument();
    expectWarnings();
    expect(client.getQueryData(getGetMonitorSyncStatusQueryKey())).toEqual(status);
    expect(client.getQueryData(getGetPublicSnapshotQueryKey())).toEqual(snapshot);

    failStatus = false;
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    await settle();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(successLabel)).toBeVisible();
    expectWarnings();
  });

  it("does not invent freshness when the initial status request fails without cache", async () => {
    failStatus = true;
    mount();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("אין להסיק שהנתונים מעודכנים");
    expect(screen.queryByTestId("content-freshness")).not.toBeInTheDocument();
    expect(screen.queryByText(successLabel)).not.toBeInTheDocument();
  });
});
