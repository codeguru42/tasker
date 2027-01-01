import { join } from "node:path";
import { mkdirSync, rmSync } from "node:fs";
import {
  DatabaseSync,
  type PrepareOptions,
  type SQLOutputValue,
  type SQLInputValue,
  type StatementSync,
} from "node:sqlite";
import type { AssistantEvent } from "../../src/assistant/provider.js";
import { bootstrapLogPath } from "../../src/phases/bootstrap.js";
import {
  failTask,
  isSpawningState,
  isTaskState,
  lastTransitionError,
  transitionTask,
  transitionWithMergeStart,
  transitionWithVerifyRun,
} from "../../src/state/machine.js";
import type { TaskState, TransitionDetail } from "../../src/state/machine.js";
import { createDataRoot, taskLogsDir, verifyCommandLogPath } from "../../src/store/layout.js";
import {
  type NewReview,
  type NewVerifyRun,
  openStore,
  type QuotaEventRecord,
  type Review,
  type StoreOptions,
  type Task,
  type TaskEvent,
  type TaskStore,
  type VerifyRun,
} from "../../src/store/store.js";
import { claudeRateLimitEvent } from "./fake-claude.js";
import { deadPid } from "./processes.js";
import { reviewFinding } from "./review.js";
import { useTempDir, writeFileWithParents } from "./temp.js";
import { migrations } from "../../src/store/migrations.js";
import { migrate } from "../../src/store/migrate.js";
import { plannerMigrations } from "../../src/store/planner-migrations.js";
import type { NewSpecPlannerRecord } from "../../src/store/planner-store.js";

// Runs fn with resource, then closes resource. When fn gives a promise, resource closes after the
// promise settles. When fn throws, resource closes and the error goes on.
export function closeAfter<R extends { close(): void }, T>(resource: R, fn: (resource: R) => T): T {
  let result: T;
  try {
    result = fn(resource);
  } catch (error) {
    resource.close();
    throw error;
  }
  if (result instanceof Promise) return result.finally(() => resource.close()) as T;
  resource.close();
  return result;
}

// Runs fn with the open store of the database file at path, then closes the store, as closeAfter does.
export function withStoreFile<T>(path: string, fn: (store: TaskStore) => T, options?: StoreOptions): T {
  return closeAfter(openStore(path, options), fn);
}

type OnPrepare = (sql: string, statement: StatementSync) => void;

// Makes each prepared statement pass through onPrepare. It gives the function that restores prepare.
function replacePrepare(onPrepare: OnPrepare): () => void {
  const originalPrepare = Object.getOwnPropertyDescriptor(DatabaseSync.prototype, "prepare")?.value as (
    this: DatabaseSync,
    sql: string,
    options?: PrepareOptions,
  ) => StatementSync;
  DatabaseSync.prototype.prepare = function (this: DatabaseSync, sql: string, options?: PrepareOptions) {
    const statement = originalPrepare.call(this, sql, options);
    onPrepare(sql, statement);
    return statement;
  };
  return () => {
    DatabaseSync.prototype.prepare = originalPrepare;
  };
}

// Runs fn while each prepared statement passes through onPrepare, then restores prepare.
export function withSqlitePrepare<T>(fn: () => T, onPrepare: OnPrepare): T {
  const restore = replacePrepare(onPrepare);
  try {
    return fn();
  } finally {
    restore();
  }
}

// Like withSqlitePrepare, for an async fn: it restores prepare after the promise settles.
export async function withSqlitePrepareAsync<T>(fn: () => Promise<T>, onPrepare: OnPrepare): Promise<T> {
  const restore = replacePrepare(onPrepare);
  try {
    return await fn();
  } finally {
    restore();
  }
}

// Runs fn with the count of full review-finding reads made by this store connection.
export function withReviewFindingReadCount(
  path: string,
  run: (store: TaskStore, readCount: () => number) => void,
  options?: StoreOptions,
): void {
  let count = 0;
  withSqlitePrepare(
    () => withStoreFile(path, (store) => run(store, () => count), options),
    (sql, statement) => {
      if (
        sql.replace(/\s+/g, " ").trim() ===
        "SELECT * FROM review_findings WHERE task_id = ? AND number = ? ORDER BY position"
      ) {
        const originalAll = statement.all.bind(statement);
        Object.defineProperty(statement, "all", {
          value: function (
            this: StatementSync,
            taskId: number,
            reviewNumber: number,
          ): Record<string, SQLOutputValue>[] {
            count += 1;
            return originalAll(taskId, reviewNumber);
          },
        });
      }
    },
  );
}

