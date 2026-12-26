import type { DatabaseSync } from "node:sqlite";
import { errorMessage } from "../error-message.js";

// The time that a process waits for a lock that another process holds.
const BUSY_TIMEOUT_MS = 5000;
const SQLITE_BUSY = 5;

function isBusy(error: unknown): boolean {
  const code = (error as { errcode?: unknown }).errcode;
  return typeof code === "number" && (code & 0xff) === SQLITE_BUSY;
}

// An error of a lock that another process holds gets a text that names this cause. Each other error stays unchanged.
function explainedError(error: unknown): unknown {
  if (!isBusy(error)) return error;
  return new Error(`another process blocks the layout migration or the database: ${errorMessage(error)}`, {
    cause: error,
  });
}

// The value of fn. An error of fn passes through explainedError.
export function explainBusy<T>(fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    throw explainedError(error);
  }
}

// Like explainBusy, for an async fn.
export async function explainBusyAsync<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw explainedError(error);
  }
}

// SQLite does not call the busy handler when this switch upgrades a read lock to a write lock.
export function switchJournalMode(db: DatabaseSync, mode: "WAL" | "DELETE"): void {
  const end = Date.now() + BUSY_TIMEOUT_MS;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try {
      db.exec(`PRAGMA journal_mode = ${mode}`);
      return;
    } catch (error) {
      if (!isBusy(error) || Date.now() >= end) throw error;
      Atomics.wait(pause, 0, 0, 10);
    }
  }
}

export function configureSqlite(db: DatabaseSync): void {
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  switchJournalMode(db, "WAL");
  db.exec("PRAGMA foreign_keys = ON");
}
