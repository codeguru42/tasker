import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { run } from "../../src/cli.js";
import { showConfig } from "../../src/commands/show-config.js";
import { SESSION_ROLES } from "../../src/config/schema.js";
import { loadConfig } from "../../src/config/load.js";
import { captureIo, runCommand, runHelp } from "../helpers/cli.js";
import { printedJson } from "../helpers/command-output.js";
import {
  completeSessions,
  mixedAssistant,
  mixedAssistantWithDefaults,
  sessionsWithDefaults,
  useConfigFile,
  validConfig,
} from "../helpers/config.js";
import { useProcessEnv } from "../helpers/temp.js";
import { expectNoFakeSecret, FAKE_EMAIL, FAKE_TOKEN } from "../helpers/fake-credentials.js";

const showConfigRun = (...extra: string[]) => runCommand(showConfig, "show-config", ...extra);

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

  it.each([[[]], [["--all"]]])(
    "prints each assistant role with the defaults of config with the flags %j",
    async (flags) => {
      const raw = validConfig();
      raw.repos.tasker.assistant = mixedAssistant();
      useConfigFile(() => JSON.stringify(raw));

      const result = await showConfigRun(...flags);

      expect(result).toMatchObject({ code: 0, err: "" });
      expect(JSON.parse(result.out).repos.tasker.assistant).toEqual(mixedAssistantWithDefaults());
    },
  );

  it("prints the sessions of the repo that --repo names with the defaults filled in", async () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { "ticket-planner": { model: "opus", effort: "high" } } };
    useConfigFile(() => JSON.stringify(raw));
    const io = captureIo();

    const code = await run(["show-config", "--repo", "tasker"], { commands: [showConfig], io });

    expect(code).toBe(0);
    expect(JSON.parse(io.out.join("")).sessions).toEqual({
      kind: "claude",
      models: { "ticket-planner": { model: "opus", effort: "high" } },
      maxPlannerSubagents: 3,
      maxTaskSubagents: 3,
    });
  });

  it.each(["issue-planner", "ticket-list", "ticket-list-review", "task", "opener", "reuse", "spec-planner"])(
    "prints the %s entry of the repo that --repo names",
    async (role) => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { models: { [role]: { model: "opus", effort: "high" } } };
      useConfigFile(() => JSON.stringify(raw));
      const io = captureIo();

      const code = await run(["show-config", "--repo", "tasker"], { commands: [showConfig], io });

      expect(code).toBe(0);
      expect(JSON.parse(io.out.join("")).sessions.models).toEqual({ [role]: { model: "opus", effort: "high" } });
    },
  );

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

  it("prints each session role with its limits, its subagents and the defaults of config", async () => {
    const providers = { "ticket-planner": "pi" } as const;
    const raw = validConfig();
    raw.repos.tasker.sessions = completeSessions(providers);
    useConfigFile(() => JSON.stringify(raw));

    const result = await showConfigRun("--repo", "tasker");

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(JSON.parse(result.out).sessions).toEqual(sessionsWithDefaults(completeSessions(providers)));
  });

  it("prints no key sessions for a repo with no sessions, and null with --all", async () => {
    useConfigFile(() => JSON.stringify(validConfig()));

    const plain = await showConfigRun("--repo", "tasker");
    const all = await showConfigRun("--repo", "tasker", "--all");

    expect(plain).toMatchObject({ code: 0, err: "" });
    expect(JSON.parse(plain.out)).not.toHaveProperty("sessions");
    expect(JSON.parse(all.out)).toHaveProperty("sessions", null);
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

  describe("--all", () => {
    it("adds each optional key that the file does not set as null", async () => {
      useConfigFile(() => JSON.stringify(validConfig()));

      const plain = await showConfigRun();
      const all = await showConfigRun("--all");

      const plainRepo = JSON.parse(plain.out).repos.tasker;
      expect(plainRepo).not.toHaveProperty("forge");
      expect(plainRepo.issueTracker).not.toHaveProperty("inProgressStatus");
      expect(all).toMatchObject({ code: 0, err: "" });
      const repo = JSON.parse(all.out).repos.tasker;
      expect(repo.forge).toBeNull();
      expect(repo.defaultBaseBranch).toBeNull();
      expect(repo.issueTracker.inProgressStatus).toBeNull();
      expect(repo.issueTracker.apiToken).toBeNull();
      expect(repo.issueTracker.email).toBeNull();
      expect(repo.vcs.config).toEqual({ authorName: null, authorEmail: null, sshKey: null });
      expect(repo.sessions.models).toEqual(Object.fromEntries(SESSION_ROLES.map((role) => [role, null])));
    });

    it("keeps the output for each key that the file sets", async () => {
      const raw = validConfig();
      raw.trackers = { acme: { provider: "jira", apiToken: FAKE_TOKEN, email: FAKE_EMAIL } };
      raw.repos.tasker.issueTracker = { tracker: "acme", project: "TEST" };
      raw.repos.tasker.forge = { provider: "github", account: "codeguru42" };
      raw.repos.other = {
        ...validConfig().repos.tasker,
        remote: "git@github.com:codeguru42/other.git",
        issueTracker: {
          provider: "github",
          account: "codeguru42",
          board: { owner: "codeguru42", number: 1, done: "Done" },
        },
      };
      useConfigFile(() => JSON.stringify(raw));

      const plain = await showConfigRun();
      const all = await showConfigRun("--all");

      expect(all).toMatchObject({ code: 0, err: "" });
      const dropNulls = (_key: string, value: unknown) => (value === null ? undefined : value);
      expect(printedJson(JSON.parse(all.out, dropNulls))).toBe(plain.out);
      const printed = JSON.parse(all.out);
      expect(printed.repos.other.issueTracker.board).toMatchObject({ done: "Done", inProgress: null, abort: null });
      expect(printed.trackers.acme.site).toBeNull();
      expect(printed.trackers.acme.apiToken).toBe("***");
      expect(printed.trackers.acme.email).toBe("***");
      expectNoFakeSecret(all.out);
    });

    it("prints one repo with --repo", async () => {
      useConfigFile(() => JSON.stringify(validConfig()));

      const one = await showConfigRun("--repo", "tasker", "--all");
      const whole = await showConfigRun("--all");

      expect(one).toMatchObject({ code: 0, err: "" });
      expect(JSON.parse(one.out).forge).toBeNull();
      expect(one.out).toBe(printedJson(JSON.parse(whole.out).repos.tasker));
    });

    it("says in the help which keys --all prints", async () => {
      const { code, help } = await runHelp(showConfig, "show-config");

      expect(code).toBe(0);
      expect(help).toContain(
        "Also print each optional key that has no default and that the file does not set, as null",
      );
    });
  });
});
