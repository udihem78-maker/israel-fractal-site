import { act, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getGetMonitorSyncStatusQueryKey, getGetPublicSnapshotQueryKey, type PublicSnapshot } from "@workspace/api-client-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Overview from "@/pages/overview";
import Sources from "@/pages/sources";
import { fmtDate } from "@/lib/snapshot";
import { snapshot, syncStatus } from "@/test/freshness-fixtures";

function collectedSnapshot(): PublicSnapshot {
  const metrics = {
    current_attendance: null, vote_participation: null,
    service_results: null, composite_score: null,
    documented_committee_meetings: {
      value: null, start: "2026-09-01", end: "2026-09-01",
      status: "historical", is_attendance_rate: false,
    },
  };
  return {
    ...structuredClone(snapshot),
    fetched_at: "2026-11-01T10:00:00Z",
    imported_at: "2026-11-01T10:00:01Z",
    snapshot_sha256: "new-snapshot-hash",
    sources: {
      people: {
        url: "https://example.org/people.csv", bytes: 4321,
        last_modified: "2026-10-31T09:00:00Z", sha256: "new-people-hash",
      },
    },
    people: [
      {
        id: "fixture-mk", name: "חבר כנסת לבדיקה", is_mk: true,
        is_minister: false, is_government: false, faction: null,
        roles: [], role_history: [], committees: [], metrics,
        source_url: "https://example.org/people.csv",
      },
      {
        id: "fixture-minister", name: "שר לבדיקה", is_mk: true,
        is_minister: true, is_government: true, faction: null,
        roles: [], role_history: [], committees: [], metrics,
        source_url: "https://example.org/people.csv",
      },
    ],
    ministries: [{ id: "fixture-ministry", name: "משרד לבדיקה", government: 37, official_ids: [], director_general: null,
      metrics: { budget_execution: null, service_time: null, target_delivery: null } }],
  };
}

// Real pages and generated HTTP hooks: only fetch is mocked. In particular,
// neither invalidation nor the snapshot cache is manually triggered by a test.
describe.each([
  ["overview", Overview],
  ["sources", Sources],
] as const)("%s collection-success regression", (page, Page) => {
  let client: QueryClient;
  let status: ReturnType<typeof syncStatus>;
  let servedSnapshot: PublicSnapshot;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-01T09:59:00Z"));
    status = syncStatus();
    servedSnapshot = {
      ...structuredClone(snapshot),
      snapshot_sha256: "old-snapshot-hash",
      sources: {
        people: {
          url: "https://example.org/people.csv", bytes: 1234,
          last_modified: "2026-10-30T09:00:00Z", sha256: "old-people-hash",
        },
      },
    };
    // Infinite freshness rules out an incidental stale-time refetch as the
    // reason the snapshot updates; SyncStatus still uses its real 30s polling.
    client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } },
    });
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe("GET");
      if (String(input) === getGetMonitorSyncStatusQueryKey()[0]) return Response.json(status);
      if (String(input) === getGetPublicSnapshotQueryKey()[0]) return Response.json(servedSnapshot);
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => client.clear());

  const calls = (key: readonly unknown[]) =>
    fetchMock.mock.calls.filter(([url]) => String(url) === key[0]).length;
  const settle = async () => {
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
  };
  const poll = async () => {
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    await settle();
  };
  const mount = async () => {
    render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
    await settle();
  };
  function expectSnapshotVisible(expected: PublicSnapshot) {
    if (page === "overview") {
      expect(screen.getByTestId("text-count-unique")).toHaveTextContent(expected.people.length ? /^2$/ : /^0$/);
      expect(screen.getByTestId("text-count-mk")).toHaveTextContent(expected.people.length ? /^2$/ : /^0$/);
      expect(screen.getByTestId("text-count-gov")).toHaveTextContent(expected.people.length ? /^1$/ : /^0$/);
      expect(screen.getByTestId("text-count-ministries")).toHaveTextContent(expected.ministries.length ? /^1$/ : /^0$/);
      const collection = within(screen.getByRole("heading", { name: "איסוף העותק" }).parentElement!);
      expect(collection.getAllByText(fmtDate(expected.fetched_at, true)!)[0]).toBeVisible();
      expect(collection.getAllByText(fmtDate(expected.imported_at, true)!)).toHaveLength(2);
    } else {
      const source = within(screen.getByTestId("link-source-people").closest("li")!);
      expect(source.getByText(expected.sources.people.sha256)).toBeVisible();
      expect(source.getByText(fmtDate(expected.sources.people.last_modified, true)!)).toBeVisible();
      expect(source.getByText(new Intl.NumberFormat("he-IL").format(expected.sources.people.bytes))).toBeVisible();
      expect(screen.getByText(expected.snapshot_sha256)).toBeVisible();
    }
  }

  it("refreshes the visible snapshot once when polling reports a new last_success", async () => {
    await mount();
    expectSnapshotVisible(servedSnapshot);
    // Establish baseline after the initial success effect has settled.
    const snapshotCalls = calls(getGetPublicSnapshotQueryKey());
    const statusCalls = calls(getGetMonitorSyncStatusQueryKey());
    servedSnapshot = collectedSnapshot();
    status = { ...status, last_success: servedSnapshot.fetched_at };
    await poll();

    expect(calls(getGetMonitorSyncStatusQueryKey())).toBe(statusCalls + 1);
    expect(calls(getGetPublicSnapshotQueryKey())).toBe(snapshotCalls + 1);
    expect(client.getQueryData(getGetPublicSnapshotQueryKey())).toEqual(servedSnapshot);
    expectSnapshotVisible(servedSnapshot);
    if (page === "sources") {
      expect(screen.queryByText("old-people-hash")).not.toBeInTheDocument();
      expect(screen.queryByText("old-snapshot-hash")).not.toBeInTheDocument();
    }
    await poll();
    expect(calls(getGetPublicSnapshotQueryKey())).toBe(snapshotCalls + 1);
    expectSnapshotVisible(servedSnapshot);
  });

  it("does not fetch the snapshot again across polls with unchanged last_success", async () => {
    await mount();
    const original = servedSnapshot;
    const snapshotCalls = calls(getGetPublicSnapshotQueryKey());
    const statusCalls = calls(getGetMonitorSyncStatusQueryKey());
    servedSnapshot = collectedSnapshot(); // Would be visible if an unwanted fetch occurred.
    for (let i = 1; i <= 3; i++) {
      // Ensure the status response actually changes, not just its object identity.
      status = {
        ...status, running: i % 2 === 1,
        freshness: { ...status.freshness, evaluated_at: new Date(Date.now()).toISOString() },
      };
      await poll();
      expect(calls(getGetMonitorSyncStatusQueryKey())).toBe(statusCalls + i);
      expect(client.getQueryData(getGetMonitorSyncStatusQueryKey())).toEqual(status);
      expect(calls(getGetPublicSnapshotQueryKey())).toBe(snapshotCalls);
      expect(client.getQueryData(getGetPublicSnapshotQueryKey())).toEqual(original);
      expectSnapshotVisible(original);
    }
  });
});
