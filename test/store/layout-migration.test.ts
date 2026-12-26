import { mkdirSync, readFileSync, readlinkSync, symlinkSync } from "node:fs";
import type { PathLike } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { runLayoutMigration } from "../../src/store/layout-migration.js";
import type { LayoutMove, LayoutStep } from "../../src/store/layout-steps.js";
import { plannerDatabasePath } from "../../src/store/layout.js";
import { migrate } from "../../src/store/migrate.js";
import { plannerMigrations } from "../../src/store/planner-migrations.js";
import { configureSqlite } from "../../src/store/sqlite.js";
import { errorMessage } from "../../src/error-message.js";
import { thrownBy } from "../helpers/errors.js";
import { layoutStepRows } from "../helpers/store.js";
import { treeSnapshot, useTempDir, writeFileWithParents } from "../helpers/temp.js";

// A hook runs before the real function. It throws to make the call fail.
const hooks = vi.hoisted(() => ({ rename: null as null | ((from: string, to: string) => void) }));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    renameSync(from: PathLike, to: PathLike) {
      hooks.rename?.(String(from), String(to));
      actual.renameSync(from, to);
    },
  };
});

// Sets the rename hook for this test. The returned function removes it earlier.
function useRenameHook(hook: (from: string, to: string) => void): () => void {
  const remove = () => {
    hooks.rename = null;
  };
  hooks.rename = hook;
  onTestFinished(remove);
  return remove;
}

function migrateLayout(db: DatabaseSync, dataRoot: string, steps: readonly LayoutStep[]): void {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call
  runLayoutMigration(db, dataRoot, steps);
}

// A temporary data root <t> with a prepared planner database in it. No layout step has a row.
function useDataRoot() {
  const t = useTempDir("tasker-layout-migration-");
  const dbPath = plannerDatabasePath(t);
  const db = new DatabaseSync(dbPath);
  onTestFinished(() => db.close());
  configureSqlite(db);
  migrate(db, plannerMigrations);
  const at = (path: string) => join(t, path);
  // Each entry below <t> with its time, apart from the database.
  const tree = () => treeSnapshot(t).filter(({ path }) => !path.startsWith("planner.db"));
  return {
    t,
    db,
    at,
    tree,
    write: (path: string, text: string) => writeFileWithParents(at(path), text),
    // The text of each file, the target text of each link and the type of each other entry.
    contents: () =>
      Object.fromEntries(
        tree().map(({ path, type }) => [
          path,
          type === "file" ? readFileSync(at(path), "utf8") : type === "link" ? `-> ${readlinkSync(at(path))}` : type,
        ]),
      ),
    move: (from: string, to: string, linkTarget?: string): LayoutMove => ({
      from: at(from),
      to: at(to),
      ...(linkTarget === undefined ? {} : { linkTarget }),
    }),
    run: (...steps: LayoutStep[]) => migrateLayout(db, t, steps),
    rows: () => layoutStepRows(dbPath),
    rowNumbers: () => layoutStepRows(dbPath).map(({ number }) => number),
  };
}

// A test step that gives the moves. The mock counts its calls.
function stepOf(...moves: LayoutMove[]) {
  return vi.fn<LayoutStep>(() => moves);
}

// The data root and the step of case 19.
function useCase19() {
  const root = useDataRoot();
  root.write("old/q/a.md", "A\n");
  root.write("old/q/sub/b.md", "B\n");
  return { ...root, step: stepOf(root.move("old/q", "new/questions")) };
}

const CASE_19_RESULT = {
  new: "directory",
  "new/questions": "directory",
  "new/questions/a.md": "A\n",
  "new/questions/sub": "directory",
  "new/questions/sub/b.md": "B\n",
  old: "directory",
};

