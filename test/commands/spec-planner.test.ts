import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import * as fs from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { commands } from "../../src/commands/index.js";
import type { RegisterCommand } from "../../src/cli.js";
import { specPlanner } from "../../src/commands/spec-planner.js";
import { openHerdrTab, startHerdrSession } from "../../src/herdr/tabs.js";
import type { Milestone } from "../../src/issues/milestone.js";
import type { LayoutStep } from "../../src/store/layout-steps.js";
import { milestonePlannerLayout, roleDatabasePath } from "../../src/store/layout.js";
import { milestoneSlug, repoSlug } from "../../src/issue-key/path-slug.js";
import { runGit } from "../../src/vcs/git/run.js";
import { makeGitOrigin, writeFakeGit } from "../helpers/git.js";
import {
  ageFile,
  treeSnapshot,
  useProcessEnv,
  useTempDir,
  useTempFile,
  writeFileWithParents,
} from "../helpers/temp.js";
import { logLine, pathWithFirst, readArgLog, writeFakeCommand } from "../helpers/fake-commands.js";
import { fakeGh, type FakeGhAnswer, ghTokenAnswer, githubMilestonesAnswer } from "../helpers/fake-gh.js";
import { runCommand } from "../helpers/cli.js";
import {
  completeSessions,
  expectSameConfigFile,
  missingEntries,
  refusedStartValues,
  sessionRole,
  useDataRootConfig,
  useOneRepoConfig,
  validConfig,
} from "../helpers/config.js";
import {
  codexArgs,
  expectedCall,
  expectedNameCommand,
  herdrScriptsDir,
  SESSION_ID_ARGS,
  sessionIdOf,
  UUID,
} from "../helpers/herdr.js";
import { endNewestSpecPlanner, openPlannerStoreAt, withPlannerStoreAt } from "../helpers/planner-store.js";
import { readPromptFields } from "../helpers/prompt-blocks.js";
import { EMPTY_STATE_TABLE, writeQuestion } from "../helpers/question-files.js";
import {
  layoutStepRows,
  makeOldPlannerDatabase,
  NO_START_VALUES,
  oldPlannerTables,
  roleDatabaseTables,
  startValueColumns,
  storedStartValues,
  tableNames,
  withRawDatabase,
} from "../helpers/store.js";
import { firstSpecPlannerPrompt } from "../helpers/prompt-templates.js";
import { commandsInHelp } from "../skill-coverage.js";

const STATE_TABLE_WITH_ROW = `${EMPTY_STATE_TABLE}| sp-1.1 | open |\n`;

// The model and the effort of spec-planner in completeSessions().
const MODEL_ARGS = ["--model", "haiku", "--effort", "max"];

// The name and the options of each form of a start.
const START_FORMS: [string, string[]][] = [
  ["the current terminal", []],
  ["--new-tab", ["--new-tab"]],
  ["--no-session", ["--no-session"]],
];

const renameBoundary = vi.hoisted(() => ({ callback: null as null | ((source: string, destination: string) => void) }));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    renameSync(source: fs.PathLike, destination: fs.PathLike) {
      renameBoundary.callback?.(String(source), String(destination));
      actual.renameSync(source, destination);
    },
  };
});

// The layout steps of the test. Without a value, the commands run the real steps.
const testSteps = vi.hoisted(() => ({ list: undefined as readonly LayoutStep[] | undefined }));

vi.mock("../../src/store/layout-steps.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/store/layout-steps.js")>();
  return {
    ...actual,
    get layoutSteps() {
      return testSteps.list ?? actual.layoutSteps;
    },
  };
});

vi.mock("../../src/herdr/tabs.js", () => ({
  closeHerdrTab: vi.fn(),
  openHerdrTab: vi.fn(),
  startHerdrSession: vi.fn(),
}));

const runSpecPlanner = (...args: string[]) => runCommand(commands, "spec-planner", ...args);

async function runSpecPlannerWithSessionObserver(args: string[], observe: (session: boolean | undefined) => void) {
  const observedSpecPlanner: RegisterCommand = (program, io) => {
    specPlanner(program, io);
    program.hook("preAction", (_thisCommand, actionCommand) => {
      observe(actionCommand.opts().session as boolean | undefined);
    });
  };
  return runCommand(observedSpecPlanner, "spec-planner", ...args);
}

function expectNoFinalTempFiles(folder: string): void {
  const leftovers = fs.readdirSync(folder).filter((name) => name.startsWith(".final.") && name.endsWith(".tmp"));
  expect(leftovers).toEqual([]);
}

function readSingleClaudeCall(argLog: string): string[] {
  const calls = readArgLog(argLog);
  expect(calls).toHaveLength(1);
  return calls[0];
}

function planConfig(remote: string, addRepo?: (repos: Record<string, unknown>) => void) {
  const config = validConfig();
  config.repos.tasker.remote = remote;
  config.repos.tasker.sessions = completeSessions();
  addRepo?.(config.repos);
  return useDataRootConfig(config);
}

async function inFolder<T>(folder: string, run: () => Promise<T>): Promise<T> {
  const before = process.cwd();
  process.chdir(folder);
  try {
    return await run();
  } finally {
    process.chdir(before);
  }
}

async function withGitOriginFolder<T>(
  origin: Awaited<ReturnType<typeof makeGitOrigin>>,
  run: (originPath: string) => Promise<T>,
): Promise<T> {
  try {
    return await inFolder(join(origin.dir, "work"), () => run(origin.path));
  } finally {
    origin.remove();
  }
}

function specPlannerRecord(dataRoot: string, initialName: string, repoKey = "tasker") {
  return withPlannerStoreAt(dataRoot, (store) => store.findSpecPlanner(repoKey, initialName));
}

function setHerdrStubs() {
  vi.mocked(openHerdrTab).mockReset();
  vi.mocked(startHerdrSession).mockReset();
}

function useNewTabFixture(initialName: string, paneId: string | null = "w11:p20") {
  const config = validConfig();
  config.repos.tasker.sessions = completeSessions();
  const fixture = useDataRootConfig(config);
  const bin = useTempDir("tasker-spec-planner-new-tab-bin-");
  const terminalMarker = join(bin, "terminal.called");
  writeFakeCommand(bin, "claude", `printf called > '${terminalMarker}'`);
  useProcessEnv({
    HERDR_PANE_ID: paneId ?? undefined,
    HERDR_TAB_ID: "old-tab",
    HERDR_WORKSPACE_ID: "old-workspace",
    PATH: pathWithFirst(bin, process.env),
  });
  return {
    ...fixture,
    terminalMarker,
    layout: milestonePlannerLayout(fixture.dataRoot, repoSlug("tasker"), initialName, 1),
  };
}

function useTerminalFixture(
  options: {
    repoKey?: string;
    sessions?: Record<string, unknown>;
    // The issueTracker of each other repo. Such a repo copies the base repo and has its own remote.
    otherRepos?: Record<string, Record<string, unknown>>;
  } = {},
) {
  const repoKey = options.repoKey ?? "tasker";
  const config = validConfig();
  const repo = config.repos.tasker;
  if (repoKey !== "tasker") {
    config.repos[repoKey] = repo;
    delete config.repos.tasker;
  }
  config.repos[repoKey].sessions = "sessions" in options ? options.sessions : completeSessions();
  for (const [key, issueTracker] of Object.entries(options.otherRepos ?? {})) {
    config.repos[key] = { ...config.repos[repoKey], remote: `git@example.com:${key}.git`, issueTracker };
  }
  const fixture = useDataRootConfig(config);
  const bin = useTempDir("tasker-spec-planner-terminal-bin-");
  const argLog = join(bin, "claude.args");
  const piArgLog = join(bin, "pi.args");
  const codexArgLog = join(bin, "codex.args");
  writeFakeCommand(bin, "claude", logLine(argLog));
  writeFakeCommand(bin, "pi", logLine(piArgLog));
  writeFakeCommand(bin, "codex", logLine(codexArgLog));
  useProcessEnv({
    HERDR_PANE_ID: "w11:p20",
    HERDR_TAB_ID: "old-tab",
    HERDR_WORKSPACE_ID: "old-workspace",
    PATH: pathWithFirst(bin, process.env),
  });
  return { ...fixture, repoKey, argLog, piArgLog, codexArgLog };
}

function useSayHiFixture(options: Pick<NonNullable<Parameters<typeof useTerminalFixture>[0]>, "otherRepos"> = {}) {
  const fixture = useTerminalFixture({ ...options, repoKey: "codeguru42/tasker" });
  useProcessEnv({ HERDR_PANE_ID: "w1:p1" });
  const milestone = join(fixture.dataRoot, "codeguru42-tasker", "say-hi-now");
  const planner = join(milestone, "spec-planners", "1");
  return {
    ...fixture,
    milestone,
    planner,
    // The start prompt of the first spec planner.
    prompt: () =>
      firstSpecPlannerPrompt({
        repoKey: fixture.repoKey,
        initialName: "Say hi now",
        milestoneSlug: "say-hi-now",
        folder: planner,
      }),
    start: () => runSpecPlanner("start", "Say hi now", "--repo", fixture.repoKey, "--no-session"),
  };
}

// The milestone folder of "Spec Work", with a fake assistant and a fake herdr.
function useSpecWork() {
  setHerdrStubs();
  vi.mocked(openHerdrTab).mockResolvedValue({ tabId: "w1:t9", paneId: "w1:p9" });
  vi.mocked(startHerdrSession).mockResolvedValue(undefined);
  const { dataRoot, repoKey, argLog } = useTerminalFixture({ repoKey: "codeguru42/tasker" });
  const specPlanners = join(dataRoot, "codeguru42-tasker", "spec-work", "spec-planners");
  return {
    dataRoot,
    repoKey,
    argLog,
    specPlanners,
    tables: () => roleDatabaseTables(roleDatabasePath(dataRoot)),
    start: (name: string, ...options: string[]) => runSpecPlanner("start", name, "--repo", repoKey, ...options),
    run: (command: "approve" | "end", name: string, ...options: string[]) =>
      runSpecPlanner(command, name, "--repo", repoKey, ...options),
  };
}

// Each subfolder that a start makes in the numbered folder.
function startFolders(layout: ReturnType<typeof milestonePlannerLayout>): string[] {
  return ["spec", "drafts", "proposals", "questions", "decisions", "writer", "final"].map((name) =>
    join(layout.specPlanner.root, name),
  );
}

// Each start with the columns of its role. The id is the ID of the start.
function plannerRows(dataRoot: string) {
  const dbPath = roleDatabasePath(dataRoot);
  if (!existsSync(dbPath)) throw new Error(`role database does not exist: ${dbPath}`);
  const { roles, roleSessions } = roleDatabaseTables(dbPath);
  return roleSessions.map((session) => ({ ...roles.find((role) => role.id === session.role_id), ...session }));
}

describe("spec-planner end", () => {
  const initialName = "M32 — Initial Planner";
  const repoKey = "codeguru42/tasker";
  const endConfig = (remote = "remote", kind?: "claude" | "pi") =>
    planConfig(remote, (repos) => {
      if (kind) {
        (repos.tasker as { sessions?: unknown }).sessions = completeSessions({ "spec-planner": kind });
      }
      repos[repoKey] = repos.tasker;
      delete repos.tasker;
    });

  it("lists end in group and child help", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const fixture = endConfig();
    const group = await runSpecPlanner("--help");
    const child = await runSpecPlanner("end", "--help");
    expect(group.out).toContain("start");
    expect(group.out).toContain("end");
    expect(child.out).toContain("<initial name>");
    expect(child.out).toContain("--repo");
    expect(group.code).toBe(0);
    expect(child.code).toBe(0);
    expect(existsSync(fixture.dataRoot)).toBe(false);
  });

  it.each(["claude", "pi"] as const)("ends the spec planner for %s without starting a session", async (kind) => {
    const bin = useTempDir("tasker-spec-planner-end-bin-");
    const claudeLog = join(bin, "claude.args");
    const piLog = join(bin, "pi.args");
    const herdrLog = join(bin, "herdr.args");
    writeFakeCommand(bin, "claude", logLine(claudeLog));
    writeFakeCommand(bin, "pi", logLine(piLog));
    writeFakeCommand(bin, "herdr", logLine(herdrLog));
    useProcessEnv({ HERDR_PANE_ID: undefined, PATH: pathWithFirst(bin, process.env) });
    setHerdrStubs();
    const fixture = endConfig(undefined, kind);
    await seedSpecPlanner(fixture.dataRoot, repoKey, initialName);
    const result = await runSpecPlanner("end", initialName, "--repo", repoKey, "--force");
    expect(result).toEqual({
      code: 0,
      out: `Ended spec planner 1 for ${repoKey} ${JSON.stringify(initialName)}.\n`,
      err: "",
    });
    expect(plannerRows(fixture.dataRoot).map((row) => row.ended)).toEqual([1]);
    expect(await specPlannerRecord(fixture.dataRoot, initialName, repoKey)).toMatchObject({ ended: true });
    expect(readArgLog(claudeLog)).toEqual([]);
    expect(readArgLog(piLog)).toEqual([]);
    expect(readArgLog(herdrLog)).toEqual([]);
    expect(openHerdrTab).not.toHaveBeenCalled();
    expect(startHerdrSession).not.toHaveBeenCalled();
  });

  it("gives the same line for a second end and leaves the rows unchanged", async () => {
    const fixture = endConfig();
    await seedSpecPlanner(fixture.dataRoot, repoKey, initialName);
    const first = await runSpecPlanner("end", initialName, "--repo", repoKey, "--force");
    const rows = plannerRows(fixture.dataRoot);
    const second = await runSpecPlanner("end", initialName, "--repo", repoKey, "--force");
    const line = `Ended spec planner 1 for ${repoKey} ${JSON.stringify(initialName)}.\n`;
    expect(first).toEqual({ code: 0, out: line, err: "" });
    expect(second).toEqual({ code: 0, out: line, err: "" });
    expect(plannerRows(fixture.dataRoot)).toEqual(rows);
  });

  it("ends the planner for the repo that matches the origin", async () => {
    const origin = await makeGitOrigin();
    await withGitOriginFolder(origin, async (originPath) => {
      const fixture = endConfig(originPath);
      await seedSpecPlanner(fixture.dataRoot, repoKey, initialName);

      const result = await runSpecPlanner("end", initialName, "--force");

      expect(result).toEqual({
        code: 0,
        out: `Ended spec planner 1 for ${repoKey} ${JSON.stringify(initialName)}.\n`,
        err: "",
      });
      expect(await specPlannerRecord(fixture.dataRoot, initialName, repoKey)).toMatchObject({ ended: true });
    });
  });

  it("does not change the database when no repo matches the origin", async () => {
    const origin = await makeGitOrigin();
    await withGitOriginFolder(origin, async (originPath) => {
      const fixture = endConfig(`file://${originPath}`);
      await seedSpecPlanner(fixture.dataRoot, repoKey, initialName);
      const dbPath = roleDatabasePath(fixture.dataRoot);
      const before = readFileSync(dbPath);

      const result = await runSpecPlanner("end", initialName);

      expect(result).toEqual({
        code: 1,
        out: "",
        err: "no configured repo matches the URL of origin; pass --repo <key>\n",
      });
      expect(readFileSync(dbPath)).toEqual(before);
    });
  });

  it("ends the newest matching planner number", async () => {
    const fixture = endConfig();
    await seedSpecPlanner(fixture.dataRoot, repoKey, initialName, { ended: true });
    await seedSpecPlanner(fixture.dataRoot, repoKey, initialName, { number: 2 });

    const result = await runSpecPlanner("end", initialName, "--repo", repoKey, "--force");

    expect(result).toEqual({
      code: 0,
      out: `Ended spec planner 2 for ${repoKey} ${JSON.stringify(initialName)}.\n`,
      err: "",
    });
    expect(await specPlannerRecord(fixture.dataRoot, initialName, repoKey)).toMatchObject({ number: 2, ended: true });
  });

  it.each([
    { mode: "absent", name: initialName },
    { mode: "empty", name: "" },
    { mode: "plural", name: "Spec Works" },
    { mode: "collision", name: "Spec--Work" },
  ])("requires an exact name ($mode)", async ({ mode, name }) => {
    const fixture = endConfig();
    if (mode !== "absent") await seedSpecPlanner(fixture.dataRoot, repoKey, "Spec Work");
    const before = existsSync(fixture.dataRoot) ? readFileSync(roleDatabasePath(fixture.dataRoot)) : undefined;
    const result = await runSpecPlanner("end", name, "--repo", repoKey);
    expect(result).toEqual({
      code: 1,
      out: "",
      err: `no spec planner exists for repo ${repoKey} and initial name ${JSON.stringify(name)}\n`,
    });
    if (mode === "absent") {
      expect(plannerRows(fixture.dataRoot)).toEqual([]);
    } else {
      expect(readFileSync(roleDatabasePath(fixture.dataRoot))).toEqual(before);
    }
  });

  it("uses the found row's stored slug", async () => {
    const fixture = endConfig();
    await seedSpecPlanner(fixture.dataRoot, repoKey, initialName, { slug: "stored-slug" });
    const result = await runSpecPlanner("end", initialName, "--repo", repoKey, "--force");
    expect(result.code).toBe(0);
    expect(await specPlannerRecord(fixture.dataRoot, initialName, repoKey)).toMatchObject({
      slug: "stored-slug",
      ended: true,
    });
  });

  it("rejects an unknown repo before opening a corrupt database", async () => {
    const fixture = endConfig();
    mkdirSync(fixture.dataRoot, { recursive: true });
    const db = roleDatabasePath(fixture.dataRoot);
    writeFileSync(db, "not sqlite");
    const before = readFileSync(db);
    const result = await runSpecPlanner("end", initialName, "--repo", "nope");
    expect(result).toEqual({ code: 1, out: "", err: "repo key not found: nope\n" });
    expect(readFileSync(db)).toEqual(before);
  });

  it("reports an unreadable role database", async () => {
    const fixture = endConfig();
    mkdirSync(fixture.dataRoot, { recursive: true });
    writeFileSync(roleDatabasePath(fixture.dataRoot), "not sqlite");
    const before = treeSnapshot(fixture.dataRoot);
    const result = await runSpecPlanner("end", initialName, "--repo", repoKey);
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toContain("file is not a database");
    expect(readFileSync(roleDatabasePath(fixture.dataRoot))).toEqual(Buffer.from("not sqlite"));
    expect(treeSnapshot(fixture.dataRoot).map(({ path, type, size }) => ({ path, type, size }))).toEqual(
      before.map(({ path, type, size }) => ({ path, type, size })),
    );
  });
});

async function seedSpecPlanner(
  dataRoot: string,
  repoKey: string,
  initialName: string,
  change: { ended?: boolean; number?: number; slug?: string } = {},
) {
  const slug = change.slug ?? milestoneSlug(initialName);
  await withPlannerStoreAt(dataRoot, (store) => {
    store.insertSpecPlanner({
      repoKey,
      slug,
      initialName,
      number: change.number ?? 1,
      tabId: null,
      paneId: null,
      parentPaneId: null,
    });
    if (change.ended) endNewestSpecPlanner(store, repoKey, slug);
  });
  return slug;
}

function expectOpenBeforeInsert(
  dataRoot: string,
  initialName: string,
  events: string[],
  currentFolder: string,
  rejectWith?: string,
) {
  vi.mocked(openHerdrTab).mockImplementation(async (input) => {
    events.push("open");
    expect(input).toEqual({
      workspaceId: "w11",
      cwd: currentFolder,
      label: `spec-planner-${milestoneSlug(initialName)}`,
    });
    expect(existsSync(milestonePlannerLayout(dataRoot, "tasker", initialName, 1).specPlanner.spec)).toBe(true);
    expect(await specPlannerRecord(dataRoot, initialName)).toBeUndefined();
    if (rejectWith !== undefined) throw new Error(rejectWith);
    return { tabId: "t9", paneId: "p20" };
  });
}

