import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getGetPublicSnapshotQueryKey, type Person, type PublicSnapshot } from "@workspace/api-client-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { snapshot } from "@/test/freshness-fixtures";
import DirectoryPage from "./directory";

const person: Person = {
  id: "selected", name: "אדם לבדיקה", faction: "סיעת בדיקה",
  is_mk: true, is_government: false, is_minister: false,
  roles: [], role_history: [], committees: ["ועדת בדיקה"],
  source_url: "https://example.org/person",
  metrics: {
    current_attendance: null, vote_participation: null,
    service_results: null, composite_score: null,
    documented_committee_meetings: {
      value: 3, start: "2026-09-01", end: "2026-09-01",
      status: "historical", is_attendance_rate: false,
    },
  },
};

describe("directory state during snapshot request failure", () => {
  let client: QueryClient;
  let response: PublicSnapshot;
  let pendingResponse: ((response: Response) => void) | undefined;

  beforeEach(() => {
    response = {
      ...snapshot,
      people: [
        person,
        { ...person, id: "other-name", name: "שם אחר" },
        { ...person, id: "other-faction", faction: "סיעה אחרת" },
        { ...person, id: "other-type", is_mk: false },
      ],
    };
    pendingResponse = undefined;
    // Isolate cached request failures from observer-mount retry policy.
    client = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false, gcTime: Infinity } },
    });
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
      expect(String(input)).toBe(getGetPublicSnapshotQueryKey()[0]);
      return new Promise<Response>((resolve) => { pendingResponse = resolve; });
    }));
  });

  afterEach(() => client.clear());

  async function finishRequest(status: number) {
    await waitFor(() => expect(pendingResponse).toBeDefined());
    await act(async () => {
      pendingResponse!(Response.json(status === 200 ? response : { error: "unavailable" }, { status }));
      pendingResponse = undefined;
    });
    await waitFor(() => expect(client.isFetching()).toBe(0));
  }

  function refetch() {
    // A background refetch can happen while the modal is open. Do not simulate
    // clicking the reload button behind Radix's modal interaction barrier.
    act(() => { void client.refetchQueries({ queryKey: getGetPublicSnapshotQueryKey() }); });
  }

  it.each([false, true])("preserves filters and cached rows, with detail open=%s, through failure and recovery", async (openDetail) => {
    render(<QueryClientProvider client={client}><DirectoryPage /></QueryClientProvider>);
    await finishRequest(200);
    await screen.findByTestId("card-person-selected");
    expect(screen.getAllByTestId(/^card-person-/)).toHaveLength(4);

    fireEvent.change(screen.getByLabelText("חיפוש לפי שם, סיעה או ועדה"), { target: { value: "אדם" } });
    fireEvent.change(screen.getByLabelText("סיעה"), { target: { value: person.faction } });
    fireEvent.change(screen.getByLabelText("סוג"), { target: { value: "mk" } });
    if (openDetail) fireEvent.click(screen.getByTestId("card-person-selected"));

    const expectState = (meetings: number) => {
      expect(screen.getByTestId("input-search-people")).toHaveValue("אדם");
      expect(screen.getByTestId("select-faction")).toHaveValue(person.faction);
      expect(screen.getByTestId("select-type")).toHaveValue("mk");
      expect(screen.getAllByTestId(/^card-person-/)).toHaveLength(1);
      expect(screen.getByTestId("card-person-selected")).toBeVisible();
      expect(screen.getByTestId("card-person-selected")).toHaveTextContent(`ישיבות מתועדות: ${meetings}`);
      expect(screen.queryByTestId("status-snapshot-error")).not.toBeInTheDocument();
      if (openDetail) {
        const dialog = screen.getByRole("dialog", { name: person.name });
        expect(dialog).toBeVisible();
        expect(within(dialog).getByTestId("text-person-meetings")).toHaveTextContent(String(meetings));
      } else {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      }
    };
    expectState(3);

    refetch();
    expectState(3); // Pending requests must not replace the page with a loader.
    await finishRequest(503);
    const warning = await screen.findByTestId("status-snapshot-cached");
    expect(warning).toBeVisible();
    expect(warning).toHaveAttribute("role", "alert");
    expect(warning).toHaveTextContent("מוצג העותק האחרון שנטען ונשמר בזיכרון הדפדפן");
    expect(warning).toHaveTextContent("ייתכן שאינו מעודכן");
    expect(warning).toHaveTextContent("כשל זה אינו מעיד על כשל באיסוף מהמקורות");
    expectState(3);
    expect(client.getQueryData(getGetPublicSnapshotQueryKey())).toEqual(response);

    response = {
      ...response, revision: "recovered",
      people: response.people.map((p) => p.id !== person.id ? p : {
        ...p, metrics: {
          ...p.metrics,
          documented_committee_meetings: { ...p.metrics.documented_committee_meetings, value: 7 },
        },
      }),
    };
    refetch();
    expectState(3);
    await finishRequest(200);
    await waitFor(() => expect(screen.queryByTestId("status-snapshot-cached")).not.toBeInTheDocument());
    expectState(7); // Recovery updates both the filtered row and the open detail.
    expect(client.getQueryData(getGetPublicSnapshotQueryKey())).toEqual(response);

    if (openDetail) {
      fireEvent.click(screen.getByRole("button", { name: "סגירה" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    }
    // Interaction still works after recovery; filters weren't merely frozen.
    fireEvent.click(screen.getByRole("button", { name: "איפוס" }));
    expect(screen.getByTestId("input-search-people")).toHaveValue("");
    expect(screen.getByTestId("select-faction")).toHaveValue("all");
    expect(screen.getByTestId("select-type")).toHaveValue("all");
    expect(screen.getAllByTestId(/^card-person-/)).toHaveLength(4);
  });
});
