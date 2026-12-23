import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getGetPublicSnapshotQueryKey } from "@workspace/api-client-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { snapshot } from "@/test/freshness-fixtures";
import { SnapshotGate } from "./gate";
import { ReloadButton } from "./shell";

describe("SnapshotGate request failures", () => {
  let client: QueryClient;
  let fail: boolean;
  let response: typeof snapshot;

  beforeEach(() => {
    fail = false;
    response = snapshot;
    client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, gcTime: Infinity } } });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe(getGetPublicSnapshotQueryKey()[0]);
      return Response.json(fail ? { error: "unavailable" } : response, { status: fail ? 503 : 200 });
    }));
  });

  afterEach(() => client.clear());

  const settle = async () => {
    await waitFor(() => expect(screen.getByTestId("button-reload-snapshot")).toBeEnabled());
  };
  const mount = () => render(
    <QueryClientProvider client={client}>
      <SnapshotGate>{(data) => (
        <div>
          <p data-testid="snapshot-content">{data.revision}</p>
          <ReloadButton />
        </div>
      )}</SnapshotGate>
    </QueryClientProvider>,
  );
  const reload = async () => {
    fireEvent.click(screen.getByTestId("button-reload-snapshot"));
    await waitFor(() => {
      if (fail) expect(screen.getByTestId("status-snapshot-cached")).toBeVisible();
      else expect(screen.getByTestId("snapshot-content")).toHaveTextContent(response.revision);
    });
  };

  it("blocks an initial failure without inventing data and recovers on retry", async () => {
    fail = true;
    mount();
    expect(screen.getByText("טוען את העותק השמור…")).toBeInTheDocument();
    await settle();
    expect(screen.getByTestId("status-snapshot-error")).toHaveTextContent("העותק השמור אינו זמין כרגע");
    expect(screen.queryByTestId("snapshot-content")).not.toBeInTheDocument();
    expect(screen.queryByTestId("status-snapshot-cached")).not.toBeInTheDocument();
    expect(client.getQueryData(getGetPublicSnapshotQueryKey())).toBeUndefined();

    fail = false;
    await reload();
    expect(screen.getByTestId("snapshot-content")).toHaveTextContent("fixture");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps cached children mounted on refetch failure and removes the warning after recovery", async () => {
    mount();
    await settle();
    const content = screen.getByTestId("snapshot-content");
    expect(content).toHaveTextContent("fixture");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fail = true;
    await reload();
    expect(screen.getByTestId("snapshot-content")).toBe(content);
    expect(content).toHaveTextContent("fixture");
    expect(screen.queryByTestId("status-snapshot-error")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("מוצג העותק האחרון שנטען ונשמר בזיכרון הדפדפן");
    expect(screen.getByRole("alert")).toHaveTextContent("ייתכן שאינו מעודכן");
    expect(client.getQueryData(getGetPublicSnapshotQueryKey())).toEqual(snapshot);

    fail = false;
    response = { ...snapshot, revision: "recovered" };
    await reload();
    expect(screen.getByTestId("snapshot-content")).toBe(content);
    expect(content).toHaveTextContent("recovered");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(client.getQueryData(getGetPublicSnapshotQueryKey())).toEqual(response);
  });
});
