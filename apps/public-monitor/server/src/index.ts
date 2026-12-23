import app from "./app";
import { listen } from "./lib/server-listen";
import { logger } from "./lib/logger";
import { startMonitorSync, stopMonitorSync } from "./lib/monitor-sync";
import { bodySync } from "./lib/body-sync";
import { governmentSync } from "./lib/government-sync";
import { pool } from "@workspace/db";

const rawPort = process.env["PORT"] ?? "3001";

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

// Fail startup before accepting traffic if migrations/configuration are missing.
for (const table of ["monitor_sync", "body_sources", "government_sources"]) {
  await pool.query(`SELECT 1 FROM ${table} LIMIT 1`);
}
const server = listen(app, port, "0.0.0.0", {
  onListening: () => {
    logger.info({ port }, "Server listening");
    startMonitorSync();
    // All collectors share one switch: only the authoritative worker enables it.
    if (process.env.MONITOR_SYNC_ENABLED === "true") {
      bodySync.start();
      governmentSync.start();
    }
  },
  onError: (err) => {
    logger.error({ err, port }, "Error listening on port");
    process.exit(1);
  },
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    stopMonitorSync();
    bodySync.stop();
    governmentSync.stop();
    server.close(() => { void pool.end().then(() => process.exit(0)); });
    // An in-flight collection may be slow; PostgreSQL releases its lock on exit.
    setTimeout(() => process.exit(1), 15_000).unref();
  });
}
