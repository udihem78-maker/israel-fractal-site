import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { focusManager, onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { getGetMonitorSyncStatusQueryKey, getGetPublicSnapshotQueryKey } from "@workspace/api-client-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/lib/query-client";
import { snapshot } from "@/test/freshness-fixtures";
import { SnapshotGate } from "./gate";
import { Shell } from "./shell";

// These tests exercise public snapshot retries, not the optional account session.
// The shell now includes account controls; isolate them without contacting Clerk.
vi.mock("./auth-controls", () => ({ AuthControls: () => null }));

describe("cold snapshot failures with production query defaults and shell", () => {
  let client: ReturnType<typeof createQueryClient>;
  let fail: boolean;
  let requests: number;
  let statusRequests: number;

  beforeEach(() => {
    vi.useFakeTimers();
    focusManager.setFocused(true);
    onlineManager.setOnline(true);
    client = createQueryClient();
    fail = true;
    requests = 0;
    statusRequests = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === getGetPublicSnapshotQueryKey()[0]) {
        requests++;
        return Response.json(fail ? { error: "unavailable" } : snapshot, { status: fail ? 503 : 200 });
      }
      if (String(input) === getGetMonitorSyncStatusQueryKey()[0]) statusRequests++;
      return Response.json({ error: "unavailable" }, { status: 503 });
    }));
  });
  afterEach(() => {
    cleanup();
    client.clear();
    focusManager.setFocused(undefined);
    onlineManager.setOnline(true);
  });

  // Small ticks let React commit between query retries/observer mounts.
  const advance = async (ms: number) => {
    for (let elapsed = 0; elapsed < ms; elapsed += 100) {
      await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    }
  };
  const app = (page = "initial") => (
    <QueryClientProvider client={client}>
      <Shell>
        <SnapshotGate key={page}>{(data) => <p data-testid="snapshot-content">{data.revision}</p>}</SnapshotGate>
      </Shell>
    </QueryClientProvider>
  );
  const expectSettledError = () => {
    expect(screen.getByTestId("status-snapshot-error")).toBeVisible();
    expect(screen.queryByTestId("snapshot-content")).not.toBeInTheDocument();
    expect(screen.queryByText("טוען את העותק השמור…")).not.toBeInTheDocument();
    for (const button of screen.getAllByTestId("button-reload-snapshot")) expect(button).toBeEnabled();
  };
  const expectRecovered = () => {
    expect(screen.getByTestId("snapshot-content")).toHaveTextContent(snapshot.revision);
    expect(screen.queryByTestId("status-snapshot-error")).not.toBeInTheDocument();
    expect(client.getQueryData(getGetPublicSnapshotQueryKey())).toEqual(snapshot);
    expect(screen.getByTestId("button-reload-snapshot")).toBeEnabled();
  };

  it.each(["window focus", "reconnect"] as const)(
    "bounds failed %s attempts and automatically displays a recovered snapshot",
    async (trigger) => {
      // Use React Query's browser-event managers without replacing query options
      // or remounting the Shell; each transition represents one external event.
      const setActive = (active: boolean) => {
        if (trigger === "window focus") focusManager.setFocused(active);
        else onlineManager.setOnline(active);
      };
      const triggerRecovery = async () => {
        await act(async () => { setActive(false); });
        await act(async () => { setActive(true); });
      };

      render(app());
      await advance(10_000);
      expect(requests).toBe(4);
      expectSettledError();

      await triggerRecovery();
      await advance(10_000);
      expect(requests).toBe(8);
      expectSettledError();
      await advance(20_000);
      expect(requests).toBe(8);
      expectSettledError();

      fail = false;
      await triggerRecovery();
      await advance(100);
      expect(requests).toBe(9);
      expectRecovered();
      await advance(20_000);
      expect(requests).toBe(9);
      expectRecovered();
    },
  );

  it("polls snapshots every five minutes independently of sync status and recovers automatically", async () => {
    render(app());
    await advance(10_000);
    expect(requests).toBe(4);
    expectSettledError();
    const initialStatusRequests = statusRequests;

    // Query polling restarts after the final retry settles, not at mount time.
    const advanceToBeforeSnapshotPoll = async () => {
      const settledAt = client.getQueryState(getGetPublicSnapshotQueryKey())!.errorUpdatedAt;
      await advance(settledAt + 300_000 - Date.now() - 100);
    };
    await advanceToBeforeSnapshotPoll();
    expect(requests).toBe(4);
    expect(statusRequests).toBeGreaterThan(initialStatusRequests);
    expectSettledError();
    await advance(100);
    expect(requests).toBe(5);
    await advance(10_000);
    expect(requests).toBe(8);
    expectSettledError();
    await advance(20_000);
    expect(requests).toBe(8);
    expectSettledError();

    fail = false;
    await advanceToBeforeSnapshotPoll();
    expect(requests).toBe(8);
    await advance(200);
    expect(requests).toBe(9);
    expectRecovered();
    await advance(20_000);
    expect(requests).toBe(9);
    expectRecovered();
  });

  it("stops after the default three retries, including after a page remount", async () => {
    const view = render(app());
    await advance(10_000);
    expect(requests).toBe(4);
    expectSettledError();
    await advance(20_000);
    expect(requests).toBe(4);
    view.rerender(app("another-page"));
    await advance(10_000);
    expect(requests).toBe(4);
    expectSettledError();
  });

  it.each([0, 1])("bounds a failed manual retry and recovers from reload button %i", async (buttonIndex) => {
    render(app());
    await advance(10_000);
    expectSettledError();
    fireEvent.click(screen.getAllByTestId("button-reload-snapshot")[buttonIndex]);
    await advance(100);
    expect(screen.getAllByTestId("button-reload-snapshot")[0]).toBeDisabled();
    await advance(10_000);
    expect(requests).toBe(8);
    expectSettledError();
    await advance(10_000);
    expect(requests).toBe(8);

    fail = false;
    fireEvent.click(screen.getAllByTestId("button-reload-snapshot")[buttonIndex]);
    await advance(100);
    expect(requests).toBe(9);
    expectRecovered();
  });
});