describe("spec-planner start", () => {
  it("lists start in group help", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });

    const result = await runSpecPlanner("--help");

    expect(result.code).toBe(0);
    expect(result.out).toContain("Usage: tasker spec-planner");
    expect(result.out).toContain("start");
  });

  it("says in the help that --report-to gets the ack and the reports", async () => {
    const result = await runSpecPlanner("start", "--help");

    expect(result.out).toMatch(/--report-to <pane-id>\s+Send the ack and the reports to this herdr pane/);
  });

  it("says in the help that --points gives the file with the points to add", async () => {
    const result = await runSpecPlanner("start", "--help");

    expect(result.out).toMatch(/--points <file>\s+Give the spec planner this file with the points to add/);
  });

  it("lists the start options in child help", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });

    const result = await runSpecPlanner("start", "--help");

    expect(result.code).toBe(0);
    expect(result.out).toContain("--repo");
    expect(result.out).toContain("--report-to");
    expect(result.out).toMatch(/--no-session\s+Print the start prompt without starting a session/);
  });

  it.each([
    ["before the name", ["start", "--no-session", "M32 — Initial Planner", "--repo", "codeguru42/tasker"]],
    ["after the name", ["start", "M32 — Initial Planner", "--no-session", "--repo", "codeguru42/tasker"]],
  ])("parses --no-session %s through the real action", async (_position, args) => {
    setHerdrStubs();
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    const observed: (boolean | undefined)[] = [];

    const result = await runSpecPlannerWithSessionObserver(args, (session) => observed.push(session));

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    const layout = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), "M32 — Initial Planner", 1);
    expect(result.out).toBe(
      firstSpecPlannerPrompt({
        repoKey: fixture.repoKey,
        initialName: "M32 — Initial Planner",
        milestoneSlug: "m32-initial-planner",
        folder: layout.specPlanner.root,
      }),
    );
    expect(observed).toEqual([false]);
    expect(readArgLog(fixture.argLog)).toEqual([]);
    expect(vi.mocked(openHerdrTab)).not.toHaveBeenCalled();
    expect(vi.mocked(startHerdrSession)).not.toHaveBeenCalled();
    expect(plannerRows(fixture.dataRoot)).toMatchObject([
      {
        repo_key: fixture.repoKey,
        initial_name: "M32 — Initial Planner",
        spec_planner_number: 1,
        tab_id: "old-tab",
        pane_id: "w11:p20",
      },
    ]);
  });

  it("parses the default session value through the real action", async () => {
    const fixture = useTerminalFixture();
    const observed: (boolean | undefined)[] = [];

    const result = await runSpecPlannerWithSessionObserver(
      ["start", "M32 — Initial Planner", "--repo", "tasker"],
      (session) => observed.push(session),
    );

    expect(result.code).toBe(0);
    expect(observed).toEqual([true]);
    expect(readSingleClaudeCall(fixture.argLog)).toContain("-n");
  });

  it("prints the prompt with a report pane without launching", async () => {
    setHerdrStubs();
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    const result = await runSpecPlanner(
      "start",
      "M32 — Initial Planner",
      "--repo",
      fixture.repoKey,
      "--no-session",
      "--report-to",
      "w11:pG",
    );
    const row = plannerRows(fixture.dataRoot)[0];
    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ report_pane_id: "w11:pG", tab: null });
    expect(row).toMatchObject({ report_pane_id: "w11:pG", tab_id: "old-tab", pane_id: "w11:p20" });
    expect(readArgLog(fixture.argLog)).toEqual([]);
    expect(openHerdrTab).not.toHaveBeenCalled();
    expect(startHerdrSession).not.toHaveBeenCalled();
  });

  it("prints the exact prompt and starts no session", async () => {
    setHerdrStubs();
    const fixture = useTerminalFixture();
    const result = await runSpecPlanner("start", "M32 — Initial Planner", "--repo", fixture.repoKey, "--no-session");
    const layout = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), "M32 — Initial Planner", 1);
    expect(result).toMatchObject({ code: 0, err: "" });
    expect(result.out).toBe(
      firstSpecPlannerPrompt({
        repoKey: fixture.repoKey,
        initialName: "M32 — Initial Planner",
        milestoneSlug: "m32-initial-planner",
        folder: layout.specPlanner.root,
      }),
    );
    expect(plannerRows(fixture.dataRoot)).toHaveLength(1);
    expect(readArgLog(fixture.argLog)).toEqual([]);
    expect(openHerdrTab).not.toHaveBeenCalled();
    expect(startHerdrSession).not.toHaveBeenCalled();
  });

  it("prints the next planner number after an ended planner", async () => {
    setHerdrStubs();
    const fixture = useTerminalFixture();
    const name = "M32 — Initial Planner";
    const slug = await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, name, { ended: true });
    const oldLayout = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), name, 1);
    const approved = useTempDir("tasker-approved-spec-");
    const bytes = Buffer.from("approved spec\r\n");
    writeFileSync(join(approved, "spec.md"), bytes);
    mkdirSync(dirname(oldLayout.specPlanners.approvedSpecLink), { recursive: true });
    symlinkSync(approved, oldLayout.specPlanners.approvedSpecLink, "dir");
    const next = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), name, 2);
    const result = await runSpecPlanner("start", name, "--repo", fixture.repoKey, "--no-session");
    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ spec_planner_number: 2 });
    expect(plannerRows(fixture.dataRoot)).toMatchObject([
      { spec_planner_number: 1, ended: 1 },
      { spec_planner_number: 2, ended: 0, milestone_slug: slug },
    ]);
    expect(readFileSync(join(next.specPlanner.spec, "spec.md"))).toEqual(bytes);
    for (const folder of startFolders(next)) expect(existsSync(folder)).toBe(true);
    expect(readArgLog(fixture.argLog)).toEqual([]);
    expect(openHerdrTab).not.toHaveBeenCalled();
    expect(startHerdrSession).not.toHaveBeenCalled();
  });

  // Case 7, the folders
  it("makes each subfolder of the numbered folder under the milestone slug", async () => {
    const { milestone, planner, start } = useSayHiFixture();

    const result = await start();

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(fs.readdirSync(planner).sort()).toEqual([
      "decisions",
      "drafts",
      "final",
      "proposals",
      "questions",
      "spec",
      "writer",
    ]);
    expect(existsSync(join(milestone, "ticket-planner"))).toBe(false);
    expect(fs.readdirSync(join(milestone, "spec-planners"))).toEqual(["1"]);
  });

  // Case 7, the prompt field
  it("gives the milestone slug in the start prompt", async () => {
    const { start } = useSayHiFixture();

    const result = await start();

    expect(result).toMatchObject({ code: 0, err: "" });
    const fields = readPromptFields(result.out);
    expect(fields).toMatchObject({ milestone_slug: "say-hi-now" });
    expect(fields).not.toHaveProperty("planner_slug");
  });

  // Case 49
  it("adds the layout step table to a version 1 database and puts the old slug in lower case", async () => {
    const { dataRoot, repoKey, start } = useSayHiFixture();
    const oldPath = makeOldPlannerDatabase(dataRoot, 1, [
      { repoKey, slug: "Spec-Work", initialName: "Spec Work", number: 3, tabId: "T1", paneId: "P1" },
    ]);
    const [old] = oldPlannerTables(oldPath).starts;

    const result = await start();

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(withRawDatabase(roleDatabasePath(dataRoot), tableNames)).toContain("layout_steps");
    const rows = plannerRows(dataRoot);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      id: old.id,
      repo_key: old.repo_key,
      milestone_slug: "spec-work",
      initial_name: old.initial_name,
      spec_planner_number: old.number,
      tab_id: old.tab_id,
      pane_id: old.pane_id,
      report_pane_id: null,
      started_at: null,
      ended: 0,
    });
    expect(rows[1]).toMatchObject({
      initial_name: "Say hi now",
      milestone_slug: "say-hi-now",
      spec_planner_number: 1,
    });
  });

  it("keeps quotes and a backslash in the prompt name", async () => {
    setHerdrStubs();
    const fixture = useTerminalFixture();
    const name = 'Say "hi" \\ now';
    const result = await runSpecPlanner("start", name, "--repo", fixture.repoKey, "--no-session");
    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ initial_name: name, milestone_slug: "say-hi-now" });
    expect(plannerRows(fixture.dataRoot)).toMatchObject([{ initial_name: name }]);
    expect(readArgLog(fixture.argLog)).toEqual([]);
    expect(openHerdrTab).not.toHaveBeenCalled();
    expect(startHerdrSession).not.toHaveBeenCalled();
  });

  it("rejects a missing name before creating the data root", async () => {
    setHerdrStubs();
    const fixture = useTerminalFixture();
    const result = await runSpecPlanner("start", "--repo", fixture.repoKey, "--no-session");
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toMatch(/^error: missing required argument/);
    expect(existsSync(fixture.dataRoot)).toBe(false);
    expect(readArgLog(fixture.argLog)).toEqual([]);
  });

  it("rejects unknown options before creating the data root", async () => {
    setHerdrStubs();
    const fixture = useTerminalFixture();
    const result = await runSpecPlanner(
      "start",
      "M32 — Initial Planner",
      "--repo",
      fixture.repoKey,
      "--no-session",
      "--bogus",
    );
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toContain("error: unknown option '--bogus'");
    expect(existsSync(fixture.dataRoot)).toBe(false);
    expect(readArgLog(fixture.argLog)).toEqual([]);
  });

  it("uses the last repo option", async () => {
    setHerdrStubs();
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    const result = await runSpecPlanner(
      "start",
      "M32 — Initial Planner",
      "--repo",
      "nope",
      "--repo",
      fixture.repoKey,
      "--no-session",
    );
    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ repo_key: fixture.repoKey });
    expect(plannerRows(fixture.dataRoot)).toMatchObject([{ repo_key: fixture.repoKey }]);
  });

  it("shows help without creating the data root", async () => {
    setHerdrStubs();
    const fixture = useTerminalFixture();
    const result = await runSpecPlanner("start", "--no-session", "--help");
    expect(result.code).toBe(0);
    expect(result.out).toContain("Usage: tasker spec-planner start");
    expect(result.out).toContain("--no-session");
    expect(result.out).not.toContain("```json");
    expect(result.err).toBe("");
    expect(existsSync(fixture.dataRoot)).toBe(false);
    expect(readArgLog(fixture.argLog)).toEqual([]);
  });

  it("rejects extra arguments after the separator", async () => {
    setHerdrStubs();
    const fixture = useTerminalFixture();
    const result = await runSpecPlanner("start", "--no-session", "M33 — Next", "--", "--new-tab");
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toMatch(/^error: too many arguments/);
    expect(existsSync(fixture.dataRoot)).toBe(false);
    expect(readArgLog(fixture.argLog)).toEqual([]);
  });

  it("requires HERDR_PANE_ID for a prompt-only start", async () => {
    setHerdrStubs();
    const fixture = useTerminalFixture();
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const result = await runSpecPlanner("start", "M32 — Initial Planner", "--repo", fixture.repoKey, "--no-session");
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toContain("HERDR_PANE_ID");
    expect(existsSync(fixture.dataRoot)).toBe(false);
    expect(readArgLog(fixture.argLog)).toEqual([]);
  });

  it.each(["--help", "-h"])("shows help when %s occupies the name position with --no-session", async (helpArg) => {
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const result = await runSpecPlanner("start", helpArg, "--no-session");

    expect(result.code).toBe(0);
    expect(result.out).toContain("Usage: tasker spec-planner start");
    expect(result.out).not.toContain("```json");
  });

  it.each(["w11", "w11:", ":pG", "w11:pG:x", "w11: pG"])("rejects malformed --report-to value %j", async (reportTo) => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const fixture = useTerminalFixture();

    const result = await runSpecPlanner("start", "M32 — Initial Planner", "--repo", "tasker", "--report-to", reportTo);

    expect(result.code).toBe(1);
    expect(result.err).toContain(`--report-to`);
    expect(result.err).toContain(reportTo);
    expect(existsSync(fixture.dataRoot)).toBe(false);
    expect(readArgLog(fixture.argLog)).toEqual([]);
  });

  it("starts a terminal planner with the configured model and exact prompt fields", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    const initialName = "M32 — Initial Planner";

    const result = await runSpecPlanner("start", initialName, "--repo", fixture.repoKey);

    expect(result.code).toBe(0);
    const args = readSingleClaudeCall(fixture.argLog);
    expect(args.slice(0, -1)).toEqual(
      expectedCall(["-n", "spec-planner-m32-initial-planner", ...SESSION_ID_ARGS, ...MODEL_ARGS]),
    );
    const prompt = args.at(-1)!;
    expect(readPromptFields(prompt)).toEqual({
      repo_key: "codeguru42/tasker",
      initial_name: initialName,
      milestone_slug: "m32-initial-planner",
      spec_planner_number: 1,
      spec_planner_folder: `${milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 1).specPlanner.root}${sep}`,
      follow_up_spec_planner: false,
      tab: null,
      report_pane_id: null,
      scripts_dir: herdrScriptsDir,
      points_path: null,
      subagent_overrides: null,
      name_command: null,
    });
    const layout = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 1);
    for (const folder of startFolders(layout)) {
      expect(existsSync(folder)).toBe(true);
    }
    expect(plannerRows(fixture.dataRoot)).toMatchObject([
      {
        repo_key: fixture.repoKey,
        initial_name: initialName,
        milestone_slug: "m32-initial-planner",
        spec_planner_number: 1,
        tab_id: "old-tab",
        pane_id: "w11:p20",
        report_pane_id: null,
      },
    ]);
  });

  it("stores the requested report pane in the row and terminal prompt", async () => {
    const fixture = useTerminalFixture();

    const result = await runSpecPlanner("start", "M32 — Initial Planner", "--repo", "tasker", "--report-to", "w11:pG");

    expect(result.code).toBe(0);
    const args = readSingleClaudeCall(fixture.argLog);
    expect(readPromptFields(args.at(-1)!)).toMatchObject({ report_pane_id: "w11:pG" });
    expect(plannerRows(fixture.dataRoot)).toMatchObject([{ report_pane_id: "w11:pG" }]);
  });

  it("rejects an unknown repo before creating the data root or launching", async () => {
    const fixture = useTerminalFixture();

    const result = await runSpecPlanner("start", "M32 — Initial Planner", "--repo", "nope");

    expect(result.code).toBe(1);
    expect(result.err).toContain("repo key not found: nope");
    expect(existsSync(fixture.dataRoot)).toBe(false);
    expect(readArgLog(fixture.argLog)).toEqual([]);
  });

  it("copies files from an approved spec into the next numbered folder", async () => {
    const fixture = useTerminalFixture();
    const initialName = "M33 — Approved Planner";
    const slug = await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, initialName, { ended: true });
    const previous = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 1);
    const next = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 2);
    const approvedTarget = useTempDir("tasker-approved-spec-target-");
    const approvedBytes = Buffer.from("approved spec\r\n");
    writeFileSync(join(approvedTarget, "spec.md"), approvedBytes);
    const outsideFile = join(useTempDir("tasker-approved-spec-file-"), "linked.md");
    writeFileSync(outsideFile, "linked file");
    mkdirSync(dirname(previous.specPlanners.approvedSpecLink), { recursive: true });
    symlinkSync(approvedTarget, previous.specPlanners.approvedSpecLink, "dir");
    symlinkSync(outsideFile, join(approvedTarget, "linked.md"));
    mkdirSync(join(approvedTarget, "nested"));
    writeFileSync(join(approvedTarget, "nested", "ignored.md"), "ignored");

    const result = await runSpecPlanner("start", initialName, "--repo", fixture.repoKey);

    expect(result.code).toBe(0);
    expect(readFileSync(join(next.specPlanner.spec, "spec.md"))).toEqual(approvedBytes);
    expect(existsSync(join(next.specPlanner.spec, "linked.md"))).toBe(false);
    expect(existsSync(join(next.specPlanner.spec, "nested"))).toBe(false);
    for (const folder of startFolders(next)) {
      expect(existsSync(folder)).toBe(true);
    }
    expect(readPromptFields(readSingleClaudeCall(fixture.argLog).at(-1)!)).toMatchObject({
      spec_planner_number: 2,
      spec_planner_folder: `${next.specPlanner.root}${sep}`,
    });
    expect(plannerRows(fixture.dataRoot)).toMatchObject([
      { milestone_slug: slug, initial_name: initialName, spec_planner_number: 1 },
      { milestone_slug: slug, initial_name: initialName, spec_planner_number: 2 },
    ]);
  });

  it("starts spec planner 2 with an empty spec folder after an end with no approval", async () => {
    const { specPlanners, tables, start, run } = useSpecWork();
    expect(await start("Spec Work", "--no-session")).toMatchObject({ code: 0, err: "" });
    const first = join(specPlanners, "1");
    writeFileSync(join(first, "spec", "spec.md"), "spec with no approval");
    expect(await run("end", "Spec Work", "--force")).toMatchObject({ code: 0, err: "" });
    const filesBefore = treeSnapshot(first);
    const before = tables();
    expect(before.roles).toMatchObject([{ spec_planner_number: 1, ended: 1 }]);

    const result = await start("Spec Work", "--no-session");

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ spec_planner_number: 2 });
    expect(fs.readdirSync(join(specPlanners, "2", "spec"))).toEqual([]);
    expect(treeSnapshot(first)).toEqual(filesBefore);
    const { roles, roleSessions } = tables();
    expect(roles).toHaveLength(2);
    expect(roles[0]).toEqual(before.roles[0]);
    expect(roles[1]).toMatchObject({ spec_planner_number: 2, ended: 0 });
    expect(roleSessions).toHaveLength(2);
    expect(roleSessions[0]).toEqual(before.roleSessions[0]);
    expect(roleSessions[1]).toMatchObject({ role_id: roles[1].id });
  });

  it("copies the newest approved files after a later end with no approval", async () => {
    const { specPlanners, start, run } = useSpecWork();
    expect(await start("Spec Work", "--no-session")).toMatchObject({ code: 0, err: "" });
    const approved = Buffer.from("approved spec\r\n\0bytes");
    writeFileSync(join(specPlanners, "1", "final", "spec.md"), approved);
    expect(await run("approve", "Spec Work")).toMatchObject({ code: 0, err: "" });
    expect(await run("end", "Spec Work", "--force")).toMatchObject({ code: 0, err: "" });
    expect(await start("Spec Work", "--no-session")).toMatchObject({ code: 0, err: "" });
    writeFileSync(join(specPlanners, "2", "spec", "spec.md"), "spec with no approval");
    expect(await run("end", "Spec Work", "--force")).toMatchObject({ code: 0, err: "" });

    expect(await start("Spec Work", "--no-session")).toMatchObject({ code: 0, err: "" });

    expect(readFileSync(join(specPlanners, "3", "spec", "spec.md"))).toEqual(approved);
  });

  it.each([
    ["the current terminal", []],
    ["--new-tab", ["--new-tab"]],
  ])("fails when the approved-spec link leads to a missing folder, for %s", async (_form, options) => {
    const { argLog, specPlanners, tables, start, run } = useSpecWork();
    expect(await start("Spec Work", "--no-session")).toMatchObject({ code: 0, err: "" });
    expect(await run("end", "Spec Work", "--force")).toMatchObject({ code: 0, err: "" });
    const link = join(specPlanners, "final");
    symlinkSync("gone", link, "dir");
    const before = tables();

    const result = await start("Spec Work", ...options);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain(`cannot read approved spec at ${link}: `);
    expect(existsSync(join(specPlanners, "2"))).toBe(false);
    expect(tables()).toEqual(before);
    expect(readArgLog(argLog)).toEqual([]);
    expect(openHerdrTab).not.toHaveBeenCalled();
  });

  it("gives number 2 to another name of the same slug after an end", async () => {
    const { specPlanners, start, run } = useSpecWork();
    expect(await start("Spec Work", "--no-session")).toMatchObject({ code: 0, err: "" });
    expect(await run("end", "Spec Work", "--force")).toMatchObject({ code: 0, err: "" });

    const result = await start("Spec-Work", "--no-session");

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ spec_planner_number: 2 });
    expect(existsSync(join(specPlanners, "2"))).toBe(true);
  });

  it("copies the approved files for another name of the same slug", async () => {
    const { specPlanners, start, run } = useSpecWork();
    expect(await start("Spec Work", "--no-session")).toMatchObject({ code: 0, err: "" });
    const approved = Buffer.from("approved spec\r\n");
    writeFileSync(join(specPlanners, "1", "final", "spec.md"), approved);
    expect(await run("approve", "Spec Work")).toMatchObject({ code: 0, err: "" });
    expect(await run("end", "Spec Work", "--force")).toMatchObject({ code: 0, err: "" });

    const result = await start("Spec-Work", "--no-session");

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ spec_planner_number: 2 });
    expect(readFileSync(join(specPlanners, "2", "spec", "spec.md"))).toEqual(approved);
  });

  it("counts from the highest number when the newest start has a lower number", async () => {
    const { dataRoot, repoKey, start } = useSpecWork();
    await seedSpecPlanner(dataRoot, repoKey, "Spec Work", { number: 1, ended: true });
    await seedSpecPlanner(dataRoot, repoKey, "Spec Work", { number: 2, ended: true });
    await seedSpecPlanner(dataRoot, repoKey, "Spec-Work", { number: 1, ended: true });

    const result = await start("Spec-Work", "--no-session");

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ spec_planner_number: 3 });
  });

  it.each([
    { row: "no ticket planner", ticketPlanner: undefined, followUp: false },
    { row: "a ticket planner with a forced end", ticketPlanner: "ended = 1, end_kind = 'forced'", followUp: false },
    { row: "an open ticket planner", ticketPlanner: "ended = 0, end_kind = NULL", followUp: true },
    { row: "a ticket planner with a normal end", ticketPlanner: "ended = 1, end_kind = 'normal'", followUp: true },
  ])("gives follow_up_spec_planner $followUp to spec planner 2 for $row", async ({ ticketPlanner, followUp }) => {
    const { dataRoot, repoKey, start } = useSpecWork();
    const slug = await seedSpecPlanner(dataRoot, repoKey, "Spec Work", { ended: true });
    if (ticketPlanner !== undefined) {
      await withPlannerStoreAt(dataRoot, (store) =>
        store.insertTicketPlanner({
          repoKey,
          milestoneSlug: slug,
          initialName: "Spec Work",
          runNumber: 1,
          noMilestone: false,
          tabId: "w1:t3",
          paneId: "w1:p3",
          reportPaneId: null,
        }),
      );
      withRawDatabase(roleDatabasePath(dataRoot), (db) =>
        db.exec(`UPDATE roles SET ${ticketPlanner} WHERE role_type = 'ticket-planner'`),
      );
    }

    const result = await start("Spec Work", "--no-session");

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ spec_planner_number: 2, follow_up_spec_planner: followUp });
  });

  it("keeps the numbers of another repo apart", async () => {
    const { dataRoot, start } = useSpecWork();
    await seedSpecPlanner(dataRoot, "other/repo", "Spec Work");

    const result = await start("Spec Work", "--no-session");

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ spec_planner_number: 1 });
  });

  // The error of a start for the open spec planner "Spec Work", with its first line.
  const openError = (firstLine: string) =>
    [
      firstLine,
      'initial name: "Spec Work"',
      "The command below closes the stored tab and abandons the spec. If the handoff is complete, run it without --force.",
      "If no session continues its work, end it before a new start: tasker spec-planner end --force --repo 'codeguru42/tasker' -- 'Spec Work'",
      "",
    ].join("\n");

  it.each(START_FORMS)("refuses a start of an open spec planner for %s", async (_form, options) => {
    const { argLog, specPlanners, tables, start } = useSpecWork();
    useProcessEnv({ HERDR_TAB_ID: "w1:t2" });
    expect(await start("Spec Work", "--no-session")).toMatchObject({ code: 0, err: "" });
    const files = treeSnapshot(dirname(specPlanners));
    const before = tables();

    const result = await start("Spec Work", ...options);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: openError("the milestone spec-work already has an open spec planner in tab w1:t2"),
    });
    expect(treeSnapshot(dirname(specPlanners))).toEqual(files);
    expect(tables()).toEqual(before);
    expect(readArgLog(argLog)).toEqual([]);
    expect(openHerdrTab).not.toHaveBeenCalled();
    expect(startHerdrSession).not.toHaveBeenCalled();
  });

  it("says that the tab is not known when the stored tab ID is null", async () => {
    const { start } = useSpecWork();
    useProcessEnv({ HERDR_TAB_ID: undefined });
    expect(await start("Spec Work", "--no-session")).toMatchObject({ code: 0, err: "" });

    expect(await start("Spec Work", "--no-session")).toEqual({
      code: 1,
      out: "",
      err: openError("the milestone spec-work already has an open spec planner, but its tab is not known"),
    });
  });

  it("names the stored initial name when the user gives another name of the slug", async () => {
    const { start, run } = useSpecWork();
    expect(await start("Spec Work", "--no-session")).toMatchObject({ code: 0, err: "" });

    const refused = await start("Spec-Work", "--no-session");

    expect(refused).toMatchObject({ code: 1, out: "" });
    expect(refused.err).toContain('initial name: "Spec Work"');
    expect(await run("end", "Spec Work", "--force")).toMatchObject({ code: 0, err: "" });
    const next = await start("Spec-Work", "--no-session");
    expect(next).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(next.out)).toMatchObject({ spec_planner_number: 2 });
  });

  it("gives an end command that works for a name with a leading hyphen and a quote", async () => {
    const { repoKey } = useSpecWork();
    const name = "--it's now";
    const start = () => runSpecPlanner("start", "--no-session", "--repo", repoKey, "--", name);
    expect(await start()).toMatchObject({ code: 0, err: "" });

    const refused = await start();

    expect(refused).toMatchObject({ code: 1, out: "" });
    expect(
      refused.err.endsWith("tasker spec-planner end --force --repo 'codeguru42/tasker' -- '--it'\\''s now'\n"),
    ).toBe(true);
    expect(await runSpecPlanner("end", "--force", "--repo", repoKey, "--", name)).toMatchObject({ code: 0, err: "" });
  });

  it("starts when only an older spec planner of the slug is open", async () => {
    const { dataRoot, repoKey, start } = useSpecWork();
    await seedSpecPlanner(dataRoot, repoKey, "Spec Work", { number: 1 });
    await seedSpecPlanner(dataRoot, repoKey, "Spec-Work", { number: 2, ended: true });

    const result = await start("Spec Work", "--no-session");

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ spec_planner_number: 3 });
  });

  it("rejects --handoff as an unknown option", async () => {
    const { dataRoot, start } = useSpecWork();

    const result = await start("Spec Work", "--no-session", "--handoff");

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("unknown option '--handoff'");
    expect(existsSync(dataRoot)).toBe(false);
  });

  it("does not say resume in the help", async () => {
    const group = await runSpecPlanner("--help");
    const child = await runSpecPlanner("start", "--help");

    expect([group.code, child.code]).toEqual([0, 0]);
    expect(group.out).not.toMatch(/resume/i);
    expect(child.out).not.toMatch(/resume/i);
  });

  it("starts a new exact-name miss at number 1", async () => {
    const fixture = useTerminalFixture();
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, "Spec Work");

    const result = await runSpecPlanner("start", "Spec Works", "--repo", fixture.repoKey);

    expect(result.code).toBe(0);
    expect(plannerRows(fixture.dataRoot)).toMatchObject([
      { initial_name: "Spec Work", milestone_slug: "spec-work", spec_planner_number: 1 },
      { initial_name: "Spec Works", milestone_slug: "spec-works", spec_planner_number: 1 },
    ]);
  });

  it("does not launch when the role database is unreadable", async () => {
    const fixture = useTerminalFixture();
    mkdirSync(fixture.dataRoot, { recursive: true });
    writeFileSync(roleDatabasePath(fixture.dataRoot), "not sqlite");

    const result = await runSpecPlanner("start", "M33 — Bad Database", "--repo", fixture.repoKey);

    expect(result.code).toBe(1);
    expect(readArgLog(fixture.argLog)).toEqual([]);
  });

  it("rejects an initial name with no ASCII letter or digit before writes", async () => {
    const fixture = useTerminalFixture();

    const result = await runSpecPlanner("start", "— —", "--repo", fixture.repoKey);

    expect(result.code).toBe(1);
    expect(result.err).toContain('cannot make a path slug from "— —"');
    expect(existsSync(fixture.dataRoot)).toBe(false);
    expect(readArgLog(fixture.argLog)).toEqual([]);
  });

  it("requires a valid current pane before it creates the data root", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const config = validConfig();
    const fixture = useDataRootConfig(config);

    const result = await runSpecPlanner("start", "M32 — Initial Planner", "--repo", "tasker");

    expect(result.code).toBe(1);
    expect(result.err).toContain("HERDR_PANE_ID");
    expect(existsSync(fixture.dataRoot)).toBe(false);
  });

  it("keeps the spec planner open when the terminal program cannot start", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20", HERDR_TAB_ID: "old-tab", PATH: "" });
    const fixture = useOneRepoConfig("tasker", { sessions: completeSessions() });
    const name = "M32 — Initial Planner";
    const run = () => runSpecPlanner("start", name, "--repo", "tasker");

    expect((await run()).code).toBe(1);
    expect(await specPlannerRecord(fixture.dataRoot, name)).toMatchObject({
      number: 1,
      tabId: "old-tab",
      paneId: "w11:p20",
      ended: false,
    });

    const second = await run();
    expect(second).toMatchObject({ code: 1, out: "" });
    expect(second.err).toContain("the milestone m32-initial-planner already has an open spec planner in tab old-tab\n");

    expect(await runSpecPlanner("end", name, "--repo", "tasker", "--force")).toMatchObject({ code: 0, err: "" });
    expect((await run()).code).toBe(1);
    expect(await specPlannerRecord(fixture.dataRoot, name)).toMatchObject({ number: 2, ended: false });
  });

  it("finds the configured repo from the exact origin URL", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    await withGitOriginFolder(origin, async (originPath) => {
      const fixture = planConfig(originPath);
      const bin = useTempDir("tasker-spec-planner-bin-");
      writeFakeCommand(bin, "claude", "exit 0");
      useProcessEnv({ PATH: pathWithFirst(bin, process.env) });

      const result = await runSpecPlanner("start", "M32 — Initial Planner");

      expect(result.code).toBe(0);
      expect(await specPlannerRecord(fixture.dataRoot, "M32 — Initial Planner")).toMatchObject({
        repoKey: "tasker",
        number: 1,
      });
    });
  });

  it("reports a missing origin and tells the caller to pass --repo", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    try {
      await runGit(["remote", "remove", "origin"], { cwd: join(origin.dir, "work"), env: origin.env });
      planConfig(origin.path);

      const result = await inFolder(join(origin.dir, "work"), () => runSpecPlanner("start", "M32 — Initial Planner"));

      expect(result.code).toBe(1);
      expect(result.err).toBe("cannot read the URL of origin; pass --repo <key>\n");
    } finally {
      origin.remove();
    }
  });

  it("does not expose credentials when no repo matches the origin", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    try {
      const credentialUrl = "https://user:secret-token@example.invalid/x.git";
      await runGit(["remote", "set-url", "origin", credentialUrl], { cwd: join(origin.dir, "work"), env: origin.env });
      const fixture = planConfig("https://different.invalid/x.git");

      const result = await inFolder(join(origin.dir, "work"), () => runSpecPlanner("start", "M32 — Initial Planner"));

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toBe("no configured repo matches the URL of origin; pass --repo <key>\n");
      expect(result.out + result.err).not.toContain("secret-token");
      expect(result.out + result.err).not.toContain(credentialUrl);
      expect(existsSync(fixture.dataRoot)).toBe(false);
    } finally {
      origin.remove();
    }
  });

  it("does not expose credentials when multiple repos match the origin", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    try {
      const credentialUrl = "https://user:secret-token@example.invalid/x.git";
      await runGit(["remote", "set-url", "origin", credentialUrl], { cwd: join(origin.dir, "work"), env: origin.env });
      const fixture = planConfig(credentialUrl, (repos) => {
        repos.other = { ...(repos.tasker as Record<string, unknown>) };
      });

      const result = await inFolder(join(origin.dir, "work"), () => runSpecPlanner("start", "M32 — Initial Planner"));

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toBe(
        "more than one configured repo matches the URL of origin: tasker, other; pass --repo <key>\n",
      );
      expect(result.out + result.err).not.toContain("secret-token");
      expect(result.out + result.err).not.toContain(credentialUrl);
      expect(existsSync(fixture.dataRoot)).toBe(false);
    } finally {
      origin.remove();
    }
  });

  it("does not expose credentials when reading the origin fails", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const folder = useTempDir("tasker-spec-planner-origin-failure-");
    const credentialUrl = "https://user:secret-token@example.invalid/x.git";
    const fixture = planConfig("https://different.invalid/x.git");
    const bin = useTempDir("tasker-spec-planner-fake-git-");
    writeFakeGit(bin, `printf '%s\\n' '${credentialUrl}' >&2\nexit 1`);
    useProcessEnv({ PATH: pathWithFirst(bin, process.env) });

    const result = await inFolder(folder, () => runSpecPlanner("start", "M32 — Initial Planner"));

    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toBe("cannot read the URL of origin; pass --repo <key>\n");
    expect(result.out + result.err).not.toContain("secret-token");
    expect(result.out + result.err).not.toContain(credentialUrl);
    expect(existsSync(fixture.dataRoot)).toBe(false);
  });

  it("reports a non-Git folder and tells the caller to pass --repo", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const folder = useTempDir("tasker-spec-planner-not-git-");
    planConfig("remote");

    const result = await inFolder(folder, () => runSpecPlanner("start", "M32 — Initial Planner"));

    expect(result.code).toBe(1);
    expect(result.err).toBe("cannot read the URL of origin; pass --repo <key>\n");
  });

  it("rejects a configured remote with different spelling", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    await withGitOriginFolder(origin, async (originPath) => {
      planConfig(`file://${originPath}`);

      const result = await runSpecPlanner("start", "M32 — Initial Planner");

      expect(result.code).toBe(1);
      expect(result.err).toBe("no configured repo matches the URL of origin; pass --repo <key>\n");
    });
  });

  it("reports duplicate configured remote matches", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    try {
      planConfig(origin.path, (repos) => {
        repos.also = { ...(repos.tasker as Record<string, unknown>) };
      });

      const result = await inFolder(join(origin.dir, "work"), () => runSpecPlanner("start", "M32 — Initial Planner"));

      expect(result.code).toBe(1);
      expect(result.err).toBe(
        "more than one configured repo matches the URL of origin: tasker, also; pass --repo <key>\n",
      );
    } finally {
      origin.remove();
    }
  });

  it("treats an empty repo map as no match", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    try {
      const config = validConfig();
      config.repos = {};
      useDataRootConfig(config);

      const result = await inFolder(join(origin.dir, "work"), () => runSpecPlanner("start", "M32 — Initial Planner"));

      expect(result.code).toBe(1);
      expect(result.err).toBe("no configured repo matches the URL of origin; pass --repo <key>\n");
    } finally {
      origin.remove();
    }
  });

  it("uses an explicit repo when the current folder has no Git repo", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const folder = useTempDir("tasker-spec-planner-explicit-");
    const config = planConfig("remote");
    const bin = useTempDir("tasker-spec-planner-bin-");
    writeFakeCommand(bin, "claude", "exit 0");
    useProcessEnv({ PATH: pathWithFirst(bin, process.env) });

    const result = await inFolder(folder, () => runSpecPlanner("start", "M32 — Initial Planner", "--repo", "tasker"));

    expect(result.code).toBe(0);
    expect(await specPlannerRecord(config.dataRoot, "M32 — Initial Planner")).toMatchObject({
      repoKey: "tasker",
      number: 1,
    });
  });

  it("finds the origin from a nested working folder", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    try {
      const fixture = planConfig(origin.path);
      const bin = useTempDir("tasker-spec-planner-bin-");
      writeFakeCommand(bin, "claude", "exit 0");
      useProcessEnv({ PATH: pathWithFirst(bin, process.env) });
      const nested = join(origin.dir, "work", "nested");
      mkdirSync(nested);

      const result = await inFolder(nested, () => runSpecPlanner("start", "M32 — Initial Planner"));

      expect(result.code).toBe(0);
      expect(await specPlannerRecord(fixture.dataRoot, "M32 — Initial Planner")).toBeDefined();
    } finally {
      origin.remove();
    }
  });

  it("opens a tab before it inserts and starts the named session", async () => {
    setHerdrStubs();
    const initialName = "M33 — Spec Planner Resume";
    const fixture = useNewTabFixture(initialName);
    const events: string[] = [];
    const currentFolder = process.cwd();
    expectOpenBeforeInsert(fixture.dataRoot, initialName, events, currentFolder);
    vi.mocked(startHerdrSession).mockImplementation(async (input) => {
      events.push("start");
      expect(await specPlannerRecord(fixture.dataRoot, initialName)).toMatchObject({
        repoKey: "tasker",
        slug: "m33-spec-planner-resume",
        initialName,
        number: 1,
        tabId: "t9",
        paneId: "p20",
        parentPaneId: "w11:p20",
      });
      expect(input.agentName).toBe("spec-planner-m33-spec-planner-re");
      expect(input.kind).toBe("claude");
      expect(input.paneId).toBe("p20");
      expect(input.args).toEqual(
        expectedCall(["-n", "spec-planner-m33-spec-planner-resume", ...SESSION_ID_ARGS, ...MODEL_ARGS]),
      );
      expect(readPromptFields(input.prompt)).toEqual({
        repo_key: "tasker",
        initial_name: initialName,
        milestone_slug: "m33-spec-planner-resume",
        spec_planner_number: 1,
        spec_planner_folder: `${fixture.layout.specPlanner.root}${sep}`,
        follow_up_spec_planner: false,
        tab: "t9",
        report_pane_id: "w11:p20",
        scripts_dir: herdrScriptsDir,
        points_path: null,
        subagent_overrides: null,
        name_command: null,
      });
    });

    const result = await runSpecPlanner(
      "start",
      initialName,
      "--repo",
      "tasker",
      "--new-tab",
      "--report-to",
      "w11:p20",
    );

    expect(result).toEqual({ code: 0, out: "tab: t9\npane: p20\n", err: "" });
    expect(events).toEqual(["open", "start"]);
    expect(openHerdrTab).toHaveBeenCalledTimes(1);
    expect(startHerdrSession).toHaveBeenCalledTimes(1);
    expect(existsSync(fixture.terminalMarker)).toBe(false);
  });

  it("fills an escaped initial name into the new-tab prompt", async () => {
    setHerdrStubs();
    const initialName = 'Say "hi" \\ now';
    const fixture = useNewTabFixture(initialName);
    const events: string[] = [];
    expectOpenBeforeInsert(fixture.dataRoot, initialName, events, process.cwd());
    vi.mocked(startHerdrSession).mockImplementation(async (input) => {
      expect(readPromptFields(input.prompt)).toMatchObject({ initial_name: initialName, milestone_slug: "say-hi-now" });
      expect(input.args).toEqual(expectedCall(["-n", "spec-planner-say-hi-now", ...SESSION_ID_ARGS, ...MODEL_ARGS]));
    });

    const result = await runSpecPlanner("start", initialName, "--repo", "tasker", "--new-tab");

    expect(result.code).toBe(0);
    expect(await specPlannerRecord(fixture.dataRoot, initialName)).toMatchObject({ tabId: "t9", paneId: "p20" });
    expect(existsSync(fixture.terminalMarker)).toBe(false);
  });

  it("requires the caller pane for a new-tab start", async () => {
    setHerdrStubs();
    const initialName = "M33 — Spec Planner Resume";
    const fixture = useNewTabFixture(initialName, null);

    const result = await runSpecPlanner("start", initialName, "--repo", "tasker", "--new-tab");

    expect(result.code).toBe(1);
    expect(result.err).toContain("HERDR_PANE_ID");
    expect(existsSync(fixture.dataRoot)).toBe(false);
    expect(openHerdrTab).not.toHaveBeenCalled();
    expect(startHerdrSession).not.toHaveBeenCalled();
  });

  it("keeps folders and creates no row when opening the tab rejects", async () => {
    setHerdrStubs();
    const initialName = "M33 — Spec Planner Resume";
    const fixture = useNewTabFixture(initialName);
    const events: string[] = [];
    expectOpenBeforeInsert(fixture.dataRoot, initialName, events, process.cwd(), "tab rejected");

    const result = await runSpecPlanner("start", initialName, "--repo", "tasker", "--new-tab");

    expect(result.code).toBe(1);
    expect(result.err).toContain("tab rejected");
    expect(await specPlannerRecord(fixture.dataRoot, initialName)).toBeUndefined();
    expect(startHerdrSession).not.toHaveBeenCalled();
    expect(existsSync(fixture.terminalMarker)).toBe(false);
  });

  it("keeps the tab and row when starting the Herdr session rejects", async () => {
    setHerdrStubs();
    const initialName = "M33 — Spec Planner Resume";
    const fixture = useNewTabFixture(initialName);
    const events: string[] = [];
    expectOpenBeforeInsert(fixture.dataRoot, initialName, events, process.cwd());
    vi.mocked(startHerdrSession).mockRejectedValue(new Error("start rejected"));

    const result = await runSpecPlanner(
      "start",
      initialName,
      "--repo",
      "tasker",
      "--new-tab",
      "--report-to",
      "w11:p20",
    );

    expect(result.code).toBe(1);
    expect(result.err).toContain("start rejected");
    expect(result.err).toContain("tab: t9");
    expect(result.err).toContain("pane: p20");
    expect(await specPlannerRecord(fixture.dataRoot, initialName)).toMatchObject({ tabId: "t9", paneId: "p20" });
    expect(openHerdrTab).toHaveBeenCalledTimes(1);
    expect(startHerdrSession).toHaveBeenCalledTimes(1);
    expect(existsSync(fixture.terminalMarker)).toBe(false);
  });

  function startItems(dataRoot: string, initialName: string, number = 1) {
    const layout = milestonePlannerLayout(dataRoot, repoSlug("tasker"), initialName, number);
    return {
      layout,
      decisions: join(layout.specPlanner.root, "decisions"),
      questionStates: join(layout.specPlanner.root, "questions", "question-states.md"),
    };
  }

  function expectEmptyItems(items: ReturnType<typeof startItems>): void {
    expect(readFileSync(items.questionStates, "utf8")).toBe(EMPTY_STATE_TABLE);
    expect(fs.readdirSync(items.decisions)).toEqual([]);
  }

  function stubNewTab(): void {
    setHerdrStubs();
    vi.mocked(openHerdrTab).mockResolvedValue({ tabId: "t9", paneId: "p20" });
    vi.mocked(startHerdrSession).mockResolvedValue(undefined);
  }

  it.each(START_FORMS)("makes the decisions folder and the empty state file for %s", async (_form, options) => {
    stubNewTab();
    const fixture = useTerminalFixture();
    const name = "M32 — Initial Planner";
    const items = startItems(fixture.dataRoot, name);

    const result = await runSpecPlanner("start", name, "--repo", "tasker", ...options);

    expect(result.code).toBe(0);
    expectEmptyItems(items);
    expect(existsSync(join(items.layout.root, "decisions"))).toBe(false);
  });

  /** Start a spec planner in one start form and give the fields of its prompt. */
  async function startFields(form: string, options: string[]) {
    stubNewTab();
    const fixture = useTerminalFixture();

    const result = await runSpecPlanner("start", "M32 — Initial Planner", "--repo", "tasker", ...options);

    expect(result.err).toBe("");
    expect(result.code).toBe(0);
    let prompt = result.out;
    if (form === "the current terminal") prompt = readSingleClaudeCall(fixture.argLog).at(-1)!;
    if (form === "--new-tab") prompt = vi.mocked(startHerdrSession).mock.calls[0][0].prompt;
    return readPromptFields(prompt);
  }

  it.each(START_FORMS)("gives the folder of the herdr scripts for %s", async (form, options) => {
    const scriptsDir = (await startFields(form, options)).scripts_dir;
    expect(scriptsDir).toBe(herdrScriptsDir);
    expect(existsSync(join(String(scriptsDir), "send-pane-message.js"))).toBe(true);
  });

  it.each(START_FORMS)("gives the absolute path of the points file for %s", async (form, options) => {
    const fields = await startFields(form, [...options, "--points", "notes/points-1.md"]);
    expect(fields.points_path).toBe(resolve("notes/points-1.md"));
  });

  it.each(START_FORMS)("gives null for the points file without the option for %s", async (form, options) => {
    expect(await startFields(form, options)).toHaveProperty("points_path", null);
  });

  it("makes the decisions folder and the state file before it opens a tab", async () => {
    stubNewTab();
    const name = "M32 — Initial Planner";
    const fixture = useNewTabFixture(name);
    const items = startItems(fixture.dataRoot, name);
    const seen: unknown[] = [];
    vi.mocked(openHerdrTab).mockImplementation(async () => {
      seen.push({
        decisions: existsSync(items.decisions),
        questionStates: existsSync(items.questionStates),
        record: await specPlannerRecord(fixture.dataRoot, name),
      });
      return { tabId: "t9", paneId: "p20" };
    });

    const result = await runSpecPlanner("start", name, "--repo", "tasker", "--new-tab");

    expect(result.code).toBe(0);
    expect(seen).toEqual([{ decisions: true, questionStates: true, record: undefined }]);
  });

  it("keeps both files at a start in a folder that exists", async () => {
    const fixture = useTerminalFixture();
    const name = "M32 — Initial Planner";
    const items = startItems(fixture.dataRoot, name);
    const artifact = join(items.decisions, "sp-1.1-pane-d1.md");
    writeFileWithParents(items.questionStates, STATE_TABLE_WITH_ROW);
    writeFileWithParents(artifact, "The decision\n");

    const result = await runSpecPlanner("start", name, "--repo", "tasker", "--no-session");

    expect(result.code).toBe(0);
    expect(readPromptFields(result.out)).toMatchObject({ spec_planner_number: 1 });
    expect(readFileSync(items.questionStates, "utf8")).toBe(STATE_TABLE_WITH_ROW);
    expect(readFileSync(artifact, "utf8")).toBe("The decision\n");
  });

  it("makes the missing items at a start in a folder that exists", async () => {
    const fixture = useTerminalFixture();
    const name = "M32 — Initial Planner";
    const items = startItems(fixture.dataRoot, name);
    mkdirSync(items.layout.specPlanner.spec, { recursive: true });

    const result = await runSpecPlanner("start", name, "--repo", "tasker", "--no-session");

    expect(result.code).toBe(0);
    expectEmptyItems(items);
    expect(existsSync(startItems(fixture.dataRoot, name, 2).layout.specPlanner.root)).toBe(false);
  });

  it("makes a missing decisions folder and keeps the state file", async () => {
    const fixture = useTerminalFixture();
    const name = "M32 — Initial Planner";
    const items = startItems(fixture.dataRoot, name);
    writeFileWithParents(items.questionStates, STATE_TABLE_WITH_ROW);

    const result = await runSpecPlanner("start", name, "--repo", "tasker", "--no-session");

    expect(result.code).toBe(0);
    expect(readFileSync(items.questionStates, "utf8")).toBe(STATE_TABLE_WITH_ROW);
    expect(fs.readdirSync(items.decisions)).toEqual([]);
  });

  it("makes a missing state file and keeps the decision artifacts", async () => {
    const fixture = useTerminalFixture();
    const name = "M32 — Initial Planner";
    const items = startItems(fixture.dataRoot, name);
    const artifact = join(items.decisions, "sp-1.1-pane-d1.md");
    writeFileWithParents(artifact, "The decision\n");

    const result = await runSpecPlanner("start", name, "--repo", "tasker", "--no-session");

    expect(result.code).toBe(0);
    expect(readFileSync(artifact, "utf8")).toBe("The decision\n");
    expect(readFileSync(items.questionStates, "utf8")).toBe(EMPTY_STATE_TABLE);
  });

  it("gives the next planner empty items and keeps the earlier files", async () => {
    const fixture = useTerminalFixture();
    const name = "M32 — Initial Planner";
    await seedSpecPlanner(fixture.dataRoot, "tasker", name, { ended: true });
    const first = startItems(fixture.dataRoot, name);
    const next = startItems(fixture.dataRoot, name, 2);
    const shared = join(first.layout.root, "decisions");
    const sharedArtifact = join(shared, "q-1-tab-1.md");
    writeFileWithParents(join(first.layout.specPlanner.final, "spec.md"), "approved spec\n");
    symlinkSync(join("1", "final"), first.layout.specPlanners.approvedSpecLink, "dir");
    writeFileWithParents(first.questionStates, STATE_TABLE_WITH_ROW);
    writeFileWithParents(join(first.decisions, "sp-1.1-pane-d1.md"), "The decision\n");
    writeFileWithParents(sharedArtifact, "The shared decision\n");
    const before = [treeSnapshot(first.layout.specPlanner.root), treeSnapshot(shared)];

    const result = await runSpecPlanner("start", name, "--repo", "tasker", "--no-session");

    expect(result.code).toBe(0);
    expectEmptyItems(next);
    expect([treeSnapshot(first.layout.specPlanner.root), treeSnapshot(shared)]).toEqual(before);
    expect(readFileSync(sharedArtifact, "utf8")).toBe("The shared decision\n");
  });

  it.skipIf(process.getuid?.() === 0)("fails when it cannot make the state file", async () => {
    stubNewTab();
    const name = "M32 — Initial Planner";
    const fixture = useNewTabFixture(name);
    const { questions } = fixture.layout.specPlanner;
    mkdirSync(questions, { recursive: true });
    fs.chmodSync(questions, 0o500);
    try {
      const result = await runSpecPlanner("start", name, "--repo", "tasker", "--new-tab");

      expect(result.code).toBe(1);
      expect(result.err).toContain("EACCES");
      expect(result.err).toContain("question-states.md");
      expect(openHerdrTab).not.toHaveBeenCalled();
      expect(await specPlannerRecord(fixture.dataRoot, name)).toBeUndefined();
    } finally {
      fs.chmodSync(questions, 0o700);
    }
  });

  it("fails when it cannot make the decisions folder", async () => {
    stubNewTab();
    const name = "M32 — Initial Planner";
    const fixture = useNewTabFixture(name);
    writeFileWithParents(startItems(fixture.dataRoot, name).decisions, "a regular file");

    const result = await runSpecPlanner("start", name, "--repo", "tasker", "--new-tab");

    expect(result.code).toBe(1);
    expect(result.err).toContain("EEXIST");
    expect(openHerdrTab).not.toHaveBeenCalled();
    expect(await specPlannerRecord(fixture.dataRoot, name)).toBeUndefined();
  });
});