// Runs fn with a raw connection to the SQLite file at path, then closes it, as withStoreFile does.
export function withRawDatabase<T>(path: string, fn: (db: DatabaseSync) => T): T {
  return closeAfter(new DatabaseSync(path), fn);
}

export type OldPlannerRecord = Pick<NewSpecPlannerRecord, "repoKey" | "slug" | "initialName"> &
  Partial<NewSpecPlannerRecord> & { ended?: boolean };

// Makes the planner database of dataRoot as a tasker of the schema version made it, with the records in their order.
// It gives the path of the database.
export function makeOldPlannerDatabase(
  dataRoot: string,
  version: number,
  records: readonly OldPlannerRecord[] = [],
): string {
  const path = join(dataRoot, "planner.db");
  mkdirSync(dataRoot, { recursive: true });
  withRawDatabase(path, (db) => {
    migrate(db, plannerMigrations.slice(0, version));
    const insert = db.prepare(`INSERT INTO spec_planner_records
      (repo_key, slug, initial_name, number, tab_id, pane_id, parent_pane_id, ended) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const record of records) {
      insert.run(
        record.repoKey,
        record.slug,
        record.initialName,
        record.number ?? 1,
        record.tabId ?? null,
        record.paneId ?? null,
        record.parentPaneId ?? null,
        record.ended ? 1 : 0,
      );
    }
  });
  return path;
}

// All rows of the tables spec_planner_records and spec_planner_approvals, each in the order of their id. It does not open
// the planner store, so it runs no migration.
export function oldPlannerTables(dbPath: string) {
  return withRawDatabase(dbPath, (db) => ({
    starts: db.prepare("SELECT * FROM spec_planner_records ORDER BY id").all(),
    approvals: db.prepare("SELECT * FROM spec_planner_approvals ORDER BY id").all(),
  }));
}

// All rows of the tables roles, role_sessions and spec_planner_approvals, each in the order of their id. It does not open
// the planner store, so it runs no migration.
export function roleDatabaseTables(dbPath: string) {
  return withRawDatabase(dbPath, (db) => ({
    roles: db.prepare("SELECT * FROM roles ORDER BY id").all(),
    roleSessions: db.prepare("SELECT * FROM role_sessions ORDER BY id").all(),
    approvals: db.prepare("SELECT * FROM spec_planner_approvals ORDER BY id").all(),
  }));
}

// The start value columns of a row in role_sessions that holds no start values.
export const NO_START_VALUES = {
  session_id: null,
  provider_session_id: null,
  provider: null,
  model: null,
  effort: null,
  subagents: null,
  config: null,
};

// The own name column of a row in role_sessions that holds no own name of an orchestrator. An own name is no start
// value, so it has its own constant.
export const NO_ORCHESTRATOR_OWN_NAME = { orchestrator_own_name: null };

// The start value columns of a row in role_sessions. subagents and config hold the parsed JSON.
export function startValueColumns(row: Record<string, unknown>): Record<string, unknown> {
  const columns = Object.fromEntries(Object.keys(NO_START_VALUES).map((column) => [column, row[column]]));
  const parsed = (column: string): unknown => {
    const text = columns[column];
    return typeof text === "string" ? JSON.parse(text) : text;
  };
  return { ...columns, subagents: parsed("subagents"), config: parsed("config") };
}

// The start value columns that a start with the raw session entry stores, as startValueColumns() gives them.
export function storedStartValues(entry: Record<string, unknown>, sessionId: string): Record<string, unknown> {
  const { provider, model, effort, subagents, config = {} } = entry;
  return { session_id: sessionId, provider_session_id: null, provider, model, effort, subagents, config };
}

// The rows of the layout steps that ran, in the order of their number. It does not open the planner store, so it runs
// no migration.
export function layoutStepRows(dbPath: string): { number: number; ran_at: string }[] {
  return withRawDatabase(
    dbPath,
    (db) =>
      db.prepare("SELECT number, ran_at FROM layout_steps ORDER BY number").all() as {
        number: number;
        ran_at: string;
      }[],
  );
}

// Replaces the current database with a version 26 copy of its task data. It can add one old review session so that
// the next store open exercises the real migration backfill.
export function replaceWithVersion26Database(
  dataRoot: string,
  reviewSession?: { taskId: number; createdAt: string; sessionId?: string },
): void {
  const path = databasePathOf(dataRoot);
  const tables = [
    "tasks",
    "events",
    "plan_revisions",
    "verify_runs",
    "reviews",
    "review_findings",
    "sessions",
    "execute_todos",
    "execute_fix_turns",
    "quota_events",
  ] as const;
  const rows = withRawDatabase(path, (source) =>
    Object.fromEntries(
      tables.map((table) => [table, source.prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[]]),
    ),
  );
  rmSync(path);
  withRawDatabase(path, (db) => {
    migrate(db, migrations.slice(0, 26));
    const columns = Object.fromEntries(
      tables.map((table) => [
        table,
        (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(({ name }) => name),
      ]),
    ) as Record<(typeof tables)[number], string[]>;
    const insert = (table: (typeof tables)[number], row: Record<string, unknown>) => {
      const values = Object.entries(row).filter(([name]) => columns[table].includes(name));
      const names = values.map(([name]) => name);
      db.prepare(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`).run(
        ...(values.map(([, value]) => value) as SQLInputValue[]),
      );
    };
    db.exec("PRAGMA foreign_keys = OFF");
    for (const table of tables) for (const row of rows[table]) insert(table, row);
    if (reviewSession !== undefined) {
      insert("sessions", {
        task_id: reviewSession.taskId,
        role: "review",
        session_id: reviewSession.sessionId ?? "legacy-review-session",
        provider: "claude-code",
        model: "opus",
        effort: "high",
        created_at: reviewSession.createdAt,
        plan_version: null,
        review_number: 1,
        trusted_extensions: "[]",
        reported_model: null,
        provider_session_id: null,
        usage_total_input_tokens: null,
        usage_total_output_tokens: null,
        usage_total_cache_creation_input_tokens: null,
        usage_total_cache_read_input_tokens: null,
      });
    }
  });
}

