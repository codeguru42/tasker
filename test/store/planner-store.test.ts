import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { errorMessage } from "../../src/error-message.js";
import { migrate, schemaVersion } from "../../src/store/migrate.js";
import { createDataRoot, roleDatabasePath } from "../../src/store/layout.js";
import { plannerMigrations } from "../../src/store/planner-migrations.js";
import { openStore } from "../../src/store/store.js";
import type {
  EndKind,
  PlannerStore,
  SpecPlannerRecord,
  StoredStartValues,
  TicketPlanner,
} from "../../src/store/planner-store.js";
import { failureOf, thrownBy } from "../helpers/errors.js";
import { endNewestSpecPlanner, openPlannerStoreAt } from "../helpers/planner-store.js";
import {
  layoutStepRows,
  NO_ORCHESTRATOR_OWN_NAME,
  NO_START_VALUES,
  makeOldPlannerDatabase,
  oldPlannerTables,
  roleDatabaseTables,
  tableNames,
  withRawDatabase,
  withSqlitePrepareAsync,
} from "../helpers/store.js";
import { startWriteLockHolder } from "../helpers/processes.js";
import { useTempDir } from "../helpers/temp.js";

const approveSpec = (store: PlannerStore, repoKey: string, slug: string) => store.approveSpec(repoKey, slug);
const endRole = (store: PlannerStore, roleId: number, kind: EndKind): boolean => store.endRole(roleId, kind);
const reopenRole = (store: PlannerStore, roleId: number): void => store.reopenRole(roleId);

afterEach(() => vi.useRealTimers());

