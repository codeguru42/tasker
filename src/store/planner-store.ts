import { DatabaseSync } from "node:sqlite";
import { makeParentFolders } from "../parent-folders.js";
import { plannerDatabasePath } from "./layout.js";
import { migrate } from "./migrate.js";
import { plannerMigrations } from "./planner-migrations.js";
import { configureSqlite } from "./sqlite.js";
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
  insertSpecPlanner(record: NewSpecPlannerRecord): SpecPlannerRecord;
  newestSpecPlanner(repoKey: string, slug: string): SpecPlannerRecord | undefined;
  approveSpec(repoKey: string, slug: string): void;
  endSpecPlanner(repoKey: string, slug: string): void;
  close(): void;
}

interface PlannerRow {
  id: number;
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

function toRecord(rows: PlannerRow[]): SpecPlannerRecord | undefined {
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

function setUp(db: DatabaseSync) {
  configureSqlite(db);
  migrate(db, plannerMigrations);
  const joinedColumns = `r.id, r.repo_key, r.slug, r.initial_name, r.number,
    r.tab_id, r.pane_id, r.parent_pane_id, r.ended, a.approved_at`;
  return {
    insert: db.prepare(`INSERT INTO spec_planner_records
      (repo_key, slug, initial_name, number, tab_id, pane_id, parent_pane_id)
      VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`),
    find: db.prepare(`SELECT ${joinedColumns}
      FROM (SELECT * FROM spec_planner_records WHERE repo_key = ? AND initial_name = ? ORDER BY id DESC LIMIT 1) r
      LEFT JOIN spec_planner_approvals a ON a.record_id = r.id
      ORDER BY a.approved_at, a.id`),
    newest: db.prepare(`SELECT ${joinedColumns}
      FROM (SELECT * FROM spec_planner_records WHERE repo_key = ? AND slug = ? ORDER BY id DESC LIMIT 1) r
      LEFT JOIN spec_planner_approvals a ON a.record_id = r.id
      ORDER BY a.approved_at, a.id`),
    approve: db.prepare("INSERT INTO spec_planner_approvals (record_id, approved_at) VALUES (?, ?)"),
    end: db.prepare("UPDATE spec_planner_records SET ended = 1 WHERE id = ?"),
  };
}

export function openPlannerStore(dataRoot: string): PlannerStore {
  const path = plannerDatabasePath(dataRoot);
  makeParentFolders(path);
  const db = new DatabaseSync(path);
  let statements: ReturnType<typeof setUp>;
  try {
    statements = setUp(db);
  } catch (error) {
    db.close();
    throw error;
  }

  return {
    findSpecPlanner(repoKey, initialName) {
      return toRecord(statements.find.all(repoKey, initialName) as unknown as PlannerRow[]);
    },
    insertSpecPlanner(record) {
      const row = statements.insert.get(
        record.repoKey,
        record.slug,
        record.initialName,
        record.number,
        record.tabId,
        record.paneId,
        record.parentPaneId,
      ) as Omit<PlannerRow, "approved_at">;
      return {
        repoKey: row.repo_key,
        slug: row.slug,
        initialName: row.initial_name,
        number: row.number,
        tabId: row.tab_id,
        paneId: row.pane_id,
        parentPaneId: row.parent_pane_id,
        approvals: [],
        ended: row.ended !== 0,
      };
    },
    newestSpecPlanner(repoKey, slug) {
      return toRecord(statements.newest.all(repoKey, slug) as unknown as PlannerRow[]);
    },
    approveSpec(repoKey, slug) {
      immediateTransaction(db, () => {
        const row = db
          .prepare(
            "SELECT id, ended FROM spec_planner_records WHERE repo_key = ? AND slug = ? ORDER BY id DESC LIMIT 1",
          )
          .get(repoKey, slug) as { id: number; ended: number } | undefined;
        if (row === undefined) throw new Error(`Repo ${repoKey} slug ${slug} has no start record`);
        if (row.ended !== 0) throw new Error(`Repo ${repoKey} slug ${slug} work ended`);
        const approvedAt = new Date().toISOString();
        statements.approve.run(row.id, approvedAt);
      });
    },
    endSpecPlanner(repoKey, slug) {
      immediateTransaction(db, () => {
        const row = db
          .prepare(
            "SELECT id, ended FROM spec_planner_records WHERE repo_key = ? AND slug = ? ORDER BY id DESC LIMIT 1",
          )
          .get(repoKey, slug) as { id: number; ended: number } | undefined;
        if (row === undefined) throw new Error(`Repo ${repoKey} slug ${slug} has no start record`);
        if (row.ended !== 0) throw new Error(`Repo ${repoKey} slug ${slug} work ended`);
        statements.end.run(row.id);
      });
    },
    close() {
      db.close();
    },
  };
}