// The path of the database file of dataRoot.
export function databasePathOf(dataRoot: string): string {
  return createDataRoot(dataRoot).database;
}

// Makes each later write of a branch_updated event with no error fail with the message "refused by the test".
// A write with an error still succeeds, so a test can reach the failure path.
export function refuseBranchUpdated(dataRoot: string): void {
  withRawDatabase(databasePathOf(dataRoot), (db) =>
    db.exec(
      "CREATE TRIGGER refuse_branch_updated BEFORE INSERT ON events WHEN NEW.type = 'branch_updated' AND json_extract(NEW.data, '$.error') IS NULL BEGIN SELECT RAISE(ABORT, 'refused by the test'); END",
    ),
  );
}

export function rejectEvent(
  dbPath: string,
  type: "published" | "finished" | "marked_landed" | "retry" | "pr_opened" | "merged" | "tracker_update",
): () => void {
  const trigger = `reject_${type}_event`;
  withRawDatabase(dbPath, (db) =>
    db.exec(
      `CREATE TRIGGER ${trigger} BEFORE INSERT ON events WHEN NEW.type = '${type}' BEGIN SELECT RAISE(ABORT, 'event rejected'); END`,
    ),
  );
  return () => withRawDatabase(dbPath, (db) => db.exec(`DROP TRIGGER ${trigger}`));
}

// Rejects published events until the returned function removes the trigger.
export function rejectPublishedEvent(dbPath: string): () => void {
  return rejectEvent(dbPath, "published");
}

// Rejects finished events until the returned function removes the trigger.
export function rejectFinishedEvent(dbPath: string): () => void {
  return rejectEvent(dbPath, "finished");
}

