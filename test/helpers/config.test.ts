import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import { loadConfig } from "../../src/config/load.js";
import { parseConfig } from "../../src/config/schema.js";
import { IssueKeyError } from "../../src/issue-key/ref.js";
import { resolveIssueKey } from "../../src/issue-key/resolve.js";
import {
  completeSessions,
  configWithTrackers,
  expectSameConfigFile,
  issueKeyErrorMessage,
  missingEntries,
  mixedAssistant,
  mixedAssistantWithDefaults,
  OLD_LAYOUT_ISSUES,
  oldAssistantLayout,
  providerIssue,
  sessionRole,
  sessionsWithDefaults,
  splitRoleModelsRepo,
  threeRepoConfig,
  useConfigFile,
  useDataRootConfig,
  useDefaultConfigHome,
  useOneRepoConfig,
  useThreeRepoDataRoot,
  validConfig,
  withAssistant,
  withPiRole,
  writeDataRootConfig,
} from "./config.js";

describe("writeDataRootConfig", () => {
  let dir: string;

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("writes config.json with dataRoot set to the data folder of the dir", () => {
    const raw = validConfig();
    const written = writeDataRootConfig(raw);
    dir = written.dir;

    expect(written.path).toBe(join(dir, "config.json"));
    expect(written.dataRoot).toBe(join(dir, "data"));
    expect(JSON.parse(readFileSync(written.path, "utf8"))).toEqual({
      ...validConfig(),
      dataRoot: join(dir, "data"),
    });
  });

  it("does not change its input", () => {
    const raw = validConfig();
    dir = writeDataRootConfig(raw).dir;

    expect(raw).toEqual(validConfig());
  });
});

describe("expectSameConfigFile", () => {
  it("gives the result of the run when the file keeps its text", async () => {
    const { path } = useDataRootConfig();

    expect(await expectSameConfigFile(path, () => Promise.resolve("result"))).toBe("result");
  });

  it("fails when the run changes the file", async () => {
    const { path } = useDataRootConfig();

    const run = expectSameConfigFile(path, async () => writeFileSync(path, "{}"));

    await expect(run).rejects.toThrow("to be");
  });
});

describe("threeRepoConfig", () => {
  it("passes parseConfig with the repos tasker, other and fork", () => {
    const config = parseConfig(threeRepoConfig(), {}, "/home/me");

    expect(Object.keys(config.repos).sort()).toEqual(["codeguru42/other", "codeguru42/tasker", "fork"]);
    expect(config.repos.fork.issueTracker.project).toBe("codeguru42/tasker");
  });
});

describe("useOneRepoConfig", () => {
  it("writes only the repo with the key, with the fields on top", () => {
    const issueTracker = { provider: "jira", project: "TEST" };
    const { path, dataRoot } = useOneRepoConfig("codeguru42/tasker", { issueTracker });

    expect(process.env.TASKER_CONFIG).toBe(path);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
      ...validConfig(),
      dataRoot,
      repos: { "codeguru42/tasker": { ...validConfig().repos.tasker, issueTracker } },
    });
  });
});

describe("configWithTrackers", () => {
  it("gives a jira repo only its own keys, with no account", () => {
    const config = configWithTrackers({ j: { provider: "jira", project: "TEST" } });

    expect(config.repos.j.issueTracker.account).toBeUndefined();
  });

  it("keeps the account of validConfig for a github entry", () => {
    const config = configWithTrackers({ "a/b": {} });

    expect(config.repos["a/b"].issueTracker.account).toBe("codeguru42");
  });
});

describe("withPiRole", () => {
  it("gives one role pi with its old effort and the filled config, and does not change the input", () => {
    const config = parseConfig(validConfig(), {}, "/home/me");
    const before = structuredClone(config);
    const trustedExtensions = ["package", "builtin:codemode"];

    const changed = withPiRole(config, "tasker", "execute", { trustedExtensions });

    const execute = {
      provider: "pi",
      model: "openrouter/auto",
      effort: "medium",
      config: { trustedExtensions, correctiveTurns: 1 },
    };
    const { tasker } = before.repos;
    expect(changed).toEqual({
      ...before,
      repos: { tasker: { ...tasker, assistant: { ...tasker.assistant, execute } } },
    });
    expect(config).toEqual(before);
  });

  it("uses the defaults of config when the caller gives no key", () => {
    const changed = withPiRole(parseConfig(validConfig(), {}, "/home/me"), "tasker", "plan");

    expect(changed.repos.tasker.assistant.plan.config).toEqual({ trustedExtensions: [], correctiveTurns: 1 });
  });
});

describe("mixedAssistant", () => {
  it("gives each role its own provider and no config", () => {
    expect(mixedAssistant()).toEqual({
      plan: { provider: "claude", model: "opus", effort: "high" },
      execute: { provider: "pi", model: "openrouter/auto", effort: "medium" },
      review: { provider: "codex", model: "gpt-5", effort: "high" },
    });
  });

  it("gives a new object for each call", () => {
    mixedAssistant().plan.model = "changed";

    expect(mixedAssistant().plan.model).toBe("opus");
  });
});

