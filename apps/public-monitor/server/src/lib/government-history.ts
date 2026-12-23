import { readFile } from "node:fs/promises";
import { GetGovernmentHistoryResponse } from "@workspace/api-zod";
import { governmentHistoryDirectory } from "../paths";

const read = async (name: string) => JSON.parse(await readFile(new URL(name, governmentHistoryDirectory), "utf8"));
type History = ReturnType<typeof GetGovernmentHistoryResponse.parse>;
let cached: Promise<History> | null = null;

/** The files change only with a deployment, so one validated read serves the process. */
export function loadGovernmentHistory(): Promise<History> {
  cached ??= Promise.all([read("il.json"), read("il-changes.json")])
    .then(([dataset, changes]) => GetGovernmentHistoryResponse.parse({ ...dataset, changes }))
    .catch((error) => { cached = null; throw error; });
  return cached;
}