// Rejects marked_landed events until the returned function removes the trigger.
export function rejectMarkedLandedEvent(dbPath: string): () => void {
  return rejectEvent(dbPath, "marked_landed");
}

// Rejects retry events until the returned function removes the trigger.
export function rejectRetryEvent(dbPath: string): () => void {
  return rejectEvent(dbPath, "retry");
}

// Rejects pr_opened events until the returned function removes the trigger.
export function rejectPrOpenedEvent(dbPath: string): () => void {
  return rejectEvent(dbPath, "pr_opened");
}

// A TaskStore that fails when it records publication, as a full disk would.
export function failPublicationRecord(store: TaskStore): TaskStore {
  return {
    ...store,
    recordPublication() {
      throw new Error("disk full");
    },
  };
}

// Runs fn with the open store of dataRoot. It keeps each promise of withStoreFile.
export function withDataRootStore<T>(dataRoot: string, fn: (store: TaskStore) => T, options?: StoreOptions): T {
  return withStoreFile(databasePathOf(dataRoot), fn, options);
}

// The names of the tables in db, in alphabetical order.
export function tableNames(db: DatabaseSync): string[] {
  const rows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as {
    name: string;
  }[];
  return rows.map((row) => row.name);
}

// The number of all rows of table in db.
export function tableRowCount(db: DatabaseSync, table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
}

// The names in the locks table of a data root, sorted.
export function lockNames(dataRoot: string): string[] {
  return withRawDatabase(databasePathOf(dataRoot), (db) =>
    db
      .prepare("SELECT name FROM locks ORDER BY name")
      .all()
      .map((row) => String(row.name)),
  );
}

// A raw row of the sessions table for a review session.
export interface ReviewSessionRow {
  task_id: number;
  role: string;
  session_id: string;
  provider: string;
  model: string;
  effort: string;
  created_at: string;
  plan_version: number | null;
  review_number: number;
}

// The raw rows of the review sessions of a task in the database of dataRoot, in the order of review_number.
export function reviewSessionRows(dataRoot: string, taskId: number): ReviewSessionRow[] {
  return withRawDatabase(
    databasePathOf(dataRoot),
    (db) =>
      db
        .prepare("SELECT * FROM sessions WHERE task_id = ? AND role = 'review' ORDER BY review_number")
        .all(taskId) as unknown as ReviewSessionRow[],
  );
}

// The raw run marker row of a task in the database file at path, or undefined.
export function readRunMarker(dbPath: string, taskId: number) {
  return withRawDatabase(
    dbPath,
    (db) =>
      db.prepare("SELECT * FROM run_markers WHERE task_id = ?").get(taskId) as
        { task_id: number; state: string; pid: number; child_pid: number | null; started_at: string } | undefined,
  );
}

// The five columns of a session row that hold the values of a provider.
export interface SessionValues {
  provider_session_id: string | null;
  usage_total_input_tokens: number | null;
  usage_total_output_tokens: number | null;
  usage_total_cache_creation_input_tokens: number | null;
  usage_total_cache_read_input_tokens: number | null;
}

// The five columns of a session row that no provider has written.
export const NO_SESSION_VALUES: SessionValues = {
  provider_session_id: null,
  usage_total_input_tokens: null,
  usage_total_output_tokens: null,
  usage_total_cache_creation_input_tokens: null,
  usage_total_cache_read_input_tokens: null,
};

// The raw values of a session in the database file at path, or undefined when the session has no row.
export function sessionValuesOf(dbPath: string, sessionId: string): SessionValues | undefined {
  return withRawDatabase(dbPath, (db) => {
    const row = db
      .prepare(
        "SELECT provider_session_id, usage_total_input_tokens, usage_total_output_tokens, usage_total_cache_creation_input_tokens, usage_total_cache_read_input_tokens FROM sessions WHERE session_id = ?",
      )
      .get(sessionId);
    return row === undefined ? undefined : ({ ...row } as unknown as SessionValues);
  });
}

// The raw trusted extension JSON of a session, or undefined when the session has no row.
export function trustedExtensionsJsonOf(dbPath: string, sessionId: string): string | null | undefined {
  return withRawDatabase(dbPath, (db) => {
    const row = db.prepare("SELECT trusted_extensions FROM sessions WHERE session_id = ?").get(sessionId) as
      { trusted_extensions: string | null } | undefined;
    return row?.trusted_extensions;
  });
}

