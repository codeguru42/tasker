import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { run } from "../../src/cli.js";
import { showConfig } from "../../src/commands/show-config.js";
import { loadConfig } from "../../src/config/load.js";
import { captureIo } from "../helpers/cli.js";
import { printedJson } from "../helpers/command-output.js";
import { useConfigFile, validConfig } from "../helpers/config.js";
import { useProcessEnv } from "../helpers/temp.js";
import { expectNoFakeSecret, FAKE_EMAIL, FAKE_TOKEN } from "../helpers/fake-credentials.js";

describe("show-config", () => {
  it("prints the configuration with the defaults filled in", async () => {
    const written = useConfigFile(() => JSON.stringify(validConfig()));
    const io = captureIo();

    const code = await run(["show-config"], { commands: [showConfig], io });

    expect(code).toBe(0);
    expect(io.err).toEqual([]);
    const expected = loadConfig({ TASKER_CONFIG: written.path });
    expect(io.out.join("")).toBe(printedJson(expected));
    const printed = JSON.parse(io.out.join(""));
    expect(printed.retentionDays).toBe(30);
    expect(printed.limits.planTimeoutMin).toBe(30);
    expect(printed.repos.tasker.vcs).toEqual({ provider: "git", config: {} });
    expect(printed.repos.tasker.issueTracker.assignee).toBe("@me");
    expect(printed.repos.tasker.sessions).toEqual({
      kind: "claude",
      models: {},
      maxPlannerSubagents: 3,
      maxTaskSubagents: 3,
    });
  });

  it("prints the sessions of the repo that --repo names with the defaults filled in", async () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { planner: { model: "opus", effort: "high" } } };
    useConfigFile(() => JSON.stringify(raw));
    const io = captureIo();

    const code = await run(["show-config", "--repo", "tasker"], { commands: [showConfig], io });

    expect(code).toBe(0);
    expect(JSON.parse(io.out.join("")).sessions).toEqual({
      kind: "claude",
      models: { planner: { model: "opus", effort: "high" } },
      maxPlannerSubagents: 3,
      maxTaskSubagents: 3,
    });
  });

  it.each(["task", "opener", "reuse"])("prints the %s entry of the repo that --repo names", async (role) => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { [role]: { model: "opus", effort: "high" } } };
    useConfigFile(() => JSON.stringify(raw));
    const io = captureIo();

    const code = await run(["show-config", "--repo", "tasker"], { commands: [showConfig], io });

    expect(code).toBe(0);
    expect(JSON.parse(io.out.join("")).sessions.models).toEqual({ [role]: { model: "opus", effort: "high" } });
  });

  it("prints the spec-planner entry of the repo that --repo names", async () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { "spec-planner": { model: "opus", effort: "high" } } };
    useConfigFile(() => JSON.stringify(raw));
    const io = captureIo();

    const code = await run(["show-config", "--repo", "tasker"], { commands: [showConfig], io });

    expect(code).toBe(0);
    expect(JSON.parse(io.out.join("")).sessions.models).toEqual({
      "spec-planner": { model: "opus", effort: "high" },
    });
  });

  it("prints the counts that the file sets for the repo that --repo names", async () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { maxPlannerSubagents: 1, maxTaskSubagents: 5 };
    useConfigFile(() => JSON.stringify(raw));
    const io = captureIo();

    const code = await run(["show-config", "--repo", "tasker"], { commands: [showConfig], io });

    expect(code).toBe(0);
    expect(JSON.parse(io.out.join("")).sessions).toEqual({
      kind: "claude",
      models: {},
      maxPlannerSubagents: 1,
      maxTaskSubagents: 5,
    });
  });

  it("prints the error for a count of 0", async () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { maxTaskSubagents: 0 };
    useConfigFile(() => JSON.stringify(raw));
    const io = captureIo();

    const code = await run(["show-config", "--repo", "tasker"], { commands: [showConfig], io });

    expect(code).toBe(1);
    expect(io.out).toEqual([]);
    expect(io.err.join("")).toContain("Invalid configuration:");
    expect(io.err.join("")).toContain("repos.tasker.sessions.maxTaskSubagents");
  });

  it("prints only the repo that --repo names", async () => {
    const raw = validConfig();
    raw.repos["codeguru42/other"] = {
      ...raw.repos.tasker,
      remote: "git@github.com:codeguru42/other.git",
    };
    const written = useConfigFile(() => JSON.stringify(raw));
    const io = captureIo();

    const code = await run(["show-config", "--repo", "codeguru42/other"], {
      commands: [showConfig],
      io,
    });

    expect(code).toBe(0);
    const expected = loadConfig({ TASKER_CONFIG: written.path }).repos["codeguru42/other"];
    expect(io.out.join("")).toBe(printedJson(expected));
  });

  it.each(["missing", "toString"])("reports the repo key %s that does not exist", async (key) => {
    useConfigFile(() => JSON.stringify(validConfig()));
    const io = captureIo();

    const code = await run(["show-config", "--repo", key], {
      commands: [showConfig],
      io,
    });

    expect(code).toBe(1);
    expect(io.out).toEqual([]);
    expect(io.err.join("")).toBe(`repo key not found: ${key}\n`);
  });

  it("prints the loader errors for an invalid configuration", async () => {
    const written = useConfigFile(() => JSON.stringify({ ...validConfig(), bogus: 1 }));
    let message = "";
    try {
      loadConfig({ TASKER_CONFIG: written.path });
    } catch (error) {
      message = (error as Error).message;
    }
    const io = captureIo();

    const code = await run(["show-config"], { commands: [showConfig], io });

    expect(code).toBe(1);
    expect(io.out).toEqual([]);
    expect(io.err.join("")).toBe(`${message}\n`);
    expect(io.err.join("")).toContain("  - bogus: unrecognized key");
  });

  it("prints the loader error for a missing file", async () => {
    const written = useConfigFile(() => JSON.stringify(validConfig()));
    const missing = join(written.dir, "missing.json");
    useProcessEnv({ TASKER_CONFIG: missing });
    const io = captureIo();

    const code = await run(["show-config"], { commands: [showConfig], io });

    expect(code).toBe(1);
    expect(io.out).toEqual([]);
    expect(io.err.join("")).toBe(`config file not found: ${missing}\n`);
  });

  describe("the mask of apiToken and email", () => {
    const secrets = { apiToken: FAKE_TOKEN, email: FAKE_EMAIL };

    it("prints *** in place of both keys of a repo", async () => {
      const raw = validConfig();
      raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", ...secrets };
      useConfigFile(() => JSON.stringify(raw));
      const io = captureIo();

      const code = await run(["show-config"], { commands: [showConfig], io });

      expect(code).toBe(0);
      const printed = JSON.parse(io.out.join(""));
      expect(printed.repos.tasker.issueTracker.apiToken).toBe("***");
      expect(printed.repos.tasker.issueTracker.email).toBe("***");
      expectNoFakeSecret(io.out.join(""));
    });

    it("prints *** in place of both keys of a definition and of the repo that names it", async () => {
      const raw = validConfig();
      raw.trackers = { acme: { provider: "jira", ...secrets } };
      raw.repos.tasker.issueTracker = { tracker: "acme", project: "TEST" };
      useConfigFile(() => JSON.stringify(raw));
      const io = captureIo();

      const code = await run(["show-config"], { commands: [showConfig], io });

      expect(code).toBe(0);
      const printed = JSON.parse(io.out.join(""));
      expect(printed.trackers.acme.apiToken).toBe("***");
      expect(printed.trackers.acme.email).toBe("***");
      expect(printed.repos.tasker.issueTracker.apiToken).toBe("***");
      expect(printed.repos.tasker.issueTracker.email).toBe("***");
      expectNoFakeSecret(io.out.join(""));
    });

    it("prints *** with --repo", async () => {
      const raw = validConfig();
      raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", ...secrets };
      useConfigFile(() => JSON.stringify(raw));
      const io = captureIo();

      const code = await run(["show-config", "--repo", "tasker"], { commands: [showConfig], io });

      expect(code).toBe(0);
      const printed = JSON.parse(io.out.join(""));
      expect(printed.issueTracker.apiToken).toBe("***");
      expect(printed.issueTracker.email).toBe("***");
      expectNoFakeSecret(io.out.join(""));
    });

    it("prints neither key when the configuration sets neither", async () => {
      useConfigFile(() => JSON.stringify(validConfig()));
      const io = captureIo();

      const code = await run(["show-config"], { commands: [showConfig], io });

      expect(code).toBe(0);
      const printed = JSON.parse(io.out.join(""));
      expect(printed.repos.tasker.issueTracker).not.toHaveProperty("apiToken");
      expect(printed.repos.tasker.issueTracker).not.toHaveProperty("email");
    });
  });
});
