import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, readlinkSync, rmSync, symlinkSync } from "node:fs";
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
const hooks = vi.hoisted(() => ({
  rename: null as null | ((from: string, to: string) => void),
  readdir: null as null | ((path: string) => void),
}));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    renameSync(from: PathLike, to: PathLike) {
      hooks.rename?.(String(from), String(to));
      actual.renameSync(from, to);
    },
    readdirSync(...args: Parameters<typeof actual.readdirSync>) {
      hooks.readdir?.(String(args[0]));
      return actual.readdirSync(...args);
    },
  };
});

// Sets a hook for this test. The returned function removes it earlier.
function useHook<K extends keyof typeof hooks>(name: K, hook: NonNullable<(typeof hooks)[K]>): () => void {
  const remove = () => {
    hooks[name] = null;
  };
  hooks[name] = hook;
  onTestFinished(remove);
  return remove;
}

function migrateLayout(db: DatabaseSync, dataRoot: string, steps: readonly LayoutStep[]): void {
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
    const removeHook = useHook("rename", (_from, to) => {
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

// The lines of the error of a run.
function errorLines(run: () => void): string[] {
  return errorMessage(thrownBy(run)).split("\n");
}

// The data root with functions for the lines of an error. A path in a call is relative to <t>.
function useCheckedRoot() {
  const root = useDataRoot();
  const json = (path: string) => JSON.stringify(root.at(path));
  return {
    ...root,
    json,
    conflict: (from: string, to: string, reason: string) => `conflict: ${json(from)} to ${json(to)}: ${reason}`,
    pair: ([from1, to1]: [string, string], [from2, to2]: [string, string], reason: string) =>
      `invalid moves: ${json(from1)} to ${json(to1)} and ${json(from2)} to ${json(to2)}: ${reason}`,
    // A run of one step with the moves gives exactly the lines, changes no file and writes no row.
    expectRefused: (moves: LayoutMove[], lines: string[]) => {
      const before = root.tree();
      expect(errorLines(() => root.run(stepOf(...moves)))).toEqual(lines);
      expect(root.tree()).toEqual(before);
      expect(root.rowNumbers()).toEqual([]);
    },
  };
}

const DIFFERS = "the target differs";
const FILE_ABOVE = "a path above the target is a file";
const TWO_SOURCES = "two sources have this target";
const NOT_REGULAR = "the source is not a regular file or a link";
const SOURCES_OVERLAP = "the two sources overlap";
const TARGET_OVERLAPS = "a target overlaps another source";

function makeFifo(path: string): void {
  expect(spawnSync("mkfifo", [path]).status).toBe(0);
}

describe("the check", () => {
  // Case 22
  it("moves no file when one target has other bytes", () => {
    const { write, move, conflict, expectRefused, contents } = useCheckedRoot();
    write("old/q/a.md", "A\n");
    write("old/q/sub/b.md", "B\n");
    write("new/questions/a.md", "other\n");

    expectRefused([move("old/q", "new/questions")], [conflict("old/q/a.md", "new/questions/a.md", DIFFERS)]);

    expect(contents()).toMatchObject({
      "old/q/a.md": "A\n",
      "old/q/sub/b.md": "B\n",
      "new/questions/a.md": "other\n",
    });
    expect(contents()).not.toHaveProperty(["new/questions/sub/b.md"]);
  });

  it("finds a target with other bytes of the same size", () => {
    const { write, move, conflict, expectRefused } = useCheckedRoot();
    write("old/a.md", "A\n");
    write("new/a.md", "B\n");
    expectRefused([move("old/a.md", "new/a.md")], [conflict("old/a.md", "new/a.md", DIFFERS)]);
  });

  // Case 23
  it("counts a file as moved when the target has the same bytes", () => {
    const { write, step, run, contents, rowNumbers } = useCase19();
    write("new/questions/a.md", "A\n");

    run(step);

    expect(contents()).toEqual(CASE_19_RESULT);
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 25
  it("reports each source of one target", () => {
    const { write, move, conflict, expectRefused } = useCheckedRoot();
    write("x/a.md", "A\n");
    write("z/a.md", "A\n");
    expectRefused(
      [move("x/a.md", "y/a.md"), move("z/a.md", "y/a.md")],
      [conflict("x/a.md", "y/a.md", TWO_SOURCES), conflict("z/a.md", "y/a.md", TWO_SOURCES)],
    );
  });

  // Case 26
  it("reports a file above the target", () => {
    const { write, move, conflict, expectRefused } = useCheckedRoot();
    write("x/a.md", "A\n");
    write("f", "F\n");
    expectRefused([move("x/a.md", "f/a.md")], [conflict("x/a.md", "f/a.md", FILE_ABOVE)]);
  });

  it("reports a broken link above the target", () => {
    const { at, write, move, conflict, expectRefused } = useCheckedRoot();
    write("x/a.md", "A\n");
    symlinkSync("nowhere", at("l"));
    expectRefused([move("x/a.md", "l/a.md")], [conflict("x/a.md", "l/a.md", FILE_ABOVE)]);
  });

  // Review Focus 1
  it("reports the target of another move above the target", () => {
    const { write, move, conflict, expectRefused } = useCheckedRoot();
    write("x/a", "A\n");
    write("z/b.md", "B\n");
    expectRefused([move("x/a", "y"), move("z/b.md", "y/b.md")], [conflict("z/b.md", "y/b.md", FILE_ABOVE)]);
  });

  // Case 27
  it("reports each kind of bad path of a move", () => {
    const { at, write, move, json, expectRefused } = useCheckedRoot();
    write("p", "P\n");
    expectRefused(
      [{ from: "old/a.md", to: at("a.md") }, move("p", "p"), move("p", "p/q")],
      [
        `invalid move: "old/a.md" to ${json("a.md")}: a path is not absolute`,
        `invalid move: ${json("p")} to ${json("p")}: the two paths are the same`,
        `invalid move: ${json("p")} to ${json("p/q")}: one path is in the other`,
      ],
    );
  });

  it("compares the two paths of a move as text", () => {
    const { t, at, write, json, expectRefused } = useCheckedRoot();
    write("a", "A\n");
    const to = `${t}/x/../a`;
    expectRefused(
      [{ from: at("a"), to }],
      [`invalid move: ${json("a")} to ${JSON.stringify(to)}: one path is in the other`],
    );
  });

  // Case 30
  it("keeps the finished step and starts again at the step with a conflict", () => {
    const { at, write, move, conflict, run, contents, rowNumbers } = useCheckedRoot();
    write("a/1.md", "1\n");
    write("c/2.md", "2\n");
    write("d/2.md", "other\n");
    const step1 = stepOf(move("a/1.md", "b/1.md"));
    const step2 = stepOf(move("c/2.md", "d/2.md"));

    expect(errorLines(() => run(step1, step2))).toEqual([conflict("c/2.md", "d/2.md", DIFFERS)]);

    expect(contents()).toEqual({
      a: "directory",
      b: "directory",
      "b/1.md": "1\n",
      c: "directory",
      "c/2.md": "2\n",
      d: "directory",
      "d/2.md": "other\n",
    });
    expect(rowNumbers()).toEqual([1]);

    rmSync(at("d/2.md"));
    run(step1, step2);

    expect(step1).toHaveBeenCalledTimes(1);
    expect(contents()).toEqual({
      a: "directory",
      b: "directory",
      "b/1.md": "1\n",
      c: "directory",
      d: "directory",
      "d/2.md": "2\n",
    });
    expect(rowNumbers()).toEqual([1, 2]);
  });

  // Case 33
  it("reports each pair of moves that do not fit each other", () => {
    const { write, move, pair, expectRefused } = useCheckedRoot();
    write("a/x", "X\n");
    write("p", "P\n");
    write("q", "Q\n");
    expectRefused(
      [move("a", "b"), move("a/x", "c"), move("p", "q"), move("q", "r")],
      [pair(["a", "b"], ["a/x", "c"], SOURCES_OVERLAP), pair(["p", "q"], ["q", "r"], TARGET_OVERLAPS)],
    );
  });

  it("gives one line for each reason of a pair", () => {
    const { write, move, pair, expectRefused } = useCheckedRoot();
    write("a/x", "X\n");
    expectRefused(
      [move("a", "b"), move("a/x", "a/y")],
      [pair(["a", "b"], ["a/x", "a/y"], SOURCES_OVERLAP), pair(["a", "b"], ["a/x", "a/y"], TARGET_OVERLAPS)],
    );
  });

  // Case 37, the second test
  it("finds a conflict of a file that an earlier step moved", () => {
    const { write, move, conflict, run, contents, rowNumbers } = useCheckedRoot();
    write("a/1.md", "1\n");
    write("c/1.md", "other\n");

    const lines = errorLines(() => run(stepOf(move("a/1.md", "b/1.md")), stepOf(move("b", "c"))));

    expect(lines).toEqual([conflict("b/1.md", "c/1.md", DIFFERS)]);
    expect(contents()).toEqual({
      a: "directory",
      b: "directory",
      "b/1.md": "1\n",
      c: "directory",
      "c/1.md": "other\n",
    });
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 40
  it("moves no file when a source is a FIFO", () => {
    const { at, write, move, conflict, expectRefused } = useCheckedRoot();
    write("old/q/a.md", "A\n");
    makeFifo(at("old/q/p"));
    expectRefused([move("old/q", "new/questions")], [conflict("old/q/p", "new/questions/p", NOT_REGULAR)]);
  });

  it("gives one line for each reason of a file", () => {
    const { at, write, move, conflict, expectRefused } = useCheckedRoot();
    write("new/p", "P\n");
    mkdirSync(at("old"));
    makeFifo(at("old/p"));
    expectRefused(
      [move("old/p", "new/p")],
      [conflict("old/p", "new/p", DIFFERS), conflict("old/p", "new/p", NOT_REGULAR)],
    );
  });

  it.each([
    ["a folder", (path: string) => mkdirSync(path, { recursive: true })],
    ["a link to a file with the same bytes", (path: string) => symlinkSync("../old/a.md", path)],
  ])("reports a target that is %s", (_kind, make) => {
    const { at, write, move, conflict, expectRefused } = useCheckedRoot();
    write("old/a.md", "A\n");
    mkdirSync(at("new"));
    make(at("new/a.md"));
    expectRefused([move("old/a.md", "new/a.md")], [conflict("old/a.md", "new/a.md", DIFFERS)]);
  });

  it("reports a target link with another text", () => {
    const { at, move, conflict, expectRefused } = useCheckedRoot();
    mkdirSync(at("old"));
    mkdirSync(at("new"));
    symlinkSync("one", at("old/l"));
    symlinkSync("two", at("new/l"));
    expectRefused([move("old/l", "new/l")], [conflict("old/l", "new/l", DIFFERS)]);
  });

  it("counts a link as moved when the target has the new target text", () => {
    const { at, move, run, contents, rowNumbers } = useCheckedRoot();
    mkdirSync(at("old"));
    mkdirSync(at("new"));
    symlinkSync("/gone/outside-spec", at("old/l"));
    symlinkSync("../other", at("new/l"));

    run(stepOf(move("old/l", "new/l", "../other")));

    expect(contents()).toEqual({ new: "directory", "new/l": "-> ../other", old: "directory" });
    expect(rowNumbers()).toEqual([1]);
  });

  it("takes a source below a plain file as missing", () => {
    const { write, move, run, contents, rowNumbers } = useCheckedRoot();
    write("f", "F\n");

    run(stepOf(move("f/a.md", "new/a.md")));

    expect(contents()).toEqual({ f: "F\n" });
    expect(rowNumbers()).toEqual([1]);
  });

  it("reports a folder that it cannot read", () => {
    const { at, tree, write, move, json, run, rowNumbers } = useCheckedRoot();
    write("old/q/a.md", "A\n");
    const before = tree();
    const removeHook = useHook("readdir", (path) => {
      if (path === at("old/q")) throw new Error("read refused");
    });

    const lines = errorLines(() => run(stepOf(move("old/q", "new"))));

    removeHook();
    expect(lines).toEqual([`cannot read ${json("old/q")}: read refused`]);
    expect(tree()).toEqual(before);
    expect(rowNumbers()).toEqual([]);
  });

  it.skipIf(process.getuid?.() === 0)("reports a file that it cannot read", () => {
    const { at, write, move, json, tree, run, rowNumbers } = useCheckedRoot();
    write("old/a.md", "A\n");
    write("new/a.md", "B\n");
    chmodSync(at("old/a.md"), 0);
    const before = tree();

    const lines = errorLines(() => run(stepOf(move("old/a.md", "new/a.md"))));

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^cannot read .*EACCES/);
    expect(lines[0]).toContain(`cannot read ${json("old/a.md")}: `);
    expect(tree()).toEqual(before);
    expect(rowNumbers()).toEqual([]);
  });

  it("gives the problems in the order moves, pairs, reads, conflicts", () => {
    const { at, tree, write, move, json, conflict, pair, run, rowNumbers } = useCheckedRoot();
    write("c/2.md", "2\n");
    write("d/2.md", "other\n");
    write("locked/a.md", "A\n");
    write("p", "P\n");
    write("q", "Q\n");
    const before = tree();
    const removeHook = useHook("readdir", (path) => {
      if (path === at("locked")) throw new Error("read refused");
    });

    const lines = errorLines(() =>
      run(
        stepOf(
          move("c/2.md", "d/2.md"),
          move("locked", "unlocked"),
          move("p", "q"),
          move("q", "r"),
          move("same", "same"),
        ),
      ),
    );

    removeHook();
    expect(lines).toEqual([
      `invalid move: ${json("same")} to ${json("same")}: the two paths are the same`,
      pair(["p", "q"], ["q", "r"], TARGET_OVERLAPS),
      `cannot read ${json("locked")}: read refused`,
      conflict("c/2.md", "d/2.md", DIFFERS),
    ]);
    expect(tree()).toEqual(before);
    expect(rowNumbers()).toEqual([]);
  });
});