// The raw reported_model column of a session. It gives undefined when the session has no row.
export function reportedModelOf(dbPath: string, sessionId: string): string | null | undefined {
  return withRawDatabase(dbPath, (db) => {
    const row = db.prepare("SELECT reported_model FROM sessions WHERE session_id = ?").get(sessionId) as
      { reported_model: string | null } | undefined;
    return row?.reported_model;
  });
}

// Writes a raw trusted extension JSON value for a session.
export function writeTrustedExtensionsJson(dbPath: string, sessionId: string, value: string | null): void {
  withRawDatabase(dbPath, (db) => {
    db.prepare("UPDATE sessions SET trusted_extensions = ? WHERE session_id = ?").run(value, sessionId);
  });
}

// Writes a raw run marker row for a task in the database file at path. The marker holds no check of the state.
export function writeRunMarker(
  dbPath: string,
  taskId: number,
  state: string,
  pid: number,
  childPid: number | null = null,
): void {
  withRawDatabase(dbPath, (db) => {
    db.prepare("INSERT INTO run_markers (task_id, state, pid, child_pid, started_at) VALUES (?, ?, ?, ?, 't')").run(
      taskId,
      state,
      pid,
      childPid,
    );
  });
}

// The accepted_revision column of the latest task of issueKey, read with a raw query. It is null for a task with no accept.
export function acceptedRevisionOf(dataRoot: string, issueKey: string): string | null {
  const id = latestTaskOf(dataRoot, issueKey).id;
  return withRawDatabase(databasePathOf(dataRoot), (db) => {
    const row = db.prepare("SELECT accepted_revision FROM tasks WHERE id = ?").get(id) as {
      accepted_revision: string | null;
    };
    return row.accepted_revision;
  });
}

// The latest task of issueKey in the repo codeguru42/tasker. It throws when there is none.
export function latestTaskOf(dataRoot: string, issueKey: string): Task {
  return withDataRootStore(dataRoot, (store) => {
    const task = store.findLatestTask("codeguru42/tasker", issueKey);
    if (task === undefined) throw new Error(`no task of ${issueKey}`);
    return task;
  });
}

// The events of the latest task of issueKey in the repo codeguru42/tasker, as { type, data }.
export function eventsOf(dataRoot: string, issueKey: string): { type: string; data: unknown }[] {
  const task = latestTaskOf(dataRoot, issueKey);
  return withDataRootStore(dataRoot, (store) => store.listEvents(task.id).map(({ type, data }) => ({ type, data })));
}

// The data of each event of the type of the latest task of issueKey in the repo codeguru42/tasker, in order.
export function eventDataOf(dataRoot: string, issueKey: string, type: string): unknown[] {
  return eventsOf(dataRoot, issueKey)
    .filter((event) => event.type === type)
    .map((event) => event.data);
}

// The error of the last transition event into the current state of the task, or undefined when that event has no error.
export function lastErrorOf(dataRoot: string, taskId: number): string | undefined {
  return withDataRootStore(dataRoot, (store) => {
    const state = store.getTask(taskId)?.state;
    return state !== undefined && isTaskState(state) ? lastTransitionError(store.listEvents(taskId), state) : undefined;
  });
}

export interface SeedTask {
  issueKey: string;
  repoKey: string;
  state: string;
  at: string;
  title?: string;
  base?: string;
  branch?: string;
  worktreePath?: string;
  // Fails the task at its at, with this message.
  failWith?: string;
}

// Creates each task in the store of dataRoot, in order. Its created_at and updated_at are its at. A task in a
// spawning state gets a run marker of the test process with no child, so its run status is running.
export function seedTasks(dataRoot: string, tasks: readonly SeedTask[]): Task[] {
  let at = new Date(0);
  return withDataRootStore(
    dataRoot,
    (store) =>
      tasks.map((task) => {
        at = new Date(task.at);
        const created = store.createTask({
          issueKey: task.issueKey,
          repoKey: task.repoKey,
          state: task.state,
          title: task.title,
          base: task.base,
          branch: task.branch,
          worktreePath: task.worktreePath,
        });
        if (isSpawningState(task.state)) writeRunMarker(databasePathOf(dataRoot), created.id, task.state, process.pid);
        return task.failWith === undefined ? created : failTask(store, created.id, task.failWith);
      }),
    { now: () => at },
  );
}

