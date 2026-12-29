import { expect, it } from "vitest";
import { isPartialUpdate } from "./snapshot";

it("separates a completed collection with a missing source from a failed one", () => {
  const at = { last_attempt: "2026-12-26T09:00:00Z", last_success: "2026-12-26T09:01:00Z" };
  expect(isPartialUpdate({ ...at, last_error: "חסר מקור" })).toBe(true);
  expect(isPartialUpdate({ ...at, last_error: null })).toBe(false);
  expect(isPartialUpdate({ ...at, last_attempt: "2026-12-26T10:00:00Z", last_error: "כשל" })).toBe(false);
  expect(isPartialUpdate({ ...at, last_success: null, last_error: "כשל" })).toBe(false);
});