describe("spec-planner approve", () => {
  it("lists approve and its required arguments in help", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });

    const group = await runSpecPlanner("--help");
    const command = await runSpecPlanner("approve", "--help");

    expect(group.code).toBe(0);
    expect(group.out).toContain("start");
    expect(group.out).toContain("approve");
    expect(command.code).toBe(0);
    expect(command.out).toContain("<initial name>");
    expect(command.out).toContain("--repo");
  });

  it("approves the exact running planner and keeps a relative link after a data-root move", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const initialName = "M32 — Initial Planner";
    const slug = await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, initialName);
    const layout = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 1);
    mkdirSync(layout.specPlanner.final, { recursive: true });
    const sentinel = join(layout.specPlanner.final, "spec.md");
    const bytes = Buffer.from("approved spec\n\0bytes");
    writeFileSync(sentinel, bytes);

    const result = await runSpecPlanner("approve", initialName, "--repo", fixture.repoKey);

    expect(result).toEqual({ code: 0, out: `approved spec: ${layout.specPlanners.approvedSpecLink}\n`, err: "" });
    expect(await specPlannerRecord(fixture.dataRoot, initialName, fixture.repoKey)).toMatchObject({
      repoKey: fixture.repoKey,
      slug,
      approvals: [expect.any(String)],
    });
    expect(lstatSync(layout.specPlanners.approvedSpecLink).isSymbolicLink()).toBe(true);
    expect(readlinkSync(layout.specPlanners.approvedSpecLink)).toBe("1/final");
    expect(realpathSync(layout.specPlanners.approvedSpecLink)).toBe(layout.specPlanner.final);
    expect(readFileSync(sentinel)).toEqual(bytes);

    const repeated = await runSpecPlanner("approve", initialName, "--repo", fixture.repoKey);
    expect(repeated.code).toBe(0);
    expect((await specPlannerRecord(fixture.dataRoot, initialName, fixture.repoKey))?.approvals).toHaveLength(2);

    const movedRoot = join(fixture.dir, "moved-data");
    renameSync(fixture.dataRoot, movedRoot);
    const movedLink = join(movedRoot, repoSlug(fixture.repoKey), slug, "spec-planners", "final");
    expect(readlinkSync(movedLink)).toBe("1/final");
    expect(realpathSync(movedLink)).toBe(
      join(movedRoot, repoSlug(fixture.repoKey), slug, "spec-planners", "1", "final"),
    );
    expectNoFinalTempFiles(dirname(movedLink));
  });

  it("reports a missing planner by repo and initial name", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    const store = await openPlannerStoreAt(fixture.dataRoot);
    store.close();
    const approvedLink = join(fixture.dataRoot, repoSlug(fixture.repoKey), "!!!", "spec-planners", "final");

    const result = await runSpecPlanner("approve", "!!!", "--repo", fixture.repoKey);

    expect(result.code).toBe(1);
    expect(result.err).toContain(`no spec planner exists for repo ${fixture.repoKey} and initial name "!!!"`);
    expect(roleDatabaseTables(roleDatabasePath(fixture.dataRoot))).toEqual({
      roles: [],
      roleSessions: [],
      approvals: [],
    });
    expect(existsSync(approvedLink)).toBe(false);
  });

  it("repoints the link through a temporary sibling when a newer planner is approved", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const initialName = "M32 — Initial Planner";
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, initialName, { ended: true });
    const first = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 1);
    mkdirSync(first.specPlanner.final, { recursive: true });
    symlinkSync("1/final", first.specPlanners.approvedSpecLink, "dir");
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, initialName, { number: 2 });
    const second = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 2);
    mkdirSync(second.specPlanner.final, { recursive: true });
    let observedReplace = false;
    renameBoundary.callback = (source, destination) => {
      if (destination === first.specPlanners.approvedSpecLink) {
        observedReplace = true;
        expect(readlinkSync(first.specPlanners.approvedSpecLink)).toBe("1/final");
        expect(readlinkSync(source)).toBe("2/final");
      }
    };

    const result = await runSpecPlanner("approve", initialName, "--repo", fixture.repoKey);

    renameBoundary.callback = null;
    expect(result.code).toBe(0);
    expect(observedReplace).toBe(true);
    expect(readlinkSync(first.specPlanners.approvedSpecLink)).toBe("2/final");
    expect(realpathSync(first.specPlanners.approvedSpecLink)).toBe(second.specPlanner.final);
    expect((await specPlannerRecord(fixture.dataRoot, initialName, fixture.repoKey))?.approvals).toHaveLength(1);
    const { roles, approvals } = roleDatabaseTables(roleDatabasePath(fixture.dataRoot));
    expect(roles.map((role) => role.spec_planner_number)).toEqual([1, 2]);
    expect(approvals).toMatchObject([{ role_id: roles[1].id }]);
    expectNoFinalTempFiles(first.specPlanners.root);
    const repeat = await runSpecPlanner("approve", initialName, "--repo", fixture.repoKey);
    expect(repeat.code).toBe(0);
    expect((await specPlannerRecord(fixture.dataRoot, initialName, fixture.repoKey))?.approvals).toHaveLength(2);
  });

  it.each(["Spec Works", "Spec-Work"])("requires an exact existing initial name for %j", async (requested) => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, "Spec Work");

    const result = await runSpecPlanner("approve", requested, "--repo", fixture.repoKey);

    expect(result.code).toBe(1);
    expect(result.err).toContain(`no spec planner exists for repo ${fixture.repoKey}`);
    expect(result.err).toContain(JSON.stringify(requested));
    expect(lstatSync(fixture.dataRoot).isDirectory()).toBe(true);
    expect(existsSync(join(fixture.dataRoot, repoSlug(fixture.repoKey), "spec-work", "spec-planners", "final"))).toBe(
      false,
    );
  });

  // Case 9
  it.each(["Spec-Work", "spec work"])("rejects an older exact name when the newer name is %j", async (newer) => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, "Spec Work");
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, newer, { number: 2 });
    const layout = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), "Spec Work", 1);
    mkdirSync(layout.specPlanner.final, { recursive: true });
    symlinkSync("1/final", layout.specPlanners.approvedSpecLink, "dir");

    const result = await runSpecPlanner("approve", "Spec Work", "--repo", fixture.repoKey);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `repo ${fixture.repoKey} milestone slug spec-work has current initial name ${JSON.stringify(newer)}, requested "Spec Work"\n`,
    });
    expect((await specPlannerRecord(fixture.dataRoot, "Spec Work", fixture.repoKey))?.approvals).toEqual([]);
    expect((await specPlannerRecord(fixture.dataRoot, newer, fixture.repoKey))?.approvals).toEqual([]);
    expect(lstatSync(layout.specPlanners.approvedSpecLink).isSymbolicLink()).toBe(true);
    expect(readlinkSync(layout.specPlanners.approvedSpecLink)).toBe("1/final");
    expect(realpathSync(layout.specPlanners.approvedSpecLink)).toBe(layout.specPlanner.final);
  });

  it("does not create a data root when no role database exists", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });

    const result = await runSpecPlanner("approve", "M32 — Initial Planner", "--repo", fixture.repoKey);

    expect(result.code).toBe(1);
    expect(result.err).toContain(`no spec planner exists for repo ${fixture.repoKey}`);
    expect(existsSync(fixture.dataRoot)).toBe(false);
  });

  it("reports an unreadable role database without changing it", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    const initialName = "M32 — Initial Planner";
    const layout = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 1);
    mkdirSync(layout.specPlanner.final, { recursive: true });
    symlinkSync("1/final", layout.specPlanners.approvedSpecLink, "dir");
    writeFileSync(roleDatabasePath(fixture.dataRoot), "not sqlite");

    const result = await runSpecPlanner("approve", initialName, "--repo", fixture.repoKey);

    expect(result.code).toBe(1);
    expect(result.err).toContain("file is not a database");
    expect(lstatSync(layout.specPlanners.approvedSpecLink).isSymbolicLink()).toBe(true);
    expect(readlinkSync(layout.specPlanners.approvedSpecLink)).toBe("1/final");
    expect(realpathSync(layout.specPlanners.approvedSpecLink)).toBe(layout.specPlanner.final);
  });

  it("keeps the live link when SQLite rejects the approval insert", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    const initialName = "M32 — Initial Planner";
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, initialName, { ended: true });
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, initialName, { number: 2 });
    const first = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 1);
    const second = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 2);
    mkdirSync(first.specPlanner.final, { recursive: true });
    mkdirSync(second.specPlanner.final, { recursive: true });
    symlinkSync("1/final", first.specPlanners.approvedSpecLink, "dir");
    withRawDatabase(roleDatabasePath(fixture.dataRoot), (db) =>
      db.exec(
        "CREATE TRIGGER refuse_spec_approval BEFORE INSERT ON spec_planner_approvals BEGIN SELECT RAISE(ABORT, 'approval refused'); END",
      ),
    );

    const result = await runSpecPlanner("approve", initialName, "--repo", fixture.repoKey);

    expect(result.code).toBe(1);
    expect(result.err).toContain("approval refused");
    expect((await specPlannerRecord(fixture.dataRoot, initialName, fixture.repoKey))?.approvals).toEqual([]);
    expect(readlinkSync(first.specPlanners.approvedSpecLink)).toBe("1/final");
    expect(realpathSync(first.specPlanners.approvedSpecLink)).toBe(first.specPlanner.final);
  });

  it("reports an unknown repo key before opening the role database", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });

    const result = await runSpecPlanner("approve", "M32 — Initial Planner", "--repo", "missing");

    expect(result.code).toBe(1);
    expect(result.err).toContain("repo key not found: missing");
    expect(existsSync(fixture.dataRoot)).toBe(false);
  });

  it("selects a repo from an exact Git origin and rejects a different URL spelling", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const origin = await makeGitOrigin();
    try {
      const fixture = planConfig(origin.path);
      const folder = join(origin.dir, "work");
      const initialName = "M32 — Initial Planner";
      await seedSpecPlanner(fixture.dataRoot, "tasker", initialName);
      const layout = milestonePlannerLayout(fixture.dataRoot, repoSlug("tasker"), initialName, 1);
      mkdirSync(layout.specPlanner.final, { recursive: true });
      const success = await inFolder(folder, () => runSpecPlanner("approve", initialName));
      expect(success.code, success.err).toBe(0);
      expect((await specPlannerRecord(fixture.dataRoot, initialName, "tasker"))?.approvals).toHaveLength(1);

      const mismatch = planConfig(`file://${origin.path}`);
      const failed = await inFolder(folder, () => runSpecPlanner("approve", initialName));
      expect(failed.code).toBe(1);
      expect(failed.err).toBe("no configured repo matches the URL of origin; pass --repo <key>\n");
      expect(existsSync(mismatch.dataRoot)).toBe(false);
    } finally {
      origin.remove();
    }
  });

  it("reports duplicate origin matches without exposing credentials", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const origin = await makeGitOrigin();
    try {
      const credentialUrl = "https://user:secret-token@example.invalid/x.git";
      await runGit(["remote", "set-url", "origin", credentialUrl], { cwd: join(origin.dir, "work"), env: origin.env });
      const fixture = planConfig(credentialUrl, (repos) => {
        repos.other = { ...(repos.tasker as Record<string, unknown>) };
      });

      const result = await inFolder(join(origin.dir, "work"), () => runSpecPlanner("approve", "M32 — Initial Planner"));

      expect(result.code).toBe(1);
      expect(result.err).toContain("more than one configured repo matches the URL of origin");
      expect(result.err).toContain("pass --repo <key>");
      expect(result.err).not.toContain("secret-token");
      expect(result.err).not.toContain(credentialUrl);
      expect(existsSync(fixture.dataRoot)).toBe(false);
    } finally {
      origin.remove();
    }
  });

  it("reports a missing Git origin and a non-Git folder", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const origin = await makeGitOrigin();
    try {
      await runGit(["remote", "remove", "origin"], { cwd: join(origin.dir, "work"), env: origin.env });
      planConfig(origin.path);
      const missing = await inFolder(join(origin.dir, "work"), () =>
        runSpecPlanner("approve", "M32 — Initial Planner"),
      );
      expect(missing.code).toBe(1);
      expect(missing.err).toBe("cannot read the URL of origin; pass --repo <key>\n");

      const folder = useTempDir("tasker-spec-planner-approve-not-git-");
      planConfig(origin.path);
      const nonGit = await inFolder(folder, () => runSpecPlanner("approve", "M32 — Initial Planner"));
      expect(nonGit.code).toBe(1);
      expect(nonGit.err).toBe("cannot read the URL of origin; pass --repo <key>\n");
    } finally {
      origin.remove();
    }
  });

  it("uses explicit repo selection outside Git without a herdr pane", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const folder = useTempDir("tasker-spec-planner-approve-explicit-");
    const initialName = "M32 — Initial Planner";
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, initialName);
    const layout = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 1);
    mkdirSync(layout.specPlanner.final, { recursive: true });

    const result = await inFolder(folder, () => runSpecPlanner("approve", initialName, "--repo", fixture.repoKey));

    expect(result.code, result.err).toBe(0);
    expect((await specPlannerRecord(fixture.dataRoot, initialName, fixture.repoKey))?.approvals).toHaveLength(1);
  });

  it("leaves the approval when the spec-planners folder is absent", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    const initialName = "M32 — Initial Planner";
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, initialName);
    const layout = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 1);
    const result = await runSpecPlanner("approve", initialName, "--repo", fixture.repoKey);

    expect(result.code).toBe(1);
    expect(result.err).toContain(`cannot update approved spec link at ${layout.specPlanners.approvedSpecLink}:`);
    expect((await specPlannerRecord(fixture.dataRoot, initialName, fixture.repoKey))?.approvals).toHaveLength(1);
    expect(existsSync(layout.specPlanners.root)).toBe(false);
  });

  it("keeps an existing live link and does not approve an ended planner", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    const initialName = "M32 — Initial Planner";
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, initialName, { ended: true });
    const layout = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 1);
    mkdirSync(layout.specPlanner.final, { recursive: true });
    symlinkSync("1/final", layout.specPlanners.approvedSpecLink, "dir");

    const result = await runSpecPlanner("approve", initialName, "--repo", fixture.repoKey);

    expect(result.code).toBe(1);
    expect(result.err).toContain(`Repo ${fixture.repoKey} slug ${milestoneSlug(initialName)} work ended`);
    expect((await specPlannerRecord(fixture.dataRoot, initialName, fixture.repoKey))?.approvals).toEqual([]);
    expect(readlinkSync(layout.specPlanners.approvedSpecLink)).toBe("1/final");
    expect(realpathSync(layout.specPlanners.approvedSpecLink)).toBe(layout.specPlanner.final);
  });

  it("preserves a committed approval when replacing the link fails, then retries", async () => {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    const initialName = "M32 — Initial Planner";
    await seedSpecPlanner(fixture.dataRoot, fixture.repoKey, initialName);
    const layout = milestonePlannerLayout(fixture.dataRoot, repoSlug(fixture.repoKey), initialName, 1);
    mkdirSync(layout.specPlanner.final, { recursive: true });
    mkdirSync(layout.specPlanners.approvedSpecLink, { recursive: true });

    const failed = await runSpecPlanner("approve", initialName, "--repo", fixture.repoKey);

    expect(failed.code).toBe(1);
    expect(failed.err).toContain(`cannot update approved spec link at ${layout.specPlanners.approvedSpecLink}:`);
    expect((await specPlannerRecord(fixture.dataRoot, initialName, fixture.repoKey))?.approvals).toHaveLength(1);
    expectNoFinalTempFiles(layout.specPlanners.root);
    fs.rmSync(layout.specPlanners.approvedSpecLink, { recursive: true });
    const retried = await runSpecPlanner("approve", initialName, "--repo", fixture.repoKey);
    expect(retried.code).toBe(0);
    expect((await specPlannerRecord(fixture.dataRoot, initialName, fixture.repoKey))?.approvals).toHaveLength(2);
    expect(readlinkSync(layout.specPlanners.approvedSpecLink)).toBe("1/final");
  });
});

