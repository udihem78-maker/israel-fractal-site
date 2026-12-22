#!/usr/bin/env node
// Usage: node collect.mjs [country] [--check] [--force]
import { readFile, rename, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { ANSWER_WINDOW_DAYS, FULL_TERM_DAYS, METHOD_VERSION, MIN_ACTIVE_DAYS, assertComplete, buildComparison, diffDatasets } from "./lib/metrics.mjs";

const args = process.argv.slice(2);
const checkOnly = args.includes("--check");
const country = args.find((a) => !a.startsWith("-")) ?? "il";
if (!/^[a-z]{2}$/.test(country)) throw new Error("Country must be a two-letter code");
const file = (name) => new URL(`./data/${name}.json`, import.meta.url);
const load = async (name) => {
  try { return JSON.parse(await readFile(file(name), "utf8")); } catch (error) { if (error.code === "ENOENT") return null; throw error; }
};
const save = async (name, value) => {
  const temporary = new URL(`${file(name).href}.tmp`);
  await writeFile(temporary, `${JSON.stringify(value, null, 1)}\n`);
  await rename(temporary, file(name));
};

const adapter = await import(`./countries/${country}.mjs`);
const now = new Date();
const asOf = now.toISOString().slice(0, 10);
const model = await adapter.collect(asOf);
const { governments, ministries } = buildComparison(model, asOf);
const content = { governments, ministries, budget_laws: model.budget_laws, outcomes: model.outcomes, data_notes: model.notes };
const previous = await load(country);
assertComplete(previous, content);

// Days in office grow every day, so the digest covers source facts only.
const digest = createHash("sha256").update(JSON.stringify({ ...model, notes: undefined })).digest("hex");
const events = diffDatasets(previous, content, asOf);
const dataset = {
  schema_version: 1, method: { version: METHOD_VERSION, full_term_days: FULL_TERM_DAYS, min_active_days: MIN_ACTIVE_DAYS, answer_window_days: ANSWER_WINDOW_DAYS },
  country: adapter.meta.country, country_name: adapter.meta.name, currency: adapter.meta.currency, sources: adapter.meta.sources,
  as_of: asOf, collected_at: now.toISOString(), source_digest: digest, source_changed_on: previous?.source_digest === digest ? previous.source_changed_on : asOf, ...content,
};
console.log(`${governments.length} governments, ${ministries.length} ministries, ${events.length} changes, digest ${digest.slice(0, 12)}`);
// A run that finds nothing new rewrites the file weekly, so the repository is not filled with daily commits.
const age = previous ? (Date.parse(asOf) - Date.parse(previous.as_of)) / 86400_000 : Infinity;
if (checkOnly) console.log("Check only; nothing written");
else if (previous?.source_digest === digest && previous.method.version === METHOD_VERSION && age < 7 && !args.includes("--force")) console.log("Source unchanged; kept the stored dataset");
else {
  await save(country, dataset);
  await save(`${country}-changes`, [...events, ...((await load(`${country}-changes`)) ?? [])]);
}
