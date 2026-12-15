import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { schemaVersion } from "../../src/store/migrate.js";
import { createDataRoot } from "../../src/store/layout.js";
import { openStore } from "../../src/store/store.js";
import { openPlannerStore, type PlannerStore } from "../../src/store/planner-store.js";
import { tableNames, withRawDatabase, withSqlitePrepare } from "../helpers/store.js";
import { startWriteLockHolder } from "../helpers/processes.js";
import { useTempDir } from "../helpers/temp.js";

type PlannerStoreWithWrites = PlannerStore & {
  approveSpec?: (repoKey: string, slug: string) => void;
  endSpecPlanner?: (repoKey: string, slug: string) => void;
};

const asWriteStore = (store: PlannerStore): PlannerStoreWithWrites => store;
const approveSpec = (store: PlannerStoreWithWrites, repoKey: string, slug: string) =>
  store.approveSpec?.(repoKey, slug);
const endSpecPlanner = (store: PlannerStoreWithWrites, repoKey: string, slug: string) =>
  store.endSpecPlanner?.(repoKey, slug);

afterEach(() => vi.useRealTimers());

describe("planner store records", () => {
  it("keeps the planner database separate and persists its records", () => {
    const root = join(useTempDir("tasker-planner-"), "data");
    const taskPath = createDataRoot(root).database;
    const taskStore = openStore(taskPath);
    const taskState = withRawDatabase(taskPath, (db) => ({ tables: tableNames(db), version: schemaVersion(db) }));
    expect(existsSync(join(root, "planner.db"))).toBe(false);

    const store = openPlannerStore(root);
    const plannerPath = join(root, "planner.db");
    const initialState = withRawDatabase(plannerPath, (db) => ({
      version: schemaVersion(db),
      mode: db.prepare("PRAGMA journal_mode").get(),
    }));
    expect(initialState.version).toBe(1);
    expect(initialState.mode).toEqual({ journal_mode: "wal" });
    const record = store.insertSpecPlanner({
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      number: 1,
      tabId: "tab",
      paneId: "pane",
      parentPaneId: "w11:pG",
    });
    store.close();
    taskStore.close();

    const reopened = openPlannerStore(root);
    expect(reopened.findSpecPlanner("R", "Spec Work")).toEqual(record);
    reopened.close();
    expect(withRawDatabase(taskPath, (db) => ({ tables: tableNames(db), version: schemaVersion(db) }))).toEqual(
      taskState,
    );
  });

  it("creates missing parent folders on first open", () => {
    const root = join(useTempDir("tasker-planner-"), "missing", "root");
    const store = openPlannerStore(root);
    expect(existsSync(join(root, "planner.db"))).toBe(true);
    store.close();
  });

  it("returns the newest start by repo and slug and keeps each start field", () => {
    const root = useTempDir("tasker-planner-");
    const store = openPlannerStore(root);
    const firstInput = {
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      number: 1,
      tabId: "tab",
      paneId: "pane",
      parentPaneId: "w11:pG",
    };
    const secondInput = { ...firstInput, tabId: null, paneId: null, parentPaneId: "w11:p3" };
    const first = store.insertSpecPlanner(firstInput);
    const second = store.insertSpecPlanner(secondInput);
    const other = store.insertSpecPlanner({
      repoKey: "R",
      slug: "t",
      initialName: "Other",
      number: 2,
      tabId: null,
      paneId: null,
      parentPaneId: null,
    });
    expect(first).toEqual({ ...firstInput, approvals: [], ended: false });
    expect(second).toEqual({ ...secondInput, approvals: [], ended: false });
    expect(other).toEqual({
      repoKey: "R",
      slug: "t",
      initialName: "Other",
      number: 2,
      tabId: null,
      paneId: null,
      parentPaneId: null,
      approvals: [],
      ended: false,
    });
    expect(store.newestSpecPlanner("R", "s")).toEqual(second);
    expect(store.newestSpecPlanner("R", "t")).toEqual(other);
    expect(store.newestSpecPlanner("R", "u")).toBeUndefined();
    expect(
      withRawDatabase(join(root, "planner.db"), (db) =>
        db
          .prepare(
            "SELECT repo_key, slug, initial_name, number, tab_id, pane_id, parent_pane_id FROM spec_planner_records ORDER BY id LIMIT 1",
          )
          .get(),
      ),
    ).toEqual({
      repo_key: "R",
      slug: "s",
      initial_name: "Spec Work",
      number: 1,
      tab_id: "tab",
      pane_id: "pane",
      parent_pane_id: "w11:pG",
    });
    store.close();
  });

  it("finds the newest exact initial name with binary equality", () => {
    const store = openPlannerStore(useTempDir("tasker-planner-"));
    const input = {
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      number: 1,
      tabId: null,
      paneId: null,
      parentPaneId: null,
    };
    store.insertSpecPlanner({ ...input, number: 1 });
    const newest = store.insertSpecPlanner({ ...input, number: 2 });
    expect(store.findSpecPlanner("R", "Spec Work")).toEqual(newest);
    for (const name of ["Spec Works", "Spec-Work", "spec Work"])
      expect(store.findSpecPlanner("R", name)).toBeUndefined();
    expect(store.findSpecPlanner("other", "Spec Work")).toBeUndefined();
    store.close();
  });

  it("refuses invalid and newer planner databases without changing newer data", () => {
    const invalid = join(useTempDir("tasker-planner-invalid-"), "planner.db");
    writeFileSync(invalid, "not sqlite");
    expect(() => openPlannerStore(join(invalid, ".."))).toThrow();

    const newer = join(useTempDir("tasker-planner-newer-"), "planner.db");
    withRawDatabase(newer, (db) => {
      db.exec("CREATE TABLE keep (value TEXT); INSERT INTO keep VALUES ('kept'); PRAGMA user_version = 2");
    });
    expect(() => openPlannerStore(join(newer, ".."))).toThrow();
    withRawDatabase(newer, (db) => {
      expect(schemaVersion(db)).toBe(2);
      expect(db.prepare("SELECT value FROM keep").get()).toEqual({ value: "kept" });
    });
  });

  it("opens while another connection holds a rollback-mode write lock", async () => {
    const path = join(useTempDir("tasker-planner-"), "planner.db");
    await startWriteLockHolder(path, 500);
    const store = openPlannerStore(join(path, ".."));
    expect(
      withRawDatabase(path, (db) => ({ version: schemaVersion(db), mode: db.prepare("PRAGMA journal_mode").get() })),
    ).toEqual({ version: 1, mode: { journal_mode: "wal" } });
    store.close();
  });
});

