import { existsSync, mkdirSync } from "node:fs";
import { delimiter, join } from "node:path";
import { describe, expect, it } from "vitest";
import { commands } from "../../src/commands/index.js";
import { openPlannerStore } from "../../src/store/planner-store.js";
import { runGit } from "../../src/vcs/git/run.js";
import { makeGitOrigin } from "../helpers/git.js";
import { useTempDir } from "../helpers/temp.js";
import { writeFakeCommand } from "../helpers/fake-commands.js";
import { runCommand } from "../helpers/cli.js";
import { useConfigFile, validConfig } from "../helpers/config.js";
import { useProcessEnv } from "../helpers/temp.js";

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
});
