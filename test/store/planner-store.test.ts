import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../../src/error-message.js";
import { migrate, schemaVersion } from "../../src/store/migrate.js";
import { createDataRoot, roleDatabasePath } from "../../src/store/layout.js";
import { plannerMigrations } from "../../src/store/planner-migrations.js";
import { openStore } from "../../src/store/store.js";
import { openPlannerStore, type PlannerStore } from "../../src/store/planner-store.js";
import { thrownBy } from "../helpers/errors.js";
import {
  makeOldPlannerDatabase,
  oldPlannerTables,
  tableNames,
  withRawDatabase,
  withSqlitePrepare,
} from "../helpers/store.js";
import { startWriteLockHolder } from "../helpers/processes.js";
import { useTempDir } from "../helpers/temp.js";

const approveSpec = (store: PlannerStore, repoKey: string, slug: string) => store.approveSpec(repoKey, slug);
const endSpecPlanner = (store: PlannerStore, repoKey: string, slug: string) => store.endSpecPlanner(repoKey, slug);

afterEach(() => vi.useRealTimers());

describe("planner store records", () => {
  it("keeps the role database separate and persists its records", () => {
    const root = join(useTempDir("tasker-planner-"), "data");
    const taskPath = createDataRoot(root).database;
    const taskStore = openStore(taskPath);
    const taskState = withRawDatabase(taskPath, (db) => ({ tables: tableNames(db), version: schemaVersion(db) }));
    expect(existsSync(roleDatabasePath(root))).toBe(false);

    const store = openPlannerStore(root);
    const plannerPath = roleDatabasePath(root);
    const initialState = withRawDatabase(plannerPath, (db) => ({
      version: schemaVersion(db),
      mode: db.prepare("PRAGMA journal_mode").get(),
    }));
    expect(initialState.version).toBe(2);
    expect(initialState.mode).toEqual({ journal_mode: "wal" });
    const input = {
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      number: 1,
      tabId: "tab",
      paneId: "pane",
      parentPaneId: "w11:pG",
    };
    store.insertSpecPlanner(input);
    store.close();
    taskStore.close();

    const reopened = openPlannerStore(root);
    expect(reopened.findSpecPlanner("R", "Spec Work")).toEqual({ ...input, approvals: [], ended: false });
    reopened.close();
    expect(withRawDatabase(taskPath, (db) => ({ tables: tableNames(db), version: schemaVersion(db) }))).toEqual(
      taskState,
    );
  });

  it("creates missing parent folders on first open", () => {
    const root = join(useTempDir("tasker-planner-"), "missing", "root");
    const store = openPlannerStore(root);
    expect(existsSync(roleDatabasePath(root))).toBe(true);
    store.close();
  });

  it("returns the newest start by repo and slug and keeps each start field", () => {
    const root = useTempDir("tasker-planner-");
    const store = openPlannerStore(root);
    const firstInput = {
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      number: 2,
      tabId: "tab",
      paneId: "pane",
      parentPaneId: "w11:pG",
    };
    const secondInput = { ...firstInput, number: 1, tabId: null, paneId: null, parentPaneId: "w11:p3" };
    store.insertSpecPlanner(firstInput);
    const first = store.newestSpecPlanner("R", "s");
    store.insertSpecPlanner(secondInput);
    const second = store.newestSpecPlanner("R", "s");
    store.insertSpecPlanner({
      repoKey: "R",
      slug: "t",
      initialName: "Other",
      number: 2,
      tabId: null,
      paneId: null,
      parentPaneId: null,
    });
    const other = store.newestSpecPlanner("R", "t");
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
    expect(store.findSpecPlanner("R", "Spec Work")).toEqual(second);
    expect(store.findSpecPlanner("R", "Other")).toEqual(other);
    expect(store.newestSpecPlanner("R", "u")).toBeUndefined();
    expect(
      withRawDatabase(roleDatabasePath(root), (db) =>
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
      number: 2,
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
    store.insertSpecPlanner({ ...input, number: 2 });
    expect(store.findSpecPlanner("R", "Spec Work")).toEqual({ ...input, number: 2, approvals: [], ended: false });
    for (const name of ["Spec Works", "Spec-Work", "spec Work"])
      expect(store.findSpecPlanner("R", name)).toBeUndefined();
    expect(store.findSpecPlanner("other", "Spec Work")).toBeUndefined();
    store.close();
  });

  it("refuses invalid and newer role databases without changing newer data", () => {
    const invalidRoot = useTempDir("tasker-planner-invalid-");
    writeFileSync(roleDatabasePath(invalidRoot), "not sqlite");
    expect(() => openPlannerStore(invalidRoot)).toThrow();

    const newerRoot = useTempDir("tasker-planner-newer-");
    const newer = roleDatabasePath(newerRoot);
    const seeded = openPlannerStore(newerRoot);
    seeded.insertSpecPlanner({
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      number: 1,
      tabId: null,
      paneId: null,
      parentPaneId: null,
    });
    approveSpec(seeded, "R", "s");
    seeded.close();
    const newerData = oldPlannerTables(newer);
    withRawDatabase(newer, (db) => db.exec("PRAGMA user_version = 3"));
    let unexpectedlyOpened: PlannerStore | undefined;
    try {
      expect(() => (unexpectedlyOpened = openPlannerStore(newerRoot))).toThrow(
        "database schema version 3 is newer than this tasker supports",
      );
    } finally {
      unexpectedlyOpened?.close();
    }
    expect(withRawDatabase(newer, schemaVersion)).toBe(3);
    expect(oldPlannerTables(newer)).toEqual(newerData);
  });

  it("opens while another connection holds a rollback-mode write lock", async () => {
    const root = useTempDir("tasker-planner-");
    const path = roleDatabasePath(root);
    await startWriteLockHolder(path, 500);
    const store = openPlannerStore(root);
    expect(
      withRawDatabase(path, (db) => ({ version: schemaVersion(db), mode: db.prepare("PRAGMA journal_mode").get() })),
    ).toEqual({ version: 2, mode: { journal_mode: "wal" } });
    store.close();
  });

  it.each([
    ["a new database", () => {}],
    ["a prepared database", (root: string) => openPlannerStore(root).close()],
  ])(
    "names the block when another process holds the lock of %s for too long",
    async (_state, prepare) => {
      const root = useTempDir("tasker-planner-");
      prepare(root);
      // The holder keeps the lock for longer than the busy timeout of 5000 ms.
      await startWriteLockHolder(roleDatabasePath(root), 8000);

      const error = thrownBy(() => openPlannerStore(root));

      expect(errorMessage(error)).toBe(
        "another process blocks the layout migration or the database: database is locked",
      );
      expect(error).toMatchObject({ cause: { errcode: 5 } });
    },
    20_000,
  );

  it("names no other process for a file that is no database", () => {
    const root = useTempDir("tasker-planner-");
    writeFileSync(roleDatabasePath(root), "not sqlite");

    expect(errorMessage(thrownBy(() => openPlannerStore(root)))).toBe("file is not a database");
  });
});

describe("schema version 2 of the role database", () => {
  const migrateToVersion2 = (path: string) => withRawDatabase(path, (db) => migrate(db, plannerMigrations.slice(0, 2)));

  it("adds the table of the layout steps to a version 1 database", () => {
    const root = useTempDir("tasker-planner-version-1-");
    const path = makeOldPlannerDatabase(root, 1);

    migrateToVersion2(path);

    withRawDatabase(path, (db) => {
      expect(schemaVersion(db)).toBe(2);
      expect(db.prepare("PRAGMA table_info(layout_steps)").all()).toMatchObject([
        { name: "number", type: "INTEGER", pk: 1 },
        { name: "ran_at", type: "TEXT", notnull: 1, pk: 0 },
      ]);
    });
  });

  it("puts each stored slug in lower case and keeps each other value", () => {
    const root = useTempDir("tasker-planner-version-1-");
    const path = makeOldPlannerDatabase(root, 1, [
      { repoKey: "CodeGuru42/Tasker", slug: "Spec-Work", initialName: "Spec Work", tabId: "T1", paneId: "P1" },
      { repoKey: "R", slug: "m32", initialName: "M32", number: 2, parentPaneId: "W1:P2", ended: true },
    ]);
    withRawDatabase(path, (db) =>
      db.exec("INSERT INTO spec_planner_approvals (record_id, approved_at) VALUES (1, '2026-01-01T00:00:00.000Z')"),
    );
    const before = oldPlannerTables(path);

    migrateToVersion2(path);

    expect(oldPlannerTables(path)).toEqual({
      starts: [{ ...before.starts[0], slug: "spec-work" }, before.starts[1]],
      approvals: before.approvals,
    });
    expect(before.approvals).toHaveLength(1);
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

  const afterNewestRecordRead = <T>(run: () => T, afterRead: () => void): T =>
    withSqlitePrepare(run, (sql, statement) => {
      if (!/SELECT\s+id,\s*ended\s+FROM\s+spec_planner_records/i.test(sql)) return;
      const originalGet = statement.get.bind(statement);
      Object.defineProperty(statement, "get", {
        value: (...params: Parameters<typeof originalGet>) => {
          const row = originalGet(...params);
          afterRead();
          return row;
        },
      });
    });

  it("keeps approval history in timestamp order on the newest start", () => {
    vi.useFakeTimers();
    const root = useTempDir("tasker-planner-approvals-");
    const path = roleDatabasePath(root);
    const store = openPlannerStore(root);
    start(store);
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    approveSpec(store, "R", "s");
    const olderBefore = withRawDatabase(path, (db) => ({
      record: db.prepare("SELECT id FROM spec_planner_records ORDER BY id LIMIT 1").get() as { id: number },
      approvals: db.prepare("SELECT id, record_id, approved_at FROM spec_planner_approvals ORDER BY id").all(),
    }));
    expect(olderBefore.approvals).toEqual([
      { id: expect.any(Number), record_id: olderBefore.record.id, approved_at: "2026-01-01T00:00:00.000Z" },
    ]);
    start(store, "s", "Spec Work", 2);
    const afterNewer = withRawDatabase(path, (db) => ({
      records: db.prepare("SELECT id FROM spec_planner_records ORDER BY id").all() as { id: number }[],
      approvals: db.prepare("SELECT id, record_id, approved_at FROM spec_planner_approvals ORDER BY id").all(),
    }));
    expect(afterNewer.approvals).toEqual(olderBefore.approvals);
    expect(afterNewer.records).toHaveLength(2);
    expect(afterNewer.records[1].id).not.toBe(olderBefore.record.id);
    expect(store.newestSpecPlanner("R", "s")?.approvals).toEqual([]);
    vi.setSystemTime(new Date("2026-01-01T00:00:03.000Z"));
    approveSpec(store, "R", "s");
    vi.setSystemTime(new Date("2026-01-01T00:00:01.000Z"));
    approveSpec(store, "R", "s");
    vi.setSystemTime(new Date("2026-01-01T00:00:03.000Z"));
    approveSpec(store, "R", "s");

    const ordered = ["2026-01-01T00:00:01.000Z", "2026-01-01T00:00:03.000Z", "2026-01-01T00:00:03.000Z"];
    expect(store.findSpecPlanner("R", "Spec Work")?.approvals).toEqual(ordered);
    expect(store.newestSpecPlanner("R", "s")?.approvals).toEqual(ordered);
    expect(
      withRawDatabase(roleDatabasePath(root), (db) =>
        db.prepare("SELECT id, record_id, approved_at FROM spec_planner_approvals ORDER BY approved_at, id").all(),
      ),
    ).toEqual([
      ...olderBefore.approvals,
      ...ordered.map((approved_at) => ({ id: expect.any(Number), record_id: afterNewer.records[1].id, approved_at })),
    ]);
    store.close();
  });

  it("records approval time after reading the newest start under the write lock", () => {
    vi.useFakeTimers();
    const root = useTempDir("tasker-planner-approval-time-");
    let store!: PlannerStore;
    vi.setSystemTime(new Date("2026-01-01T00:00:01.123Z"));

    afterNewestRecordRead(
      () => {
        store = openPlannerStore(root);
        start(store);
        approveSpec(store, "R", "s");
      },
      () => {
        vi.setSystemTime(new Date("2026-01-01T00:00:03.456Z"));
      },
    );

    expect(store.newestSpecPlanner("R", "s")?.approvals).toEqual(["2026-01-01T00:00:03.456Z"]);
    store.close();
  });

  it("ends the newest start and preserves the state of other starts", () => {
    const root = useTempDir("tasker-planner-end-");
    const store = openPlannerStore(root);
    start(store, "s", "Spec Work", 1);
    start(store, "s", "Spec Work", 1);
    const newest = store.newestSpecPlanner("R", "s");
    start(store, "t", "Other", 3);
    const path = roleDatabasePath(root);
    const readUnrelated = () =>
      withRawDatabase(path, (db) =>
        db
          .prepare("SELECT ended FROM spec_planner_records WHERE repo_key = ? AND slug = ? ORDER BY id DESC LIMIT 1")
          .get("R", "t"),
      );
    const unrelatedBefore = readUnrelated();
    expect(unrelatedBefore).toEqual({ ended: 0 });
    endSpecPlanner(store, "R", "s");
    expect(store.findSpecPlanner("R", "Spec Work")).toMatchObject({ ...newest, ended: true });
    expect(store.newestSpecPlanner("R", "s")).toMatchObject({ ...newest, ended: true });
    expect(
      withRawDatabase(roleDatabasePath(root), (db) =>
        db.prepare("SELECT ended FROM spec_planner_records WHERE repo_key = ? AND slug = ? ORDER BY id").all("R", "s"),
      ),
    ).toEqual([{ ended: 0 }, { ended: 1 }]);
    expect(store.newestSpecPlanner("other", "s")).toBeUndefined();
    expect(readUnrelated()).toEqual(unrelatedBefore);
    start(store, "s", "Spec Work", 1);
    expect(store.newestSpecPlanner("R", "s")?.ended).toBe(false);
    approveSpec(store, "R", "s");
    expect(store.newestSpecPlanner("R", "s")?.approvals).toHaveLength(1);
    store.close();
  });

  it("refuses writes for missing and ended records without changing rows", () => {
    const root = useTempDir("tasker-planner-refusal-");
    const store = openPlannerStore(root);
    const path = roleDatabasePath(root);
    const snapshot = () => oldPlannerTables(path);
    const refused = (write: typeof approveSpec | typeof endSpecPlanner, repo: string, slug: string) => {
      const before = snapshot();
      expect(() => write(store, repo, slug)).toThrow(new RegExp(`${repo}.*${slug}.*has no start record`));
      expect(snapshot()).toEqual(before);
    };
    refused(approveSpec, "missing", "missing");
    refused(endSpecPlanner, "missing", "missing");
    start(store);
    refused(approveSpec, "B", "s");
    refused(endSpecPlanner, "B", "s");
    refused(approveSpec, "R", "u");
    refused(endSpecPlanner, "R", "u");
    endSpecPlanner(store, "R", "s");
    const beforeEndedRefusals = snapshot();
    expect(() => approveSpec(store, "R", "s")).toThrow(/R.*s.*work ended/);
    expect(snapshot()).toEqual(beforeEndedRefusals);
    expect(() => endSpecPlanner(store, "R", "s")).toThrow(/R.*s.*work ended/);
    expect(snapshot()).toEqual(beforeEndedRefusals);
    store.close();
  });

  it("propagates record and approval lookup failures without changing stored data", () => {
    const root = useTempDir("tasker-planner-read-failure-");
    const path = roleDatabasePath(root);
    const store = openPlannerStore(root);
    start(store);
    const before = oldPlannerTables(path);
    withRawDatabase(path, (db) => db.exec("ALTER TABLE spec_planner_records RENAME TO renamed_records"));
    expect(() => store.findSpecPlanner("R", "Spec Work")).toThrow(/no such table/);
    expect(() => store.newestSpecPlanner("R", "s")).toThrow(/no such table/);
    expect(() => approveSpec(store, "R", "s")).toThrow(/no such table/);
    expect(() => endSpecPlanner(store, "R", "s")).toThrow(/no such table/);
    withRawDatabase(path, (db) => db.exec("ALTER TABLE renamed_records RENAME TO spec_planner_records"));
    expect(oldPlannerTables(path)).toEqual(before);

    withRawDatabase(path, (db) => db.exec("ALTER TABLE spec_planner_approvals RENAME TO renamed_approvals"));
    expect(() => store.findSpecPlanner("R", "Spec Work")).toThrow(/no such table/);
    expect(() => store.newestSpecPlanner("R", "s")).toThrow(/no such table/);
    withRawDatabase(path, (db) => db.exec("ALTER TABLE renamed_approvals RENAME TO spec_planner_approvals"));
    approveSpec(store, "R", "s");
    expect(store.newestSpecPlanner("R", "s")?.approvals).toHaveLength(1);
    store.close();
  });

  it("takes a write lock before reading the newest row for approval and end", () => {
    const root = useTempDir("tasker-planner-write-lock-");
    const path = roleDatabasePath(root);
    let store!: PlannerStore;
    let approvalCount = 0;
    let currentWrite: { guardReads: number; lockError: unknown } = { guardReads: 0, lockError: undefined };
    afterNewestRecordRead(
      () => {
        store = openPlannerStore(root);
        start(store);
        for (const [write, expectedChange] of [
          [approveSpec, "approval"],
          [endSpecPlanner, "end"],
        ] as const) {
          currentWrite = { guardReads: 0, lockError: undefined };
          write(store, "R", "s");
          expect(currentWrite.guardReads).toBe(1);
          expect((currentWrite.lockError as { errcode?: number } | undefined)?.errcode).toBe(5);
          if (expectedChange === "approval") approvalCount += 1;
          const newest = store.newestSpecPlanner("R", "s");
          expect(newest?.ended).toBe(expectedChange === "end");
          expect(newest?.approvals).toHaveLength(approvalCount);
        }
        return undefined;
      },
      () => {
        currentWrite.guardReads += 1;
        withRawDatabase(path, (db) => {
          db.exec("PRAGMA busy_timeout = 0");
          let locked = false;
          try {
            db.exec("BEGIN IMMEDIATE");
            locked = true;
          } catch (error) {
            currentWrite.lockError = error;
          } finally {
            if (locked) db.exec("ROLLBACK");
          }
        });
      },
    );
    store.close();
  });
});
