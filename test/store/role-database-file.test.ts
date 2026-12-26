import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { errorMessage } from "../../src/error-message.js";
import type { PlannerStore } from "../../src/store/planner-store.js";
import { failureOf } from "../helpers/errors.js";
import { openExistingPlannerStoreAt, openPlannerStoreAt } from "../helpers/planner-store.js";
import { makeOldPlannerDatabase, oldPlannerTables, type OldPlannerRecord } from "../helpers/store.js";
import { useTempDir } from "../helpers/temp.js";

const SPEC_WORK: OldPlannerRecord = { repoKey: "R", slug: "spec-work", initialName: "Spec Work" };

type OpenStore = (dataRoot: string) => Promise<PlannerStore | undefined>;

// The spec planner with the initial name, as the store that open gives finds it. The store is closed again.
async function findThrough(open: OpenStore, dataRoot: string, initialName: string) {
  const store = await open(dataRoot);
  if (store === undefined) throw new Error(`no store opened in ${dataRoot}`);
  try {
    return store.findSpecPlanner("R", initialName);
  } finally {
    store.close();
  }
}

// A data root with a version 1 planner.db. The database has one open spec planner and is in rollback mode.
function useOldDataRoot() {
  const root = useTempDir("tasker-role-database-");
  return { root, oldPath: makeOldPlannerDatabase(root, 1, [SPEC_WORK]), newPath: join(root, "roles.db") };
}

describe.each<[string, OpenStore]>([
  ["openPlannerStore", openPlannerStoreAt],
  ["openExistingPlannerStore", openExistingPlannerStoreAt],
])("the change from planner.db in %s", (_name, open) => {
  it("renames the database and keeps its spec planner", async () => {
    const { root } = useOldDataRoot();

    expect(await findThrough(open, root, "Spec Work")).toMatchObject({ ...SPEC_WORK, number: 1, ended: false });

    expect(readdirSync(root)).toEqual(["roles.db"]);
  });

  it("keeps a committed row that is only in the WAL", async () => {
    const { oldPath } = useOldDataRoot();
    const root = useTempDir("tasker-role-database-wal-");
    const mainOnly = join(useTempDir("tasker-role-database-main-"), "planner.db");
    const db = new DatabaseSync(oldPath);
    try {
      db.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0");
      db.exec(
        "INSERT INTO spec_planner_records (repo_key, slug, initial_name, number) VALUES ('R', 'other', 'Other', 1)",
      );
      for (const suffix of ["", "-wal", "-shm"]) copyFileSync(oldPath + suffix, join(root, `planner.db${suffix}`));
      copyFileSync(oldPath, mainOnly);
    } finally {
      db.close();
    }
    expect(oldPlannerTables(mainOnly).starts).toHaveLength(1);

    expect(await findThrough(open, root, "Other")).toMatchObject({ slug: "other", number: 1 });

    expect(readdirSync(root)).toEqual(["roles.db"]);
  });

  it.each([
    ["-shm file", { "-shm": 32768 }],
    ["-shm file and an empty -wal file", { "-shm": 32768, "-wal": 0 }],
  ])("removes a left %s next to a database in rollback mode", async (_files, sizes) => {
    const { root, oldPath } = useOldDataRoot();
    for (const [suffix, size] of Object.entries(sizes)) writeFileSync(oldPath + suffix, Buffer.alloc(size));

    expect(await findThrough(open, root, "Spec Work")).toMatchObject(SPEC_WORK);

    expect(readdirSync(root)).toEqual(["roles.db"]);
  });
});

describe("the limits of the change from planner.db", () => {
  it("ignores planner.db when roles.db exists", async () => {
    const { oldPath: source } = useOldDataRoot();
    const root = useTempDir("tasker-role-database-both-");
    const oldPath = makeOldPlannerDatabase(root, 1, [{ repoKey: "R", slug: "old", initialName: "Old" }]);
    copyFileSync(source, join(root, "roles.db"));
    const before = readFileSync(oldPath);

    expect(await findThrough(openPlannerStoreAt, root, "Spec Work")).toMatchObject(SPEC_WORK);

    expect(await findThrough(openPlannerStoreAt, root, "Old")).toBeUndefined();
    expect(readFileSync(oldPath)).toEqual(before);
  });

  it("does not replace a roles.db that appears during the change", async () => {
    const { root, oldPath, newPath } = useOldDataRoot();
    const before = oldPlannerTables(oldPath);
    const close = Object.getOwnPropertyDescriptor(DatabaseSync.prototype, "close")?.value as (
      this: DatabaseSync,
    ) => void;
    const spy = vi.spyOn(DatabaseSync.prototype, "close").mockImplementationOnce(function (this: DatabaseSync) {
      close.call(this);
      writeFileSync(newPath, "other");
    });
    onTestFinished(() => spy.mockRestore());

    const error = await failureOf(openPlannerStoreAt(root), Error);

    expect(errorMessage(error)).toBe(`cannot rename ${oldPath}: ${newPath} exists`);
    expect(readFileSync(newPath, "utf8")).toBe("other");
    expect(oldPlannerTables(oldPath)).toEqual(before);
  });

  // The change waits for the busy timeout of 5000 ms.
  it("names the block when another connection has planner.db open", async () => {
    const { root, oldPath, newPath } = useOldDataRoot();
    const before = oldPlannerTables(oldPath);
    const other = new DatabaseSync(oldPath);
    onTestFinished(() => other.close());
    other.exec("PRAGMA journal_mode = WAL");
    other.prepare("SELECT * FROM spec_planner_records").all();

    const error = await failureOf(openPlannerStoreAt(root), Error);

    expect(errorMessage(error)).toMatch(/^another process blocks the layout migration or the database: /);
    expect(error).toMatchObject({ cause: { errcode: 5 } });
    expect(existsSync(newPath)).toBe(false);
    expect(oldPlannerTables(oldPath)).toEqual(before);
  }, 20_000);
});
