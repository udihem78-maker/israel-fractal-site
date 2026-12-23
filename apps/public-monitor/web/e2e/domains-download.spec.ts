import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { parse } from "csv-parse/sync";
import { domainsFixture, matching } from "./domains-download.fixture";

test("browser delivers all filtered records as a Hebrew UTF-8 CSV, across pages", async ({ page }, testInfo) => {
  const unexpected: string[] = [];
  const apiRequests: string[] = [];
  // Intercept before navigation. Never forward data requests to a real API/source.
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/")) {
      apiRequests.push(url.pathname);
      if (url.pathname === "/api/public-monitor/domains") {
        return route.fulfill({ json: domainsFixture });
      }
      if (url.pathname === "/api/public-monitor/bodies") {
        return route.fulfill({ json: { bodies: [], sources: [], interval_hours: 24, scheduler_enabled: false } });
      }
    } else if (url.origin === "http://127.0.0.1:4179") {
      return route.continue();
    }
    unexpected.push(url.href);
    return route.abort();
  });
  await page.goto("/");
  await expect(page.getByTestId("text-observation-count")).toHaveText("(30)");
  await page.getByTestId("select-report-year").selectOption("2023");
  await expect(page.getByTestId("text-observation-count")).toHaveText("(29)");
  await page.getByTestId("select-domain").selectOption("health");
  await expect(page.getByTestId("text-observation-count")).toHaveText("(27)");
  await page.getByTestId("select-ministry").selectOption("m1");
  await expect(page.getByTestId("text-observation-count")).toHaveText("(26)");
  await page.getByTestId("input-domain-search").fill("בדיקת הורדה");
  await expect(page.getByTestId("text-observation-count")).toHaveText("(25)");
  await page.getByTestId("button-obs-next").click();
  await expect(page.getByTestId(/^card-observation-/)).toHaveCount(5);
  const button = page.getByTestId("button-export-observations");
  await expect(button).toHaveText("הורדת CSV — 25 רשומות");
  const requestsBeforeDownload = [...apiRequests];
  const downloading = page.waitForEvent("download");
  await button.click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("government-report-historical-25-records.csv");
  const saved = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(saved);
  expect(await download.failure()).toBeNull();
  const bytes = await readFile(saved);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  // Use an independent CSV parser: embedded newlines are not extra records.
  const records = parse(text, { bom: true, columns: true, skip_empty_lines: true }) as Record<string, string>[];
  expect(records).toHaveLength(25);
  expect(records.map((row) => row["מזהה רשומה"]).sort()).toEqual(matching.map((row) => row.id).sort());
  for (const original of matching) {
    expect(records.find((row) => row["מזהה רשומה"] === original.id)).toMatchObject({
      "כותרת": original.title, "תיאור": original.description,
      "משרדים": "משרד הבריאות", "תחומים": "בריאות", "מקור": "דוח בדיקה היסטורי",
    });
  }
  expect(apiRequests).toEqual(requestsBeforeDownload);
  expect(unexpected).toEqual([]);
  await page.getByTestId("input-domain-search").fill("אין התאמה");
  await expect(button).toBeDisabled();
});
