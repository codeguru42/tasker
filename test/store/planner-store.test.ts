import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { schemaVersion } from "../../src/store/migrate.js";
import { createDataRoot } from "../../src/store/layout.js";
import { openStore } from "../../src/store/store.js";
import { tableNames, withRawDatabase } from "../helpers/store.js";
import { startWriteLockHolder } from "../helpers/processes.js";
import { useTempDir } from "../helpers/temp.js";

interface PlannerInput {
  repoKey: string;
  slug: string;
  initialName: string;
  number: number;
  tabId: string | null;
  paneId: string | null;
  parentPaneId: string | null;
}

interface PlannerRecord extends PlannerInput {
  id: number;
  approvals: string[];
  ended: boolean;
}

interface PlannerStore {
  openPlannerStore(dataRoot: string): {
    close(): void;
    insertSpecPlanner(record: PlannerInput): PlannerRecord;
    findSpecPlanner(repoKey: string, initialName: string): PlannerRecord | undefined;
    newestSpecPlanner(repoKey: string, slug: string): PlannerRecord | undefined;
  };
}

type PlannerModule = PlannerStore;

async function plannerModule(): Promise<PlannerModule | undefined> {
  try {
    return await vi.importActual<PlannerModule>("../../src/store/planner-store.js");
  } catch {
    return undefined;
  }
}

describe("planner store records", () => {
  it("exports openPlannerStore", async () => {
    const planner = await plannerModule();
    expect(typeof planner?.openPlannerStore).toBe("function");
  });

  it("keeps the planner database separate and persists its records", async () => {
    const planner = await plannerModule();
    expect(typeof planner?.openPlannerStore).toBe("function");
    if (!planner) return;

    const root = join(useTempDir("tasker-planner-"), "data");
    const taskPath = createDataRoot(root).database;
    const taskStore = openStore(taskPath);
    const taskState = withRawDatabase(taskPath, (db) => ({ tables: tableNames(db), version: schemaVersion(db) }));
    expect(existsSync(join(root, "planner.db"))).toBe(false);

    const store = planner.openPlannerStore(root);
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

    const reopened = planner.openPlannerStore(root);
    expect(reopened.findSpecPlanner("R", "Spec Work")).toEqual(record);
    reopened.close();
    expect(withRawDatabase(taskPath, (db) => ({ tables: tableNames(db), version: schemaVersion(db) }))).toEqual(
      taskState,
    );
  });

  it("creates missing parent folders on first open", async () => {
    const planner = await plannerModule();
    expect(typeof planner?.openPlannerStore).toBe("function");
    if (!planner) return;
    const root = join(useTempDir("tasker-planner-"), "missing", "root");
    const store = planner.openPlannerStore(root);
    expect(existsSync(join(root, "planner.db"))).toBe(true);
    store.close();
  });

  it("returns the newest start by repo and slug and keeps each start field", async () => {
    const planner = await plannerModule();
    expect(typeof planner?.openPlannerStore).toBe("function");
    if (!planner) return;
    const root = useTempDir("tasker-planner-");
    const store = planner.openPlannerStore(root);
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
            "SELECT repo_key, slug, initial_name, number, tab_id, pane_id, parent_pane_id FROM spec_planner_records WHERE id = ?",
          )
          .get(first.id),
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

  it("finds the newest exact initial name with binary equality", async () => {
    const planner = await plannerModule();
    expect(typeof planner?.openPlannerStore).toBe("function");
    if (!planner) return;
    const store = planner.openPlannerStore(useTempDir("tasker-planner-"));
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

  it("refuses invalid and newer planner databases without changing newer data", async () => {
    const planner = await plannerModule();
    expect(typeof planner?.openPlannerStore).toBe("function");
    if (!planner) return;
    const dir = useTempDir("tasker-planner-");
    const invalid = join(dir, "invalid.db");
    writeFileSync(invalid, "not sqlite");
    expect(() => planner.openPlannerStore(invalid)).toThrow();

    const newer = join(dir, "newer.db");
    withRawDatabase(newer, (db) => {
      db.exec("CREATE TABLE keep (value TEXT); INSERT INTO keep VALUES ('kept'); PRAGMA user_version = 2");
    });
    expect(() => planner.openPlannerStore(newer)).toThrow();
    withRawDatabase(newer, (db) => {
      expect(schemaVersion(db)).toBe(2);
      expect(db.prepare("SELECT value FROM keep").get()).toEqual({ value: "kept" });
    });
  });

  it("opens while another connection holds a rollback-mode write lock", async () => {
    const planner = await plannerModule();
    expect(typeof planner?.openPlannerStore).toBe("function");
    if (!planner) return;
    const path = join(useTempDir("tasker-planner-"), "planner.db");
    await startWriteLockHolder(path, 500);
    const store = planner.openPlannerStore(join(path, ".."));
    expect(
      withRawDatabase(path, (db) => ({ version: schemaVersion(db), mode: db.prepare("PRAGMA journal_mode").get() })),
    ).toEqual({ version: 1, mode: { journal_mode: "wal" } });
    store.close();
  });
});
