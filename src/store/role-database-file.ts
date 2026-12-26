import { lstatSync, renameSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { oldPlannerDatabasePath, roleDatabasePath } from "./layout.js";
import { configureSqlite, explainBusy, switchJournalMode } from "./sqlite.js";

function exists(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
}

// Renames the planner.db of an older tasker to roles.db. It does nothing when roles.db exists or planner.db does not.
export function renamePlannerDatabase(dataRoot: string): void {
  const oldPath = oldPlannerDatabasePath(dataRoot);
  const newPath = roleDatabasePath(dataRoot);
  if (exists(newPath) || !exists(oldPath)) return;

  // The mode rw never makes a file. A plain open makes an empty planner.db if another process renamed the file a moment
  // before.
  const url = pathToFileURL(oldPath);
  url.searchParams.set("mode", "rw");
  const db = new DatabaseSync(url);
  try {
    explainBusy(() => {
      configureSqlite(db);
      // Without a read between the two switches, SQLite can leave a -shm file next to a database in rollback mode.
      db.prepare("SELECT count(*) FROM sqlite_schema").get();
      // This switch copies the WAL into the main file and deletes the WAL files, so the rename loses no row.
      switchJournalMode(db, "DELETE");
    });
  } finally {
    db.close();
  }

  // renameSync() replaces an existing file.
  if (exists(newPath)) throw new Error(`cannot rename ${oldPath}: ${newPath} exists`);
  renameSync(oldPath, newPath);
}