describe("the tab and the pane of a start", () => {
  const START_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

  // A shell in the tab w1:t1 and the pane w1:p1. A new tab gets the IDs w1:t2 and w1:p2.
  function useShell() {
    setHerdrStubs();
    vi.mocked(openHerdrTab).mockResolvedValue({ tabId: "w1:t2", paneId: "w1:p2" });
    vi.mocked(startHerdrSession).mockResolvedValue(undefined);
    const { dataRoot, repoKey, argLog } = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    useProcessEnv({ HERDR_TAB_ID: "w1:t1", HERDR_PANE_ID: "w1:p1" });
    return {
      argLog,
      tables: () => roleDatabaseTables(roleDatabasePath(dataRoot)),
      start: (...options: string[]) => runSpecPlanner("start", "Spec Work", "--repo", repoKey, ...options),
    };
  }

  it("stores the IDs of the shell for --no-session", async () => {
    const { tables, start } = useShell();

    const result = await start("--no-session", "--report-to", "w1:p9");

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(readPromptFields(result.out)).toMatchObject({ tab: null });
    const { roles, roleSessions } = tables();
    expect(roles).toMatchObject([{ role_type: "spec-planner" }]);
    expect(roleSessions).toMatchObject([
      {
        tab_id: "w1:t1",
        pane_id: "w1:p1",
        report_pane_id: "w1:p9",
        started_at: expect.stringMatching(START_TIME) as string,
      },
    ]);
  });

  it("stores the IDs of the shell for a start in the current terminal", async () => {
    const { argLog, tables, start } = useShell();

    expect(await start()).toMatchObject({ code: 0, err: "" });

    expect(readPromptFields(readSingleClaudeCall(argLog).at(-1)!)).toMatchObject({ tab: null });
    expect(tables().roleSessions).toMatchObject([
      {
        tab_id: "w1:t1",
        pane_id: "w1:p1",
        report_pane_id: null,
        started_at: expect.stringMatching(START_TIME) as string,
      },
    ]);
  });

  it("stores the IDs of the new tab for --new-tab", async () => {
    const { tables, start } = useShell();

    expect(await start("--new-tab")).toMatchObject({ code: 0, err: "" });

    expect(tables().roleSessions).toMatchObject([{ tab_id: "w1:t2", pane_id: "w1:p2" }]);
    const [input] = vi.mocked(startHerdrSession).mock.calls[0];
    expect(readPromptFields(input.prompt)).toMatchObject({ tab: "w1:t2" });
  });

  it("stores the IDs of the shell for --new-tab with --no-session", async () => {
    const { tables, start } = useShell();

    expect(await start("--new-tab", "--no-session")).toMatchObject({ code: 0, err: "" });

    expect(tables().roleSessions).toMatchObject([{ tab_id: "w1:t1", pane_id: "w1:p1" }]);
    expect(openHerdrTab).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["only spaces", "  "],
  ])("stores no tab ID when HERDR_TAB_ID is %s", async (_state, tabId) => {
    const { tables, start } = useShell();
    useProcessEnv({ HERDR_TAB_ID: tabId });

    expect(await start("--no-session")).toMatchObject({ code: 0, err: "" });

    expect(tables().roleSessions).toMatchObject([{ tab_id: null, pane_id: "w1:p1" }]);
  });
});

