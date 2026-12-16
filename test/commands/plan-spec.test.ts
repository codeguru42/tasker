import { existsSync, mkdirSync } from "node:fs";
import { delimiter, join, sep } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { commands } from "../../src/commands/index.js";
import { openHerdrTab, startHerdrSession } from "../../src/herdr/tabs.js";
import { openPlannerStore } from "../../src/store/planner-store.js";
import { milestonePlannerLayout } from "../../src/store/layout.js";
import { pathSlug, repoSlug } from "../../src/issue-key/path-slug.js";
import { runGit } from "../../src/vcs/git/run.js";
import { makeGitOrigin } from "../helpers/git.js";
import { useTempDir } from "../helpers/temp.js";
import { writeFakeCommand } from "../helpers/fake-commands.js";
import { runCommand } from "../helpers/cli.js";
import { useConfigFile, validConfig } from "../helpers/config.js";
import { useProcessEnv } from "../helpers/temp.js";

vi.mock("../../src/herdr/tabs.js", () => ({
  openHerdrTab: vi.fn(),
  startHerdrSession: vi.fn(),
}));

const runPlanSpec = (...args: string[]) => runCommand(commands, "plan-spec", ...args);

function planConfig(remote: string, addRepo?: (repos: Record<string, unknown>) => void) {
  const config = validConfig();
  config.repos.tasker.remote = remote;
  addRepo?.(config.repos);
  return useConfigFile((dataRoot) => JSON.stringify({ ...config, dataRoot }));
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

function specPlannerRecord(dataRoot: string, initialName: string) {
  const store = openPlannerStore(dataRoot);
  try {
    return store.findSpecPlanner("tasker", initialName);
  } finally {
    store.close();
  }
}

function setHerdrStubs() {
  vi.mocked(openHerdrTab).mockReset();
  vi.mocked(startHerdrSession).mockReset();
}

function useNewTabFixture(initialName: string, paneId: string | null = "w11:p20") {
  const config = validConfig();
  const fixture = useConfigFile((dataRoot) => JSON.stringify({ ...config, dataRoot }));
  const bin = useTempDir("tasker-plan-spec-new-tab-bin-");
  const terminalMarker = join(bin, "terminal.called");
  writeFakeCommand(bin, "claude", `printf called > '${terminalMarker}'`);
  useProcessEnv({
    HERDR_PANE_ID: paneId ?? undefined,
    HERDR_TAB_ID: "old-tab",
    HERDR_WORKSPACE_ID: "old-workspace",
    PATH: [bin, process.env.PATH ?? ""].join(delimiter),
  });
  return {
    ...fixture,
    terminalMarker,
    layout: milestonePlannerLayout(fixture.dataRoot, repoSlug("tasker"), initialName, 1),
  };
}

function expectOpenBeforeInsert(
  dataRoot: string,
  initialName: string,
  events: string[],
  currentFolder: string,
  reportTo?: string,
  rejectWith?: string,
) {
  vi.mocked(openHerdrTab).mockImplementation(async (input) => {
    events.push("open");
    expect(input).toEqual({
      workspaceId: "w11",
      cwd: currentFolder,
      label: `spec-planner-${pathSlug(initialName)}`,
    });
    expect(existsSync(milestonePlannerLayout(dataRoot, "tasker", initialName, 1).specPlanner.spec)).toBe(true);
    expect(specPlannerRecord(dataRoot, initialName)).toBeUndefined();
    if (reportTo !== undefined) expect(reportTo).toBe("w11:p20");
    if (rejectWith !== undefined) throw new Error(rejectWith);
    return { tabId: "t9", paneId: "p20" };
  });
}

describe("plan-spec start", () => {
  it("lists start in group help", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });

    const result = await runPlanSpec("--help");

    expect(result.code).toBe(0);
    expect(result.out).toContain("Usage: tasker plan-spec");
    expect(result.out).toContain("start");
  });

  it("lists the start options in child help", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });

    const result = await runPlanSpec("start", "--help");

    expect(result.code).toBe(0);
    expect(result.out).toContain("--repo");
    expect(result.out).toContain("--report-to");
  });

  it.each(["w11", "w11:", ":pG", "w11:pG:x", "w11: pG"])("rejects malformed --report-to value %j", async (reportTo) => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const config = validConfig();
    useConfigFile((dataRoot) => JSON.stringify({ ...config, dataRoot }));

    const result = await runPlanSpec("start", "M32 — Initial Planner", "--repo", "tasker", "--report-to", reportTo);

    expect(result.code).toBe(1);
    expect(result.err).toContain(`--report-to`);
    expect(result.err).toContain(reportTo);
  });

  it("requires a valid current pane before it creates the data root", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const config = validConfig();
    const fixture = useConfigFile((dataRoot) => JSON.stringify({ ...config, dataRoot }));

    const result = await runPlanSpec("start", "M32 — Initial Planner", "--repo", "tasker");

    expect(result.code).toBe(1);
    expect(result.err).toContain("HERDR_PANE_ID");
    expect(existsSync(fixture.dataRoot)).toBe(false);
  });

  it("keeps a start record when the terminal program cannot start, then reuses its number", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20", PATH: "" });
    const config = validConfig();
    const fixture = useConfigFile((dataRoot) => JSON.stringify({ ...config, dataRoot }));
    const run = () => runPlanSpec("start", "M32 — Initial Planner", "--repo", "tasker");

    const first = await run();
    const afterFirst = openPlannerStore(fixture.dataRoot);
    const firstRecord = afterFirst.findSpecPlanner("tasker", "M32 — Initial Planner");
    afterFirst.close();
    const second = await run();
    const afterSecond = openPlannerStore(fixture.dataRoot);
    const secondRecord = afterSecond.findSpecPlanner("tasker", "M32 — Initial Planner");
    afterSecond.close();

    expect(first.code).toBe(1);
    expect(firstRecord).toMatchObject({ number: 1, tabId: null, paneId: null });
    expect(second.code).toBe(1);
    expect(secondRecord).toMatchObject({ number: 1, tabId: null, paneId: null });
  });

  it("finds the configured repo from the exact origin URL", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    try {
      const fixture = planConfig(origin.path);
      const bin = useTempDir("tasker-plan-spec-bin-");
      writeFakeCommand(bin, "claude", "exit 0");
      useProcessEnv({ PATH: [bin, process.env.PATH ?? ""].join(delimiter) });

      const result = await inFolder(join(origin.dir, "work"), () => runPlanSpec("start", "M32 — Initial Planner"));

      expect(result.code).toBe(0);
      const store = openPlannerStore(fixture.dataRoot);
      expect(store.findSpecPlanner("tasker", "M32 — Initial Planner")).toMatchObject({ repoKey: "tasker", number: 1 });
      store.close();
    } finally {
      origin.remove();
    }
  });

  it("reports a missing origin and tells the caller to pass --repo", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    try {
      await runGit(["remote", "remove", "origin"], { cwd: join(origin.dir, "work"), env: origin.env });
      planConfig(origin.path);

      const result = await inFolder(join(origin.dir, "work"), () => runPlanSpec("start", "M32 — Initial Planner"));

      expect(result.code).toBe(1);
      expect(result.err).toContain("origin");
      expect(result.err).toContain("pass --repo <key>");
    } finally {
      origin.remove();
    }
  });

  it("reports a non-Git folder and tells the caller to pass --repo", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const folder = useTempDir("tasker-plan-spec-not-git-");
    planConfig("remote");

    const result = await inFolder(folder, () => runPlanSpec("start", "M32 — Initial Planner"));

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/not a git repository/i);
    expect(result.err).toContain("pass --repo <key>");
  });

  it("rejects a configured remote with different spelling", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    try {
      planConfig(`file://${origin.path}`);

      const result = await inFolder(join(origin.dir, "work"), () => runPlanSpec("start", "M32 — Initial Planner"));

      expect(result.code).toBe(1);
      expect(result.err).toMatch(/no configured repo matches/i);
      expect(result.err).toContain("pass --repo <key>");
    } finally {
      origin.remove();
    }
  });

  it("reports duplicate configured remote matches", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    try {
      planConfig(origin.path, (repos) => {
        repos.also = { ...(repos.tasker as Record<string, unknown>) };
      });

      const result = await inFolder(join(origin.dir, "work"), () => runPlanSpec("start", "M32 — Initial Planner"));

      expect(result.code).toBe(1);
      expect(result.err).toMatch(/more than one configured repo/i);
      expect(result.err).toContain("pass --repo <key>");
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
      useConfigFile((dataRoot) => JSON.stringify({ ...config, dataRoot }));

      const result = await inFolder(join(origin.dir, "work"), () => runPlanSpec("start", "M32 — Initial Planner"));

      expect(result.code).toBe(1);
      expect(result.err).toMatch(/no configured repo matches/i);
      expect(result.err).toContain("pass --repo <key>");
    } finally {
      origin.remove();
    }
  });

  it("uses an explicit repo when the current folder has no Git repo", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const folder = useTempDir("tasker-plan-spec-explicit-");
    const config = planConfig("remote");
    const bin = useTempDir("tasker-plan-spec-bin-");
    writeFakeCommand(bin, "claude", "exit 0");
    useProcessEnv({ PATH: [bin, process.env.PATH ?? ""].join(delimiter) });

    const result = await inFolder(folder, () => runPlanSpec("start", "M32 — Initial Planner", "--repo", "tasker"));

    expect(result.code).toBe(0);
    const store = openPlannerStore(config.dataRoot);
    expect(store.findSpecPlanner("tasker", "M32 — Initial Planner")).toMatchObject({ repoKey: "tasker", number: 1 });
    store.close();
  });

  it("finds the origin from a nested working folder", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const origin = await makeGitOrigin();
    try {
      const fixture = planConfig(origin.path);
      const bin = useTempDir("tasker-plan-spec-bin-");
      writeFakeCommand(bin, "claude", "exit 0");
      useProcessEnv({ PATH: [bin, process.env.PATH ?? ""].join(delimiter) });
      const nested = join(origin.dir, "work", "nested");
      mkdirSync(nested);

      const result = await inFolder(nested, () => runPlanSpec("start", "M32 — Initial Planner"));

      expect(result.code).toBe(0);
      const store = openPlannerStore(fixture.dataRoot);
      expect(store.findSpecPlanner("tasker", "M32 — Initial Planner")).toBeDefined();
      store.close();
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
    expectOpenBeforeInsert(fixture.dataRoot, initialName, events, currentFolder, "w11:p20");
    vi.mocked(startHerdrSession).mockImplementation(async (input) => {
      events.push("start");
      expect(specPlannerRecord(fixture.dataRoot, initialName)).toMatchObject({
        repoKey: "tasker",
        slug: "M33-Spec-Planner-Resume",
        initialName,
        number: 1,
        tabId: "t9",
        paneId: "p20",
        parentPaneId: "w11:p20",
      });
      expect(input.agentName).toBe("spec-planner-m33-spec-planner-re");
      expect(input.kind).toBe("claude");
      expect(input.paneId).toBe("p20");
      expect(input.args).toEqual(["-n", "spec-planner-M33-Spec-Planner-Resume"]);
      const block = /```json\n([\s\S]*?)\n```/.exec(input.prompt)?.[1];
      expect(JSON.parse(block ?? "null")).toEqual({
        repo_key: "tasker",
        initial_name: initialName,
        planner_slug: "M33-Spec-Planner-Resume",
        spec_planner_number: 1,
        spec_planner_folder: `${fixture.layout.specPlanner.root}${sep}`,
        tab: "t9",
        report_pane_id: "w11:p20",
      });
      return { status: "started" };
    });

    const result = await runPlanSpec("start", initialName, "--repo", "tasker", "--new-tab", "--report-to", "w11:p20");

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
      const block = /```json\n([\s\S]*?)\n```/.exec(input.prompt)?.[1];
      expect(JSON.parse(block ?? "null")).toMatchObject({ initial_name: initialName, planner_slug: "Say-hi-now" });
      expect(input.args).toEqual(["-n", "spec-planner-Say-hi-now"]);
      return { status: "started" };
    });

    const result = await runPlanSpec("start", initialName, "--repo", "tasker", "--new-tab");

    expect(result.code).toBe(0);
    expect(specPlannerRecord(fixture.dataRoot, initialName)).toMatchObject({ tabId: "t9", paneId: "p20" });
    expect(existsSync(fixture.terminalMarker)).toBe(false);
  });

  it("requires the caller pane for a new-tab start", async () => {
    setHerdrStubs();
    const initialName = "M33 — Spec Planner Resume";
    const fixture = useNewTabFixture(initialName, null);

    const result = await runPlanSpec("start", initialName, "--repo", "tasker", "--new-tab");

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
    expectOpenBeforeInsert(fixture.dataRoot, initialName, events, process.cwd(), undefined, "tab rejected");

    const result = await runPlanSpec("start", initialName, "--repo", "tasker", "--new-tab");

    expect(result.code).toBe(1);
    expect(result.err).toContain("tab rejected");
    expect(specPlannerRecord(fixture.dataRoot, initialName)).toBeUndefined();
    expect(startHerdrSession).not.toHaveBeenCalled();
    expect(existsSync(fixture.terminalMarker)).toBe(false);
  });

  it.each([
    ["agent_name_not_found", "unknown agent", "agent could not start"],
    ["timeout", "startup timed out", "startup timed out"],
  ])("reports the pane after Herdr returns %s", async (code, error, screen) => {
    setHerdrStubs();
    const initialName = "M33 — Spec Planner Resume";
    const fixture = useNewTabFixture(initialName);
    const events: string[] = [];
    expectOpenBeforeInsert(fixture.dataRoot, initialName, events, process.cwd());
    vi.mocked(startHerdrSession).mockResolvedValue({ status: "known-error", code, error, screen });

    const result = await runPlanSpec("start", initialName, "--repo", "tasker", "--new-tab", "--report-to", "w11:p20");

    expect(result.code).toBe(1);
    expect(result.err).toContain(code);
    expect(result.err).toContain(error);
    expect(result.err).toContain(screen);
    expect(result.err).toContain("tab: t9");
    expect(result.err).toContain("pane: p20");
    expect(result.err).toMatch(/session can still run.*p20/i);
    expect(specPlannerRecord(fixture.dataRoot, initialName)).toMatchObject({ tabId: "t9", paneId: "p20" });
    expect(openHerdrTab).toHaveBeenCalledTimes(1);
    expect(startHerdrSession).toHaveBeenCalledTimes(1);
    expect(existsSync(fixture.terminalMarker)).toBe(false);
  });

  it("keeps the tab and row when starting the Herdr session rejects", async () => {
    setHerdrStubs();
    const initialName = "M33 — Spec Planner Resume";
    const fixture = useNewTabFixture(initialName);
    const events: string[] = [];
    expectOpenBeforeInsert(fixture.dataRoot, initialName, events, process.cwd());
    vi.mocked(startHerdrSession).mockRejectedValue(new Error("start rejected"));

    const result = await runPlanSpec("start", initialName, "--repo", "tasker", "--new-tab", "--report-to", "w11:p20");

    expect(result.code).toBe(1);
    expect(result.err).toContain("start rejected");
    expect(result.err).toContain("tab: t9");
    expect(result.err).toContain("pane: p20");
    expect(specPlannerRecord(fixture.dataRoot, initialName)).toMatchObject({ tabId: "t9", paneId: "p20" });
    expect(openHerdrTab).toHaveBeenCalledTimes(1);
    expect(startHerdrSession).toHaveBeenCalledTimes(1);
    expect(existsSync(fixture.terminalMarker)).toBe(false);
  });
});
