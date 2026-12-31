import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrate, schemaVersion } from "../../src/store/migrate.js";
import { migrations } from "../../src/store/migrations.js";
import { tableNames } from "../helpers/store.js";
import { useTempDir } from "../helpers/temp.js";

describe("migrate", () => {
  let dir: string;
  let db: DatabaseSync;

  beforeEach(() => {
    dir = useTempDir("tasker-data-");
    db = new DatabaseSync(join(dir, "t.db"));
  });

  afterEach(() => {
    db.close();
  });

  it("has a migration for the card mark column", () => {
    expect(migrations).toHaveLength(29);
    migrate(db, migrations);
    const columns = db.prepare("PRAGMA table_info(tasks)").all() as { name: string; dflt_value: string | null }[];
    expect(columns.find((column) => column.name === "card_marked")?.dflt_value).toBe("0");
  });

  it("backfills failed reviews from eligible rowless review sessions", () => {
    migrate(db, migrations.slice(0, 26));
    const insertTask = db.prepare(
      "INSERT INTO tasks (issue_key, repo_key, state, created_at, updated_at) VALUES (?, 'tasker', ?, 't', 't')",
    );
    const insertEvent = db.prepare("INSERT INTO events (task_id, at, type, data) VALUES (?, 't', 'transition', ?)");
    const insertSession = db.prepare(
      "INSERT INTO sessions (task_id, role, session_id, provider, model, effort, created_at, review_number) VALUES (?, 'review', ?, 'codex', 'm', 'low', ?, ?)",
    );
    const failed = Number(insertTask.run("a/b#1", "failed").lastInsertRowid);
    const awaiting = Number(insertTask.run("a/b#2", "awaiting_work_review").lastInsertRowid);
    const executed = Number(insertTask.run("a/b#3", "executed").lastInsertRowid);
    const reviewing = Number(insertTask.run("a/b#4", "reviewing").lastInsertRowid);
    const quotaFromReview = Number(insertTask.run("a/b#5", "quota_blocked").lastInsertRowid);
    const approvalFromReview = Number(insertTask.run("a/b#6", "awaiting_quota_approval").lastInsertRowid);
    const interruptedFromReview = Number(insertTask.run("a/b#7", "interrupted").lastInsertRowid);
    const unrelatedPause = Number(insertTask.run("a/b#8", "quota_blocked").lastInsertRowid);
    const existing = Number(insertTask.run("a/b#9", "awaiting_work_review").lastInsertRowid);
    const interruptedWithoutHistory = Number(insertTask.run("a/b#10", "interrupted").lastInsertRowid);

    // A stale review pause must not override the later transition into an unrelated pause.
    insertEvent.run(unrelatedPause, JSON.stringify({ from: "reviewing", to: "quota_blocked" }));
    insertEvent.run(unrelatedPause, JSON.stringify({ from: "planning", to: "quota_blocked" }));
    insertEvent.run(quotaFromReview, JSON.stringify({ from: "reviewing", to: "quota_blocked" }));
    insertEvent.run(approvalFromReview, JSON.stringify({ from: "reviewing", to: "awaiting_quota_approval" }));
    insertEvent.run(interruptedFromReview, JSON.stringify({ from: "reviewing", to: "interrupted" }));

    insertSession.run(failed, "s1", "2026-02-01T00:00:00.000Z", 1);
    insertSession.run(awaiting, "s2", "2026-02-02T00:00:00.000Z", 2);
    insertSession.run(executed, "s3", "2026-02-03T00:00:00.000Z", 3);
    insertSession.run(reviewing, "s4", "2026-02-04T00:00:00.000Z", 4);
    insertSession.run(quotaFromReview, "s5", "2026-02-05T00:00:00.000Z", 5);
    insertSession.run(approvalFromReview, "s6", "2026-02-06T00:00:00.000Z", 6);
    insertSession.run(interruptedFromReview, "s7", "2026-02-07T00:00:00.000Z", 7);
    insertSession.run(unrelatedPause, "s8", "2026-02-08T00:00:00.000Z", 8);
    insertSession.run(existing, "s9", "2026-02-09T00:00:00.000Z", 9);
    insertSession.run(interruptedWithoutHistory, "s10", "2026-02-10T00:00:00.000Z", 10);
    db.prepare("INSERT INTO reviews VALUES (?, 9, 'rev', 'prompt', 'start', 'end')").run(existing);
    db.prepare(
      "INSERT INTO review_findings (task_id, number, position, file, summary, failure_scenario) VALUES (?, 9, 1, 'f', 's', 'why')",
    ).run(existing);

    migrate(db, migrations);
    expect(schemaVersion(db)).toBe(29);
    const rows = db
      .prepare(
        "SELECT task_id, number, revision, prompt, started_at, ended_at, outcome, error FROM reviews ORDER BY task_id",
      )
      .all() as Record<string, unknown>[];
    expect(rows).toEqual([
      {
        task_id: failed,
        number: 1,
        revision: "",
        prompt: "",
        started_at: "2026-02-01T00:00:00.000Z",
        ended_at: "2026-02-01T00:00:00.000Z",
        outcome: "failed",
        error: "the migration recorded a failed review for a session with no review row",
      },
      {
        task_id: awaiting,
        number: 2,
        revision: "",
        prompt: "",
        started_at: "2026-02-02T00:00:00.000Z",
        ended_at: "2026-02-02T00:00:00.000Z",
        outcome: "failed",
        error: "the migration recorded a failed review for a session with no review row",
      },
      {
        task_id: executed,
        number: 3,
        revision: "",
        prompt: "",
        started_at: "2026-02-03T00:00:00.000Z",
        ended_at: "2026-02-03T00:00:00.000Z",
        outcome: "failed",
        error: "the migration recorded a failed review for a session with no review row",
      },
      {
        task_id: unrelatedPause,
        number: 8,
        revision: "",
        prompt: "",
        started_at: "2026-02-08T00:00:00.000Z",
        ended_at: "2026-02-08T00:00:00.000Z",
        outcome: "failed",
        error: "the migration recorded a failed review for a session with no review row",
      },
      {
        task_id: existing,
        number: 9,
        revision: "rev",
        prompt: "prompt",
        started_at: "start",
        ended_at: "end",
        outcome: "completed",
        error: null,
      },
      {
        task_id: interruptedWithoutHistory,
        number: 10,
        revision: "",
        prompt: "",
        started_at: "2026-02-10T00:00:00.000Z",
        ended_at: "2026-02-10T00:00:00.000Z",
        outcome: "failed",
        error: "the migration recorded a failed review for a session with no review row",
      },
    ]);
    expect(tableNames(db)).toContain("review_findings");
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM review_findings WHERE task_id = ?").get(existing) as { n: number }).n,
    ).toBe(1);
  });

  it("rolls back the review migration when a backfill insert is rejected", () => {
    migrate(db, migrations.slice(0, 26));
    db.exec(
      "INSERT INTO tasks (issue_key, repo_key, state, created_at, updated_at) VALUES ('a/b#1', 'tasker', 'failed', 't', 't')",
    );
    db.exec(
      "INSERT INTO sessions (task_id, role, session_id, provider, model, effort, created_at, review_number) VALUES (1, 'review', 's', 'codex', 'm', 'low', 't', 1)",
    );
    db.exec(
      "CREATE TRIGGER reject_review_backfill BEFORE INSERT ON reviews BEGIN SELECT RAISE(ABORT, 'backfill rejected'); END",
    );
    expect(() => migrate(db, migrations)).toThrow(/backfill rejected/);
    expect(schemaVersion(db)).toBe(26);
    expect((db.prepare("PRAGMA table_info(reviews)").all() as { name: string }[]).map((row) => row.name)).not.toContain(
      "outcome",
    );
    expect((db.prepare("SELECT COUNT(*) AS n FROM reviews").get() as { n: number }).n).toBe(0);
  });

  it("rolls back the review migration when its source read fails", () => {
    migrate(db, migrations.slice(0, 26));
    db.exec("DROP TABLE sessions");
    expect(() => migrate(db, migrations)).toThrow(/sessions/);
    expect(schemaVersion(db)).toBe(26);
    expect((db.prepare("PRAGMA table_info(reviews)").all() as { name: string }[]).map((row) => row.name)).not.toContain(
      "outcome",
    );
    expect((db.prepare("SELECT COUNT(*) AS n FROM reviews").get() as { n: number }).n).toBe(0);
  });

  describe("the provider value of claude", () => {
    // Fills a version 28 database with rows of each provider, and with an error text that names the old value.
    const fillVersion28 = () => {
      migrate(db, migrations.slice(0, 28));
      const oldError = "the claude-code sandbox needs bwrap, and bwrap is not on PATH";
      db.exec(
        "INSERT INTO tasks (id, issue_key, repo_key, state, created_at, updated_at) VALUES (1, 'a/b#1', 'a/b', 'failed', 't1', 't2')",
      );
      const insertSession = db.prepare(
        `INSERT INTO sessions (task_id, role, session_id, provider, model, effort, created_at, plan_version,
           review_number, provider_session_id, usage_total_input_tokens, usage_total_output_tokens,
           usage_total_cache_creation_input_tokens, usage_total_cache_read_input_tokens, trusted_extensions, reported_model)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      insertSession.run(
        "plan",
        "s1",
        "claude-code",
        "m1",
        "low",
        "c1",
        null,
        null,
        "p1",
        11,
        12,
        13,
        14,
        '["e1"]',
        "r1",
      );
      insertSession.run("execute", "s2", "pi", "m2", "medium", "c2", 1, null, "p2", 21, 22, 23, 24, '["e2"]', "r2");
      insertSession.run(
        "execute",
        "s3",
        "claude-code",
        "m3",
        "high",
        "c3",
        2,
        null,
        "p3",
        31,
        32,
        33,
        34,
        '["e3"]',
        "r3",
      );
      insertSession.run("review", "s4", "codex", "m4", "max", "c4", null, 1, "p4", 41, 42, 43, 44, '["e4"]', "r4");
      const insertQuota = db.prepare("INSERT INTO quota_events VALUES (?, ?, ?, ?)");
      insertQuota.run("a/b", "claude-code", '{"type":"one"}', "q1");
      insertQuota.run("a/c", "pi", '{"type":"two"}', "q2");
      db.prepare("INSERT INTO events (task_id, at, type, data) VALUES (1, 'e1', 'transition', ?)").run(
        JSON.stringify({ from: "reviewing", to: "failed", error: oldError }),
      );
      db.prepare(
        `INSERT INTO reviews (task_id, number, revision, prompt, started_at, ended_at, outcome, error)
         VALUES (1, 1, 'rev', 'prompt', 'start', 'end', 'failed', ?)`,
      ).run(oldError);
    };
    const rowsOf = (table: string) =>
      db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as Record<string, unknown>[];
    const withNewProvider = (rows: Record<string, unknown>[]) =>
      rows.map((row) => (row.provider === "claude-code" ? { ...row, provider: "claude" } : { ...row }));

    it("changes claude-code to claude in the sessions and the quota events, and changes nothing else", () => {
      fillVersion28();
      const before = {
        sessions: rowsOf("sessions"),
        quotaEvents: rowsOf("quota_events"),
        events: rowsOf("events"),
        reviews: rowsOf("reviews"),
      };

      migrate(db, migrations);

      expect(rowsOf("sessions").map((row) => row.provider)).toEqual(["claude", "pi", "claude", "codex"]);
      expect(rowsOf("quota_events").map((row) => row.provider)).toEqual(["claude", "pi"]);
      expect(rowsOf("sessions")).toEqual(withNewProvider(before.sessions));
      expect(rowsOf("quota_events")).toEqual(withNewProvider(before.quotaEvents));
      expect(rowsOf("events")).toEqual(before.events);
      expect(rowsOf("reviews")).toEqual(before.reviews);
    });

    it("keeps the version and the rows when an update is rejected", () => {
      fillVersion28();
      db.exec(
        "CREATE TRIGGER reject_provider_update BEFORE UPDATE ON quota_events BEGIN SELECT RAISE(ABORT, 'update rejected'); END",
      );
      const sessions = rowsOf("sessions");
      const quotaEvents = rowsOf("quota_events");

      expect(() => migrate(db, migrations)).toThrow(/update rejected/);

      expect(schemaVersion(db)).toBe(28);
      expect(rowsOf("sessions")).toEqual(sessions);
      expect(rowsOf("quota_events")).toEqual(quotaEvents);
    });
  });

  it("refuses version 27 when the version 26 migration list is used", () => {
    db.exec("PRAGMA user_version = 27");
    expect(() => migrate(db, migrations.slice(0, 26))).toThrow(
      "database schema version 27 is newer than this tasker supports (26)",
    );
  });

  it("takes a new database to the last version", () => {
    migrate(db, ["CREATE TABLE a (x)", "CREATE TABLE b (x)"]);
    expect(schemaVersion(db)).toBe(2);
    expect(tableNames(db)).toEqual(["a", "b"]);
  });

  it("does nothing on a second run with the same list", () => {
    const list = ["CREATE TABLE a (x)", "CREATE TABLE b (x)"];
    migrate(db, list);
    expect(() => migrate(db, list)).not.toThrow();
    expect(schemaVersion(db)).toBe(2);
  });

  it("runs only the pending versions", () => {
    migrate(db, ["CREATE TABLE a (x)"]);
    migrate(db, ["CREATE TABLE a (x)", "CREATE TABLE b (x)"]);
    expect(schemaVersion(db)).toBe(2);
    expect(tableNames(db)).toEqual(["a", "b"]);
  });

  it("throws on a file version that is newer than the list", () => {
    db.exec("PRAGMA user_version = 5");
    expect(() => migrate(db, ["CREATE TABLE a (x)", "CREATE TABLE b (x)"])).toThrow(
      "database schema version 5 is newer than this tasker supports (2)",
    );
    expect(schemaVersion(db)).toBe(5);
    expect(tableNames(db)).toEqual([]);
  });

  it("rolls back to the old version when a migration fails", () => {
    expect(() => migrate(db, ["CREATE TABLE a (x)", "NOT SQL"])).toThrow();
    expect(schemaVersion(db)).toBe(0);
    expect(tableNames(db)).toEqual([]);
  });

  it("throws the first error when the transaction is already gone", () => {
    // The second string ends the transaction itself, then fails.
    expect(() => migrate(db, ["CREATE TABLE a (x)", "COMMIT; NOT SQL"])).toThrow(/syntax error/);
  });
});
