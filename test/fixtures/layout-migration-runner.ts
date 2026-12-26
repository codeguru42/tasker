// A child process for the guard tests of the layout migration. It prints "ready" and runs the layout migration with one
// step. A call of the step appends the line "called" to the call log, waits for holdMs ms and gives the move of case 19.
// Arguments: dbPath, dataRoot, callLogPath, holdMs.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Config } from "../../src/config/schema.js";
import { runLayoutMigration } from "../../src/store/layout-migration.js";
import type { LayoutStep } from "../../src/store/layout-steps.js";
import { configureSqlite } from "../../src/store/sqlite.js";

const [dbPath, dataRoot, callLogPath, holdText] = process.argv.slice(2);

const step: LayoutStep = (root) => {
  appendFileSync(callLogPath, "called\n");
  // The wait blocks the process, so the transaction of the run stays open.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(holdText));
  return [{ from: join(root, "old/q"), to: join(root, "new/questions") }];
};

try {
  const db = new DatabaseSync(dbPath);
  configureSqlite(db);
  console.log("ready");
  await runLayoutMigration(db, { config: { dataRoot } as Config, env: {} }, [step]);
  db.close();
} catch (error) {
  console.error(error);
  process.exit(1);
}