// The time 00:00 UTC of a day in January 2026, for example dayAt(2) is 2026-01-02T00:00:00.000Z.
export function dayAt(day: number): string {
  return `2026-01-${String(day).padStart(2, "0")}T00:00:00.000Z`;
}

// Creates a new data root in a temp folder and one task in it in state, at dayAt(1), with seedTasks. It gives back
// the data root and the task.
export function seedOneTask(state: string, issueKey: string, repoKey: string): { dataRoot: string; task: Task } {
  const dataRoot = join(useTempDir("tasker-seed-one-"), "data");
  const [task] = seedTasks(dataRoot, [{ issueKey, repoKey, state, at: dayAt(1) }]);
  return { dataRoot, task };
}

// Writes text as the bootstrap log of the attempt of task under dataRoot.
export function writeBootstrapLog(dataRoot: string, task: Pick<Task, "issueKey" | "attempt">, text: string): void {
  const path = bootstrapLogPath(taskLogsDir(dataRoot, task));
  writeFileWithParents(path, text);
}

// A new verify run of task with the defaults of a passed run of one command. The number defaults to the next number
// of the store. change replaces the defaults that it names, the number too.
export function newVerifyRun(store: TaskStore, taskId: number, change: Partial<NewVerifyRun> = {}): NewVerifyRun {
  return {
    number: store.nextVerifyRun(taskId),
    result: "passed",
    commands: ["npm run check"],
    failingCommand: null,
    startedAt: dayAt(1),
    endedAt: dayAt(1),
    ...change,
  };
}

// Writes a log for each command of run at its position. The logs default to one passing log for each command.
function writeVerifyLogs(
  dataRoot: string,
  task: Pick<Task, "issueKey" | "attempt">,
  run: NewVerifyRun,
  logs?: readonly string[],
): void {
  const texts = logs ?? run.commands.map((command) => `$ ${command}\n--- exit code 0\n`);
  texts.forEach((text, i) => {
    const path = verifyCommandLogPath(dataRoot, task, run.number, i + 1);
    writeFileWithParents(path, text);
  });
}

// Seeds the next verify run of task: the row, and a log for each command at its position. The task ends in state.
// The logs default to one passing log for each command. It gives back the stored run.
export function seedVerifyRun(
  store: TaskStore,
  dataRoot: string,
  task: Pick<Task, "id" | "issueKey" | "attempt">,
  change: Partial<Omit<NewVerifyRun, "number">> = {},
  logs?: readonly string[],
  state = "awaiting_work_review",
): VerifyRun {
  const run = newVerifyRun(store, task.id, change);
  writeVerifyLogs(dataRoot, task, run, logs);
  store.addVerifyRun(task.id, run, state);
  return store.getVerifyRun(task.id, run.number)!;
}

// A new review with the number and the defaults: a revision, a prompt version, the times dayAt(1) and two open
// findings. change replaces the defaults that it names.
export function newReview(number: number, change: Partial<Omit<NewReview, "number">> = {}): NewReview {
  return {
    number,
    revision: "4b825dc642cb",
    prompt: "review@3f9a1c04b2e7",
    startedAt: dayAt(1),
    endedAt: dayAt(1),
    findings: [
      reviewFinding(),
      reviewFinding({
        file: "src/b.ts",
        line: 9,
        summary: "The count is off by one.",
        failure_scenario: "A list of three items gives the count 2.",
      }),
    ],
    ...change,
  };
}

// Seeds the next review of task: the row and its findings. The task ends in state. The findings default to two
// open findings. It gives back the stored review.
export function seedReview(
  store: TaskStore,
  taskId: number,
  change: Partial<Omit<NewReview, "number">> = {},
  state = "reviewed",
): Review {
  const review = newReview(store.nextReview(taskId), change);
  store.addReview(taskId, review, state);
  return store.getReview(taskId, review.number)!;
}