describe("each missing step", () => {
  // Case 19
  it("moves each file and writes the row of the step", () => {
    const { t, step, run, contents, rows } = useCase19();

    run(step);

    expect(step).toHaveBeenCalledTimes(1);
    expect(step).toHaveBeenCalledWith(t);
    expect(contents()).toEqual(CASE_19_RESULT);
    const [row, ...others] = rows();
    expect(others).toEqual([]);
    expect(row.number).toBe(1);
    expect(new Date(row.ran_at).toISOString()).toBe(row.ran_at);
  });

  // Case 20
  it("moves the files into an empty target folder", () => {
    const { at, step, run, contents, rowNumbers } = useCase19();
    mkdirSync(at("new/questions"), { recursive: true });

    run(step);

    expect(contents()).toEqual(CASE_19_RESULT);
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 21
  it("does not call a step that has a row", () => {
    const { step, run, tree, rows } = useCase19();
    run(step);
    const before = { tree: tree(), rows: rows() };

    run(step);

    expect(step).toHaveBeenCalledTimes(1);
    expect({ tree: tree(), rows: rows() }).toEqual(before);
  });

  // Case 28
  it("moves a link with its text and does not touch the file that it names", () => {
    const { at, move, write, run, contents } = useDataRoot();
    write("old/target.md", "T\n");
    mkdirSync(at("old/q"));
    symlinkSync("../target.md", at("old/q/l"));

    run(stepOf(move("old/q", "new/questions")));

    expect(contents()).toEqual({
      new: "directory",
      "new/questions": "directory",
      "new/questions/l": "-> ../target.md",
      old: "directory",
      "old/target.md": "T\n",
    });
  });

  it("moves a broken link", () => {
    const { at, move, run, contents } = useDataRoot();
    mkdirSync(at("old/q"), { recursive: true });
    symlinkSync("nowhere", at("old/q/l"));

    run(stepOf(move("old/q", "new")));

    expect(contents()).toEqual({ new: "directory", "new/l": "-> nowhere", old: "directory" });
  });

  it("gives a moved link the target text of the move", () => {
    const { at, move, run, contents } = useDataRoot();
    mkdirSync(at("old"));
    symlinkSync("/gone/outside-spec", at("old/l"));

    run(stepOf(move("old/l", "new/l", "../other")));

    expect(contents()).toEqual({ new: "directory", "new/l": "-> ../other", old: "directory" });
  });

  // Case 29
  it("passes with a row when the source is missing", () => {
    const { move, run, contents, rowNumbers } = useDataRoot();

    run(stepOf(move("none", "new")));

    expect(contents()).toEqual({});
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 31
  it("stops at a failed move and moves the other files in a second run", () => {
    const { at, move, write, step, run, contents, rowNumbers } = useCase19();
    write("c/2.md", "2\n");
    const step2 = stepOf(move("c/2.md", "d/2.md"));
    const removeHook = useRenameHook((_from, to) => {
      if (to.endsWith("sub/b.md")) throw new Error("rename refused");
    });

    const error = thrownBy(() => run(step, step2));

    expect(errorMessage(error)).toBe(
      `cannot move ${JSON.stringify(at("old/q/sub/b.md"))} to ${JSON.stringify(at("new/questions/sub/b.md"))}: rename refused`,
    );
    const stopped = contents();
    expect([stopped["old/q/a.md"], stopped["new/questions/a.md"]].filter((text) => text !== undefined)).toEqual([
      "A\n",
    ]);
    expect(stopped["old/q/sub/b.md"]).toBe("B\n");
    expect(stopped).not.toHaveProperty(["new/questions/sub/b.md"]);
    expect(stopped["c/2.md"]).toBe("2\n");
    expect(step2).not.toHaveBeenCalled();
    expect(rowNumbers()).toEqual([]);

    removeHook();
    run(step, step2);

    expect(contents()).toEqual({ ...CASE_19_RESULT, c: "directory", d: "directory", "d/2.md": "2\n" });
    expect(rowNumbers()).toEqual([1, 2]);
  });

  // Case 35
  it("runs no later step after the call of a step throws", () => {
    const { move, write, run, contents, rowNumbers } = useDataRoot();
    write("a/1.md", "1\n");
    write("c/3.md", "3\n");
    const step3 = stepOf(move("c/3.md", "d/3.md"));
    const failing = () => {
      throw new Error("cannot list");
    };

    const error = thrownBy(() => run(stepOf(move("a/1.md", "b/1.md")), failing, step3));

    expect(errorMessage(error)).toBe("step 2 failed: cannot list");
    expect(contents()).toEqual({
      a: "directory",
      b: "directory",
      "b/1.md": "1\n",
      c: "directory",
      "c/3.md": "3\n",
    });
    expect(step3).not.toHaveBeenCalled();
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 37, the first test
  it("moves the files that an earlier step moved", () => {
    const { move, write, run, contents, rowNumbers } = useDataRoot();
    write("a/1.md", "1\n");

    run(stepOf(move("a/1.md", "b/1.md")), stepOf(move("b", "c")));

    expect(contents()).toEqual({ a: "directory", c: "directory", "c/1.md": "1\n" });
    expect(rowNumbers()).toEqual([1, 2]);
  });

  // Case 38
  it("leaves a source that holds only an empty folder", () => {
    const { at, move, run, contents, rowNumbers } = useDataRoot();
    mkdirSync(at("old/q/sub"), { recursive: true });

    run(stepOf(move("old/q", "new/questions")));

    expect(contents()).toEqual({ old: "directory", "old/q": "directory", "old/q/sub": "directory" });
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 41
  it("calls a finished step again when its row is missing and changes no file", () => {
    const { db, step, run, tree, rowNumbers } = useCase19();
    run(step);
    const before = tree();
    db.exec("DELETE FROM layout_steps");
    expect(step).toHaveBeenCalledTimes(1);

    run(step);

    expect(step).toHaveBeenCalledTimes(2);
    expect(tree()).toEqual(before);
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 45
  it("writes the row of a step with no move", () => {
    const { write, run, tree, rowNumbers } = useDataRoot();
    write("old/a.md", "A\n");
    const before = tree();

    run(stepOf());

    expect(tree()).toEqual(before);
    expect(rowNumbers()).toEqual([1]);
  });

  it.each([
    [1, 2],
    [2, 1],
  ])("with only the row of step %i, runs only step %i", (present, missing) => {
    const { db, run, rows } = useDataRoot();
    const time = "2026-01-01T00:00:00.000Z";
    db.prepare("INSERT INTO layout_steps VALUES (?, ?)").run(present, time);
    const steps = [stepOf(), stepOf()];

    run(...steps);

    expect(steps[present - 1]).not.toHaveBeenCalled();
    expect(steps[missing - 1]).toHaveBeenCalledTimes(1);
    expect(rows().map(({ number }) => number)).toEqual([1, 2]);
    expect(rows()[present - 1].ran_at).toBe(time);
  });

  it("gives the database error and runs no later step when the row is refused", () => {
    const { db, step, run, rowNumbers } = useCase19();
    const step2 = stepOf();
    db.exec("CREATE TRIGGER refuse_step BEFORE INSERT ON layout_steps BEGIN SELECT RAISE(ABORT, 'row refused'); END");

    expect(errorMessage(thrownBy(() => run(step, step2)))).toBe("row refused");

    expect(step2).not.toHaveBeenCalled();
    expect(rowNumbers()).toEqual([]);
  });
});