describe("mixedAssistantWithDefaults", () => {
  it("adds the defaults of config to each role", () => {
    expect(mixedAssistantWithDefaults()).toEqual({
      plan: { provider: "claude", model: "opus", effort: "high", config: {} },
      execute: {
        provider: "pi",
        model: "openrouter/auto",
        effort: "medium",
        config: { trustedExtensions: [], correctiveTurns: 1 },
      },
      review: { provider: "codex", model: "gpt-5", effort: "high", config: {} },
    });
  });
});

describe("withAssistant", () => {
  it("copies the configuration with the parsed entry for one repo", () => {
    const raw = validConfig();
    raw.repos.tasker = { ...raw.repos.tasker, ...splitRoleModelsRepo() };
    const config = parseConfig(raw, {}, "/home/me");
    const before = structuredClone(config);
    const expected = parseConfig(validConfig(), {}, "/home/me").repos.tasker.assistant;
    expect(config.repos.tasker.assistant).not.toEqual(expected);

    const changed = withAssistant(config, "tasker", validConfig().repos.tasker.assistant);

    expect(changed).toEqual({ ...before, repos: { tasker: { ...before.repos.tasker, assistant: expected } } });
    expect(config).toEqual(before);
  });
});

describe("sessionRole", () => {
  it("gives only provider, model and effort for question, with the default provider claude", () => {
    expect(Object.keys(sessionRole("question"))).toEqual(["provider", "model", "effort"]);
    expect(sessionRole("question")).toMatchObject({ provider: "claude" });
    expect(sessionRole("question", "pi")).toMatchObject({ provider: "pi" });
    expect(sessionRole("question", "codex")).toMatchObject({ provider: "codex" });
  });

  it("gives the subagents of codex a codex model", () => {
    const subagent = { model: "gpt-5-mini", effort: "medium" };

    expect(sessionRole("spec-planner", "codex").subagents).toEqual({
      write: subagent,
      opener: subagent,
      reuse: subagent,
    });
  });

  it("gives a new object for each call", () => {
    const changed = sessionRole("spec-planner").subagents as Record<string, unknown>;
    delete changed.write;

    expect(sessionRole("spec-planner").subagents).toHaveProperty("write");
  });
});

describe("completeSessions", () => {
  it.each(["claude", "pi", "codex"] as const)("gives each role another model and another effort for %s", (provider) => {
    const roles = Object.values(
      completeSessions({
        orchestrator: provider,
        "ticket-planner": provider,
        "spec-planner": provider,
        question: provider,
      }),
    );

    expect(roles).toHaveLength(4);
    expect(new Set(roles.map((role) => role.provider))).toEqual(new Set([provider]));
    expect(new Set(roles.map((role) => role.model)).size).toBe(4);
    expect(new Set(roles.map((role) => role.effort)).size).toBe(4);
  });

  it.each([
    ["claude for each role", {}],
    ["mixed providers", { "ticket-planner": "pi", question: "pi" }],
    ["the other mixed providers", { orchestrator: "pi", "spec-planner": "pi" }],
    ["codex for two roles", { orchestrator: "codex", question: "codex" }],
  ] as const)("passes the loader with %s, and sessionsWithDefaults gives the result", (_name, providers) => {
    const raw = validConfig();
    raw.repos.tasker.sessions = completeSessions(providers);

    const { sessions } = parseConfig(raw, {}, "/home/me").repos.tasker;

    expect(sessions).toEqual(sessionsWithDefaults(completeSessions(providers)));
  });
});

describe("missingEntries", () => {
  it("gives one line with the path of each role", () => {
    expect(missingEntries("a/b", ["orchestrator", "question"])).toBe(
      "repos.a/b.sessions.orchestrator is missing: add this entry to the configuration file\n" +
        "repos.a/b.sessions.question is missing: add this entry to the configuration file\n",
    );
  });
});

describe("providerIssue", () => {
  it("names the role and the three providers", () => {
    expect(providerIssue("plan")).toBe(
      'repos.tasker.assistant.plan.provider: Invalid option: expected one of "claude"|"pi"|"codex"',
    );
  });
});

describe("oldAssistantLayout", () => {
  it("gives a new object for each call", () => {
    oldAssistantLayout().models.plan.model = "changed";

    expect(oldAssistantLayout().models.plan.model).toBe("openrouter/auto");
  });

  it("has an error for each of its keys and for each role in OLD_LAYOUT_ISSUES", () => {
    expect(OLD_LAYOUT_ISSUES).toEqual([
      ...["plan", "execute", "review"].map(
        (role) => `repos.tasker.assistant.${role}: Invalid input: expected object, received undefined`,
      ),
      ...Object.keys(oldAssistantLayout()).map((key) => `repos.tasker.assistant.${key}: unrecognized key`),
    ]);
  });
});