describe("the session entry of a spec planner", () => {
  // The start of "Spec Work" with these sessions, a fake of each provider and a fake herdr.
  function useSessions(sessions: Record<string, unknown> | undefined) {
    setHerdrStubs();
    vi.mocked(openHerdrTab).mockResolvedValue({ tabId: "w1:t2", paneId: "w1:p2" });
    vi.mocked(startHerdrSession).mockResolvedValue(undefined);
    const { path, dataRoot, argLog, piArgLog, codexArgLog } = useTerminalFixture({ sessions });
    return {
      path,
      dataRoot,
      calls: () => ({ claude: readArgLog(argLog), pi: readArgLog(piArgLog) }),
      codexCalls: () => readArgLog(codexArgLog),
      // The start value columns of each stored session.
      values: () => roleDatabaseTables(roleDatabasePath(dataRoot)).roleSessions.map(startValueColumns),
      start: (...options: string[]) => runSpecPlanner("start", "Spec Work", "--repo", "tasker", ...options),
    };
  }

  describe.each([
    { provider: "claude", other: "pi", args: MODEL_ARGS },
    {
      provider: "pi",
      other: "claude",
      args: ["--provider", "openai-codex", "--model", "openai-codex/gpt-5-codex", "--thinking", "max"],
    },
  ] as const)("with the provider $provider", ({ provider, other, args }) => {
    const sessions = completeSessions({
      orchestrator: other,
      "ticket-planner": other,
      "spec-planner": provider,
      question: other,
    });
    const sessionArgs = expectedCall(["-n", "spec-planner-spec-work", ...SESSION_ID_ARGS, ...args]);

    it("gives the provider, the model and the effort to a start in the current terminal", async () => {
      const { calls, start } = useSessions(sessions);

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(calls()).toEqual({ claude: [], pi: [], [provider]: [[...sessionArgs, expect.any(String)]] });
      expect(readPromptFields(calls()[provider][0].at(-1) ?? "")).toHaveProperty("name_command", null);
    });

    it("gives each start in the current terminal its own UUID as the session ID", async () => {
      const { calls } = useSessions(sessions);

      for (const name of ["Spec Work", "Other Work"]) {
        expect(await runSpecPlanner("start", name, "--repo", "tasker")).toMatchObject({ code: 0, err: "" });
      }

      const ids = calls()[provider].map(sessionIdOf);
      expect(ids).toHaveLength(2);
      for (const id of ids) expect(id).toMatch(UUID);
      expect(ids[0]).not.toBe(ids[1]);
    });

    it("gives the provider, the model and the effort to a start with --new-tab", async () => {
      const { calls, start } = useSessions(sessions);

      expect(await start("--new-tab")).toMatchObject({ code: 0, err: "" });

      expect(vi.mocked(startHerdrSession).mock.calls).toMatchObject([[{ kind: provider, args: sessionArgs }]]);
      const [[input]] = vi.mocked(startHerdrSession).mock.calls;
      expect(readPromptFields(input.prompt)).toHaveProperty("name_command", null);
      expect(calls()).toEqual({ claude: [], pi: [] });
    });
  });

  describe("with the provider codex", () => {
    const entry = sessionRole("spec-planner", "codex");
    const sessions = completeSessions({ "spec-planner": "codex" });
    const sessionArgs = codexArgs("gpt-5.1", "max");
    const stored = storedStartValues(entry, expect.stringMatching(UUID) as string);
    // The name command for the session ID of the stored row.
    const storedNameCommand = (values: Record<string, unknown>[]) =>
      expectedNameCommand("codex", "spec-planner-spec-work", values[0].session_id);

    it("gives the arguments to a start in the current terminal and stores the values", async () => {
      const { calls, codexCalls, values, start } = useSessions(sessions);

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(codexCalls()).toEqual([[...sessionArgs, expect.any(String)]]);
      expect(calls()).toEqual({ claude: [], pi: [] });
      expect(values()).toEqual([stored]);
      expect(readPromptFields(codexCalls()[0].at(-1) ?? "")).toHaveProperty(
        "name_command",
        storedNameCommand(values()),
      );
    });

    it("gives the arguments to a start with --new-tab and stores the values", async () => {
      const { codexCalls, values, start } = useSessions(sessions);

      expect(await start("--new-tab")).toMatchObject({ code: 0, err: "" });

      const [[input]] = vi.mocked(startHerdrSession).mock.calls;
      expect(input.kind).toBe("codex");
      expect(input.args).toEqual(sessionArgs);
      expect(codexCalls()).toEqual([]);
      expect(values()).toEqual([stored]);
      expect(readPromptFields(input.prompt)).toHaveProperty("name_command", storedNameCommand(values()));
    });

    it("prints the prompt and stores only the subagents with --no-session", async () => {
      const { codexCalls, values, start } = useSessions(sessions);

      const result = await start("--no-session");

      expect(result).toMatchObject({ code: 0, err: "" });
      expect(readPromptFields(result.out)).toMatchObject({ tab: null, name_command: null });
      expect(codexCalls()).toEqual([]);
      expect(values()).toEqual([{ ...NO_START_VALUES, subagents: entry.subagents }]);
    });
  });

  describe.each([
    { name: "a claude entry with no config", entry: completeSessions()["spec-planner"] },
    {
      name: "a pi entry with config",
      entry: { ...completeSessions({ "spec-planner": "pi" })["spec-planner"], config: { correctiveTurns: 2 } },
    },
  ])("the start values of $name", ({ entry }) => {
    const sessions = { ...completeSessions(), "spec-planner": entry };

    it("are in the row of a start in the current terminal", async () => {
      const { calls, values, start } = useSessions(sessions);

      expect(await start()).toMatchObject({ code: 0, err: "" });

      const [call] = Object.values(calls()).flat();
      expect(values()).toEqual([storedStartValues(entry, sessionIdOf(call))]);
    });

    it("are in the row of a start with --new-tab", async () => {
      const { values, start } = useSessions(sessions);

      expect(await start("--new-tab")).toMatchObject({ code: 0, err: "" });

      const [input] = vi.mocked(startHerdrSession).mock.calls[0];
      expect(values()).toEqual([storedStartValues(entry, sessionIdOf(input.args))]);
    });

    it.each([[["--no-session"]], [["--new-tab", "--no-session"]]])(
      "are only the subagents in the row of a start with %j",
      async (options) => {
        const { values, start } = useSessions(sessions);

        expect(await start(...options)).toMatchObject({ code: 0, err: "" });

        expect(values()).toEqual([{ ...NO_START_VALUES, subagents: entry.subagents }]);
      },
    );
  });

  describe("the override options", () => {
    const CLAUDE = sessionRole("spec-planner");
    const PI = sessionRole("spec-planner", "pi");
    const PI_WITH_CONFIG = { ...PI, config: { correctiveTurns: 2 } };
    const piSubagents = ["--subagents", JSON.stringify(PI.subagents)];
    const claudeSubagents = ["--subagents", JSON.stringify(CLAUDE.subagents)];
    const notPi = (path: string, model: string) =>
      `${path}: is not a pi model in the form <provider>/<model-id>: ${model}`;
    const SUBAGENT_ISSUES = ["write", "opener", "reuse"].map((name) =>
      notPi(`subagents.${name}.model`, "claude-sonnet-5-5"),
    );

    it.each([
      {
        name: "the provider pi with a model for the role and for each subagent",
        entry: CLAUDE,
        options: ["--provider", "pi", "--model", String(PI.model), ...piSubagents],
        stored: PI,
      },
      {
        name: "a new correctiveTurns",
        entry: PI_WITH_CONFIG,
        options: ["--config", '{"correctiveTurns": 3}'],
        stored: { ...PI, config: { correctiveTurns: 3 } },
      },
      {
        name: "a new key of config beside the configured key",
        entry: PI_WITH_CONFIG,
        options: ["--config", '{"trustedExtensions": []}'],
        stored: { ...PI, config: { correctiveTurns: 2, trustedExtensions: [] } },
      },
      {
        name: "no correctiveTurns after null",
        entry: PI_WITH_CONFIG,
        options: ["--config", '{"correctiveTurns": null}'],
        stored: PI,
      },
      {
        name: "the configured config with another effort",
        entry: PI_WITH_CONFIG,
        options: ["--effort", "low"],
        stored: { ...PI_WITH_CONFIG, effort: "low" },
      },
      {
        name: "the provider claude with an empty config",
        entry: PI_WITH_CONFIG,
        options: ["--provider", "claude", "--model", String(CLAUDE.model), ...claudeSubagents, "--config", "{}"],
        stored: CLAUDE,
      },
    ])("give $name to the start and change no file", async ({ entry, options, stored }) => {
      const { path, calls, values, start } = useSessions({ ...completeSessions(), "spec-planner": entry });

      expect(await expectSameConfigFile(path, () => start(...options))).toMatchObject({ code: 0, err: "" });

      const { [stored.provider as "claude" | "pi"]: own, ...others } = calls();
      expect(own).toHaveLength(1);
      expect(Object.values(others)).toEqual([[]]);
      expect(own[0]).toEqual(expect.arrayContaining([stored.model, stored.effort]));
      expect(values()).toEqual([storedStartValues(stored, sessionIdOf(own[0]))]);
    });

    it.each([
      {
        name: "the provider pi with the claude models",
        entry: CLAUDE,
        options: ["--provider", "pi"],
        issues: [notPi("model", "haiku"), ...SUBAGENT_ISSUES],
      },
      {
        name: "the provider pi with a model only for the role",
        entry: CLAUDE,
        options: ["--provider", "pi", "--model", String(PI.model)],
        issues: SUBAGENT_ISSUES,
      },
      {
        name: "the provider claude with the config of pi",
        entry: PI_WITH_CONFIG,
        options: ["--provider", "claude", "--model", String(CLAUDE.model), ...claudeSubagents],
        issues: ["config.correctiveTurns: unrecognized key"],
      },
      {
        name: "a key of pi for the provider claude",
        entry: CLAUDE,
        options: ["--config", '{"correctiveTurns": 3}'],
        issues: ["config.correctiveTurns: unrecognized key"],
      },
    ])("stop for $name", async ({ entry, options, issues }) => {
      const { path, dataRoot, calls, start } = useSessions({ ...completeSessions(), "spec-planner": entry });

      expect(await expectSameConfigFile(path, () => start(...options))).toEqual({
        code: 1,
        out: "",
        err: refusedStartValues("tasker", "spec-planner", issues),
      });

      expect(existsSync(dataRoot)).toBe(false);
      expect(calls()).toEqual({ claude: [], pi: [] });
    });

    it("give the values to a start with --new-tab", async () => {
      const { values, start } = useSessions(completeSessions());

      expect(await start("--new-tab", "--model", "opus", "--effort", "low")).toMatchObject({ code: 0, err: "" });

      const [input] = vi.mocked(startHerdrSession).mock.calls[0];
      expect(input.args).toEqual(
        expectedCall(["-n", "spec-planner-spec-work", ...SESSION_ID_ARGS, "--model", "opus", "--effort", "low"]),
      );
      expect(values()).toEqual([
        storedStartValues({ ...CLAUDE, model: "opus", effort: "low" }, sessionIdOf(input.args)),
      ]);
    });

    it.each([
      { options: ["--model", "opus", "--config", "{}"], names: "--model, --config" },
      {
        options: ["--config", "{}", "--effort", "low", "--model", "opus", "--provider", "claude"],
        names: "--provider, --model, --effort, --config",
      },
      { options: ["--new-tab", "--effort", "low"], names: "--effort" },
    ])("stop --no-session for $names", async ({ options, names }) => {
      const { path, dataRoot, start } = useSessions(completeSessions());

      expect(await expectSameConfigFile(path, () => start("--no-session", ...options))).toEqual({
        code: 1,
        out: "",
        err: `--no-session does not accept ${names}: the current session goes on with its own values\n`,
      });

      expect(existsSync(dataRoot)).toBe(false);
    });

    describe.each(START_FORMS)("for %s", (_form, options) => {
      it.each([
        { name: "null without --subagents", subagents: [], field: null },
        { name: "an empty object", subagents: ["--subagents", "{}"], field: "{}" },
        {
          name: "only the given values",
          subagents: ["--subagents", '{"write": {"effort": "high"}}'],
          field: '{"write":{"effort":"high"}}',
        },
      ])("give $name to the prompt", async ({ subagents, field }) => {
        const { calls, start } = useSessions(completeSessions());

        const result = await start(...options, ...subagents);

        expect(result).toMatchObject({ code: 0, err: "" });
        // One of the three places holds the prompt: a call of claude, a start in the new tab or stdout.
        const [call] = calls().claude;
        const [newTab] = vi.mocked(startHerdrSession).mock.calls;
        const prompt = call?.at(-1) ?? newTab?.[0].prompt ?? result.out;
        expect(readPromptFields(prompt)).toHaveProperty("subagent_overrides", field);
      });
    });

    it("give only the values of the subagents to a start with --no-session", async () => {
      const { path, values, start } = useSessions(completeSessions());

      const result = await expectSameConfigFile(path, () =>
        start("--no-session", "--subagents", '{"write": {"effort": "high"}}'),
      );

      expect(result).toMatchObject({ code: 0, err: "" });
      const subagents = CLAUDE.subagents as Record<string, object>;
      expect(values()).toEqual([
        { ...NO_START_VALUES, subagents: { ...subagents, write: { ...subagents.write, effort: "high" } } },
      ]);
    });

    it("stop --no-session for a subagent model that does not fit the configured provider", async () => {
      const { dataRoot, start } = useSessions(completeSessions());

      expect(await start("--no-session", "--subagents", '{"write": {"model": "openrouter/auto"}}')).toEqual({
        code: 1,
        out: "",
        err: refusedStartValues("tasker", "spec-planner", [
          "subagents.write.model: is not a claude model: openrouter/auto",
        ]),
      });
      expect(existsSync(dataRoot)).toBe(false);
    });
  });

  it.each(START_FORMS)("makes nothing for %s when the entry is missing", async (_form, options) => {
    const { dataRoot, calls, start } = useSessions({ ...completeSessions(), "spec-planner": undefined });

    expect(await start(...options)).toEqual({
      code: 1,
      out: "",
      err: missingEntries("tasker", ["spec-planner"]),
    });

    expect(existsSync(dataRoot)).toBe(false);
    expect(openHerdrTab).not.toHaveBeenCalled();
    expect(startHerdrSession).not.toHaveBeenCalled();
    expect(calls()).toEqual({ claude: [], pi: [] });
  });

  describe.each([
    ["question is missing", { ...completeSessions(), question: undefined }, ["question"]],
    ["the repo has no sessions", undefined, ["spec-planner", "question"]],
  ] as [string, Record<string, unknown> | undefined, string[]][])("when %s", (_case, sessions, missing) => {
    it.each(START_FORMS)("names each missing entry and makes nothing for %s", async (_form, options) => {
      const { dataRoot, calls, start } = useSessions(sessions);

      expect(await start(...options)).toEqual({ code: 1, out: "", err: missingEntries("tasker", missing) });

      expect(existsSync(dataRoot)).toBe(false);
      expect(openHerdrTab).not.toHaveBeenCalled();
      expect(startHerdrSession).not.toHaveBeenCalled();
      expect(calls()).toEqual({ claude: [], pi: [] });
    });
  });

  it.each(START_FORMS)("starts for %s when only the entry of orchestrator is missing", async (_form, options) => {
    const { start } = useSessions({ ...completeSessions(), orchestrator: undefined });

    expect(await start(...options)).toMatchObject({ code: 0, err: "" });
  });
});