describe("planner store records", () => {
  it("keeps the role database separate and persists its records", async () => {
    const root = join(useTempDir("tasker-planner-"), "data");
    const taskPath = createDataRoot(root).database;
    const taskStore = openStore(taskPath);
    const taskState = withRawDatabase(taskPath, (db) => ({ tables: tableNames(db), version: schemaVersion(db) }));
    expect(existsSync(roleDatabasePath(root))).toBe(false);

    const store = await openPlannerStoreAt(root);
    const plannerPath = roleDatabasePath(root);
    const initialState = withRawDatabase(plannerPath, (db) => ({
      version: schemaVersion(db),
      mode: db.prepare("PRAGMA journal_mode").get(),
    }));
    expect(initialState.version).toBe(7);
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

    const reopened = await openPlannerStoreAt(root);
    expect(reopened.findSpecPlanner("R", "Spec Work")).toEqual({ ...input, roleId: 1, approvals: [], ended: false });
    reopened.close();
    expect(withRawDatabase(taskPath, (db) => ({ tables: tableNames(db), version: schemaVersion(db) }))).toEqual(
      taskState,
    );
  });

  it("creates missing parent folders on first open", async () => {
    const root = join(useTempDir("tasker-planner-"), "missing", "root");
    const store = await openPlannerStoreAt(root);
    expect(existsSync(roleDatabasePath(root))).toBe(true);
    store.close();
  });

  it("returns the newest start by repo and slug and keeps each start field", async () => {
    const root = useTempDir("tasker-planner-");
    const store = await openPlannerStoreAt(root);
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
    expect(first).toEqual({ ...firstInput, roleId: 1, approvals: [], ended: false });
    expect(second).toEqual({ ...secondInput, roleId: 2, approvals: [], ended: false });
    expect(other).toEqual({
      roleId: 3,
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
    const { roles, roleSessions } = roleDatabaseTables(roleDatabasePath(root));
    expect(roles[0]).toMatchObject({
      role_type: "spec-planner",
      repo_key: "R",
      milestone_slug: "s",
      initial_name: "Spec Work",
      spec_planner_number: 2,
    });
    expect(roleSessions[0]).toMatchObject({
      role_id: roles[0].id,
      tab_id: "tab",
      pane_id: "pane",
      report_pane_id: "w11:pG",
    });
    store.close();
  });

  it("finds the newest exact initial name with binary equality", async () => {
    const store = await openPlannerStoreAt(useTempDir("tasker-planner-"));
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
    expect(store.findSpecPlanner("R", "Spec Work")).toEqual({
      ...input,
      roleId: 2,
      number: 2,
      approvals: [],
      ended: false,
    });
    for (const name of ["Spec Works", "Spec-Work", "spec Work"])
      expect(store.findSpecPlanner("R", name)).toBeUndefined();
    expect(store.findSpecPlanner("other", "Spec Work")).toBeUndefined();
    store.close();
  });

  it("gives the next number of a spec planner by repo and slug", async () => {
    const store = await openPlannerStoreAt(useTempDir("tasker-planner-"));
    onTestFinished(() => store.close());
    expect(store.nextSpecPlannerNumber("R", "s")).toBe(1);

    const ids = { tabId: null, paneId: null, parentPaneId: null };
    store.insertSpecPlanner({ repoKey: "R", slug: "s", initialName: "Spec Work", number: 2, ...ids });
    store.insertSpecPlanner({ repoKey: "R", slug: "s", initialName: "Spec-Work", number: 1, ...ids });
    store.insertTicketPlanner({
      repoKey: "R",
      milestoneSlug: "s",
      initialName: "Spec Work",
      runNumber: 7,
      noMilestone: false,
      tabId: "w1:t1",
      paneId: "w1:p1",
      reportPaneId: null,
    });

    expect(store.nextSpecPlannerNumber("R", "s")).toBe(3);
    expect(store.nextSpecPlannerNumber("other", "s")).toBe(1);
    expect(store.nextSpecPlannerNumber("R", "t")).toBe(1);
  });

  it("refuses invalid and newer role databases without changing newer data", async () => {
    const invalidRoot = useTempDir("tasker-planner-invalid-");
    writeFileSync(roleDatabasePath(invalidRoot), "not sqlite");
    await expect(openPlannerStoreAt(invalidRoot)).rejects.toThrow();

    const newerRoot = useTempDir("tasker-planner-newer-");
    const newer = roleDatabasePath(newerRoot);
    const seeded = await openPlannerStoreAt(newerRoot);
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
    const newerData = roleDatabaseTables(newer);
    withRawDatabase(newer, (db) => db.exec("PRAGMA user_version = 8"));
    let unexpectedlyOpened: PlannerStore | undefined;
    try {
      await expect(openPlannerStoreAt(newerRoot).then((store) => (unexpectedlyOpened = store))).rejects.toThrow(
        "database schema version 8 is newer than this tasker supports",
      );
    } finally {
      unexpectedlyOpened?.close();
    }
    expect(withRawDatabase(newer, schemaVersion)).toBe(8);
    expect(roleDatabaseTables(newer)).toEqual(newerData);
  });

  it("opens while another connection holds a rollback-mode write lock", async () => {
    const root = useTempDir("tasker-planner-");
    const path = roleDatabasePath(root);
    await startWriteLockHolder(path, 500);
    const store = await openPlannerStoreAt(root);
    expect(
      withRawDatabase(path, (db) => ({ version: schemaVersion(db), mode: db.prepare("PRAGMA journal_mode").get() })),
    ).toEqual({ version: 7, mode: { journal_mode: "wal" } });
    store.close();
  });

  it.each([
    ["a new database", async () => {}],
    ["a prepared database", async (root: string) => (await openPlannerStoreAt(root)).close()],
  ])(
    "names the block when another process holds the lock of %s for too long",
    async (_state, prepare) => {
      const root = useTempDir("tasker-planner-");
      await prepare(root);
      // The holder keeps the lock for longer than the busy timeout of 5000 ms.
      await startWriteLockHolder(roleDatabasePath(root), 8000);

      const error = await failureOf(openPlannerStoreAt(root), Error);

      expect(errorMessage(error)).toBe(
        "another process blocks the layout migration or the database: database is locked",
      );
      expect(error).toMatchObject({ cause: { errcode: 5 } });
    },
    20_000,
  );

  it("names no other process for a file that is no database", async () => {
    const root = useTempDir("tasker-planner-");
    writeFileSync(roleDatabasePath(root), "not sqlite");

    expect(errorMessage(await failureOf(openPlannerStoreAt(root), Error))).toBe("file is not a database");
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

describe("schema version 3 of the role database", () => {
  // A version 1 planner.db with two spec planners of one name and one of another name. The first has two starts and an
  // approval for each of them.
  function useVersion1() {
    const root = useTempDir("tasker-planner-version-1-");
    const specWork = { repoKey: "a/b", slug: "Spec-Work", initialName: "Spec Work" };
    const oldPath = makeOldPlannerDatabase(root, 1, [
      { ...specWork, number: 1, tabId: "w1:t1", paneId: "w1:p1", parentPaneId: "w1:p9" },
      { ...specWork, number: 1, tabId: "w1:t2", paneId: "w1:p2", ended: true },
      { ...specWork, number: 2, tabId: "w1:t3", paneId: "w1:p3", parentPaneId: "w1:p8" },
      { repoKey: "a/b", slug: "Other", initialName: "Other", number: 1 },
    ]);
    withRawDatabase(oldPath, (db) =>
      db.exec(`INSERT INTO spec_planner_approvals (record_id, approved_at)
        VALUES (1, '2026-01-01T00:00:00.000Z'), (2, '2026-01-02T00:00:00.000Z')`),
    );
    return { root, oldPath, path: roleDatabasePath(root) };
  }

  it("moves each spec planner into roles and each start into role_sessions", async () => {
    const { root, oldPath, path } = useVersion1();

    (await openPlannerStoreAt(root)).close();

    expect(existsSync(path)).toBe(true);
    expect(existsSync(oldPath)).toBe(false);
    const role = {
      role_type: "spec-planner",
      repo_key: "a/b",
      ticket_planner_run: null,
      ticket_planner_no_milestone: 0,
      end_kind: null,
    };
    const specWork = { ...role, milestone_slug: "spec-work", initial_name: "Spec Work" };
    expect(roleDatabaseTables(path)).toEqual({
      roles: [
        { ...specWork, id: 1, spec_planner_number: 1, ended: 1 },
        { ...specWork, id: 2, spec_planner_number: 2, ended: 0 },
        { ...role, id: 3, milestone_slug: "other", initial_name: "Other", spec_planner_number: 1, ended: 0 },
      ],
      roleSessions: [
        {
          id: 1,
          role_id: 1,
          tab_id: "w1:t1",
          pane_id: "w1:p1",
          report_pane_id: "w1:p9",
          started_at: null,
          ...NO_START_VALUES,
          ...NO_ORCHESTRATOR_OWN_NAME,
        },
        {
          id: 2,
          role_id: 1,
          tab_id: "w1:t2",
          pane_id: "w1:p2",
          report_pane_id: null,
          started_at: null,
          ...NO_START_VALUES,
          ...NO_ORCHESTRATOR_OWN_NAME,
        },
        {
          id: 3,
          role_id: 2,
          tab_id: "w1:t3",
          pane_id: "w1:p3",
          report_pane_id: "w1:p8",
          started_at: null,
          ...NO_START_VALUES,
          ...NO_ORCHESTRATOR_OWN_NAME,
        },
        {
          id: 4,
          role_id: 3,
          tab_id: null,
          pane_id: null,
          report_pane_id: null,
          started_at: null,
          ...NO_START_VALUES,
          ...NO_ORCHESTRATOR_OWN_NAME,
        },
      ],
      approvals: [
        { id: 1, role_id: 1, approved_at: "2026-01-01T00:00:00.000Z" },
        { id: 2, role_id: 1, approved_at: "2026-01-02T00:00:00.000Z" },
      ],
    });
    withRawDatabase(path, (db) => {
      expect(tableNames(db)).not.toContain("spec_planner_records");
      expect(schemaVersion(db)).toBe(7);
    });
  });

  it("changes no row at a second open", async () => {
    const { root, oldPath, path } = useVersion1();
    (await openPlannerStoreAt(root)).close();
    const before = roleDatabaseTables(path);

    (await openPlannerStoreAt(root)).close();

    expect(roleDatabaseTables(path)).toEqual(before);
    expect(existsSync(oldPath)).toBe(false);
  });

  it("uses no name with the word record", async () => {
    const root = useTempDir("tasker-planner-names-");
    (await openPlannerStoreAt(root)).close();
    const tables = ["role_sessions", "roles", "spec_planner_approvals"];

    withRawDatabase(roleDatabasePath(root), (db) => {
      expect(tableNames(db)).toEqual(expect.arrayContaining(tables));
      const columns = tables.flatMap((table) =>
        db
          .prepare(`PRAGMA table_info(${table})`)
          .all()
          .map(({ name }) => name),
      );
      expect([...tables, ...columns].filter((name) => String(name).includes("record"))).toEqual([]);
    });
  });

  it("keeps the rows of the layout steps of a version 2 database", async () => {
    const root = useTempDir("tasker-planner-version-2-");
    const oldPath = makeOldPlannerDatabase(root, 2, [{ repoKey: "R", slug: "s", initialName: "Spec Work" }]);
    withRawDatabase(oldPath, (db) => db.exec("INSERT INTO layout_steps VALUES (1, '2026-01-01T00:00:00.000Z')"));

    (await openPlannerStoreAt(root)).close();

    const path = roleDatabasePath(root);
    expect(layoutStepRows(path)[0]).toEqual({ number: 1, ran_at: "2026-01-01T00:00:00.000Z" });
    expect(roleDatabaseTables(path)).toMatchObject({
      roles: [{ id: 1, initial_name: "Spec Work", milestone_slug: "s" }],
      roleSessions: [{ id: 1, role_id: 1 }],
    });
  });
});

describe("schema version 4 of the role database", () => {
  it("gives the column of the end kind its new name and keeps no kind for an ended spec planner", async () => {
    const root = useTempDir("tasker-planner-version-3-");
    const path = roleDatabasePath(root);
    withRawDatabase(path, (db) => {
      migrate(db, plannerMigrations.slice(0, 3));
      db.exec(`INSERT INTO roles (role_type, repo_key, milestone_slug, initial_name, spec_planner_number, ended)
          VALUES ('spec-planner', 'R', 's', 'Spec Work', 1, 1);
        INSERT INTO role_sessions (role_id) VALUES (1);`);
    });
    const before = roleDatabaseTables(path);
    const { ticket_planner_end_kind: oldKind, ...role } = before.roles[0];
    expect(oldKind).toBeNull();

    (await openPlannerStoreAt(root)).close();

    expect(withRawDatabase(path, schemaVersion)).toBe(7);
    expect(roleDatabaseTables(path)).toEqual({
      ...before,
      roles: [{ ...role, end_kind: null, ticket_planner_no_milestone: 0 }],
      roleSessions: [{ ...before.roleSessions[0], ...NO_START_VALUES, ...NO_ORCHESTRATOR_OWN_NAME }],
    });
  });
});

describe("schema version 5 of the role database", () => {
  it("says that each stored ticket planner has a milestone and keeps each other value", async () => {
    const root = useTempDir("tasker-planner-version-4-");
    const path = roleDatabasePath(root);
    withRawDatabase(path, (db) => {
      migrate(db, plannerMigrations.slice(0, 4));
      db.exec(`INSERT INTO roles (role_type, repo_key, milestone_slug, initial_name, ticket_planner_run, ended, end_kind)
          VALUES ('ticket-planner', 'R', 's', 'Spec Work', 1, 1, 'forced');
        INSERT INTO role_sessions (role_id, tab_id, pane_id, report_pane_id, started_at)
          VALUES (1, 'w1:t1', 'w1:p1', 'w1:p9', '2026-01-01T00:00:00.000Z');`);
    });
    const before = roleDatabaseTables(path);

    (await openPlannerStoreAt(root)).close();

    expect(withRawDatabase(path, schemaVersion)).toBe(7);
    expect(roleDatabaseTables(path)).toEqual({
      ...before,
      roles: [{ ...before.roles[0], ticket_planner_no_milestone: 0 }],
      roleSessions: [{ ...before.roleSessions[0], ...NO_START_VALUES, ...NO_ORCHESTRATOR_OWN_NAME }],
    });
  });
});

describe("schema version 6 of the role database", () => {
  it("keeps each old session and gives it no start values", async () => {
    const root = useTempDir("tasker-planner-version-5-");
    const path = roleDatabasePath(root);
    withRawDatabase(path, (db) => {
      migrate(db, plannerMigrations.slice(0, 5));
      db.exec(`INSERT INTO roles (role_type, repo_key, milestone_slug, initial_name, ticket_planner_run)
          VALUES ('ticket-planner', 'R', 's', 'Spec Work', 1);
        INSERT INTO role_sessions (role_id, tab_id, pane_id, report_pane_id, started_at)
          VALUES (1, 'w1:t1', 'w1:p1', 'w1:p9', '2026-01-01T00:00:00.000Z'), (1, 'w1:t2', 'w1:p2', NULL, NULL);`);
    });
    const before = roleDatabaseTables(path);
    expect(before.roleSessions).toHaveLength(2);

    (await openPlannerStoreAt(root)).close();

    expect(withRawDatabase(path, schemaVersion)).toBe(7);
    expect(roleDatabaseTables(path)).toEqual({
      ...before,
      roleSessions: before.roleSessions.map((session) => ({
        ...session,
        ...NO_START_VALUES,
        ...NO_ORCHESTRATOR_OWN_NAME,
      })),
    });
  });

  it("permits many sessions with no session ID and refuses a second session with one ID", async () => {
    const root = useTempDir("tasker-planner-session-id-");
    (await openPlannerStoreAt(root)).close();

    withRawDatabase(roleDatabasePath(root), (db) => {
      db.exec(`INSERT INTO roles (role_type, repo_key) VALUES ('orchestrator', 'R');
        INSERT INTO role_sessions (role_id, session_id) VALUES (1, NULL), (1, NULL), (1, 'one');`);

      expect(() => db.exec("INSERT INTO role_sessions (role_id, session_id) VALUES (1, 'one')")).toThrow(
        "UNIQUE constraint failed: role_sessions.session_id",
      );
      expect(db.prepare("SELECT session_id FROM role_sessions ORDER BY id").all()).toEqual([
        { session_id: null },
        { session_id: null },
        { session_id: "one" },
      ]);
    });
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

  const afterNewestRecordRead = <T>(run: () => Promise<T>, afterRead: () => void): Promise<T> =>
    withSqlitePrepareAsync(run, (sql, statement) => {
      if (!/SELECT\s+r\.id,\s*r\.ended\s+FROM\s+roles/i.test(sql)) return;
      const originalGet = statement.get.bind(statement);
      Object.defineProperty(statement, "get", {
        value: (...params: Parameters<typeof originalGet>) => {
          const row = originalGet(...params);
          afterRead();
          return row;
        },
      });
    });

  it("keeps approval history in timestamp order on the newest spec planner", async () => {
    vi.useFakeTimers();
    const root = useTempDir("tasker-planner-approvals-");
    const path = roleDatabasePath(root);
    const store = await openPlannerStoreAt(root);
    start(store);
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    approveSpec(store, "R", "s");
    const olderBefore = roleDatabaseTables(path);
    expect(olderBefore.approvals).toEqual([
      { id: expect.any(Number), role_id: olderBefore.roles[0].id, approved_at: "2026-01-01T00:00:00.000Z" },
    ]);
    start(store, "s", "Spec Work", 2);
    const afterNewer = roleDatabaseTables(path);
    expect(afterNewer.approvals).toEqual(olderBefore.approvals);
    expect(afterNewer.roles).toHaveLength(2);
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
    const inStoredOrder = ["2026-01-01T00:00:03.000Z", "2026-01-01T00:00:01.000Z", "2026-01-01T00:00:03.000Z"];
    expect(roleDatabaseTables(path).approvals).toEqual([
      ...olderBefore.approvals,
      ...inStoredOrder.map((approved_at) => ({
        id: expect.any(Number),
        role_id: afterNewer.roles[1].id,
        approved_at,
      })),
    ]);
    store.close();
  });

  it("stores a new start as one role and one session with its start time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:01.123Z"));
    const root = useTempDir("tasker-planner-start-");
    const store = await openPlannerStoreAt(root);

    start(store);
    store.close();

    expect(roleDatabaseTables(roleDatabasePath(root))).toEqual({
      roles: [
        {
          id: 1,
          role_type: "spec-planner",
          repo_key: "R",
          milestone_slug: "s",
          initial_name: "Spec Work",
          spec_planner_number: 1,
          ticket_planner_run: null,
          ticket_planner_no_milestone: 0,
          end_kind: null,
          ended: 0,
        },
      ],
      roleSessions: [
        {
          id: 1,
          role_id: 1,
          tab_id: null,
          pane_id: null,
          report_pane_id: null,
          started_at: "2026-01-01T00:00:01.123Z",
          ...NO_START_VALUES,
          ...NO_ORCHESTRATOR_OWN_NAME,
        },
      ],
      approvals: [],
    });
  });

  it("refuses a second start with the number of a spec planner", async () => {
    const root = useTempDir("tasker-planner-second-start-");
    const path = roleDatabasePath(root);
    const store = await openPlannerStoreAt(root);
    onTestFinished(() => store.close());
    start(store);
    approveSpec(store, "R", "s");
    endNewestSpecPlanner(store, "R", "s");
    const before = roleDatabaseTables(path);

    expect(() => start(store)).toThrow(/UNIQUE constraint failed/);

    expect(roleDatabaseTables(path)).toEqual(before);
  });

  it("gives the tab of the newest start of a moved spec planner with two starts", async () => {
    const root = useTempDir("tasker-planner-two-starts-");
    const planner = { repoKey: "R", slug: "s", initialName: "Spec Work", number: 1 };
    makeOldPlannerDatabase(root, 1, [
      { ...planner, tabId: "w1:t1" },
      { ...planner, tabId: "w1:t2" },
    ]);

    const store = await openPlannerStoreAt(root);
    onTestFinished(() => store.close());

    expect(store.newestSpecPlanner("R", "s")).toMatchObject({ number: 1, tabId: "w1:t2" });
  });

  it("stores no role when the database refuses the session", async () => {
    const root = useTempDir("tasker-planner-refused-session-");
    const path = roleDatabasePath(root);
    const store = await openPlannerStoreAt(root);
    withRawDatabase(path, (db) =>
      db.exec(
        "CREATE TRIGGER refuse_session BEFORE INSERT ON role_sessions BEGIN SELECT RAISE(ABORT, 'session refused'); END",
      ),
    );

    expect(errorMessage(thrownBy(() => start(store)))).toBe("session refused");

    expect(roleDatabaseTables(path).roles).toEqual([]);
    store.close();
  });

  it("ignores ticket planners of the same milestone", async () => {
    const root = useTempDir("tasker-planner-ticket-planner-");
    const path = roleDatabasePath(root);
    const store = await openPlannerStoreAt(root);
    start(store);
    withRawDatabase(path, (db) =>
      db.exec(`INSERT INTO roles (role_type, repo_key, milestone_slug, ticket_planner_run)
          VALUES ('ticket-planner', 'R', 's', 1), ('ticket-planner', 'R', 's', 2);
        INSERT INTO role_sessions (role_id) SELECT id FROM roles WHERE role_type = 'ticket-planner';`),
    );

    expect(store.newestSpecPlanner("R", "s")).toMatchObject({ initialName: "Spec Work", number: 1 });
    approveSpec(store, "R", "s");
    endNewestSpecPlanner(store, "R", "s");

    store.close();
    const { roles, approvals } = roleDatabaseTables(path);
    expect(roles.map(({ role_type, ended }) => [role_type, ended])).toEqual([
      ["spec-planner", 1],
      ["ticket-planner", 0],
      ["ticket-planner", 0],
    ]);
    expect(approvals).toMatchObject([{ role_id: 1 }]);
  });

  it("records approval time after reading the newest start under the write lock", async () => {
    vi.useFakeTimers();
    const root = useTempDir("tasker-planner-approval-time-");
    let store!: PlannerStore;
    vi.setSystemTime(new Date("2026-01-01T00:00:01.123Z"));

    await afterNewestRecordRead(
      async () => {
        store = await openPlannerStoreAt(root);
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

  it("ends the newest spec planner and keeps the state of the others", async () => {
    const root = useTempDir("tasker-planner-end-");
    const store = await openPlannerStoreAt(root);
    start(store, "s", "Spec Work", 1);
    const newest = store.newestSpecPlanner("R", "s");
    start(store, "t", "Other", 3);
    const endedByName = () =>
      roleDatabaseTables(roleDatabasePath(root)).roles.map(({ initial_name, ended }) => [initial_name, ended]);
    expect(endedByName()).toEqual([
      ["Spec Work", 0],
      ["Other", 0],
    ]);
    endNewestSpecPlanner(store, "R", "s");
    expect(store.findSpecPlanner("R", "Spec Work")).toMatchObject({ ...newest, ended: true });
    expect(store.newestSpecPlanner("R", "s")).toMatchObject({ ...newest, ended: true });
    expect(endedByName()).toEqual([
      ["Spec Work", 1],
      ["Other", 0],
    ]);
    expect(store.newestSpecPlanner("other", "s")).toBeUndefined();
    start(store, "s", "Spec Work", 2);
    expect(store.newestSpecPlanner("R", "s")?.ended).toBe(false);
    approveSpec(store, "R", "s");
    expect(store.newestSpecPlanner("R", "s")?.approvals).toHaveLength(1);
    store.close();
  });

  it("changes no row at an end with an unknown role ID", async () => {
    const { store, path } = await useStore();
    start(store);
    const before = roleDatabaseTables(path);

    expect(endRole(store, 2, "normal")).toBe(false);

    expect(roleDatabaseTables(path)).toEqual(before);
  });

  it("ends an older spec planner by its role ID and changes no other one of the slug", async () => {
    const { store, path } = await useStore();
    start(store, "s", "Spec Work", 1);
    start(store, "s", "Spec Work", 2);
    const [older, newer] = roleDatabaseTables(path).roles;

    expect(endRole(store, 1, "normal")).toBe(true);

    expect(roleDatabaseTables(path).roles).toEqual([{ ...older, ended: 1, end_kind: "normal" }, newer]);
  });

  it("refuses approvals for missing and ended spec planners without changing rows", async () => {
    const root = useTempDir("tasker-planner-refusal-");
    const store = await openPlannerStoreAt(root);
    const path = roleDatabasePath(root);
    const snapshot = () => roleDatabaseTables(path);
    const refused = (repo: string, slug: string) => {
      const before = snapshot();
      expect(() => approveSpec(store, repo, slug)).toThrow(new RegExp(`${repo}.*${slug}.*has no start record`));
      expect(snapshot()).toEqual(before);
    };
    refused("missing", "missing");
    start(store);
    refused("B", "s");
    refused("R", "u");
    endNewestSpecPlanner(store, "R", "s");
    const beforeEndedRefusal = snapshot();
    expect(() => approveSpec(store, "R", "s")).toThrow(/R.*s.*work ended/);
    expect(snapshot()).toEqual(beforeEndedRefusal);
    store.close();
  });

  it("propagates record and approval lookup failures without changing stored data", async () => {
    const root = useTempDir("tasker-planner-read-failure-");
    const path = roleDatabasePath(root);
    const store = await openPlannerStoreAt(root);
    start(store);
    const before = roleDatabaseTables(path);
    withRawDatabase(path, (db) => db.exec("ALTER TABLE roles RENAME TO renamed_roles"));
    expect(() => store.findSpecPlanner("R", "Spec Work")).toThrow(/no such table/);
    expect(() => store.newestSpecPlanner("R", "s")).toThrow(/no such table/);
    expect(() => approveSpec(store, "R", "s")).toThrow(/no such table/);
    expect(() => endRole(store, 1, "normal")).toThrow(/no such table/);
    withRawDatabase(path, (db) => db.exec("ALTER TABLE renamed_roles RENAME TO roles"));
    expect(roleDatabaseTables(path)).toEqual(before);

    withRawDatabase(path, (db) => db.exec("ALTER TABLE spec_planner_approvals RENAME TO renamed_approvals"));
    expect(() => store.findSpecPlanner("R", "Spec Work")).toThrow(/no such table/);
    expect(() => store.newestSpecPlanner("R", "s")).toThrow(/no such table/);
    withRawDatabase(path, (db) => db.exec("ALTER TABLE renamed_approvals RENAME TO spec_planner_approvals"));
    approveSpec(store, "R", "s");
    expect(store.newestSpecPlanner("R", "s")?.approvals).toHaveLength(1);
    store.close();
  });

  it("takes a write lock before reading the newest row for an approval", async () => {
    const root = useTempDir("tasker-planner-write-lock-");
    const path = roleDatabasePath(root);
    let store!: PlannerStore;
    let guardReads = 0;
    let lockError: unknown;
    await afterNewestRecordRead(
      async () => {
        store = await openPlannerStoreAt(root);
        start(store);
        approveSpec(store, "R", "s");
      },
      () => {
        guardReads += 1;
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
      },
    );
    expect(guardReads).toBe(1);
    expect(lockError).toMatchObject({ errcode: 5 });
    expect(store.newestSpecPlanner("R", "s")).toMatchObject({ ended: false, approvals: [expect.any(String)] });
    store.close();
  });
});

// A store in a new data root.
async function useStore() {
  const root = useTempDir("tasker-role-store-");
  const store = await openPlannerStoreAt(root);
  onTestFinished(() => store.close());
  const path = roleDatabasePath(root);
  return {
    store,
    path,
    // No command ends an orchestrator. So the test writes the value, and it does the same for a ticket planner.
    end: (roleId: number) =>
      withRawDatabase(path, (db) => db.prepare("UPDATE roles SET ended = 1 WHERE id = ?").run(roleId)),
  };
}

describe("the open spec planner of a milestone", () => {
  const insert = (store: PlannerStore, number: number, fields: { repoKey?: string; slug?: string } = {}): void =>
    store.insertSpecPlanner({
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      number,
      tabId: `w1:t${number}`,
      paneId: `w1:p${number}`,
      parentPaneId: null,
      ...fields,
    });

  const findOpen = (store: PlannerStore): SpecPlannerRecord | undefined => store.findOpenSpecPlanner("R", "s");

  it.each<[string, (store: PlannerStore) => void]>([
    ["no spec planner", () => undefined],
    [
      "only ended spec planners",
      (store) => {
        insert(store, 1);
        endNewestSpecPlanner(store, "R", "s");
        insert(store, 2);
        endNewestSpecPlanner(store, "R", "s");
      },
    ],
    ["an open spec planner of another repo", (store) => insert(store, 1, { repoKey: "other" })],
    ["an open spec planner of another milestone", (store) => insert(store, 1, { slug: "t" })],
    [
      "an open ticket planner",
      (store) => {
        store.insertTicketPlanner({
          repoKey: "R",
          milestoneSlug: "s",
          initialName: "Spec Work",
          runNumber: 1,
          noMilestone: false,
          tabId: "w1:t1",
          paneId: "w1:p1",
          reportPaneId: null,
        });
      },
    ],
  ])("finds none for %s", async (_name, setup) => {
    const { store } = await useStore();
    setup(store);

    expect(findOpen(store)).toBeUndefined();
  });

  it.each<[string, (store: PlannerStore) => void, number]>([
    [
      "the open one after an ended one",
      (store) => {
        insert(store, 1);
        endNewestSpecPlanner(store, "R", "s");
        insert(store, 2);
      },
      2,
    ],
    [
      "the open one behind a newer ended one",
      (store) => {
        insert(store, 1);
        insert(store, 2);
        endNewestSpecPlanner(store, "R", "s");
      },
      1,
    ],
  ])("finds %s", async (_name, setup, number) => {
    const { store } = await useStore();
    setup(store);

    expect(findOpen(store)).toEqual({
      roleId: number,
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      number,
      tabId: `w1:t${number}`,
      paneId: `w1:p${number}`,
      parentPaneId: null,
      approvals: [],
      ended: false,
    });
  });
});

describe("the ticket planners of the store", () => {
  const TICKET_PLANNER = {
    repoKey: "R",
    milestoneSlug: "s",
    initialName: "Spec Work",
    runNumber: 1,
    tabId: "w1:t1",
    paneId: "w1:p1",
    reportPaneId: "w1:p9" as string | null,
  };

  const insert = (
    store: PlannerStore,
    fields: Partial<typeof TICKET_PLANNER & { noMilestone: boolean; startValues: StoredStartValues }> = {},
  ): number => store.insertTicketPlanner({ noMilestone: false, ...TICKET_PLANNER, ...fields });

  const find = (store: PlannerStore, repoKey = "R", milestoneSlug = "s"): TicketPlanner | undefined =>
    store.findTicketPlanner(repoKey, milestoneSlug);

  const remove = (store: PlannerStore, roleId: number): void => {
    store.removeTicketPlanner(roleId);
  };

  const LATER_SESSION = { tabId: "w1:t2", paneId: "w1:p2", reportPaneId: "w1:p9" as string | null };

  const addSession = (
    store: PlannerStore,
    roleId: number,
    fields: Partial<typeof LATER_SESSION & { startValues: StoredStartValues }> = {},
  ): number => store.addRoleSession({ roleId, ...LATER_SESSION, ...fields });

  const removeSession = (store: PlannerStore, sessionId: number): void => {
    store.removeRoleSession(sessionId);
  };

  it.each(["w1:p9", null])("stores one role and one session with the report pane %j", async (reportPaneId) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:01.123Z"));
    const { store, path } = await useStore();

    const roleId = insert(store, { reportPaneId });

    expect(roleDatabaseTables(path)).toEqual({
      roles: [
        {
          id: roleId,
          role_type: "ticket-planner",
          repo_key: "R",
          milestone_slug: "s",
          initial_name: "Spec Work",
          spec_planner_number: null,
          ticket_planner_run: 1,
          ticket_planner_no_milestone: 0,
          end_kind: null,
          ended: 0,
        },
      ],
      roleSessions: [
        {
          id: 1,
          role_id: roleId,
          tab_id: "w1:t1",
          pane_id: "w1:p1",
          report_pane_id: reportPaneId,
          started_at: "2026-01-01T00:00:01.123Z",
          ...NO_START_VALUES,
          ...NO_ORCHESTRATOR_OWN_NAME,
        },
      ],
      approvals: [],
    });
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("stores for no milestone %j the value %i", async (noMilestone, stored) => {
    const { store, path } = await useStore();
    const input = { ...TICKET_PLANNER, noMilestone };

    store.insertTicketPlanner(input);

    expect(roleDatabaseTables(path).roles).toMatchObject([{ ticket_planner_no_milestone: stored }]);
    expect(find(store)).toMatchObject({ noMilestone });
  });

  const startValues = (sessionId: string): StoredStartValues => ({
    sessionId,
    provider: "claude",
    model: "opus",
    effort: "low",
    config: {},
    subagents: {},
  });

  it("gives the initial name of the role for the ID of an old session and of the newest session", async () => {
    const { store } = await useStore();
    const roleId = insert(store, { startValues: startValues("old") });
    addSession(store, roleId, { startValues: startValues("newest") });
    insert(store, { milestoneSlug: "t", initialName: "Other Work", startValues: startValues("other") });

    expect(["old", "newest", "other"].map((id) => store.initialNameOfSession(id))).toEqual([
      "Spec Work",
      "Spec Work",
      "Other Work",
    ]);
  });

  it("gives no initial name for an unknown session ID", async () => {
    const { store } = await useStore();
    const roleId = insert(store, { startValues: startValues("known") });
    addSession(store, roleId);

    expect(store.initialNameOfSession("unknown")).toBeUndefined();
  });

  const nextRun = (store: PlannerStore): number => store.nextTicketPlannerRun("R", "s");

  const runsBefore = (store: PlannerStore, run: number): number[] => store.ticketPlannerRunsBefore("R", "s", run);

  it("gives run 1 for a milestone with no ticket planner", async () => {
    const { store } = await useStore();

    expect(nextRun(store)).toBe(1);
    expect(runsBefore(store, 1)).toEqual([]);
  });

  it("gives the number above the highest run", async () => {
    const { store } = await useStore();
    insert(store, { runNumber: 2 });
    insert(store, { runNumber: 1 });

    expect(nextRun(store)).toBe(3);
  });

  it("counts only the rows of the repo key and the milestone slug", async () => {
    const { store } = await useStore();
    insert(store, { repoKey: "other", runNumber: 7 });
    insert(store, { milestoneSlug: "t", runNumber: 8 });
    store.insertSpecPlanner({
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      number: 9,
      tabId: null,
      paneId: null,
      parentPaneId: null,
    });

    expect(nextRun(store)).toBe(1);
  });

  it("counts a run with no milestone for the next number", async () => {
    const { store } = await useStore();
    insert(store, { runNumber: 1, noMilestone: true });

    expect(nextRun(store)).toBe(2);
    expect(runsBefore(store, 2)).toEqual([]);
  });

  it("gives the older runs with the highest number first", async () => {
    const { store } = await useStore();
    insert(store, { runNumber: 1, noMilestone: true });
    for (const runNumber of [2, 3, 4]) insert(store, { runNumber });

    expect(runsBefore(store, 4)).toEqual([3, 2]);
  });

  it("gives no older run of another repo key or another slug", async () => {
    const { store } = await useStore();
    insert(store, { repoKey: "other", runNumber: 1 });
    insert(store, { milestoneSlug: "t", runNumber: 1 });

    expect(runsBefore(store, 2)).toEqual([]);
  });

  it("stores no role when the database refuses the session", async () => {
    const { store, path } = await useStore();
    withRawDatabase(path, (db) =>
      db.exec(
        "CREATE TRIGGER refuse_session BEFORE INSERT ON role_sessions BEGIN SELECT RAISE(ABORT, 'session refused'); END",
      ),
    );

    expect(errorMessage(thrownBy(() => insert(store)))).toBe("session refused");

    expect(roleDatabaseTables(path).roles).toEqual([]);
  });

  it("gives each field of a stored ticket planner", async () => {
    const { store } = await useStore();
    const roleId = insert(store);

    expect(find(store)).toEqual({ ...TICKET_PLANNER, roleId, noMilestone: false, ended: false, endKind: null });
  });

  it("gives the sessions of one role with the oldest session first", async () => {
    vi.useFakeTimers();
    const { store } = await useStore();
    vi.setSystemTime(new Date("2026-01-01T00:00:01.000Z"));
    const roleA = insert(store, { reportPaneId: null });
    vi.setSystemTime(new Date("2026-01-01T00:00:02.000Z"));
    const roleB = insert(store, { milestoneSlug: "t", tabId: "w1:t5", paneId: "w1:p5" });
    vi.setSystemTime(new Date("2026-01-01T00:00:03.000Z"));
    addSession(store, roleA);

    expect(store.ticketPlannerSessions(roleA)).toEqual([
      { tabId: "w1:t1", paneId: "w1:p1", reportPaneId: null, startedAt: "2026-01-01T00:00:01.000Z" },
      { tabId: "w1:t2", paneId: "w1:p2", reportPaneId: "w1:p9", startedAt: "2026-01-01T00:00:03.000Z" },
    ]);
    expect(store.ticketPlannerSessions(roleB)).toEqual([
      { tabId: "w1:t5", paneId: "w1:p5", reportPaneId: "w1:p9", startedAt: "2026-01-01T00:00:02.000Z" },
    ]);
  });

  // Acceptance case 16. Each list gives the ended value of the rows, from the oldest to the newest.
  it.each<[string, boolean[], string, boolean]>([
    ["the open row after an ended row", [true, false], "w1:t2", false],
    ["the open row before a newer ended row", [false, true], "w1:t1", false],
    ["the newer of two ended rows", [true, true], "w1:t2", true],
  ])("finds %s", async (_name, endedValues, tabId, ended) => {
    const { store, end } = await useStore();
    for (const [index, value] of endedValues.entries()) {
      const roleId = insert(store, { tabId: `w1:t${index + 1}` });
      if (value) end(roleId);
    }

    expect(find(store)).toMatchObject({ tabId, ended });
  });

  it("finds no ticket planner of another repo, of another milestone or of a spec planner", async () => {
    const { store } = await useStore();
    expect(find(store)).toBeUndefined();
    insert(store, { repoKey: "other" });
    insert(store, { milestoneSlug: "t" });
    store.insertSpecPlanner({
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      number: 1,
      tabId: "w1:t5",
      paneId: "w1:p5",
      parentPaneId: null,
    });

    expect(find(store)).toBeUndefined();
  });

  it("gives the IDs of the newest session", async () => {
    const { store, path } = await useStore();
    const roleId = insert(store);
    withRawDatabase(path, (db) =>
      db
        .prepare("INSERT INTO role_sessions (role_id, tab_id, pane_id, report_pane_id) VALUES (?, ?, ?, ?)")
        .run(roleId, "w1:t2", "w1:p2", null),
    );

    expect(find(store)).toMatchObject({ tabId: "w1:t2", paneId: "w1:p2", reportPaneId: null });
  });

  it("gives null for each ID of a ticket planner with no session", async () => {
    const { store, path } = await useStore();
    const roleId = insert(store);
    withRawDatabase(path, (db) => db.exec("DELETE FROM role_sessions"));

    expect(find(store)).toEqual({
      ...TICKET_PLANNER,
      roleId,
      noMilestone: false,
      tabId: null,
      paneId: null,
      reportPaneId: null,
      ended: false,
      endKind: null,
    });
  });

  it("removes only the rows of the role ID", async () => {
    const { store, path } = await useStore();
    insert(store);
    const before = roleDatabaseTables(path);
    const roleId = insert(store, { tabId: "w1:t2" });

    remove(store, roleId);

    expect(roleDatabaseTables(path)).toEqual(before);
  });

  it("removes no row when the database refuses the removal of the role", async () => {
    const { store, path } = await useStore();
    const roleId = insert(store);
    const before = roleDatabaseTables(path);
    withRawDatabase(path, (db) =>
      db.exec("CREATE TRIGGER refuse_removal BEFORE DELETE ON roles BEGIN SELECT RAISE(ABORT, 'removal refused'); END"),
    );

    expect(errorMessage(thrownBy(() => remove(store, roleId)))).toBe("removal refused");

    expect(roleDatabaseTables(path)).toEqual(before);
  });

  it.each(["w1:p9", null])("adds one later session with the report pane %j", async (reportPaneId) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:01.123Z"));
    const { store, path } = await useStore();
    const roleId = insert(store);
    const before = roleDatabaseTables(path);
    vi.setSystemTime(new Date("2026-01-02T00:00:02.456Z"));

    const sessionId = addSession(store, roleId, { reportPaneId });

    expect(roleDatabaseTables(path)).toEqual({
      ...before,
      roleSessions: [
        ...before.roleSessions,
        {
          id: sessionId,
          role_id: roleId,
          tab_id: "w1:t2",
          pane_id: "w1:p2",
          report_pane_id: reportPaneId,
          started_at: "2026-01-02T00:00:02.456Z",
          ...NO_START_VALUES,
          ...NO_ORCHESTRATOR_OWN_NAME,
        },
      ],
    });
  });

  it("removes only the row of the later session", async () => {
    const { store, path } = await useStore();
    const roleId = insert(store);
    const before = roleDatabaseTables(path);
    const sessionId = addSession(store, roleId);

    removeSession(store, sessionId);

    expect(roleDatabaseTables(path)).toEqual(before);
  });

  it("keeps the role when it removes the only session", async () => {
    const { store, path } = await useStore();
    const roleId = insert(store);
    const before = roleDatabaseTables(path);
    withRawDatabase(path, (db) => db.exec("DELETE FROM role_sessions"));
    const sessionId = addSession(store, roleId);

    removeSession(store, sessionId);

    expect(roleDatabaseTables(path)).toEqual({ ...before, roleSessions: [] });
  });

  const OLD_VALUES: StoredStartValues = {
    sessionId: "5d1c7a90-3f1e-4b57-8c55-2a6f7a0d9b11",
    provider: "claude",
    model: "opus",
    effort: "high",
    config: {},
    subagents: { write: { model: "opus", effort: "high" } },
  };
  const NEWEST_VALUES: StoredStartValues = {
    sessionId: "0b0f6a52-5d0c-4c39-9d3e-0f4f8f6f2a11",
    provider: "pi",
    model: "openrouter/auto",
    effort: "low",
    config: { correctiveTurns: 2 },
    subagents: { write: { model: "openrouter/auto", effort: "low" } },
  };

  it("gives the start values of the newest session of the role", async () => {
    const { store } = await useStore();
    const roleId = insert(store, { startValues: OLD_VALUES });
    addSession(store, roleId, { startValues: NEWEST_VALUES });
    insert(store, { milestoneSlug: "t", startValues: { ...OLD_VALUES, sessionId: null } });

    // toEqual() takes a key with undefined as a missing key.
    expect(store.newestStartValues(roleId)).toEqual({ ...NEWEST_VALUES, sessionId: undefined });
  });

  it.each(["provider", "model", "effort", "config", "subagents"] as const)(
    "gives no start values when the newest session has no %s, also with an older full session",
    async (column) => {
      const { store } = await useStore();
      const roleId = insert(store, { startValues: OLD_VALUES });
      addSession(store, roleId, { startValues: { ...NEWEST_VALUES, [column]: null } });

      expect(store.newestStartValues(roleId)).toBeUndefined();
    },
  );

  it("gives no start values for a role with no session", async () => {
    const { store, path } = await useStore();
    const roleId = insert(store, { startValues: OLD_VALUES });
    withRawDatabase(path, (db) => db.exec("DELETE FROM role_sessions"));

    expect(store.newestStartValues(roleId)).toBeUndefined();
  });

  it("tells that a role has a session in the pane of its old or its newest session", async () => {
    const { store } = await useStore();
    const roleId = insert(store);
    addSession(store, roleId);
    const otherRoleId = insert(store, { milestoneSlug: "t", tabId: "w1:t3", paneId: "w1:p3" });

    expect(store.hasTicketPlannerSession(roleId, "w1:p1")).toBe(true);
    expect(store.hasTicketPlannerSession(roleId, "w1:p2")).toBe(true);
    expect(store.hasTicketPlannerSession(otherRoleId, "w1:p3")).toBe(true);
  });

  it("tells that a role has no session in an unknown pane or in a pane of another role", async () => {
    const { store } = await useStore();
    const roleId = insert(store);
    insert(store, { milestoneSlug: "t", tabId: "w1:t3", paneId: "w1:p3" });

    expect(store.hasTicketPlannerSession(roleId, "w1:p8")).toBe(false);
    expect(store.hasTicketPlannerSession(roleId, "w1:p3")).toBe(false);
  });

  it.each(["normal", "forced"] as const)("gives the kind %s of an ended ticket planner", async (kind) => {
    const { store } = await useStore();
    const roleId = insert(store);
    endRole(store, roleId, kind);

    expect(find(store)).toMatchObject({ roleId, ended: true, endKind: kind });
  });
});

describe.each([
  ["spec planner", 3],
  ["ticket planner", 4],
] as const)("the end of a %s in the store", (_name, roleId) => {
  // A store with a spec planner and a ticket planner of two milestones, and an orchestrator. The order of the inserts
  // gives the role IDs 1 to 5.
  async function useRoles() {
    const { store, path } = await useStore();
    for (const [slug, initialName] of [
      ["t", "Other"],
      ["s", "Spec Work"],
    ] as const) {
      store.insertSpecPlanner({
        repoKey: "R",
        slug,
        initialName,
        number: 1,
        tabId: "w1:t1",
        paneId: "w1:p1",
        parentPaneId: null,
      });
      store.insertTicketPlanner({
        repoKey: "R",
        milestoneSlug: slug,
        initialName,
        runNumber: 1,
        noMilestone: false,
        tabId: "w1:t2",
        paneId: "w1:p2",
        reportPaneId: null,
      });
    }
    store.insertOrchestratorStart({
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      tabId: "w1:t6",
      paneId: "w1:p6",
      reportPaneId: null,
    });
    return { store, path };
  }

  it.each(["normal", "forced"] as const)("stores the first end with the kind %s", async (kind) => {
    const { store, path } = await useRoles();
    const before = roleDatabaseTables(path);

    expect(endRole(store, roleId, kind)).toBe(true);

    expect(roleDatabaseTables(path)).toEqual({
      ...before,
      roles: before.roles.map((role) => (role.id === roleId ? { ...role, ended: 1, end_kind: kind } : role)),
    });
  });

  it.each([
    ["normal", "forced"],
    ["forced", "normal"],
  ] as const)("keeps the first end %s after a second end %s", async (first, second) => {
    const { store, path } = await useRoles();
    endRole(store, roleId, first);
    const before = roleDatabaseTables(path);

    expect(endRole(store, roleId, second)).toBe(false);

    expect(roleDatabaseTables(path)).toEqual(before);
  });

  it("removes the end mark and the kind at a reopen and keeps the other roles", async () => {
    const { store, path } = await useRoles();
    for (const otherRoleId of [1, 2, 3, 4].filter((id) => id !== roleId)) endRole(store, otherRoleId, "forced");
    const before = roleDatabaseTables(path);
    endRole(store, roleId, "normal");

    reopenRole(store, roleId);

    expect(roleDatabaseTables(path)).toEqual(before);
  });

  it.each<[string, (store: PlannerStore) => void]>([
    ["end", (store) => void endRole(store, roleId, "normal")],
    ["reopen", (store) => reopenRole(store, roleId)],
  ])("changes no row when the database refuses the %s", async (name, write) => {
    const { store, path } = await useRoles();
    if (name === "reopen") endRole(store, roleId, "forced");
    const before = roleDatabaseTables(path);
    withRawDatabase(path, (db) =>
      db.exec("CREATE TRIGGER refuse_update AFTER UPDATE ON roles BEGIN SELECT RAISE(ABORT, 'update refused'); END"),
    );

    expect(errorMessage(thrownBy(() => write(store)))).toBe("update refused");

    expect(roleDatabaseTables(path)).toEqual(before);
  });
});

describe("the Codex ID of a session", () => {
  const CODEX_ID = "019b2c11-7a52-7e10-9a3c-5f0d1e2b3c4d";
  const OTHER_CODEX_ID = "019b2c11-7a52-7e10-9a3c-000000000000";

  const startValues = (provider: string, sessionId: string): StoredStartValues => ({
    sessionId,
    provider,
    model: "a-model",
    effort: "low",
    config: {},
    subagents: {},
  });

  const ticketPlanner = (milestoneSlug: string, values: StoredStartValues) => ({
    repoKey: "R",
    milestoneSlug,
    initialName: "Spec Work",
    runNumber: 1,
    noMilestone: false,
    tabId: "w1:t1",
    paneId: "w1:p1",
    reportPaneId: null,
    startValues: values,
  });

  // A store with two codex sessions, a claude session and a pi session. Each session ID is the name of the session.
  async function useSessions() {
    const { store, path } = await useStore();
    store.insertTicketPlanner(ticketPlanner("a", startValues("codex", "codex-1")));
    store.insertTicketPlanner(ticketPlanner("b", startValues("codex", "codex-2")));
    store.insertTicketPlanner(ticketPlanner("c", startValues("claude", "claude-1")));
    store.insertTicketPlanner(ticketPlanner("d", startValues("pi", "pi-1")));
    return { store, tables: () => roleDatabaseTables(path) };
  }

  const noCodexSession = (sessionId: string) =>
    `the role database has no Codex session with the session ID ${sessionId}`;

  it("is NULL after an insert with no Codex ID", async () => {
    const { tables } = await useSessions();

    expect(tables().roleSessions.map((row) => row.provider_session_id)).toEqual([null, null, null, null]);
  });

  it("goes into the new row of a ticket planner", async () => {
    const { store, path } = await useStore();

    store.insertTicketPlanner({
      ...ticketPlanner("a", startValues("codex", "codex-1")),
      providerSessionId: CODEX_ID,
    });

    expect(roleDatabaseTables(path).roleSessions).toMatchObject([
      { session_id: "codex-1", provider_session_id: CODEX_ID },
    ]);
  });

  it("changes only its column in the row of the session", async () => {
    const { store, tables } = await useSessions();
    const before = tables();

    store.setProviderSessionId("codex-1", CODEX_ID);

    const [first, ...others] = before.roleSessions;
    expect(tables()).toEqual({ ...before, roleSessions: [{ ...first, provider_session_id: CODEX_ID }, ...others] });
  });

  it("stays the same after a second call with the same ID", async () => {
    const { store, tables } = await useSessions();
    store.setProviderSessionId("codex-1", CODEX_ID);
    const before = tables();

    store.setProviderSessionId("codex-1", CODEX_ID);

    expect(tables()).toEqual(before);
  });

  it("stays the same after a call with another ID", async () => {
    const { store, tables } = await useSessions();
    store.setProviderSessionId("codex-1", CODEX_ID);
    const before = tables();

    expect(() => store.setProviderSessionId("codex-1", OTHER_CODEX_ID)).toThrow(
      "the session codex-1 already has another Codex ID",
    );

    expect(tables()).toEqual(before);
  });

  it.each(["claude-1", "pi-1", "unknown"])("is refused for the session ID %s", async (sessionId) => {
    const { store, tables } = await useSessions();
    const before = tables();

    expect(() => store.setProviderSessionId(sessionId, CODEX_ID)).toThrow(noCodexSession(sessionId));

    expect(tables()).toEqual(before);
  });
});

describe("the orchestrators of the store", () => {
  const START = {
    repoKey: "R",
    slug: "m31-orchestrator",
    initialName: "M31 — Orchestrator",
    tabId: "w1:t1",
    paneId: "w1:p1",
    reportPaneId: "w1:p9" as string | null,
  };
  const SECOND_START = { ...START, tabId: "w1:t2", paneId: "w1:p2", reportPaneId: null };

  const insert = (store: PlannerStore, start: typeof START & { ownName?: string } = START): number =>
    store.insertOrchestratorStart(start);

  const find = (store: PlannerStore) => store.findOrchestrator(START.repoKey, START.slug);

  const remove = (store: PlannerStore, sessionId: number): void => {
    store.removeOrchestratorStart(sessionId);
  };

  it("stores one role and one session, and gives the ID of the session", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:01.123Z"));
    const { store, path } = await useStore();

    const sessionId = insert(store);

    expect(roleDatabaseTables(path)).toEqual({
      roles: [
        {
          id: 1,
          role_type: "orchestrator",
          repo_key: "R",
          milestone_slug: "m31-orchestrator",
          initial_name: "M31 — Orchestrator",
          spec_planner_number: null,
          ticket_planner_run: null,
          ticket_planner_no_milestone: 0,
          end_kind: null,
          ended: 0,
        },
      ],
      roleSessions: [
        {
          id: sessionId,
          role_id: 1,
          tab_id: "w1:t1",
          pane_id: "w1:p1",
          report_pane_id: "w1:p9",
          started_at: "2026-01-01T00:00:01.123Z",
          ...NO_START_VALUES,
          ...NO_ORCHESTRATOR_OWN_NAME,
        },
      ],
      approvals: [],
    });
  });

  it("uses the open role for a second start and keeps its first initial name", async () => {
    const { store, path } = await useStore();
    const firstId = insert(store);

    const secondId = insert(store, { ...SECOND_START, initialName: "m31: orchestrator" });

    const { roles, roleSessions } = roleDatabaseTables(path);
    expect(roles).toHaveLength(1);
    expect(roleSessions).toMatchObject([
      { id: firstId, role_id: 1 },
      { id: secondId, role_id: 1 },
    ]);
    expect(find(store)).toEqual({ ...SECOND_START, roleId: 1, ownName: null });
  });

  it("gives the own name of the newest start", async () => {
    const { store } = await useStore();
    insert(store, { ...START, ownName: "orchestrator-m31" });
    expect(find(store)).toEqual({ ...START, roleId: 1, ownName: "orchestrator-m31" });

    insert(store, { ...SECOND_START, ownName: "orchestrator-m31-orchestrator" });

    expect(find(store)).toEqual({ ...SECOND_START, roleId: 1, ownName: "orchestrator-m31-orchestrator" });
  });

  it("makes a new role when the only role ended", async () => {
    const { store, path, end } = await useStore();
    insert(store);
    end(1);
    expect(find(store)).toBeUndefined();

    insert(store, SECOND_START);

    expect(roleDatabaseTables(path).roles).toMatchObject([
      { id: 1, ended: 1 },
      { id: 2, ended: 0 },
    ]);
    expect(find(store)).toEqual({ ...SECOND_START, roleId: 2, ownName: null });
  });

  it.each<[string, (store: PlannerStore) => void]>([
    ["another repo key", (store) => insert(store, { ...START, repoKey: "other" })],
    ["another slug", (store) => insert(store, { ...START, slug: "m32-orchestrator" })],
    [
      "a ticket planner with the same repo key and slug",
      (store) => {
        const { slug: milestoneSlug, ...start } = START;
        store.insertTicketPlanner({ ...start, milestoneSlug, runNumber: 1, noMilestone: false });
      },
    ],
  ])("finds no orchestrator for %s", async (_name, insertOther) => {
    const { store } = await useStore();
    insertOther(store);

    expect(find(store)).toBeUndefined();
  });

  it("removes the only start with its role", async () => {
    const { store, path } = await useStore();
    const sessionId = insert(store);

    remove(store, sessionId);

    expect(roleDatabaseTables(path)).toEqual({ roles: [], roleSessions: [], approvals: [] });
  });

  it("removes only the newest start when the role has an older one", async () => {
    const { store, path } = await useStore();
    insert(store);
    const before = roleDatabaseTables(path);
    const sessionId = insert(store, SECOND_START);

    remove(store, sessionId);

    expect(roleDatabaseTables(path)).toEqual(before);
    expect(find(store)).toEqual({ ...START, roleId: 1, ownName: null });
  });

  it("adds a session to the role and removes only this session", async () => {
    const { store, path } = await useStore();
    const firstId = insert(store);
    const before = roleDatabaseTables(path);
    const { tabId, paneId, reportPaneId } = SECOND_START;

    const sessionId = store.addRoleSession({ roleId: 1, tabId, paneId, reportPaneId });

    expect(roleDatabaseTables(path)).toMatchObject({
      roles: before.roles,
      roleSessions: [{ id: firstId }, { id: sessionId, role_id: 1, tab_id: "w1:t2", pane_id: "w1:p2" }],
    });
    expect(find(store)).toEqual({ ...SECOND_START, roleId: 1, ownName: null });

    store.removeRoleSession(sessionId);

    expect(roleDatabaseTables(path)).toEqual(before);
  });

  it("stores the own name of a later session", async () => {
    const { store, path } = await useStore();
    insert(store, { ...START, ownName: "orchestrator-m31" });
    const { tabId, paneId, reportPaneId } = SECOND_START;

    store.addRoleSession({ roleId: 1, tabId, paneId, reportPaneId, orchestratorOwnName: "orchestrator-later" });

    expect(roleDatabaseTables(path).roleSessions).toMatchObject([
      { orchestrator_own_name: "orchestrator-m31" },
      { orchestrator_own_name: "orchestrator-later" },
    ]);
    expect(find(store)?.ownName).toBe("orchestrator-later");
  });

  it("stores NULL for a later session with no own name", async () => {
    const { store, path } = await useStore();
    insert(store, { ...START, ownName: "orchestrator-m31" });
    const { tabId, paneId, reportPaneId } = SECOND_START;

    store.addRoleSession({ roleId: 1, tabId, paneId, reportPaneId });

    expect(roleDatabaseTables(path).roleSessions).toMatchObject([
      { orchestrator_own_name: "orchestrator-m31" },
      { orchestrator_own_name: null },
    ]);
    expect(find(store)?.ownName).toBeNull();
  });

  it("stores no role when it cannot store the session", async () => {
    const { store, path } = await useStore();
    withRawDatabase(path, (db) =>
      db.exec(
        "CREATE TRIGGER refuse_session BEFORE INSERT ON role_sessions BEGIN SELECT RAISE(ABORT, 'session refused'); END",
      ),
    );

    expect(errorMessage(thrownBy(() => insert(store)))).toBe("session refused");

    expect(roleDatabaseTables(path).roles).toEqual([]);
  });

  it("keeps the session when it cannot remove the role", async () => {
    const { store, path } = await useStore();
    const sessionId = insert(store);
    const before = roleDatabaseTables(path);
    withRawDatabase(path, (db) =>
      db.exec("CREATE TRIGGER refuse_removal BEFORE DELETE ON roles BEGIN SELECT RAISE(ABORT, 'removal refused'); END"),
    );

    expect(errorMessage(thrownBy(() => remove(store, sessionId)))).toBe("removal refused");

    expect(roleDatabaseTables(path)).toEqual(before);
  });

  it("gives the error of a failed lookup", async () => {
    const { store, path } = await useStore();
    withRawDatabase(path, (db) => db.exec("ALTER TABLE roles RENAME TO renamed_roles"));

    expect(() => find(store)).toThrow(/no such table/);
  });
});
