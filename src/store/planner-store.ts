import { DatabaseSync, type StatementSync } from "node:sqlite";
import { lstatSync } from "node:fs";
import { makeParentFolders } from "../parent-folders.js";
import { roleDatabasePath } from "./layout.js";
import { runLayoutMigration } from "./layout-migration.js";
import { layoutSteps } from "./layout-steps.js";
import { migrate } from "./migrate.js";
import { plannerMigrations } from "./planner-migrations.js";
import { renamePlannerDatabase } from "./role-database-file.js";
import { configureSqlite, explainBusy } from "./sqlite.js";
import { immediateTransaction } from "./transaction.js";

export interface NewSpecPlannerRecord {
  repoKey: string;
  slug: string;
  initialName: string;
  number: number;
  tabId: string | null;
  paneId: string | null;
  parentPaneId: string | null;
}

export interface SpecPlannerRecord extends NewSpecPlannerRecord {
  approvals: string[];
  ended: boolean;
}

export interface PlannerStore {
  findSpecPlanner(repoKey: string, initialName: string): SpecPlannerRecord | undefined;
  insertSpecPlanner(record: NewSpecPlannerRecord): void;
  newestSpecPlanner(repoKey: string, slug: string): SpecPlannerRecord | undefined;
  approveSpec(repoKey: string, slug: string): void;
  endSpecPlanner(repoKey: string, slug: string): void;
  close(): void;
}

interface PlannerRow {
  repo_key: string;
  slug: string;
  initial_name: string;
  number: number;
  tab_id: string | null;
  pane_id: string | null;
  parent_pane_id: string | null;
  ended: number;
  approved_at: string | null;
}

function rowsToRecord(rows: PlannerRow[]): SpecPlannerRecord | undefined {
  const first = rows[0];
  if (first === undefined) return undefined;
  return {
    repoKey: first.repo_key,
    slug: first.slug,
    initialName: first.initial_name,
    number: first.number,
    tabId: first.tab_id,
    paneId: first.pane_id,
    parentPaneId: first.parent_pane_id,
    approvals: rows.flatMap((row) => (row.approved_at === null ? [] : [row.approved_at])),
    ended: first.ended !== 0,
  };
}

function requireRunningSpecPlannerId(guard: StatementSync, repoKey: string, slug: string): number {
  const row = guard.get(repoKey, slug) as { id: number; ended: number } | undefined;
  if (row === undefined) throw new Error(`Repo ${repoKey} slug ${slug} has no start record`);
  if (row.ended !== 0) throw new Error(`Repo ${repoKey} slug ${slug} work ended`);
  return row.id;
}

function setUp(db: DatabaseSync, dataRoot: string) {
  explainBusy(() => {
    configureSqlite(db);
    migrate(db, plannerMigrations);
  });
  runLayoutMigration(db, dataRoot, layoutSteps);
  const joinedColumns = `r.repo_key, r.slug, r.initial_name, r.number,
    r.tab_id, r.pane_id, r.parent_pane_id, r.ended, a.approved_at`;
  return {
    insert: db.prepare(`INSERT INTO spec_planner_records
      (repo_key, slug, initial_name, number, tab_id, pane_id, parent_pane_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)`),
    find: db.prepare(`SELECT ${joinedColumns}
      FROM (SELECT * FROM spec_planner_records WHERE repo_key = ? AND initial_name = ? ORDER BY id DESC LIMIT 1) r
      LEFT JOIN spec_planner_approvals a ON a.record_id = r.id
      ORDER BY a.approved_at, a.id`),
    newest: db.prepare(`SELECT ${joinedColumns}
      FROM (SELECT * FROM spec_planner_records WHERE repo_key = ? AND slug = ? ORDER BY id DESC LIMIT 1) r
      LEFT JOIN spec_planner_approvals a ON a.record_id = r.id
      ORDER BY a.approved_at, a.id`),
    guard: db.prepare(
      "SELECT id, ended FROM spec_planner_records WHERE repo_key = ? AND slug = ? ORDER BY id DESC LIMIT 1",
    ),
    approve: db.prepare("INSERT INTO spec_planner_approvals (record_id, approved_at) VALUES (?, ?)"),
    end: db.prepare("UPDATE spec_planner_records SET ended = 1 WHERE id = ?"),
  };
}

function openPlannerStoreFile(path: string, dataRoot: string): PlannerStore {
  const db = new DatabaseSync(path);
  let statements: ReturnType<typeof setUp>;
  try {
    statements = setUp(db, dataRoot);
  } catch (error) {
    db.close();
    throw error;
  }

  return {
    findSpecPlanner(repoKey, initialName) {
      return rowsToRecord(statements.find.all(repoKey, initialName) as unknown as PlannerRow[]);
    },
    insertSpecPlanner(record) {
      statements.insert.run(
        record.repoKey,
        record.slug,
        record.initialName,
        record.number,
        record.tabId,
        record.paneId,
        record.parentPaneId,
      );
    },
    newestSpecPlanner(repoKey, slug) {
      return rowsToRecord(statements.newest.all(repoKey, slug) as unknown as PlannerRow[]);
    },
    approveSpec(repoKey, slug) {
      immediateTransaction(db, () => {
        const id = requireRunningSpecPlannerId(statements.guard, repoKey, slug);
        const approvedAt = new Date().toISOString();
        statements.approve.run(id, approvedAt);
      });
    },
    endSpecPlanner(repoKey, slug) {
      immediateTransaction(db, () => {
        const id = requireRunningSpecPlannerId(statements.guard, repoKey, slug);
        statements.end.run(id);
      });
    },
    close() {
      db.close();
    },
  };
}

export function openPlannerStore(dataRoot: string): PlannerStore {
  const path = roleDatabasePath(dataRoot);
  makeParentFolders(path);
  renamePlannerDatabase(dataRoot);
  return openPlannerStoreFile(path, dataRoot);
}

export function openExistingPlannerStore(dataRoot: string): PlannerStore | undefined {
  renamePlannerDatabase(dataRoot);
  const path = roleDatabasePath(dataRoot);
  if (lstatSync(path, { throwIfNoEntry: false }) === undefined) return undefined;
  return openPlannerStoreFile(path, dataRoot);
}