// Creates task with seedTasks, then seeds one review for each change with seedReview. Each review moves the task to
// state. With no change, the task keeps the state of its seed. It gives back the task as the store holds it at the end.
export function seedTaskWithReviews(
  dataRoot: string,
  task: SeedTask,
  reviews: readonly Partial<Omit<NewReview, "number">>[] = [],
  state = "reviewed",
): Task {
  const [created] = seedTasks(dataRoot, [task]);
  return withDataRootStore(dataRoot, (store) => {
    reviews.forEach((change) => seedReview(store, created.id, change, state));
    return store.getTask(created.id)!;
  });
}

// Does a real recorded verify failure: it writes the logs, moves the task to verifying, then records the run and
// moves the task to failed with error in one transaction. The events end with verify_run, then the transition.
export function failVerifyRun(
  store: TaskStore,
  dataRoot: string,
  task: Pick<Task, "id" | "issueKey" | "attempt">,
  change: Partial<Omit<NewVerifyRun, "number">> = {},
  logs?: readonly string[],
  error = "verify failed: test",
): VerifyRun {
  const run = newVerifyRun(store, task.id, change);
  writeVerifyLogs(dataRoot, task, run, logs);
  store.startRun(task.id, "verifying");
  transitionWithVerifyRun(store, task.id, "failed", run, { error });
  return store.getVerifyRun(task.id, run.number)!;
}

// Moves the task to state with no edge check. A spawning state starts a run, so the run marker exists as in a real run.
export function placeTask(store: TaskStore, taskId: number, state: TaskState): Task {
  if (state === "merging") {
    store.updateTask(taskId, { state: "accepted" });
    return store.startMerge(taskId, "accepted");
  }
  return isSpawningState(state) ? store.startRun(taskId, state) : store.endRun(taskId, state);
}

// Moves the task to origin with no edge check, then fails it with message. A spawning origin starts a run, so the
// run marker exists as in a real failure. failedFrom then gives origin.
export function failTaskFrom(
  store: TaskStore,
  taskId: number,
  origin: TaskState,
  message = `${origin} failed: test`,
): Task {
  placeTask(store, taskId, origin);
  return failTask(store, taskId, message);
}

// Moves the task to before with no edge check, then into origin with a real move. It records the move, so
// transitionFromEvents(events, origin) gives before. detail is the detail of the move.
function enterVia(
  store: TaskStore,
  taskId: number,
  before: TaskState,
  origin: TaskState,
  detail?: TransitionDetail,
): Task {
  placeTask(store, taskId, before);
  if (origin === "merging") {
    if (before !== "accepted" && before !== "in_peer_review") {
      throw new Error(`unsupported merge origin: ${before}`);
    }
    return transitionWithMergeStart(store, taskId, before);
  }
  return transitionTask(store, taskId, origin, detail);
}

// Moves the task to before with no edge check, then into origin with a real move, then fails it with message. After it,
// transitionFromEvents(events, origin) gives before, and failedFrom gives origin.
export function failTaskVia(
  store: TaskStore,
  taskId: number,
  before: TaskState,
  origin: TaskState,
  message = `${origin} failed: test`,
): Task {
  enterVia(store, taskId, before, origin);
  return failTask(store, taskId, message);
}

// Moves the task to refineOrigin with no edge check, then into refining, then fails it with message. It records a real
// move into refining, so transitionFromEvents(events, "refining") gives refineOrigin. failedFrom gives refining.
export function failRefineFrom(
  store: TaskStore,
  taskId: number,
  refineOrigin: TaskState,
  message = "refining failed: test",
): Task {
  return failTaskVia(store, taskId, refineOrigin, "refining", message);
}

// The detail of the move into each pause, as src writes it: run-outcome.ts writes a rate limit stop with no reset time
// known, a quota warning writes the use of the window with no reset time known, and interruptDeadRun writes the dead
// run with no child process.
const PAUSE_DATA: Record<"quota_blocked" | "awaiting_quota_approval" | "interrupted", TransitionDetail> = {
  quota_blocked: { cause: "rate_limit" },
  awaiting_quota_approval: { utilization: 0.95 },
  interrupted: { cause: "dead_run", childPid: null },
};