describe("the roles and the starts of spec planners", () => {
  function useCommands() {
    const { dataRoot, repoKey } = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    return {
      dataRoot,
      repoKey,
      tables: () => roleDatabaseTables(roleDatabasePath(dataRoot)),
      start: async (name: string) => {
        expect(await runSpecPlanner("start", name, "--repo", repoKey, "--no-session")).toMatchObject({ code: 0 });
      },
      run: (command: "approve" | "end", name: string, ...options: string[]) =>
        runSpecPlanner(command, name, "--repo", repoKey, ...options),
    };
  }

  it("makes a new role for a start after the end", async () => {
    const { dataRoot, repoKey, tables, start, run } = useCommands();
    await start("Spec Work");
    expect(await run("approve", "Spec Work")).toMatchObject({ code: 0, err: "" });

    const { roles, roleSessions, approvals } = tables();
    expect(roles).toHaveLength(1);
    expect(roleSessions).toMatchObject([{ role_id: roles[0].id }]);
    expect(approvals).toMatchObject([{ role_id: roles[0].id }]);
    const { approvedSpecLink } = milestonePlannerLayout(dataRoot, repoSlug(repoKey), "Spec Work", 1).specPlanners;
    expect(readlinkSync(approvedSpecLink)).toBe("1/final");

    expect(await run("end", "Spec Work", "--force")).toMatchObject({ code: 0, err: "" });
    await start("Spec Work");

    expect(tables().roles).toMatchObject([
      { spec_planner_number: 1, ended: 1, end_kind: "forced", ticket_planner_run: null },
      { spec_planner_number: 2, ended: 0, end_kind: null, ticket_planner_run: null },
    ]);
  });

  it("uses the name of the newest start when two names give one slug", async () => {
    const { repoKey, tables, start, run } = useCommands();
    for (const name of ["Spec Work", "Spec-Work"]) {
      await start(name);
      expect(await run("end", name, "--force")).toMatchObject({ code: 0, err: "" });
    }
    await start("Spec Work");

    expect(await run("approve", "Spec Work")).toMatchObject({ code: 0, err: "" });

    const { roles, approvals } = tables();
    expect(roles.map((role) => role.initial_name)).toEqual(["Spec Work", "Spec-Work", "Spec Work"]);
    expect(approvals).toMatchObject([{ role_id: roles[2].id }]);

    expect(await run("approve", "Spec-Work")).toEqual({
      code: 1,
      out: "",
      err: `repo ${repoKey} milestone slug spec-work has current initial name "Spec Work", requested "Spec-Work"\n`,
    });
    expect(tables().approvals).toEqual(approvals);
  });
});

describe("the change from planner.db", () => {
  const initialName = "Spec Work";
  const commandNames = ["start", "approve", "end"];

  function useChangeFixture() {
    const fixture = useTerminalFixture({ repoKey: "codeguru42/tasker" });
    const { dataRoot, repoKey } = fixture;
    // Only a start takes the arguments of the caller. An end skips the checks of the handoff.
    const optionsOf = (command: string, args: string[]) => {
      if (command === "start") return args;
      return command === "end" ? ["--force"] : [];
    };
    return {
      ...fixture,
      layout: milestonePlannerLayout(dataRoot, repoSlug(repoKey), initialName, 1),
      oldPath: join(dataRoot, "planner.db"),
      newPath: join(dataRoot, "roles.db"),
      run: (command: string, ...args: string[]) =>
        runSpecPlanner(command, initialName, "--repo", repoKey, ...optionsOf(command, args)),
    };
  }

  // The fixture with a version 1 planner.db. It has one spec planner, which has its folder final/.
  function useOldPlanner(ended = false) {
    const fixture = useChangeFixture();
    makeOldPlannerDatabase(fixture.dataRoot, 1, [{ repoKey: fixture.repoKey, slug: "spec-work", initialName, ended }]);
    mkdirSync(fixture.layout.specPlanner.final, { recursive: true });
    return fixture;
  }

  it("approves a planner of an old planner.db", async () => {
    const { dataRoot, repoKey, layout, oldPath, newPath, run } = useOldPlanner();

    const result = await run("approve");

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(existsSync(newPath)).toBe(true);
    expect(existsSync(oldPath)).toBe(false);
    expect((await specPlannerRecord(dataRoot, initialName, repoKey))?.approvals).toHaveLength(1);
    expect(readlinkSync(layout.specPlanners.approvedSpecLink)).toBe("1/final");
  });

  it.each(commandNames)("keeps a planner.db that %s cannot read", async (command) => {
    const { dataRoot, argLog, oldPath, newPath, run } = useChangeFixture();
    setHerdrStubs();
    mkdirSync(dataRoot, { recursive: true });
    writeFileSync(oldPath, "not sqlite");

    const result = await run(command);

    expect(result).toEqual({ code: 1, out: "", err: "file is not a database\n" });
    expect(readFileSync(oldPath, "utf8")).toBe("not sqlite");
    expect(existsSync(newPath)).toBe(false);
    expect(readArgLog(argLog)).toEqual([]);
    expect(openHerdrTab).not.toHaveBeenCalled();
    expect(startHerdrSession).not.toHaveBeenCalled();
  });

  it("makes only roles.db for a start with no database", async () => {
    const { oldPath, newPath, run } = useChangeFixture();

    expect(await run("start", "--no-session")).toMatchObject({ code: 0, err: "" });

    expect(existsSync(newPath)).toBe(true);
    expect(existsSync(oldPath)).toBe(false);
  });

  it("makes no data root for an approval with no database", async () => {
    const { dataRoot, run } = useChangeFixture();

    expect((await run("approve")).code).toBe(1);

    expect(existsSync(dataRoot)).toBe(false);
  });

  it.each(commandNames)(
    "keeps the rows when %s cannot rename planner.db, and the next run renames it",
    async (command) => {
      // A start needs an ended spec planner. An approval and an end need an open one.
      const { oldPath, newPath, run } = useOldPlanner(command === "start");
      const before = oldPlannerTables(oldPath);
      onTestFinished(() => {
        renameBoundary.callback = null;
      });
      renameBoundary.callback = (source) => {
        if (source.endsWith("planner.db")) throw new Error("rename refused");
      };

      const result = await run(command, "--no-session");

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toContain("rename refused");
      expect(oldPlannerTables(oldPath)).toEqual(before);
      expect(existsSync(newPath)).toBe(false);

      renameBoundary.callback = null;
      expect(await run(command, "--no-session")).toMatchObject({ code: 0, err: "" });
      expect(existsSync(newPath)).toBe(true);
    },
  );
});

describe("the layout migration of a command", () => {
  function useSteps(...steps: LayoutStep[]): void {
    testSteps.list = steps;
    onTestFinished(() => {
      testSteps.list = undefined;
    });
  }

  // The data root of a running spec planner that started before the only layout step came. The step moves
  // <data root>/old.md to <data root>/new.md.
  async function useOneStep() {
    const fixture = useSayHiFixture();
    const { dataRoot, repoKey, start } = fixture;
    const dbPath = roleDatabasePath(dataRoot);
    useSteps();
    expect((await start()).code).toBe(0);
    const from = join(dataRoot, "old.md");
    const to = join(dataRoot, "new.md");
    writeFileSync(from, "old\n");
    const step = vi.fn<LayoutStep>(() => [{ from, to }]);
    useSteps(step);
    // The rows of the three tables and each entry of the data root, apart from the files of the database.
    const state = () => ({
      ...roleDatabaseTables(dbPath),
      tree: treeSnapshot(dataRoot).filter(({ path }) => !path.startsWith(basename(dbPath))),
    });
    const run = (command: string) =>
      command === "start" ? start() : runSpecPlanner(command, "Say hi now", "--repo", repoKey);
    return { ...fixture, dbPath, from, to, step, state, run };
  }

  // Case 46
  it.each(["start", "approve", "end", "show-spec"])("stops %s before its own work at a conflict", async (command) => {
    const { dbPath, from, to, state, run } = await useOneStep();
    writeFileSync(to, "other\n");
    const before = state();

    const result = await run(command);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `conflict: ${JSON.stringify(from)} to ${JSON.stringify(to)}: the target differs\n`,
    });
    expect(state()).toEqual(before);
    expect(layoutStepRows(dbPath)).toEqual([]);
  });

  // Case 47
  it("moves a file and prints only the start prompt, and the second command calls no step", async () => {
    const { dataRoot, repoKey, start, prompt } = useSayHiFixture();
    const from = join(dataRoot, "old.md");
    const to = join(dataRoot, "new.md");
    writeFileWithParents(from, "old\n");
    const step = vi.fn<LayoutStep>(() => [{ from, to }]);
    useSteps(step);

    const result = await start();

    expect(result).toEqual({
      code: 0,
      out: prompt(),
      err: "",
    });
    expect(existsSync(from)).toBe(false);
    expect(readFileSync(to, "utf8")).toBe("old\n");
    const rows = layoutStepRows(roleDatabasePath(dataRoot));
    expect(rows).toEqual([{ number: 1, ran_at: expect.any(String) as string }]);
    expect(step).toHaveBeenCalledTimes(1);

    expect(await runSpecPlanner("end", "Say hi now", "--repo", repoKey, "--force")).toMatchObject({ code: 0, err: "" });
    expect(step).toHaveBeenCalledTimes(1);
    expect(layoutStepRows(roleDatabasePath(dataRoot))).toEqual(rows);
  });

  it("gives a step the configuration and the environment of the command", async () => {
    const { dataRoot, start } = useSayHiFixture();
    const step = vi.fn<LayoutStep>(() => []);
    useSteps(step);

    expect((await start()).code).toBe(0);

    expect(step).toHaveBeenCalledTimes(1);
    expect(step).toHaveBeenCalledWith(dataRoot, {
      config: expect.objectContaining({ dataRoot }) as unknown,
      env: process.env,
    });
  });

  // Case 48
  it("makes no database for an approval", async () => {
    const { dataRoot, repoKey } = useSayHiFixture();
    const step = vi.fn<LayoutStep>(() => []);
    useSteps(step);

    const result = await runSpecPlanner("approve", "Say hi now", "--repo", repoKey);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `no spec planner exists for repo ${repoKey} and initial name "Say hi now"\n`,
    });
    expect(existsSync(roleDatabasePath(dataRoot))).toBe(false);
    expect(step).not.toHaveBeenCalled();
  });

  it("calls no step for a database of a newer schema version", async () => {
    const { dbPath, step, state, run } = await useOneStep();
    withRawDatabase(dbPath, (db) => db.exec("PRAGMA user_version = 8"));
    const before = state();

    const result = await run("start");

    expect(result).toEqual({
      code: 1,
      out: "",
      err: "database schema version 8 is newer than this tasker supports (7)\n",
    });
    expect(step).not.toHaveBeenCalled();
    expect(state()).toEqual(before);
  });

  it.each(["start", "approve", "end"])("stops %s when the database refuses the row of the step", async (command) => {
    const { dbPath, step, state, run } = await useOneStep();
    withRawDatabase(dbPath, (db) =>
      db.exec(
        "CREATE TRIGGER refuse_layout_step BEFORE INSERT ON layout_steps BEGIN SELECT RAISE(ABORT, 'row refused'); END",
      ),
    );
    const { roles, roleSessions, approvals } = state();

    const result = await run(command);

    expect(result).toEqual({ code: 1, out: "", err: "row refused\n" });
    expect(step).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({ roles, roleSessions, approvals });
    expect(layoutStepRows(dbPath)).toEqual([]);
  });
});