describe("planner store writes", () => {
  const start = (store: PlannerStore, slug = "s", initialName = "Spec Work", number = 1) =>
    store.insertSpecPlanner({
      repoKey: "R",
      slug,
      initialName,
      number,
      tabId: null,
      paneId: null,
      parentPaneId: null,
    });

  it("keeps approval history in timestamp order on the newest start", () => {
    vi.useFakeTimers();
    const root = useTempDir("tasker-planner-approvals-");
    const store = openPlannerStore(root);
    const older = start(store);
    start(store, "s", "Spec Work", 2);
    const writable = asWriteStore(store);
    expect(typeof writable.approveSpec).toBe("function");

    vi.setSystemTime(new Date("2026-01-01T00:00:03.000Z"));
    approveSpec(writable, "R", "s");
    vi.setSystemTime(new Date("2026-01-01T00:00:01.000Z"));
    approveSpec(writable, "R", "s");
    vi.setSystemTime(new Date("2026-01-01T00:00:03.000Z"));
    approveSpec(writable, "R", "s");

    const ordered = ["2026-01-01T00:00:01.000Z", "2026-01-01T00:00:03.000Z", "2026-01-01T00:00:03.000Z"];
    expect(store.findSpecPlanner("R", "Spec Work")?.approvals).toEqual(ordered);
    expect(store.newestSpecPlanner("R", "s")?.approvals).toEqual(ordered);
    expect(older.approvals).toEqual([]);
    expect(
      withRawDatabase(join(root, "planner.db"), (db) =>
        db.prepare("SELECT approved_at FROM spec_planner_approvals ORDER BY approved_at, id").all(),
      ),
    ).toEqual(ordered.map((approved_at) => ({ approved_at })));
    store.close();
  });

  it("ends the newest start and preserves the state of other starts", () => {
    const root = useTempDir("tasker-planner-end-");
    const store = openPlannerStore(root);
    const old = start(store, "s", "Spec Work", 1);
    const newest = start(store, "s", "Spec Work", 1);
    const otherRepoStore = openPlannerStore(root);
    start(otherRepoStore, "t", "Other", 3);
    const writable = asWriteStore(store);
    expect(typeof writable.endSpecPlanner).toBe("function");
    endSpecPlanner(writable, "R", "s");
    expect(store.findSpecPlanner("R", "Spec Work")).toMatchObject({ ...newest, ended: true });
    expect(store.newestSpecPlanner("R", "s")).toMatchObject({ ...newest, ended: true });
    expect(store.findSpecPlanner("R", "Spec Work")).not.toEqual(old);
    expect(store.newestSpecPlanner("other", "s")).toBeUndefined();
    expect(store.newestSpecPlanner("R", "t")).toEqual(otherRepoStore.newestSpecPlanner("R", "t"));
    const fresh = start(store, "s", "Spec Work", 1);
    expect(fresh.ended).toBe(false);
    expect(typeof writable.approveSpec).toBe("function");
    approveSpec(writable, "R", "s");
    expect(store.newestSpecPlanner("R", "s")?.approvals).toHaveLength(1);
    store.close();
    otherRepoStore.close();
  });

  it("refuses writes for missing and ended records without changing rows", () => {
    const root = useTempDir("tasker-planner-refusal-");
    const store = openPlannerStore(root);
    const writable = asWriteStore(store);
    expect(typeof writable.approveSpec).toBe("function");
    expect(typeof writable.endSpecPlanner).toBe("function");
    expect(() => approveSpec(writable, "missing", "missing")).toThrow(/missing.*missing.*has no start record/);
    expect(() => endSpecPlanner(writable, "missing", "missing")).toThrow(/missing.*missing.*has no start record/);

    start(store);
    endSpecPlanner(writable, "R", "s");
    const before = withRawDatabase(join(root, "planner.db"), (db) => ({
      records: db.prepare("SELECT * FROM spec_planner_records ORDER BY id").all(),
      approvals: db.prepare("SELECT * FROM spec_planner_approvals ORDER BY id").all(),
    }));
    expect(() => approveSpec(writable, "R", "s")).toThrow(/R.*s.*work ended/);
    expect(() => endSpecPlanner(writable, "R", "s")).toThrow(/R.*s.*work ended/);
    expect(
      withRawDatabase(join(root, "planner.db"), (db) => ({
        records: db.prepare("SELECT * FROM spec_planner_records ORDER BY id").all(),
        approvals: db.prepare("SELECT * FROM spec_planner_approvals ORDER BY id").all(),
      })),
    ).toEqual(before);
    store.close();
  });

  it("propagates record and approval lookup failures without changing stored data", () => {
    const root = useTempDir("tasker-planner-read-failure-");
    const path = join(root, "planner.db");
    const store = openPlannerStore(root);
    const writable = asWriteStore(store);
    start(store);
    const before = withRawDatabase(path, (db) => ({
      records: db.prepare("SELECT * FROM spec_planner_records").all(),
      approvals: db.prepare("SELECT * FROM spec_planner_approvals").all(),
    }));
    withRawDatabase(path, (db) => db.exec("ALTER TABLE spec_planner_records RENAME TO renamed_records"));
    expect(() => store.findSpecPlanner("R", "Spec Work")).toThrow(/no such table/);
    expect(() => store.newestSpecPlanner("R", "s")).toThrow(/no such table/);
    expect(typeof writable.approveSpec).toBe("function");
    expect(typeof writable.endSpecPlanner).toBe("function");
    expect(() => approveSpec(writable, "R", "s")).toThrow(/no such table/);
    expect(() => endSpecPlanner(writable, "R", "s")).toThrow(/no such table/);
    withRawDatabase(path, (db) => db.exec("ALTER TABLE renamed_records RENAME TO spec_planner_records"));
    expect(
      withRawDatabase(path, (db) => ({
        records: db.prepare("SELECT * FROM spec_planner_records").all(),
        approvals: db.prepare("SELECT * FROM spec_planner_approvals").all(),
      })),
    ).toEqual(before);

    withRawDatabase(path, (db) => db.exec("ALTER TABLE spec_planner_approvals RENAME TO renamed_approvals"));
    expect(() => store.findSpecPlanner("R", "Spec Work")).toThrow(/no such table/);
    expect(() => store.newestSpecPlanner("R", "s")).toThrow(/no such table/);
    withRawDatabase(path, (db) => db.exec("ALTER TABLE renamed_approvals RENAME TO spec_planner_approvals"));
    expect(typeof writable.approveSpec).toBe("function");
    expect(typeof writable.endSpecPlanner).toBe("function");
    approveSpec(writable, "R", "s");
    expect(store.newestSpecPlanner("R", "s")?.approvals).toHaveLength(1);
    store.close();
  });

  it("takes a write lock before reading the newest row for approval and end", () => {
    const root = useTempDir("tasker-planner-write-lock-");
    const path = join(root, "planner.db");
    const store = openPlannerStore(root);
    start(store);
    const writable = asWriteStore(store);
    expect(typeof writable.approveSpec).toBe("function");
    expect(typeof writable.endSpecPlanner).toBe("function");
    for (const [write, expectedChange] of [
      [approveSpec, "approval"],
      [endSpecPlanner, "end"],
    ] as const) {
      let lockError: unknown;
      let guardRead = false;
      withSqlitePrepare(
        () => write(writable, "R", "s"),
        (sql, statement) => {
          if (!sql.includes("spec_planner_records") || !sql.includes("ended")) return;
          const originalGet = statement.get.bind(statement);
          Object.defineProperty(statement, "get", {
            value: (...params: Parameters<typeof originalGet>) => {
              const row = originalGet(...params);
              guardRead = true;
              withRawDatabase(path, (db) => {
                db.exec("PRAGMA busy_timeout = 0");
                let locked = false;
                try {
                  db.exec("BEGIN IMMEDIATE");
                  locked = true;
                } catch (error) {
                  lockError = error;
                } finally {
                  if (locked) db.exec("ROLLBACK");
                }
              });
              return row;
            },
          });
        },
      );
      expect(guardRead).toBe(true);
      expect((lockError as { errcode?: number } | undefined)?.errcode).toBe(5);
      const newest = store.newestSpecPlanner("R", "s");
      expect(newest?.ended).toBe(expectedChange === "end");
      expect(newest?.approvals).toHaveLength(expectedChange === "approval" ? 1 : 0);
    }
    store.close();
  });
});