// Moves the task to origin with no edge check, then pauses it. A spawning origin starts a run, so the run marker exists
// as in a real pause. transitionFromEvents(events, pause) gives origin. data replaces the default detail of the pause,
// for example { cause: "rate_limit", resetsAt } for a quota stop with a known reset time.
export function pauseTaskFrom(
  store: TaskStore,
  taskId: number,
  origin: TaskState,
  pause: "quota_blocked" | "awaiting_quota_approval" | "interrupted",
  data?: TransitionDetail,
): Task {
  placeTask(store, taskId, origin);
  return transitionTask(store, taskId, pause, data ?? PAUSE_DATA[pause]);
}

// Moves the task to before with no edge check, then into origin with a real move, then into interrupted. After it,
// transitionFromEvents(events, origin) gives before, and transitionFromEvents(events, "interrupted") gives origin.
// detail is the detail of the move into origin, for example { head } for the move into updating_branch.
export function pauseTaskVia(
  store: TaskStore,
  taskId: number,
  before: TaskState,
  origin: TaskState,
  detail?: TransitionDetail,
): Task {
  enterVia(store, taskId, before, origin, detail);
  return transitionTask(store, taskId, "interrupted", PAUSE_DATA.interrupted);
}

// Moves the task to refineOrigin with no edge check, then into refining, then pauses it. feedback is the feedback that
// the move into refining records, when one is given. transitionFromEvents(events, "refining") gives refineOrigin. data
// replaces the default detail of the pause, as in pauseTaskFrom.
export function pauseRefineFrom(
  store: TaskStore,
  taskId: number,
  refineOrigin: TaskState,
  pause: "quota_blocked" | "awaiting_quota_approval" | "interrupted",
  feedback?: string,
  data?: TransitionDetail,
): Task {
  enterVia(store, taskId, refineOrigin, "refining", feedback === undefined ? undefined : { feedback });
  return transitionTask(store, taskId, pause, data ?? PAUSE_DATA[pause]);
}

// Creates the task a/b#1 in the planning state, the task that the store tests of the helpers use.
export function seedTask(store: TaskStore): Task {
  return store.createTask({ issueKey: "a/b#1", repoKey: "a/b", state: "planning" });
}

// Records the approval of the quota window that resets at resetsAt, as tasker task approve-credits does. It gives back the
// event as the store holds it.
export function seedCreditsApproval(store: TaskStore, taskId: number, resetsAt: number): TaskEvent {
  return store.appendEvent(taskId, "credits_approved", { resetsAt });
}

// Records the approval of the window that resets at resetsAt for the task, in the store of dataRoot. It gives back the
// event.
export function seedCreditsApprovalIn(dataRoot: string, taskId: number, resetsAt: number): TaskEvent {
  return withDataRootStore(dataRoot, (store) => seedCreditsApproval(store, taskId, resetsAt));
}

// Records event as the last quota event of repoKey, with the provider claude, in the store of dataRoot. It gives
// back the record as the store holds it.
export function seedQuotaEvent(
  dataRoot: string,
  repoKey: string,
  event: AssistantEvent = claudeRateLimitEvent(),
): QuotaEventRecord {
  return withDataRootStore(dataRoot, (store) => {
    store.recordQuotaEvent(repoKey, "claude", event);
    return store.listQuotaEvents(repoKey)[0];
  });
}

// The quota event records of the store of dataRoot, sorted by repo key.
export function quotaEventsOf(dataRoot: string): QuotaEventRecord[] {
  return withDataRootStore(dataRoot, (store) => store.listQuotaEvents());
}

// Moves the task to the spawning state, then writes a run marker of a pid that is gone, so the run status is dead
// with childPid. It gives back the task.
export function seedDeadRun(dataRoot: string, taskId: number, state: string, childPid: number | null = null): Task {
  const task = withDataRootStore(dataRoot, (store) => store.updateTask(taskId, { state }));
  writeRunMarker(databasePathOf(dataRoot), taskId, state, deadPid(), childPid);
  return task;
}