describe("the layout steps of the planner files", () => {
  const OUTSIDE_SPEC = "spec-planners/1/proposals/outside-spec";
  const NEW_LINK = "-> ../../spec-planners/1/proposals/outside-spec";
  // The rows of the role database after each layout step ran.
  const ALL_STEPS = [1, 2, 3, 4, 5];

  // The start fixture with files in its data root. A key of files is a path relative to the data root. A value is the
  // text of a file, or "-> " with the target text of a link. gh is a fake with the answers. Without an answer, each call
  // of gh fails the test.
  function useDataRoot(
    files: Record<string, string> = {},
    options: { otherRepos?: Record<string, Record<string, unknown>>; answers?: readonly FakeGhAnswer[] } = {},
  ) {
    const fixture = useSayHiFixture({ otherRepos: options.otherRepos });
    const ghDir = useTempDir("tasker-spec-planner-gh-");
    const gh = fakeGh(ghDir, {}, options.answers ?? []);
    useProcessEnv({ TASKER_GH_BIN: gh.env.TASKER_GH_BIN });
    const { dataRoot } = fixture;
    const dbPath = roleDatabasePath(dataRoot);
    for (const [name, value] of Object.entries(files)) {
      const path = join(dataRoot, name);
      mkdirSync(dirname(path), { recursive: true });
      if (value.startsWith("-> ")) symlinkSync(value.slice(3), path);
      else writeFileSync(path, value);
    }
    return {
      ...fixture,
      gh,
      ghDir,
      dbPath,
      // The files and links of the data root in the form of the argument, without the database and the started planner.
      contents: () =>
        Object.fromEntries(
          treeSnapshot(dataRoot)
            .filter(
              ({ path, type }) =>
                type !== "directory" && !path.startsWith(basename(dbPath)) && !path.includes("/say-hi-now/"),
            )
            .map(({ path, type }) => {
              const full = join(dataRoot, path);
              return [path, type === "link" ? `-> ${readlinkSync(full)}` : readFileSync(full, "utf8")];
            }),
        ),
      rowNumbers: () => layoutStepRows(dbPath).map(({ number }) => number),
    };
  }

  // A fixture with the files below ticket-planner/ of a milestone folder with a lower case name.
  function useTicketPlanner(files: Record<string, string>) {
    const prefix = "codeguru42-tasker/m32-initial-planner/ticket-planner/";
    const withPrefix = (names: Record<string, string>) =>
      Object.fromEntries(Object.entries(names).map(([name, value]) => [prefix + name, value]));
    const fixture = useDataRoot(withPrefix(files));
    return { ...fixture, ticketPlanner: join(fixture.dataRoot, prefix), withPrefix };
  }

  // The absolute text of an old outside link. It names the milestone folder from before step 1.
  const oldLink = (dataRoot: string) =>
    join(dataRoot, "codeguru42-tasker", "M32-Initial-Planner", ...OUTSIDE_SPEC.split("/"));

  // The result of cases 52 and 54.
  function expectCase52({ dataRoot, contents, rowNumbers }: ReturnType<typeof useDataRoot>): void {
    const milestone = "codeguru42-tasker/m32-initial-planner";
    expect(contents()).toEqual({
      [`${milestone}/${OUTSIDE_SPEC}/p.md`]: "outside spec\n",
      [`${milestone}/ticket-planner/1/proposal-states.md`]: "states\n",
      [`${milestone}/ticket-planner/1/drafts/a.md`]: "draft\n",
      [`${milestone}/ticket-planner/1/proposals/1.md`]: "proposal\n",
      [`${milestone}/ticket-planner/outside-spec/1`]: NEW_LINK,
    });
    const ticketPlanner = join(dataRoot, milestone, "ticket-planner");
    expect(readFileSync(join(ticketPlanner, "outside-spec", "1", "p.md"), "utf8")).toBe("outside spec\n");
    expect(existsSync(join(ticketPlanner, "1", "proposals", "outside-spec"))).toBe(false);
    // A move removes only the folders at and under its own old path, so the old proposals/ folder stays.
    const oldProposals = join(ticketPlanner, "proposals");
    expect(fs.readdirSync(oldProposals)).toEqual(["outside-spec"]);
    expect(fs.readdirSync(join(oldProposals, "outside-spec"))).toEqual([]);
    expect(rowNumbers()).toEqual(ALL_STEPS);
  }

  // Case 18
  // Case 4 of the old pane proposal files
  it("runs each step for a new data root and prints only the start prompt", async () => {
    const { start, prompt, contents, rowNumbers } = useDataRoot();

    expect(await start()).toEqual({ code: 0, out: prompt(), err: "" });

    expect(rowNumbers()).toEqual(ALL_STEPS);
    expect(contents()).toEqual({});
  });

  // Case 50
  it("approves a planner of an old milestone folder at its new path", async () => {
    const old = "codeguru42-tasker/M32-Initial-Planner";
    const milestone = "codeguru42-tasker/m32-initial-planner";
    const { dataRoot, repoKey, dbPath, contents, rowNumbers } = useDataRoot({
      [`${old}/spec-planners/1/final/spec.md`]: "spec\n",
      [`${old}/spec-planners/final`]: "-> 1/final",
      [`${old}/ticket-planner/pane-proposals/1.md`]: "pane proposal\n",
      [`${old}/decisions/a.md`]: "decision\n",
    });
    const initialName = "M32 — Initial Planner";
    makeOldPlannerDatabase(dataRoot, 1, [{ repoKey, slug: "M32-Initial-Planner", initialName }]);

    const result = await runSpecPlanner("approve", initialName, "--repo", repoKey);

    expect(result).toEqual({
      code: 0,
      out: `approved spec: ${join(dataRoot, milestone, "spec-planners", "final")}\n`,
      err: "",
    });
    expect(contents()).toEqual({
      [`${milestone}/spec-planners/1/final/spec.md`]: "spec\n",
      [`${milestone}/spec-planners/final`]: "-> 1/final",
      [`${milestone}/ticket-planner/1/proposals/1.md`]: "pane proposal\n",
      [`${milestone}/decisions/a.md`]: "decision\n",
    });
    expect(existsSync(join(dataRoot, old))).toBe(false);
    expect(plannerRows(dataRoot)).toMatchObject([
      { initial_name: initialName, milestone_slug: "m32-initial-planner", spec_planner_number: 1, ended: 0 },
    ]);
    expect(roleDatabaseTables(dbPath).approvals).toMatchObject([{ role_id: 1 }]);
    expect(rowNumbers()).toEqual(ALL_STEPS);
  });

  // Case 51
  it("moves only the milestone folder with an upper case name", async () => {
    const others = {
      "clones/CodeGuru42-Tasker/a.md": "clone\n",
      "artifacts/CodeGuru42-Tasker-5/a.md": "artifact\n",
      "prompts/a.md": "prompt\n",
      "CodeGuru42-Tasker/orchestrators/m32/a.md": "orchestrator\n",
      "CodeGuru42-Tasker/adhoc-857/a.md": "ad hoc\n",
    };
    const { start, contents, rowNumbers } = useDataRoot({ ...others, "CodeGuru42-Tasker/Spec-Work/a.md": "work\n" });

    expect(await start()).toMatchObject({ code: 0, err: "" });

    expect(contents()).toEqual({ ...others, "CodeGuru42-Tasker/spec-work/a.md": "work\n" });
    expect(rowNumbers()).toEqual(ALL_STEPS);
  });

  // Case 52
  it("moves the ticket planner files into the folder of run 1 and gives the outside link its new target", async () => {
    const old = "codeguru42-tasker/M32-Initial-Planner";
    const fixture = useDataRoot({
      [`${old}/${OUTSIDE_SPEC}/p.md`]: "outside spec\n",
      [`${old}/ticket-planner/proposal-states.md`]: "states\n",
      [`${old}/ticket-planner/drafts/a.md`]: "draft\n",
      [`${old}/ticket-planner/proposals/1.md`]: "proposal\n",
    });
    const links = join(fixture.dataRoot, old, "ticket-planner", "proposals", "outside-spec");
    mkdirSync(links);
    symlinkSync(oldLink(fixture.dataRoot), join(links, "1"));

    expect(await fixture.start()).toMatchObject({ code: 0, err: "" });

    expectCase52(fixture);
  });

  // Case 53
  it("keeps the files of the run folders and the new outside link", async () => {
    const { ticketPlanner, start, contents, rowNumbers, withPrefix } = useTicketPlanner({
      "1/drafts/a.md": "draft 1\n",
      "2/drafts/b.md": "draft 2\n",
      "outside-spec/1": NEW_LINK,
    });
    const before = treeSnapshot(ticketPlanner);

    expect(await start()).toMatchObject({ code: 0, err: "" });

    expect(treeSnapshot(ticketPlanner)).toEqual(before);
    expect(contents()).toEqual(
      withPrefix({ "1/drafts/a.md": "draft 1\n", "2/drafts/b.md": "draft 2\n", "outside-spec/1": NEW_LINK }),
    );
    expect(rowNumbers()).toEqual(ALL_STEPS);
  });

  // Case 54
  it("finishes step 2 after a stop in the middle of it", async () => {
    const fixture = useTicketPlanner({
      "proposal-states.md": "states\n",
      "1/drafts/a.md": "draft\n",
      "proposals/1.md": "proposal\n",
      "outside-spec/1": NEW_LINK,
    });
    const { dataRoot, ticketPlanner, dbPath } = fixture;
    writeFileWithParents(join(ticketPlanner, "..", OUTSIDE_SPEC, "p.md"), "outside spec\n");
    mkdirSync(join(ticketPlanner, "proposals", "outside-spec"));
    symlinkSync(oldLink(dataRoot), join(ticketPlanner, "proposals", "outside-spec", "1"));
    const oldPath = makeOldPlannerDatabase(dataRoot, 2);
    const row = { number: 1, ran_at: "2026-01-01T00:00:00.000Z" };
    withRawDatabase(oldPath, (db) =>
      db.prepare("INSERT INTO layout_steps (number, ran_at) VALUES (?, ?)").run(row.number, row.ran_at),
    );

    expect(await fixture.start()).toMatchObject({ code: 0, err: "" });

    expectCase52(fixture);
    expect(layoutStepRows(dbPath)[0]).toEqual(row);
  });

  it("joins the files of an upper case folder and its lower case folder", async () => {
    const { start, contents } = useDataRoot({
      "codeguru42-tasker/Spec-Work/decisions/a.md": "a\n",
      "codeguru42-tasker/spec-work/decisions/b.md": "b\n",
    });

    expect(await start()).toMatchObject({ code: 0, err: "" });

    expect(contents()).toEqual({
      "codeguru42-tasker/spec-work/decisions/a.md": "a\n",
      "codeguru42-tasker/spec-work/decisions/b.md": "b\n",
    });
  });

  // Review Focus 2
  it("moves no file when two upper case folders have a file of one name", async () => {
    const files = { "codeguru42-tasker/SPEC-WORK/a.md": "one\n", "codeguru42-tasker/Spec-Work/a.md": "two\n" };
    const { dataRoot, start, contents, rowNumbers } = useDataRoot(files);

    const result = await start();

    const target = JSON.stringify(join(dataRoot, "codeguru42-tasker", "spec-work", "a.md"));
    const lines = Object.keys(files).map(
      (name) => `conflict: ${JSON.stringify(join(dataRoot, name))} to ${target}: two sources have this target\n`,
    );
    expect(result).toEqual({ code: 1, out: "", err: lines.join("") });
    expect(contents()).toEqual(files);
    expect(rowNumbers()).toEqual([]);
  });

  // Review Focus 5. The second command also shows that a finished step 1 does not run again.
  it("moves no file of step 2 when the folder of run 1 is a file, and finishes step 2 after its removal", async () => {
    const { dataRoot, dbPath, ticketPlanner, start, contents, rowNumbers, withPrefix } = useTicketPlanner({
      "1": "a file\n",
      "drafts/a.md": "draft\n",
    });
    const run1 = join(ticketPlanner, "1");

    const failed = await start();

    expect(failed).toMatchObject({ code: 1, out: "" });
    expect(failed.err.split("\n")).toContain(
      `invalid move: ${JSON.stringify(run1)} to ${JSON.stringify(join(run1, "1"))}: one path is in the other`,
    );
    expect(contents()).toEqual(withPrefix({ "1": "a file\n", "drafts/a.md": "draft\n" }));
    const [row] = layoutStepRows(dbPath);
    expect(rowNumbers()).toEqual([1]);

    fs.rmSync(run1);
    const late = "codeguru42-tasker/Late-Work/a.md";
    writeFileWithParents(join(dataRoot, late), "late\n");

    expect(await start()).toMatchObject({ code: 0, err: "" });

    expect(contents()).toEqual({ ...withPrefix({ "1/drafts/a.md": "draft\n" }), [late]: "late\n" });
    expect(rowNumbers()).toEqual(ALL_STEPS);
    expect(layoutStepRows(dbPath)[0]).toEqual(row);
  });

  it("moves each other entry of the old outside-spec folder into the proposals of run 1", async () => {
    const { start, contents, withPrefix } = useTicketPlanner({
      "proposals/outside-spec/1.md": "a file\n",
      "proposals/outside-spec/2": "a file with a number\n",
      "proposals/outside-spec/other": "-> ../1.md",
    });

    expect(await start()).toMatchObject({ code: 0, err: "" });

    expect(contents()).toEqual(
      withPrefix({
        "1/proposals/outside-spec/1.md": "a file\n",
        "1/proposals/outside-spec/2": "a file with a number\n",
        "1/proposals/outside-spec/other": "-> ../1.md",
      }),
    );
  });

  it.each([
    ["a plain file", "a file\n"],
    ["a link to a folder", "-> ../kept"],
  ])("moves proposals as one entry when it is %s", async (_kind, value) => {
    const { ticketPlanner, start, contents, withPrefix } = useTicketPlanner({ proposals: value });
    writeFileWithParents(join(ticketPlanner, "..", "kept", "outside-spec", "a.md"), "kept\n");

    expect(await start()).toMatchObject({ code: 0, err: "" });

    expect(contents()).toEqual({
      ...withPrefix({ "1/proposals": value }),
      "codeguru42-tasker/m32-initial-planner/kept/outside-spec/a.md": "kept\n",
    });
  });

  it("keeps a folder whose name is no path slug", async () => {
    const files = {
      "codeguru42-tasker/My Notes/a.md": "note\n",
      "codeguru42-tasker/My Notes/ticket-planner/drafts/a.md": "draft\n",
    };
    const { start, contents, rowNumbers } = useDataRoot(files);

    expect(await start()).toMatchObject({ code: 0, err: "" });

    expect(contents()).toEqual(files);
    expect(rowNumbers()).toEqual(ALL_STEPS);
  });

  describe("the orchestrator folders", () => {
    const R = "codeguru42-tasker";
    const MAIN = "codeguru42/tasker";
    // The closed milestone makes sure that the step also uses closed milestones.
    const MAIN_MILESTONES: Milestone[] = [
      { title: "M31 — Orchestrator", state: "open" },
      { title: "M7 — Build and verify", state: "closed" },
    ];
    const SIDE_REPO = { "octo/side": { provider: "github", account: "octo", project: "octo/app" } };
    const mainToken = ghTokenAnswer("codeguru42", "gho_main");
    const sideToken = ghTokenAnswer("octo", "gho_octo");
    const mainAnswers = (milestones: readonly Milestone[] = MAIN_MILESTONES) => [
      mainToken,
      githubMilestonesAnswer({ project: MAIN, milestones }),
    ];
    // The answer of a failed read of the milestones.
    const failedRead = (project: string) => ({
      args: githubMilestonesAnswer({ project, milestones: [] }).args,
      stderr: "HTTP 500\n",
      exitCode: 1,
    });
    const milestoneArgs = (project: string) => githubMilestonesAnswer({ project, milestones: [] }).args;

    // Case 3
    it("moves each orchestrator folder into the folder of its milestone, and a second start calls no gh", async () => {
      const m31 = {
        "questions/a.md": "question a\n",
        "proposals/1.md": "proposal 1\n",
        "handoffs/h.md": "handoff\n",
        "drafts/p.md": "draft p\n",
        "state.md": "state\n",
      };
      const below = (folder: string) =>
        Object.fromEntries(Object.entries(m31).map(([name, text]) => [`${R}/${folder}/${name}`, text]));
      const { dataRoot, repoKey, gh, start, prompt, contents, rowNumbers } = useDataRoot(
        {
          ...below("orchestrators/m31"),
          [`${R}/orchestrators/m7/questions/q.md`]: "question of m7\n",
          [`${R}/orchestrators/qol/questions/q.md`]: "question of qol\n",
          [`${R}/orchestrators/planner-states.md`]: "planner states\n",
        },
        { answers: mainAnswers() },
      );
      const bytes = Buffer.from([0x00, 0xff]);
      writeFileSync(join(dataRoot, R, "orchestrators", "m31", "drafts", "b.bin"), bytes);

      expect(await start()).toEqual({ code: 0, out: prompt(), err: "" });

      const newBinary = `${R}/m31-orchestrator/orchestrator/drafts/b.bin`;
      expect(contents()).toEqual({
        ...below("m31-orchestrator/orchestrator"),
        [newBinary]: bytes.toString("utf8"),
        [`${R}/m7-build-and-verify/orchestrator/questions/q.md`]: "question of m7\n",
        [`${R}/qol/orchestrator/questions/q.md`]: "question of qol\n",
        [`${R}/orchestrators/planner-states.md`]: "planner states\n",
      });
      expect(readFileSync(join(dataRoot, newBinary))).toEqual(bytes);
      expect(fs.readdirSync(join(dataRoot, R, "orchestrators"))).toEqual(["planner-states.md"]);
      expect(rowNumbers()).toEqual(ALL_STEPS);
      const before = gh.calls();
      const reads = before.filter(({ args }) => args[0] === "api").map(({ args }) => args);
      expect(reads).toEqual([milestoneArgs(MAIN)]);
      expect(await runSpecPlanner("end", "Say hi now", "--repo", repoKey, "--force")).toMatchObject({
        code: 0,
        err: "",
      });

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(gh.calls()).toEqual(before);
    });

    // Case 4
    it("gives a folder with no matching milestone its own name", async () => {
      const { start, contents, rowNumbers } = useDataRoot(
        { [`${R}/orchestrators/m3/questions/q.md`]: "q\n" },
        { answers: mainAnswers() },
      );

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual({ [`${R}/m3/orchestrator/questions/q.md`]: "q\n" });
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Case 5
    it("moves nothing when the read of the milestones fails, and moves the folder at the next command", async () => {
      const files = { [`${R}/orchestrators/m31/questions/a.md`]: "a\n" };
      const { ghDir, start, contents, rowNumbers } = useDataRoot(files, { answers: [mainToken, failedRead(MAIN)] });

      const failed = await start();

      expect(failed).toMatchObject({ code: 1, out: "" });
      expect(failed.err).toMatch(/^step 3 failed: /);
      expect(contents()).toEqual(files);
      expect(rowNumbers()).toEqual([1, 2]);

      fakeGh(ghDir, {}, mainAnswers());

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual({ [`${R}/m31-orchestrator/orchestrator/questions/a.md`]: "a\n" });
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Case 6
    it.each<[string, Record<string, string>]>([
      ["no orchestrators folder", {}],
      ["only a file in the orchestrators folder", { [`${R}/orchestrators/planner-states.md`]: "planner states\n" }],
    ])("calls no gh for a repo with %s", async (_state, files) => {
      const { gh, start, contents, rowNumbers } = useDataRoot(files);

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual(files);
      expect(gh.calls()).toEqual([]);
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Case 7
    it("joins the orchestrator folder and an upper case folder of one milestone", async () => {
      const { start, contents, rowNumbers } = useDataRoot(
        {
          [`${R}/M31-Orchestrator/ticket-planner/questions/t.md`]: "t\n",
          [`${R}/orchestrators/m31/questions/a.md`]: "a\n",
        },
        { answers: mainAnswers() },
      );

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual({
        [`${R}/m31-orchestrator/ticket-planner/1/questions/t.md`]: "t\n",
        [`${R}/m31-orchestrator/orchestrator/questions/a.md`]: "a\n",
      });
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Case 8
    it("reads the milestones of the project of another repo with its account", async () => {
      const { gh, start, contents, rowNumbers } = useDataRoot(
        { "octo-side/orchestrators/m1/questions/b.md": "b\n" },
        {
          otherRepos: SIDE_REPO,
          answers: [
            sideToken,
            githubMilestonesAnswer({ project: "octo/app", milestones: [{ title: "M1 — Start", state: "open" }] }),
          ],
        },
      );

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(gh.calls()).toContainEqual({ args: milestoneArgs("octo/app"), ghToken: "gho_octo", env: {} });
      expect(contents()).toEqual({ "octo-side/m1-start/orchestrator/questions/b.md": "b\n" });
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Case 9
    it("finds a milestone after 100 other titles", async () => {
      const others = Array.from({ length: 100 }, (_, i) => ({ title: `Other ${i + 1}`, state: "open" as const }));
      const { start, contents, rowNumbers } = useDataRoot(
        { [`${R}/orchestrators/m31/questions/a.md`]: "a\n" },
        { answers: mainAnswers([...others, ...MAIN_MILESTONES]) },
      );

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual({ [`${R}/m31-orchestrator/orchestrator/questions/a.md`]: "a\n" });
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    it("moves no folder of any repo when the read of the second repo fails", async () => {
      const files = {
        [`${R}/orchestrators/m31/questions/a.md`]: "a\n",
        "octo-side/orchestrators/m1/questions/b.md": "b\n",
      };
      const { gh, start, contents, rowNumbers } = useDataRoot(files, {
        otherRepos: SIDE_REPO,
        answers: [...mainAnswers(), sideToken, failedRead("octo/app")],
      });

      const failed = await start();

      expect(failed).toMatchObject({ code: 1, out: "" });
      expect(failed.err).toMatch(/^step 3 failed: /);
      const reads = gh
        .calls()
        .filter(({ args }) => args[0] === "api")
        .map(({ args }) => args);
      expect(reads).toEqual([milestoneArgs(MAIN), milestoneArgs("octo/app")]);
      expect(contents()).toEqual(files);
      expect(rowNumbers()).toEqual([1, 2]);
    });

    it("moves no file when a target has other content", async () => {
      const source = `${R}/orchestrators/m31/state.md`;
      const target = `${R}/m31-orchestrator/orchestrator/state.md`;
      const files = { [source]: "old\n", [target]: "new\n", [`${R}/orchestrators/m31/questions/a.md`]: "a\n" };
      const { dataRoot, start, contents, rowNumbers } = useDataRoot(files, { answers: mainAnswers() });

      const paths = [source, target].map((path) => JSON.stringify(join(dataRoot, path)));
      expect(await start()).toEqual({
        code: 1,
        out: "",
        err: `conflict: ${paths[0]} to ${paths[1]}: the target differs\n`,
      });

      expect(contents()).toEqual(files);
      expect(rowNumbers()).toEqual([1, 2]);
    });

    it("gives a folder with an upper case name and no matching milestone its lower case name", async () => {
      const { start, contents, rowNumbers } = useDataRoot(
        { [`${R}/orchestrators/QOL/a.md`]: "a\n" },
        { answers: mainAnswers() },
      );

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual({ [`${R}/qol/orchestrator/a.md`]: "a\n" });
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    it.each<[string, Record<string, string>, Record<string, Record<string, unknown>>]>([
      [
        "folders whose names are no path slugs",
        { [`${R}/orchestrators/My Notes/a.md`]: "note\n", [`${R}/orchestrators/a--b/a.md`]: "a\n" },
        {},
      ],
      [
        "a folder of a Jira repo",
        { "work/orchestrators/x/a.md": "a\n" },
        { work: { provider: "jira", project: "TEST" } },
      ],
      ["a link to a folder", { [`${R}/notes/a.md`]: "a\n", [`${R}/orchestrators/l`]: "-> ../notes" }, {}],
    ])("keeps %s and calls no gh", async (_kind, files, otherRepos) => {
      const { gh, start, contents, rowNumbers } = useDataRoot(files, { otherRepos });

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual(files);
      expect(gh.calls()).toEqual([]);
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });
  });

  describe("the input files of the planners", () => {
    const SLUG = "m36-ticket-planner";
    const HOUR_MS = 60 * 60 * 1000;
    const commandText = (argument: string) =>
      `Do you approve this command?\n\n\`\`\`sh\ngh issue comment 7 ${argument}\n\`\`\`\n`;
    const naming = (path: string) => commandText(`--body-file ${path}`);

    // The fixture with an empty old temporary folder.
    function useOldTemp() {
      const fixture = useDataRoot();
      const temp = useTempDir("tasker-old-temp-");
      useProcessEnv({ TASKER_OLD_TEMP_DIR: temp });
      const milestone = join(fixture.dataRoot, "codeguru42-tasker", SLUG);
      return {
        ...fixture,
        temp,
        specPlanner: (number: number) => join(milestone, "spec-planners", String(number)),
        ticketPlanner: (number: number) => join(milestone, "ticket-planner", String(number)),
        // Writes a file into the old folder of the slug and gives its path.
        writeOld: (slug: string, name = "body.md", text = "body\n") => {
          const path = join(temp, slug, "drafts", name);
          writeFileWithParents(path, text);
          return path;
        },
      };
    }

    async function expectMove(start: () => Promise<unknown>, from: string, roleFolder: string): Promise<void> {
      const bytes = readFileSync(from);

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(existsSync(from)).toBe(false);
      expect(readFileSync(join(roleFolder, "writer", basename(from)))).toEqual(bytes);
    }

    // The command passes, and each entry of the old temporary folder and of the role folders stays.
    async function expectNoMove({ start, temp, dataRoot }: ReturnType<typeof useOldTemp>): Promise<void> {
      const milestone = join(dataRoot, "codeguru42-tasker", SLUG);
      const entries = () => [temp, milestone].map((folder) => (existsSync(folder) ? treeSnapshot(folder) : []));
      const before = entries();

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(entries()).toEqual(before);
    }

    it("moves the input file of a spec planner with the same bytes and keeps a draft and a report", async () => {
      const { start, specPlanner, writeOld } = useOldTemp();
      const input = writeOld(SLUG);
      const bytes = Buffer.from([0xff, 0xfe, 0x00, 0x80, 0x0a]);
      writeFileSync(input, bytes);
      const draft = writeOld(SLUG, "draft.md", "draft\n");
      const report = writeOld(SLUG, "report.md", "report\n");
      writeQuestion(specPlanner(1), "sp-1.1", naming(input));

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(existsSync(input)).toBe(false);
      expect(readFileSync(join(specPlanner(1), "writer", "body.md"))).toEqual(bytes);
      expect(readFileSync(draft, "utf8")).toBe("draft\n");
      expect(readFileSync(report, "utf8")).toBe("report\n");
    });

    it("moves an input file of the milestone planner into the folder of run 1", async () => {
      const { start, ticketPlanner, writeOld } = useOldTemp();
      const input = writeOld(`m32-${SLUG}`);
      writeQuestion(ticketPlanner(1), "q-1", naming(input));

      await expectMove(start, input, ticketPlanner(1));
    });

    it("moves an input file of ticket planner 2 into the folder of run 2", async () => {
      const { start, ticketPlanner, writeOld } = useOldTemp();
      const input = writeOld(SLUG);
      writeQuestion(ticketPlanner(2), "q-1", naming(input));

      await expectMove(start, input, ticketPlanner(2));
    });

    it("moves an input file from an old folder with upper case letters", async () => {
      const { start, specPlanner, writeOld } = useOldTemp();
      const input = writeOld("M36-Ticket-Planner");
      writeQuestion(specPlanner(1), "sp-1.1", naming(input));

      await expectMove(start, input, specPlanner(1));
    });

    it.each(["pane-d1", "tab-1"])("moves an input file that only the decision artifact %s names", async (reference) => {
      const { start, specPlanner, writeOld } = useOldTemp();
      const input = writeOld(SLUG);
      writeQuestion(specPlanner(1), "sp-1.1", "A question with no command.\n");
      const decision = join(specPlanner(1), "decisions", `sp-1.1-${reference}.md`);
      writeFileWithParents(decision, naming(input));
      ageFile(decision, HOUR_MS);

      await expectMove(start, input, specPlanner(1));
    });

    it.each<[string, (path: string) => string]>([
      ["--body-file=<path>", (path) => `--body-file=${path}`],
      ["a quoted path", (path) => `--body-file "${path}"`],
      ["-F <path>", (path) => `-F ${path}`],
      ["a path on the next line", (path) => `--body-file \\\n  ${path}`],
      ["a path before ;", (path) => `--body-file ${path}; echo done`],
      ["a path before )", (path) => `--body-file ${path})`],
    ])("finds the input file of a command with %s", async (_form, argument) => {
      const { start, specPlanner, writeOld } = useOldTemp();
      const input = writeOld(SLUG);
      writeQuestion(specPlanner(1), "sp-1.1", commandText(argument(input)));

      await expectMove(start, input, specPlanner(1));
    });

    it("keeps the file when the data root has no role folder", async () => {
      const fixture = useOldTemp();
      fixture.writeOld(SLUG);

      await expectNoMove(fixture);
    });

    it.each<[string, (path: string) => void]>([
      ["is missing", () => {}],
      ["is a file", (path) => writeFileSync(path, "a file\n")],
    ])("passes when the old temporary folder %s", async (_state, make) => {
      const fixture = useOldTemp();
      const oldTemp = join(fixture.temp, "old");
      make(oldTemp);
      useProcessEnv({ TASKER_OLD_TEMP_DIR: oldTemp });
      writeQuestion(fixture.specPlanner(1), "sp-1.1", naming(join(oldTemp, SLUG, "drafts", "body.md")));

      await expectNoMove(fixture);
    });

    it("keeps a file of the same slug that no text names", async () => {
      const fixture = useOldTemp();
      fixture.writeOld(SLUG);
      writeQuestion(fixture.specPlanner(1), "sp-1.1", "A question with no command.\n");

      await expectNoMove(fixture);
    });

    // Review Focus 1
    it("keeps a draft that is older than the question that names it", async () => {
      const fixture = useOldTemp();
      const draft = fixture.writeOld(SLUG);
      ageFile(draft, 2 * HOUR_MS);
      writeQuestion(fixture.specPlanner(1), "sp-1.1", naming(draft));

      await expectNoMove(fixture);
    });

    // Review Focus 2
    it("keeps the file of an open question", async () => {
      const fixture = useOldTemp();
      writeQuestion(fixture.specPlanner(1), "sp-1.1", naming(fixture.writeOld(SLUG)), "open");

      await expectNoMove(fixture);
    });

    // Review Focus 3
    it("keeps a file that two role folders name", async () => {
      const fixture = useOldTemp();
      const input = fixture.writeOld(SLUG);
      writeQuestion(fixture.specPlanner(1), "sp-1.1", naming(input));
      writeQuestion(fixture.ticketPlanner(1), "q-1", naming(input));

      await expectNoMove(fixture);
    });

    // Review Focus 3
    it("keeps a file of the milestone planner that a spec planner names", async () => {
      const fixture = useOldTemp();
      writeQuestion(fixture.specPlanner(1), "sp-1.1", naming(fixture.writeOld(`m32-${SLUG}`)));

      await expectNoMove(fixture);
    });

    // Review Focus 4
    it.each<[string, (path: string) => void]>([
      ["a link", (path) => symlinkSync("target.md", path)],
      ["a folder", (path) => writeFileWithParents(join(path, "a.md"), "a\n")],
    ])("keeps %s at the named path", async (_kind, make) => {
      const fixture = useOldTemp();
      const path = join(dirname(fixture.writeOld(SLUG, "target.md")), "body.md");
      make(path);
      writeQuestion(fixture.specPlanner(1), "sp-1.1", naming(path));

      await expectNoMove(fixture);
    });

    // Review Focus 5
    it("stops the command and keeps both files when the target has other content", async () => {
      const { start, specPlanner, writeOld, rowNumbers } = useOldTemp();
      const input = writeOld(SLUG);
      const target = join(specPlanner(1), "writer", "body.md");
      writeFileWithParents(target, "other\n");
      writeQuestion(specPlanner(1), "sp-1.1", naming(input));

      const result = await start();

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toContain("the target differs");
      expect(readFileSync(input, "utf8")).toBe("body\n");
      expect(readFileSync(target, "utf8")).toBe("other\n");
      expect(rowNumbers()).toEqual([1, 2, 3]);
    });
  });

  describe("the old pane proposal files", () => {
    const Q = "1/proposals";
    const O = "1/pane-proposals";

    it.each<[string, Record<string, string>, Record<string, string>]>([
      [
        "case 1: a taken name and a free name",
        { [`${Q}/1.md`]: "a\n", [`${Q}/2.md`]: "b\n", [`${O}/2.md`]: "c\n", [`${O}/5.md`]: "d\n" },
        { [`${Q}/1.md`]: "a\n", [`${Q}/2.md`]: "b\n", [`${Q}/5.md`]: "d\n", [`${Q}/6.md`]: "c\n" },
      ],
      [
        "case 2: two taken names",
        {
          [`${Q}/1.md`]: "a\n",
          [`${Q}/2.md`]: "b\n",
          [`${Q}/3.md`]: "c\n",
          [`${O}/1.md`]: "d\n",
          [`${O}/3.md`]: "e\n",
        },
        {
          [`${Q}/1.md`]: "a\n",
          [`${Q}/2.md`]: "b\n",
          [`${Q}/3.md`]: "c\n",
          [`${Q}/4.md`]: "d\n",
          [`${Q}/5.md`]: "e\n",
        },
      ],
      ["case 3: no queue folder", { [`${O}/1.md`]: "a\n" }, { [`${Q}/1.md`]: "a\n" }],
      [
        "case 5: files of the queue with the same bytes",
        {
          [`${Q}/1.md`]: "a\n",
          [`${Q}/2.md`]: "b\n",
          [`${Q}/5.md`]: "d\n",
          [`${Q}/6.md`]: "c\n",
          [`${O}/2.md`]: "c\n",
          [`${O}/5.md`]: "d\n",
        },
        { [`${Q}/1.md`]: "a\n", [`${Q}/2.md`]: "b\n", [`${Q}/5.md`]: "d\n", [`${Q}/6.md`]: "c\n" },
      ],
      [
        "a stop between two moves",
        {
          [`${Q}/1.md`]: "a\n",
          [`${Q}/2.md`]: "b\n",
          [`${Q}/3.md`]: "c\n",
          [`${Q}/4.md`]: "d\n",
          [`${O}/3.md`]: "e\n",
        },
        {
          [`${Q}/1.md`]: "a\n",
          [`${Q}/2.md`]: "b\n",
          [`${Q}/3.md`]: "c\n",
          [`${Q}/4.md`]: "d\n",
          [`${Q}/5.md`]: "e\n",
        },
      ],
      [
        "the order of the numbers",
        { [`${Q}/9.md`]: "a\n", [`${Q}/10.md`]: "b\n", [`${O}/9.md`]: "c\n", [`${O}/10.md`]: "d\n" },
        { [`${Q}/9.md`]: "a\n", [`${Q}/10.md`]: "b\n", [`${Q}/11.md`]: "c\n", [`${Q}/12.md`]: "d\n" },
      ],
    ])("moves the old files into the queue with %s", async (_state, before, after) => {
      const { start, contents, rowNumbers, withPrefix } = useTicketPlanner(before);

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual(withPrefix(after));
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Case 6
    it("moves each file into the queue of its own run and keeps a folder of the clones", async () => {
      const clone = { "clones/a/ticket-planner/1/pane-proposals/1.md": "clone\n" };
      const { start, contents, rowNumbers } = useDataRoot({
        ...clone,
        "codeguru42-tasker/m32-a/ticket-planner/1/pane-proposals/1.md": "a, run 1\n",
        "codeguru42-tasker/m32-a/ticket-planner/2/pane-proposals/1.md": "a, run 2\n",
        "octo-side/m1-b/ticket-planner/1/pane-proposals/1.md": "b, run 1\n",
      });

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual({
        ...clone,
        "codeguru42-tasker/m32-a/ticket-planner/1/proposals/1.md": "a, run 1\n",
        "codeguru42-tasker/m32-a/ticket-planner/2/proposals/1.md": "a, run 2\n",
        "octo-side/m1-b/ticket-planner/1/proposals/1.md": "b, run 1\n",
      });
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Case 7
    it("moves the proposals and the pane proposals from before the run folders into one queue", async () => {
      const { start, contents, rowNumbers, withPrefix } = useTicketPlanner({
        "proposals/1.md": "work record\n",
        "pane-proposals/1.md": "pane proposal\n",
      });

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual(
        withPrefix({ "1/proposals/1.md": "work record\n", "1/proposals/2.md": "pane proposal\n" }),
      );
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Review Focus
    it("keeps a file that comes into the old folder after the step ran", async () => {
      const { ticketPlanner, repoKey, start, contents, rowNumbers, withPrefix } = useTicketPlanner({
        [`${O}/1.md`]: "a\n",
      });
      expect(await start()).toMatchObject({ code: 0, err: "" });
      expect(await runSpecPlanner("end", "Say hi now", "--repo", repoKey, "--force")).toMatchObject({
        code: 0,
        err: "",
      });
      writeFileWithParents(join(ticketPlanner, O, "2.md"), "late\n");

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual(withPrefix({ [`${Q}/1.md`]: "a\n", [`${O}/2.md`]: "late\n" }));
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Review Focus
    it("compares the bytes of two files and not their text", async () => {
      const { ticketPlanner, start, rowNumbers } = useTicketPlanner({ [`${Q}/1.md`]: "", [`${O}/1.md`]: "" });
      const queue = join(ticketPlanner, Q);
      // Each of the two bytes is invalid UTF-8, so both files have the same text.
      const queueBytes = Buffer.from([0xff]);
      const oldBytes = Buffer.from([0xfe]);
      writeFileSync(join(queue, "1.md"), queueBytes);
      writeFileSync(join(ticketPlanner, O, "1.md"), oldBytes);

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(fs.readdirSync(queue).sort()).toEqual(["1.md", "2.md"]);
      expect(readFileSync(join(queue, "1.md"))).toEqual(queueBytes);
      expect(readFileSync(join(queue, "2.md"))).toEqual(oldBytes);
      expect(existsSync(join(ticketPlanner, O, "1.md"))).toBe(false);
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Review Focus
    it("moves no file when two old files have the bytes of one file of the queue", async () => {
      const files = { [`${Q}/1.md`]: "x\n", [`${O}/2.md`]: "x\n", [`${O}/3.md`]: "x\n" };
      const { start, contents, rowNumbers, withPrefix } = useTicketPlanner(files);

      const result = await start();

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toContain("two sources have this target");
      expect(contents()).toEqual(withPrefix(files));
      expect(rowNumbers()).toEqual([1, 2, 3, 4]);
    });

    // Review Focus
    it("keeps each other entry of the old folder", async () => {
      const others = {
        [`${O}/notes.md`]: "notes\n",
        [`${O}/01.md`]: "01\n",
        [`${O}/7.md`]: "-> notes.md",
        [`${O}/8.md/a.md`]: "in a folder\n",
      };
      const { start, contents, rowNumbers, withPrefix } = useTicketPlanner({ ...others, [`${O}/3.md`]: "3\n" });

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual(withPrefix({ ...others, [`${Q}/3.md`]: "3\n" }));
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Review Focus
    it("gives a file the next free number when a folder of the queue has its name", async () => {
      const folder = { [`${Q}/2.md/a.md`]: "in a folder\n" };
      const { start, contents, rowNumbers, withPrefix } = useTicketPlanner({ ...folder, [`${O}/2.md`]: "old\n" });

      expect(await start()).toMatchObject({ code: 0, err: "" });

      expect(contents()).toEqual(withPrefix({ ...folder, [`${Q}/3.md`]: "old\n" }));
      expect(rowNumbers()).toEqual(ALL_STEPS);
    });

    // Review Focus
    it("moves no file when the queue is a file", async () => {
      const files = { [Q]: "a file\n", [`${O}/1.md`]: "old\n" };
      const { start, contents, rowNumbers, withPrefix } = useTicketPlanner(files);

      const result = await start();

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toContain("a path above the target is a file");
      expect(contents()).toEqual(withPrefix(files));
      expect(rowNumbers()).toEqual([1, 2, 3, 4]);
    });
  });
});

describe("spec-planner group", () => {
  it("lists its commands in help", async () => {
    const result = await runSpecPlanner("--help");
    expect(result).toMatchObject({ code: 0, err: "" });
    expect(result.out).toContain("Usage: tasker spec-planner");
    expect(commandsInHelp(result.out, ["spec-planner"])).toEqual([
      "start",
      "approve",
      "end",
      "show-spec",
      "write",
      "show-handoff",
      "report",
    ]);
  });
});

describe("the file commands of a spec planner with no --repo", () => {
  const initialName = "M32 — Initial Planner";

  it("prints the approved spec of the repo that matches the origin", async () => {
    const origin = await makeGitOrigin();
    await withGitOriginFolder(origin, async (originPath) => {
      const { dataRoot } = planConfig(originPath);
      await seedSpecPlanner(dataRoot, "tasker", initialName);
      const { specPlanner: folders, specPlanners } = milestonePlannerLayout(dataRoot, "tasker", initialName, 1);
      writeFileWithParents(folders.finalSpec, "# Spec\n");
      symlinkSync("1/final", specPlanners.approvedSpecLink, "dir");

      expect(await runSpecPlanner("show-spec", initialName)).toEqual({ code: 0, out: "# Spec\n", err: "" });
    });
  });

  it("prints the handoff note of the repo that matches the origin", async () => {
    const origin = await makeGitOrigin();
    await withGitOriginFolder(origin, async (originPath) => {
      const { dataRoot } = planConfig(originPath);
      await seedSpecPlanner(dataRoot, "tasker", initialName);
      const { specPlanner: folders, specPlanners } = milestonePlannerLayout(dataRoot, "tasker", initialName, 1);
      writeFileWithParents(folders.finalHandoff, "# Handoff\n");
      symlinkSync("1/final", specPlanners.approvedSpecLink, "dir");

      expect(await runSpecPlanner("show-handoff", initialName)).toEqual({ code: 0, out: "# Handoff\n", err: "" });
    });
  });

  it("writes the working spec of the repo that matches the origin", async () => {
    const origin = await makeGitOrigin();
    await withGitOriginFolder(origin, async (originPath) => {
      const { dataRoot } = planConfig(originPath);
      await seedSpecPlanner(dataRoot, "tasker", initialName);
      const { spec } = milestonePlannerLayout(dataRoot, "tasker", initialName, 1).specPlanner;
      mkdirSync(spec, { recursive: true });
      const file = useTempFile("tasker-spec-planner-write-origin-", "draft.md", "# Spec\n");

      expect(await runSpecPlanner("write", initialName, "--file", file)).toEqual({
        code: 0,
        out: `Wrote the working spec of spec planner 1 for tasker ${JSON.stringify(initialName)}.\n`,
        err: "",
      });
      expect(readFileSync(join(spec, "spec.md"), "utf8")).toBe("# Spec\n");
    });
  });
});

describe("the removed group name plan-spec", () => {
  it.each(["start", "approve", "end"])("rejects %s as an unknown command with no effect", async (name) => {
    setHerdrStubs();
    const fixture = useTerminalFixture();
    const result = await runCommand(commands, "plan-spec", name, "M32 — Initial Planner");
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toContain("unknown command 'plan-spec'");
    expect(existsSync(fixture.dataRoot)).toBe(false);
    expect(readArgLog(fixture.argLog)).toEqual([]);
  });

  it.each(["--help", "-h"])("prints the root help for %s", async (flag) => {
    const result = await runCommand(commands, "plan-spec", flag);
    expect(result).toMatchObject({ code: 0, err: "" });
    expect(result.out).toContain("Usage: tasker [options] [command]");
    expect(result.out).not.toContain("Usage: tasker plan-spec");
  });
});