describe("splitRoleModelsRepo", () => {
  it("passes parseConfig in the tasker repo, with a plan model that differs from the review model", () => {
    const raw = validConfig();
    raw.repos.tasker = { ...raw.repos.tasker, ...splitRoleModelsRepo() };

    const { assistant } = parseConfig(raw, {}, "/home/me").repos.tasker;

    expect(assistant).toEqual({
      plan: { provider: "claude", model: "sonnet", effort: "low", config: {} },
      execute: { provider: "claude", model: "sonnet", effort: "medium", config: {} },
      review: { provider: "claude", model: "opus", effort: "high", config: {} },
    });
  });

  it("gives a new object for each call", () => {
    const first = splitRoleModelsRepo();
    first.assistant.plan.model = "changed";

    expect(splitRoleModelsRepo().assistant.plan.model).toBe("sonnet");
  });
});

describe("useConfigFile", () => {
  it("writes the text of build as config.json and gives build the data root", () => {
    const seen: string[] = [];
    const written = useConfigFile((dataRoot) => {
      seen.push(dataRoot);
      return `{"dataRoot":"${dataRoot}"}\n`;
    });

    expect(written.path).toBe(join(written.dir, "config.json"));
    expect(written.dataRoot).toBe(join(written.dir, "data"));
    expect(seen).toEqual([written.dataRoot]);
    expect(readFileSync(written.path, "utf8")).toBe(`{"dataRoot":"${written.dataRoot}"}\n`);
  });

  it("points TASKER_CONFIG at the file", () => {
    const written = useConfigFile(() => "{}");

    expect(process.env.TASKER_CONFIG).toBe(written.path);
  });

  it("removes the folder and the env stub after the test", () => {
    // onTestFinished callbacks run in reverse order, so this check runs after the cleanup of the helper.
    const holder: { written?: ReturnType<typeof useConfigFile> } = {};
    onTestFinished(() => {
      const { written } = holder;
      expect(written).toBeDefined();
      if (!written) return;
      expect(existsSync(written.dir)).toBe(false);
      expect(process.env.TASKER_CONFIG).not.toBe(written.path);
    });

    const written = useConfigFile(() => "{}");
    holder.written = written;

    expect(existsSync(written.dir)).toBe(true);
  });
});

describe("useDataRootConfig", () => {
  it("writes validConfig() with the temporary data root and points TASKER_CONFIG at it", () => {
    const written = useDataRootConfig();

    expect(process.env.TASKER_CONFIG).toBe(written.path);
    expect(written.dataRoot).toBe(join(written.dir, "data"));
    expect(JSON.parse(readFileSync(written.path, "utf8"))).toEqual({ ...validConfig(), dataRoot: written.dataRoot });
  });

  it("writes the given configuration in place of the default", () => {
    const written = useDataRootConfig({ dataRoot: "/old", repos: {} });

    expect(JSON.parse(readFileSync(written.path, "utf8"))).toEqual({ dataRoot: written.dataRoot, repos: {} });
  });
});

describe("useDefaultConfigHome", () => {
  it("copies configuration to the default path under a temporary HOME", () => {
    const written = writeDataRootConfig();
    onTestFinished(() => rmSync(written.dir, { recursive: true, force: true }));

    const home = useDefaultConfigHome(written.path);

    expect(readFileSync(join(home, ".config", "tasker", "config.json"), "utf8")).toBe(
      readFileSync(written.path, "utf8"),
    );
    expect(loadConfig({}, home).dataRoot).toBe(loadConfig({ TASKER_CONFIG: written.path }).dataRoot);
  });
});

describe("useThreeRepoDataRoot", () => {
  it("points TASKER_CONFIG at the written configuration", () => {
    const written = useThreeRepoDataRoot();

    expect(process.env.TASKER_CONFIG).toBe(written.path);
    expect(written.dataRoot).toBe(join(written.dir, "data"));
    expect(JSON.parse(readFileSync(written.path, "utf8"))).toEqual({
      ...threeRepoConfig(),
      dataRoot: written.dataRoot,
    });
  });

  it("removes the folder and the env stub after the test", () => {
    // onTestFinished callbacks run in reverse order, so this check runs after the cleanup of the helper.
    const holder: { written?: ReturnType<typeof useThreeRepoDataRoot> } = {};
    onTestFinished(() => {
      const { written } = holder;
      expect(written).toBeDefined();
      if (!written) return;
      expect(existsSync(written.dir)).toBe(false);
      expect(process.env.TASKER_CONFIG).not.toBe(written.path);
    });

    const written = useThreeRepoDataRoot();
    holder.written = written;

    expect(existsSync(written.dir)).toBe(true);
  });
});

describe("issueKeyErrorMessage", () => {
  it("gives the message of the error that resolveIssueKey throws", () => {
    const { path } = useThreeRepoDataRoot();
    let expected = "";
    try {
      resolveIssueKey("nobody/else#1", loadConfig({ TASKER_CONFIG: path }));
    } catch (error) {
      if (!(error instanceof IssueKeyError)) throw error;
      expected = error.message;
    }

    expect(expected).not.toBe("");
    expect(issueKeyErrorMessage("nobody/else#1", path)).toBe(expected);
  });

  it("fails the test for a key that resolves", () => {
    const { path } = useThreeRepoDataRoot();

    expect(() => issueKeyErrorMessage("codeguru42/other#1", path)).toThrow();
  });
});
