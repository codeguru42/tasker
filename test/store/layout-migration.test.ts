import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { Config } from "../../src/config/schema.js";
import { runLayoutMigration } from "../../src/store/layout-migration.js";
import type { LayoutMove, LayoutStep } from "../../src/store/layout-steps.js";
import { isLayoutTempName, layoutTempPath, roleDatabasePath } from "../../src/store/layout.js";
import { migrate } from "../../src/store/migrate.js";
import { plannerMigrations } from "../../src/store/planner-migrations.js";
import { configureSqlite } from "../../src/store/sqlite.js";
import { errorMessage } from "../../src/error-message.js";
import { failureOf } from "../helpers/errors.js";
import { configWithDataRoot } from "../helpers/planner-store.js";
import { startFixture, startWriteLockHolder, waitUntil } from "../helpers/processes.js";
import { layoutStepRows, withRawDatabase } from "../helpers/store.js";
import { treeSnapshot, useTempDir, writeFileWithParents } from "../helpers/temp.js";

interface FsMock {
  // A hook runs before the real function of the name and gets its arguments as texts. It throws to make the call fail.
  hooks: Record<string, ((...args: string[]) => void) | undefined>;
  // The names of the functions that ran, in their order.
  calls: string[];
  // The root of a simulated file system that ignores the difference between upper and lower case.
  foldRoot: string | undefined;
}

const fsMock = vi.hoisted((): FsMock => ({ hooks: {}, calls: [], foldRoot: undefined }));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  const { caseFoldFs } = await import("../helpers/case-fold-fs.js");
  const watched = Object.entries(caseFoldFs(() => fsMock.foldRoot)).map(([name, fn]) => [
    name,
    (...args: unknown[]) => {
      fsMock.calls.push(name);
      fsMock.hooks[name]?.(...args.map(String));
      return (fn as (...values: unknown[]) => unknown)(...args);
    },
  ]);
  return { ...actual, ...Object.fromEntries(watched) };
});

type HookName = "copyFileSync" | "mkdirSync" | "readdirSync" | "renameSync" | "unlinkSync";

// Sets a hook for this test. The returned function removes it earlier.
function useHook(name: HookName, hook: (...args: string[]) => void): () => void {
  const remove = () => {
    fsMock.hooks[name] = undefined;
  };
  fsMock.hooks[name] = hook;
  onTestFinished(remove);
  return remove;
}

async function migrateLayout(db: DatabaseSync, dataRoot: string, steps: readonly LayoutStep[]): Promise<void> {
  runLayoutMigration(db, dataRoot, steps);
}

interface StepContext {
  config: Config;
  env: NodeJS.ProcessEnv;
}

// Runs the steps with the context.
async function migrateWithContext(db: DatabaseSync, context: StepContext, steps: readonly unknown[]): Promise<void> {
  const run = runLayoutMigration as unknown as (
    db: DatabaseSync,
    context: StepContext,
    steps: readonly unknown[],
  ) => Promise<void>;
  await run(db, context, steps);
}

