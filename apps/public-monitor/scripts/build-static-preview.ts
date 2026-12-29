// Builds the private preview: the web app plus one JSON file per read endpoint.
// The real migrations, collectors and API routes run once against an in-process
// PostgreSQL (PGlite), so the preview needs no hosted database or server.
import { mkdir, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { PGlite } from "@electric-sql/pglite";

const ENDPOINTS = ["snapshot", "sync-status", "bodies", "domains", "governments"];
const output = new URL("../web/dist/api/public-monitor/", import.meta.url);

// @workspace/db requires a value at import; every query goes to PGlite instead.
process.env.DATABASE_URL = "postgresql://preview.invalid/preview";
// The preview has no accounts, whatever the build environment defines.
delete process.env.CLERK_SECRET_KEY;
delete process.env.CLERK_PUBLISHABLE_KEY;

const { pool } = await import("../lib/db/src/index");
const { runMigrations } = await import("../lib/db/src/migrate");

const database = await PGlite.create();
const query = async (sql: string, params?: unknown[]) =>
  params ? database.query(sql, params) : (await database.exec(sql)).at(-1) ?? { rows: [] };
const client = { query, release() {} };
Object.assign(pool, { query, connect: async () => client });

const migrated = await runMigrations({ connect: async () => client, end: async () => {} } as unknown as Parameters<typeof runMigrations>[0]);
if (!migrated) throw new Error("Preview migrations failed");

const { runCollectionIfDue } = await import("../server/src/lib/monitor-sync");
const { bodySync } = await import("../server/src/lib/body-sync");
const { governmentSync } = await import("../server/src/lib/government-sync");
// A failed source is recorded and shown as such by the app; it does not fail the build.
await runCollectionIfDue();
await bodySync.tick();
await governmentSync.tick();

const { default: app } = await import("../server/src/app");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
if (!address || typeof address === "string") throw new Error("Preview API did not start");
await mkdir(output, { recursive: true });
for (const name of ENDPOINTS) {
  const response = await fetch(`http://127.0.0.1:${address.port}/api/public-monitor/${name}`);
  if (!response.ok) throw new Error(`Preview endpoint ${name} returned ${response.status}`);
  await writeFile(new URL(`${name}.json`, output), await response.text());
}
server.close();
await database.close();
console.log(`Preview data written for: ${ENDPOINTS.join(", ")}`);
process.exit(0);