// A temporary data root <t> with a prepared role database in it. No layout step has a row.
function useDataRoot() {
  const t = useTempDir("tasker-layout-migration-");
  const dbPath = roleDatabasePath(t);
  const db = new DatabaseSync(dbPath);
  onTestFinished(() => db.close());
  configureSqlite(db);
  migrate(db, plannerMigrations);
  const at = (path: string) => join(t, path);
  // Each entry below <t> with its time, apart from the database.
  const tree = () => treeSnapshot(t).filter(({ path }) => !path.startsWith(basename(dbPath)));
  const context: StepContext = { config: configWithDataRoot(t), env: { A: "1" } };
  return {
    t,
    db,
    context,
    dbPath,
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
    runWithContext: (...steps: unknown[]) => migrateWithContext(db, context, steps),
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
  it("moves each file and writes the row of the step", async () => {
    const { t, step, run, contents, rows } = useCase19();

    await run(step);

    expect(step).toHaveBeenCalledTimes(1);
    expect(step).toHaveBeenCalledWith(t);
    expect(contents()).toEqual(CASE_19_RESULT);
    const [row, ...others] = rows();
    expect(others).toEqual([]);
    expect(row.number).toBe(1);
    expect(new Date(row.ran_at).toISOString()).toBe(row.ran_at);
  });

  // Case 20
  it("moves the files into an empty target folder", async () => {
    const { at, step, run, contents, rowNumbers } = useCase19();
    mkdirSync(at("new/questions"), { recursive: true });

    await run(step);

    expect(contents()).toEqual(CASE_19_RESULT);
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 21
  it("does not call a step that has a row", async () => {
    const { step, run, tree, rows } = useCase19();
    await run(step);
    const before = { tree: tree(), rows: rows() };

    await run(step);

    expect(step).toHaveBeenCalledTimes(1);
    expect({ tree: tree(), rows: rows() }).toEqual(before);
  });

  // Case 28
  it("moves a link with its text and does not touch the file that it names", async () => {
    const { at, move, write, run, contents } = useDataRoot();
    write("old/target.md", "T\n");
    mkdirSync(at("old/q"));
    symlinkSync("../target.md", at("old/q/l"));

    await run(stepOf(move("old/q", "new/questions")));

    expect(contents()).toEqual({
      new: "directory",
      "new/questions": "directory",
      "new/questions/l": "-> ../target.md",
      old: "directory",
      "old/target.md": "T\n",
    });
  });

  it("moves a broken link", async () => {
    const { at, move, run, contents } = useDataRoot();
    mkdirSync(at("old/q"), { recursive: true });
    symlinkSync("nowhere", at("old/q/l"));

    await run(stepOf(move("old/q", "new")));

    expect(contents()).toEqual({ new: "directory", "new/l": "-> nowhere", old: "directory" });
  });

  it("gives a moved link the target text of the move", async () => {
    const { at, move, run, contents } = useDataRoot();
    mkdirSync(at("old"));
    symlinkSync("/gone/outside-spec", at("old/l"));

    await run(stepOf(move("old/l", "new/l", "../other")));

    expect(contents()).toEqual({ new: "directory", "new/l": "-> ../other", old: "directory" });
  });

  // Case 29
  it("passes with a row when the source is missing", async () => {
    const { move, run, contents, rowNumbers } = useDataRoot();

    await run(stepOf(move("none", "new")));

    expect(contents()).toEqual({});
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 31
  it("stops at a failed move and moves the other files in a second run", async () => {
    const { at, move, write, step, run, contents, rowNumbers } = useCase19();
    write("c/2.md", "2\n");
    const step2 = stepOf(move("c/2.md", "d/2.md"));
    const removeHook = useHook("renameSync", (_from, to) => {
      if (to.endsWith("sub/b.md")) throw new Error("rename refused");
    });

    const error = await failureOf(run(step, step2), Error);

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
    await run(step, step2);

    expect(contents()).toEqual({ ...CASE_19_RESULT, c: "directory", d: "directory", "d/2.md": "2\n" });
    expect(rowNumbers()).toEqual([1, 2]);
  });

  // Case 35
  it("runs no later step after the call of a step throws", async () => {
    const { move, write, run, contents, rowNumbers } = useDataRoot();
    write("a/1.md", "1\n");
    write("c/3.md", "3\n");
    const step3 = stepOf(move("c/3.md", "d/3.md"));
    const failing = () => {
      throw new Error("cannot list");
    };

    const error = await failureOf(run(stepOf(move("a/1.md", "b/1.md")), failing, step3), Error);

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
  it("moves the files that an earlier step moved", async () => {
    const { move, write, run, contents, rowNumbers } = useDataRoot();
    write("a/1.md", "1\n");

    await run(stepOf(move("a/1.md", "b/1.md")), stepOf(move("b", "c")));

    expect(contents()).toEqual({ a: "directory", c: "directory", "c/1.md": "1\n" });
    expect(rowNumbers()).toEqual([1, 2]);
  });

  // Case 38
  it("leaves a source that holds only an empty folder", async () => {
    const { at, move, run, contents, rowNumbers } = useDataRoot();
    mkdirSync(at("old/q/sub"), { recursive: true });

    await run(stepOf(move("old/q", "new/questions")));

    expect(contents()).toEqual({ old: "directory", "old/q": "directory", "old/q/sub": "directory" });
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 41
  it("calls a finished step again when its row is missing and changes no file", async () => {
    const { db, step, run, tree, rowNumbers } = useCase19();
    await run(step);
    const before = tree();
    db.exec("DELETE FROM layout_steps");
    expect(step).toHaveBeenCalledTimes(1);

    await run(step);

    expect(step).toHaveBeenCalledTimes(2);
    expect(tree()).toEqual(before);
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 45
  it("writes the row of a step with no move", async () => {
    const { write, run, tree, rowNumbers } = useDataRoot();
    write("old/a.md", "A\n");
    const before = tree();

    await run(stepOf());

    expect(tree()).toEqual(before);
    expect(rowNumbers()).toEqual([1]);
  });

  it.each([
    [1, 2],
    [2, 1],
  ])("with only the row of step %i, runs only step %i", async (present, missing) => {
    const { db, run, rows } = useDataRoot();
    const time = "2026-01-01T00:00:00.000Z";
    db.prepare("INSERT INTO layout_steps VALUES (?, ?)").run(present, time);
    const steps = [stepOf(), stepOf()];

    await run(...steps);

    expect(steps[present - 1]).not.toHaveBeenCalled();
    expect(steps[missing - 1]).toHaveBeenCalledTimes(1);
    expect(rows().map(({ number }) => number)).toEqual([1, 2]);
    expect(rows()[present - 1].ran_at).toBe(time);
  });

  it("gives the database error and runs no later step when the row is refused", async () => {
    const { db, step, run, rowNumbers } = useCase19();
    const step2 = stepOf();
    db.exec("CREATE TRIGGER refuse_step BEFORE INSERT ON layout_steps BEGIN SELECT RAISE(ABORT, 'row refused'); END");

    expect(errorMessage(await failureOf(run(step, step2), Error))).toBe("row refused");

    expect(step2).not.toHaveBeenCalled();
    expect(rowNumbers()).toEqual([]);
  });
});

describe("the context and the promise of a step", () => {
  it("gives a step the data root and the context", async () => {
    const { t, context, step, runWithContext } = useCase19();

    await runWithContext(step);

    expect(step).toHaveBeenCalledTimes(1);
    expect(step).toHaveBeenCalledWith(t, context);
  });

  it("moves the files of a step that gives a promise", async () => {
    const { move, runWithContext, contents, rowNumbers } = useCase19();

    await runWithContext(async () => {
      await Promise.resolve();
      return [move("old/q", "new/questions")];
    });

    expect(contents()).toEqual(CASE_19_RESULT);
    expect(rowNumbers()).toEqual([1]);
  });

  it("stops at a step whose promise rejects and calls it again in the next run", async () => {
    const { move, tree, runWithContext, contents, rowNumbers } = useCase19();
    const before = tree();
    const step = vi
      .fn<() => Promise<LayoutMove[]>>()
      .mockRejectedValueOnce(new Error("no"))
      .mockResolvedValueOnce([move("old/q", "new/questions")]);

    const error = await failureOf(runWithContext(step), Error);

    expect(errorMessage(error)).toBe("step 1 failed: no");
    expect(tree()).toEqual(before);
    expect(rowNumbers()).toEqual([]);

    await runWithContext(step);

    expect(step).toHaveBeenCalledTimes(2);
    expect(contents()).toEqual(CASE_19_RESULT);
    expect(rowNumbers()).toEqual([1]);
  });
});

// The lines of the error of a run.
async function errorLines(run: Promise<void>): Promise<string[]> {
  return errorMessage(await failureOf(run, Error)).split("\n");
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
    expectRefused: async (moves: LayoutMove[], lines: string[]) => {
      const before = root.tree();
      expect(await errorLines(root.run(stepOf(...moves)))).toEqual(lines);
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
  it("moves no file when one target has other bytes", async () => {
    const { write, move, conflict, expectRefused, contents } = useCheckedRoot();
    write("old/q/a.md", "A\n");
    write("old/q/sub/b.md", "B\n");
    write("new/questions/a.md", "other\n");

    await expectRefused([move("old/q", "new/questions")], [conflict("old/q/a.md", "new/questions/a.md", DIFFERS)]);

    expect(contents()).toMatchObject({
      "old/q/a.md": "A\n",
      "old/q/sub/b.md": "B\n",
      "new/questions/a.md": "other\n",
    });
    expect(contents()).not.toHaveProperty(["new/questions/sub/b.md"]);
  });

  it("finds a target with other bytes of the same size", async () => {
    const { write, move, conflict, expectRefused } = useCheckedRoot();
    write("old/a.md", "A\n");
    write("new/a.md", "B\n");
    await expectRefused([move("old/a.md", "new/a.md")], [conflict("old/a.md", "new/a.md", DIFFERS)]);
  });

  // Case 23
  it("counts a file as moved when the target has the same bytes", async () => {
    const { write, step, run, contents, rowNumbers } = useCase19();
    write("new/questions/a.md", "A\n");

    await run(step);

    expect(contents()).toEqual(CASE_19_RESULT);
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 25
  it("reports each source of one target", async () => {
    const { write, move, conflict, expectRefused } = useCheckedRoot();
    write("x/a.md", "A\n");
    write("z/a.md", "A\n");
    await expectRefused(
      [move("x/a.md", "y/a.md"), move("z/a.md", "y/a.md")],
      [conflict("x/a.md", "y/a.md", TWO_SOURCES), conflict("z/a.md", "y/a.md", TWO_SOURCES)],
    );
  });

  // Case 26
  it("reports a file above the target", async () => {
    const { write, move, conflict, expectRefused } = useCheckedRoot();
    write("x/a.md", "A\n");
    write("f", "F\n");
    await expectRefused([move("x/a.md", "f/a.md")], [conflict("x/a.md", "f/a.md", FILE_ABOVE)]);
  });

  it("reports a broken link above the target", async () => {
    const { at, write, move, conflict, expectRefused } = useCheckedRoot();
    write("x/a.md", "A\n");
    symlinkSync("nowhere", at("l"));
    await expectRefused([move("x/a.md", "l/a.md")], [conflict("x/a.md", "l/a.md", FILE_ABOVE)]);
  });

  // Review Focus 1
  it("reports the target of another move above the target", async () => {
    const { write, move, conflict, expectRefused } = useCheckedRoot();
    write("x/a", "A\n");
    write("z/b.md", "B\n");
    await expectRefused([move("x/a", "y"), move("z/b.md", "y/b.md")], [conflict("z/b.md", "y/b.md", FILE_ABOVE)]);
  });

  // Case 27
  it("reports each kind of bad path of a move", async () => {
    const { at, write, move, json, expectRefused } = useCheckedRoot();
    write("p", "P\n");
    await expectRefused(
      [{ from: "old/a.md", to: at("a.md") }, move("p", "p"), move("p", "p/q")],
      [
        `invalid move: "old/a.md" to ${json("a.md")}: a path is not absolute`,
        `invalid move: ${json("p")} to ${json("p")}: the two paths are the same`,
        `invalid move: ${json("p")} to ${json("p/q")}: one path is in the other`,
      ],
    );
  });

  it("compares the two paths of a move as text", async () => {
    const { t, at, write, json, expectRefused } = useCheckedRoot();
    write("a", "A\n");
    const to = `${t}/x/../a`;
    await expectRefused(
      [{ from: at("a"), to }],
      [`invalid move: ${json("a")} to ${JSON.stringify(to)}: one path is in the other`],
    );
  });

  // Case 30
  it("keeps the finished step and starts again at the step with a conflict", async () => {
    const { at, write, move, conflict, run, contents, rowNumbers } = useCheckedRoot();
    write("a/1.md", "1\n");
    write("c/2.md", "2\n");
    write("d/2.md", "other\n");
    const step1 = stepOf(move("a/1.md", "b/1.md"));
    const step2 = stepOf(move("c/2.md", "d/2.md"));

    expect(await errorLines(run(step1, step2))).toEqual([conflict("c/2.md", "d/2.md", DIFFERS)]);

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
    await run(step1, step2);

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
  it("reports each pair of moves that do not fit each other", async () => {
    const { write, move, pair, expectRefused } = useCheckedRoot();
    write("a/x", "X\n");
    write("p", "P\n");
    write("q", "Q\n");
    await expectRefused(
      [move("a", "b"), move("a/x", "c"), move("p", "q"), move("q", "r")],
      [pair(["a", "b"], ["a/x", "c"], SOURCES_OVERLAP), pair(["p", "q"], ["q", "r"], TARGET_OVERLAPS)],
    );
  });

  it("gives one line for each reason of a pair", async () => {
    const { write, move, pair, expectRefused } = useCheckedRoot();
    write("a/x", "X\n");
    await expectRefused(
      [move("a", "b"), move("a/x", "a/y")],
      [pair(["a", "b"], ["a/x", "a/y"], SOURCES_OVERLAP), pair(["a", "b"], ["a/x", "a/y"], TARGET_OVERLAPS)],
    );
  });

  // Case 37, the second test
  it("finds a conflict of a file that an earlier step moved", async () => {
    const { write, move, conflict, run, contents, rowNumbers } = useCheckedRoot();
    write("a/1.md", "1\n");
    write("c/1.md", "other\n");

    const lines = await errorLines(run(stepOf(move("a/1.md", "b/1.md")), stepOf(move("b", "c"))));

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
  it("moves no file when a source is a FIFO", async () => {
    const { at, write, move, conflict, expectRefused } = useCheckedRoot();
    write("old/q/a.md", "A\n");
    makeFifo(at("old/q/p"));
    await expectRefused([move("old/q", "new/questions")], [conflict("old/q/p", "new/questions/p", NOT_REGULAR)]);
  });

  it("gives one line for each reason of a file", async () => {
    const { at, write, move, conflict, expectRefused } = useCheckedRoot();
    write("new/p", "P\n");
    mkdirSync(at("old"));
    makeFifo(at("old/p"));
    await expectRefused(
      [move("old/p", "new/p")],
      [conflict("old/p", "new/p", DIFFERS), conflict("old/p", "new/p", NOT_REGULAR)],
    );
  });

  it.each([
    ["a folder", (path: string) => mkdirSync(path, { recursive: true })],
    ["a link to a file with the same bytes", (path: string) => symlinkSync("../old/a.md", path)],
  ])("reports a target that is %s", async (_kind, make) => {
    const { at, write, move, conflict, expectRefused } = useCheckedRoot();
    write("old/a.md", "A\n");
    mkdirSync(at("new"));
    make(at("new/a.md"));
    await expectRefused([move("old/a.md", "new/a.md")], [conflict("old/a.md", "new/a.md", DIFFERS)]);
  });

  it("reports a target link with another text", async () => {
    const { at, move, conflict, expectRefused } = useCheckedRoot();
    mkdirSync(at("old"));
    mkdirSync(at("new"));
    symlinkSync("one", at("old/l"));
    symlinkSync("two", at("new/l"));
    await expectRefused([move("old/l", "new/l")], [conflict("old/l", "new/l", DIFFERS)]);
  });

  it("counts a link as moved when the target has the new target text", async () => {
    const { at, move, run, contents, rowNumbers } = useCheckedRoot();
    mkdirSync(at("old"));
    mkdirSync(at("new"));
    symlinkSync("/gone/outside-spec", at("old/l"));
    symlinkSync("../other", at("new/l"));

    await run(stepOf(move("old/l", "new/l", "../other")));

    expect(contents()).toEqual({ new: "directory", "new/l": "-> ../other", old: "directory" });
    expect(rowNumbers()).toEqual([1]);
  });

  it("takes a source below a plain file as missing", async () => {
    const { write, move, run, contents, rowNumbers } = useCheckedRoot();
    write("f", "F\n");

    await run(stepOf(move("f/a.md", "new/a.md")));

    expect(contents()).toEqual({ f: "F\n" });
    expect(rowNumbers()).toEqual([1]);
  });

  it("reports a folder that it cannot read", async () => {
    const { at, tree, write, move, json, run, rowNumbers } = useCheckedRoot();
    write("old/q/a.md", "A\n");
    const before = tree();
    const removeHook = useHook("readdirSync", (path) => {
      if (path === at("old/q")) throw new Error("read refused");
    });

    const lines = await errorLines(run(stepOf(move("old/q", "new"))));

    removeHook();
    expect(lines).toEqual([`cannot read ${json("old/q")}: read refused`]);
    expect(tree()).toEqual(before);
    expect(rowNumbers()).toEqual([]);
  });

  it.skipIf(process.getuid?.() === 0)("reports a file that it cannot read", async () => {
    const { at, write, move, json, tree, run, rowNumbers } = useCheckedRoot();
    write("old/a.md", "A\n");
    write("new/a.md", "B\n");
    chmodSync(at("old/a.md"), 0);
    const before = tree();

    const lines = await errorLines(run(stepOf(move("old/a.md", "new/a.md"))));

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^cannot read .*EACCES/);
    expect(lines[0]).toContain(`cannot read ${json("old/a.md")}: `);
    expect(tree()).toEqual(before);
    expect(rowNumbers()).toEqual([]);
  });

  it("gives the problems in the order moves, pairs, reads, conflicts", async () => {
    const { at, tree, write, move, json, conflict, pair, run, rowNumbers } = useCheckedRoot();
    write("c/2.md", "2\n");
    write("d/2.md", "other\n");
    write("locked/a.md", "A\n");
    write("p", "P\n");
    write("q", "Q\n");
    const before = tree();
    const removeHook = useHook("readdirSync", (path) => {
      if (path === at("locked")) throw new Error("read refused");
    });

    const lines = await errorLines(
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

describe("whole files", () => {
  beforeEach(() => {
    fsMock.calls.length = 0;
  });

  // With a hard link, a stop can leave a source that no later run deletes.
  afterEach(() => expect(fsMock.calls).not.toContain("linkSync"));

  // The data root of case 19 with functions for the lines of an error. A rename from <t>/old to <t>/new fails as
  // between two file systems. watch sees each other rename first.
  function useTwoFileSystems(watch: (from: string, to: string) => void = () => {}) {
    const root = useCheckedRoot();
    useHook("renameSync", (from, to) => {
      if (from.startsWith(root.at("old/")) && to.startsWith(root.at("new"))) {
        throw Object.assign(new Error("EXDEV: cross-device link not permitted"), { code: "EXDEV" });
      }
      watch(from, to);
    });
    return {
      ...root,
      writeCase19: () => {
        root.write("old/q/a.md", "A\n");
        root.write("old/q/sub/b.md", "B\n");
        return stepOf(root.move("old/q", "new/questions"));
      },
    };
  }

  function tempNames(tree: { path: string }[]): string[] {
    return tree.map(({ path }) => path).filter((path) => isLayoutTempName(basename(path)));
  }

  // Case 32
  it("copies the files between two file systems", async () => {
    const { writeCase19, run, contents, rowNumbers } = useTwoFileSystems();
    await run(writeCase19());
    expect(contents()).toEqual(CASE_19_RESULT);
    expect(rowNumbers()).toEqual([1]);
  });

  // Case 34
  it("copies a file again after a stop left a part of it", async () => {
    const { at, writeCase19, run, contents, rowNumbers } = useTwoFileSystems();
    const step = writeCase19();
    mkdirSync(at("new/questions"), { recursive: true });
    writeFileSync(layoutTempPath(at("new/questions/a.md")), "A");

    await run(step);

    expect(contents()).toEqual(CASE_19_RESULT);
    expect(rowNumbers()).toEqual([1]);
  });

  it.each([
    ["is missing", undefined],
    ["has the same bytes", "A\n"],
  ])("deletes a left temporary file also when the target %s", async (_state, text) => {
    const { at, write, step, run, contents } = useCase19();
    write("new/questions/z.md", "Z\n");
    writeFileSync(layoutTempPath(at("new/questions/a.md")), "A");
    if (text !== undefined) write("new/questions/a.md", text);

    await run(step);

    expect(contents()).toEqual({ ...CASE_19_RESULT, "new/questions/z.md": "Z\n" });
  });

  it("deletes a left temporary link before it makes the new link", async () => {
    const { at, move, run, contents } = useDataRoot();
    mkdirSync(at("old"));
    mkdirSync(at("new"));
    symlinkSync("/gone", at("old/l"));
    symlinkSync("../other", layoutTempPath(at("new/l")));

    await run(stepOf(move("old/l", "new/l", "../other")));

    expect(contents()).toEqual({ new: "directory", "new/l": "-> ../other", old: "directory" });
  });

  it("copies a link with its text between two file systems", async () => {
    const { at, move, run, contents } = useTwoFileSystems();
    mkdirSync(at("old/q"), { recursive: true });
    symlinkSync("../target.md", at("old/q/l"));

    await run(stepOf(move("old/q", "new/questions")));

    expect(contents()).toEqual({
      new: "directory",
      "new/questions": "directory",
      "new/questions/l": "-> ../target.md",
      old: "directory",
    });
  });

  // Review Focus 4
  it("copies a read-only file with a name of 255 bytes and keeps its mode and time", async () => {
    const { at, write, move, run, contents } = useTwoFileSystems();
    const name = "n".repeat(255);
    write(`old/${name}`, "N\n");
    const time = new Date("2026-01-02T03:04:05.000Z");
    utimesSync(at(`old/${name}`), time, time);
    chmodSync(at(`old/${name}`), 0o400);

    await run(stepOf(move(`old/${name}`, `new/${name}`)));

    expect(contents()).toEqual({ new: "directory", [`new/${name}`]: "N\n", old: "directory" });
    const stat = statSync(at(`new/${name}`));
    expect(stat.mode & 0o777).toBe(0o400);
    expect(stat.mtime).toEqual(time);
  });

  it("leaves the source whole and no temporary file after a failed copy", async () => {
    const { at, tree, writeCase19, json, run, contents, rowNumbers } = useTwoFileSystems();
    const step = writeCase19();
    useHook("copyFileSync", (_from, to) => {
      writeFileSync(to, "A");
      throw new Error("copy refused");
    });

    const lines = await errorLines(run(step));

    expect(lines).toEqual([`cannot move ${json("old/q/a.md")} to ${json("new/questions/a.md")}: copy refused`]);
    expect(contents()).toMatchObject({ "old/q/a.md": "A\n", "old/q/sub/b.md": "B\n" });
    expect(existsSync(at("new/questions/a.md"))).toBe(false);
    expect(tempNames(tree())).toEqual([]);
    expect(rowNumbers()).toEqual([]);
  });

  it("gives the error of the copy also when the temporary file stays", async () => {
    const { writeCase19, json, run } = useTwoFileSystems();
    const step = writeCase19();
    useHook("copyFileSync", (_from, to) => {
      writeFileSync(to, "A");
      throw new Error("copy refused");
    });
    useHook("unlinkSync", (path) => {
      if (isLayoutTempName(basename(path)) && existsSync(path)) throw new Error("cleanup refused");
    });

    expect(await errorLines(run(step))).toEqual([
      `cannot move ${json("old/q/a.md")} to ${json("new/questions/a.md")}: copy refused`,
    ]);
  });

  it("puts only a whole file at the target path", async () => {
    const seen: [string, boolean, string][] = [];
    const { at, writeCase19, run } = useTwoFileSystems((from, to) => {
      seen.push([to, existsSync(to), readFileSync(from, "utf8")]);
    });

    await run(writeCase19());

    expect(seen).toEqual([
      [at("new/questions/a.md"), false, "A\n"],
      [at("new/questions/sub/b.md"), false, "B\n"],
    ]);
  });

  it("deletes a left temporary file under the old folder with the folder", async () => {
    const { at, step, run, contents, rowNumbers } = useCase19();
    writeFileSync(layoutTempPath(at("old/q/c.md")), "C");

    await run(step);

    expect(contents()).toEqual(CASE_19_RESULT);
    expect(rowNumbers()).toEqual([1]);
  });

  // Review Focus 3
  it("does not write over a target that appears after the check", async () => {
    const { at, write, move, json, run, contents, rowNumbers } = useCheckedRoot();
    write("old/a.md", "A\n");
    mkdirSync(at("new"));
    useHook("mkdirSync", () => writeFileSync(at("new/a.md"), "other\n"));

    const lines = await errorLines(run(stepOf(move("old/a.md", "new/a.md"))));

    expect(lines).toEqual([`cannot move ${json("old/a.md")} to ${json("new/a.md")}: the target exists`]);
    expect(contents()).toEqual({ new: "directory", "new/a.md": "other\n", old: "directory", "old/a.md": "A\n" });
    expect(rowNumbers()).toEqual([]);
  });

  it("keeps a file that appears in the old folder during the run", async () => {
    const { at, step, run, contents } = useCase19();
    useHook("renameSync", () => writeFileSync(at("old/q/sub/late.md"), "late\n"));

    await run(step);

    expect(contents()).toEqual({
      ...CASE_19_RESULT,
      "old/q": "directory",
      "old/q/sub": "directory",
      "old/q/sub/late.md": "late\n",
    });
  });

  // Case 55
  it("keeps a file that is its own target through a link", async () => {
    const { at, write, move, run, contents, rowNumbers } = useDataRoot();
    write("old/q/a.md", "A\n");
    symlinkSync("old", at("new"));

    await run(stepOf(move("old/q", "new/q")));

    expect(contents()).toEqual({ new: "-> old", old: "directory", "old/q": "directory", "old/q/a.md": "A\n" });
    expect(rowNumbers()).toEqual([1]);
  });

  // The data root of case 56, on a file system that ignores the difference between upper and lower case.
  function useCaseFoldRoot() {
    const root = useCheckedRoot();
    root.write("Old/a.md", "A\n");
    root.write("Old/sub/b.md", "B\n");
    fsMock.foldRoot = root.t;
    onTestFinished(() => {
      fsMock.foldRoot = undefined;
    });
    return { ...root, step: stepOf(root.move("Old", "old")) };
  }

  // Case 56
  it("gives a folder its lower case name in one rename", async () => {
    const { t, step, run, contents, rowNumbers } = useCaseFoldRoot();
    fsMock.calls.length = 0;

    await run(step);

    const calls = [...fsMock.calls];
    expect(calls.filter((name) => name === "renameSync")).toHaveLength(1);
    for (const name of ["copyFileSync", "rmdirSync", "rmSync", "unlinkSync"]) expect(calls).not.toContain(name);
    const names = readdirSync(t);
    expect(names).toContain("old");
    expect(names).not.toContain("Old");
    expect(contents()).toEqual({ old: "directory", "old/a.md": "A\n", "old/sub": "directory", "old/sub/b.md": "B\n" });
    expect(rowNumbers()).toEqual([1]);
  });

  it("names both paths of the move when the rename of one folder fails", async () => {
    const { json, tree, step, run, rowNumbers } = useCaseFoldRoot();
    const before = tree();
    useHook("renameSync", () => {
      throw new Error("rename refused");
    });

    expect(await errorLines(run(step))).toEqual([`cannot move ${json("Old")} to ${json("old")}: rename refused`]);
    expect(tree()).toEqual(before);
    expect(rowNumbers()).toEqual([]);
  });

  it("does not rename one folder that holds a FIFO", async () => {
    const { at, move, conflict, expectRefused, t } = useCaseFoldRoot();
    makeFifo(at("Old/p"));
    await expectRefused([move("Old", "old")], [conflict("Old/p", "old/p", NOT_REGULAR)]);
    expect(readdirSync(t)).toContain("Old");
  });
});

describe("the guard", () => {
  const PROCESS_TEST_MS = 20_000;

  // The data root of case 19 with functions for a second process or a second connection.
  function useGuardedRoot() {
    const root = useCase19();
    // The call log is not in the data root, so it is no part of the contents.
    const callLogPath = join(useTempDir("tasker-layout-calls-"), "calls.log");
    return {
      ...root,
      callLog: () => (existsSync(callLogPath) ? readFileSync(callLogPath, "utf8") : ""),
      startRunner: (holdMs: number) =>
        startFixture("layout-migration-runner.ts", [root.dbPath, root.t, callLogPath, String(holdMs)]),
      // True when another connection can take the write lock at once.
      canLock: () =>
        withRawDatabase(root.dbPath, (db) => {
          db.exec("PRAGMA busy_timeout = 0");
          try {
            db.exec("BEGIN IMMEDIATE");
          } catch (error) {
            if ((error as { errcode?: unknown }).errcode === 5) return false;
            throw error;
          }
          db.exec("ROLLBACK");
          return true;
        }),
    };
  }

  // Case 42
  it(
    "calls a step in only one of two processes",
    async () => {
      const { startRunner, callLog, contents, rowNumbers } = useGuardedRoot();
      const runners = [startRunner(1000), startRunner(1000)];

      const ends = await Promise.all(runners.map(({ exited }) => exited));

      expect(runners.map(({ stderr }) => stderr())).toEqual(["", ""]);
      expect(ends).toEqual([
        { code: 0, signal: null },
        { code: 0, signal: null },
      ]);
      expect(contents()).toEqual(CASE_19_RESULT);
      expect(rowNumbers()).toEqual([1]);
      expect(callLog()).toBe("called\n");
    },
    PROCESS_TEST_MS,
  );

  // Case 43
  it(
    "names the block when another process holds the lock for too long",
    async () => {
      const { db, dbPath, step, run, tree, contents, rowNumbers, canLock } = useGuardedRoot();
      const before = tree();
      db.exec("PRAGMA busy_timeout = 50");
      await startWriteLockHolder(dbPath, 2000);

      const error = await failureOf(run(step), Error);

      expect(errorMessage(error)).toMatch(/^another process blocks the layout migration or the database: ./);
      expect(error).toMatchObject({ cause: { errcode: 5 } });
      expect(step).not.toHaveBeenCalled();
      expect(tree()).toEqual(before);
      expect(rowNumbers()).toEqual([]);

      await waitUntil(canLock, 10_000, "the holder still has the lock");
      await run(step);
      expect(contents()).toEqual(CASE_19_RESULT);
      expect(rowNumbers()).toEqual([1]);
    },
    PROCESS_TEST_MS,
  );

  // Case 44
  it(
    "runs the step again after its process died",
    async () => {
      const { startRunner, callLog, step, run, contents, rowNumbers } = useGuardedRoot();
      const runner = startRunner(60_000);
      await waitUntil(() => callLog() === "called\n", 10_000, "the runner did not call the step");
      process.kill(runner.pid, "SIGKILL");
      expect(await runner.exited).toEqual({ code: null, signal: "SIGKILL" });
      expect(rowNumbers()).toEqual([]);

      await run(step);

      expect(step).toHaveBeenCalledTimes(1);
      expect(contents()).toEqual(CASE_19_RESULT);
      expect(rowNumbers()).toEqual([1]);
    },
    PROCESS_TEST_MS,
  );

  it(
    "waits for another process that releases the lock in time",
    async () => {
      const { dbPath, step, run, contents, rowNumbers, canLock } = useGuardedRoot();
      await startWriteLockHolder(dbPath, 1000);
      expect(canLock()).toBe(false);

      await run(step);

      expect(contents()).toEqual(CASE_19_RESULT);
      expect(rowNumbers()).toEqual([1]);
    },
    PROCESS_TEST_MS,
  );

  it("holds the write lock during the call of a step", async () => {
    const { move, run, canLock } = useGuardedRoot();
    const seen: boolean[] = [];

    await run(() => {
      seen.push(canLock());
      return [move("old/q", "new/questions")];
    });

    expect(seen).toEqual([false]);
    expect(canLock()).toBe(true);
  });

  it("holds the write lock while a step waits", async () => {
    const { move, runWithContext, canLock } = useGuardedRoot();
    const seen: boolean[] = [];

    await runWithContext(async () => {
      seen.push(canLock());
      await Promise.resolve();
      seen.push(canLock());
      return [move("old/q", "new/questions")];
    });

    expect(seen).toEqual([false, false]);
    expect(canLock()).toBe(true);
  });
});
