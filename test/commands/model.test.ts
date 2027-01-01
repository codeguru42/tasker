import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { model } from "../../src/commands/model.js";
import { showConfig } from "../../src/commands/show-config.js";
import { loadConfig } from "../../src/config/load.js";
import { ConfigError, parseConfig } from "../../src/config/schema.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import {
  completeSessions,
  mixedAssistant,
  mixedAssistantWithDefaults,
  providerIssue,
  sessionRole,
  sessionsWithDefaults,
  threeRepoConfig,
  useConfigFile,
  validConfig,
} from "../helpers/config.js";
import { configIssuesOf } from "../helpers/errors.js";
import { printedJson } from "../helpers/command-output.js";

const REPO = "tasker";

const PI_MODEL = "openrouter/deepseek/deepseek-v4.1-flash";

const NOTE =
  "note: the new provider, model and effort apply only to new sessions. A continued session keeps the provider, the model and the effort that it started with. A continued pi session runs on the model that pi reported, if pi reported one. A continued pi session still trusts the extensions that it started with, even if you remove them from the config of the role.\n";

const runModel = (...args: string[]) => runCommand(model, "model", ...args);

// The assistant roles of validConfig() as the command prints them.
const ASSISTANT = {
  plan: { provider: "claude", model: "opus", effort: "high", config: {} },
  execute: { provider: "claude", model: "sonnet", effort: "medium", config: {} },
  review: { provider: "claude", model: "opus", effort: "high", config: {} },
};

const ROLES_OF_SESSIONS = ["orchestrator", "ticket-planner", "spec-planner", "question"] as const;

// The printed sessions of a repo with no entry of a session role.
const NO_SESSION_ROLE = Object.fromEntries(ROLES_OF_SESSIONS.map((role) => [role, null]));

// The output for one assistant role.
function assistantOutput(role: string, entry: unknown): string {
  return printedJson({ assistant: { [role]: entry } });
}

// Makes sure that the file still holds before and that its folder holds no other file.
function expectNothingChanged({ dir, path }: { dir: string; path: string }, before: string): void {
  expect(readFileSync(path, "utf8")).toBe(before);
  expect(readdirSync(dir)).toEqual(["config.json"]);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rawWithProject(dataRoot: string): Record<string, any> {
  const raw = validConfig();
  raw.repos.tasker.issueTracker.project = "codeguru42/tasker";
  return { ...raw, dataRoot };
}

// The raw file of the set and refusal tests, with a key that the schema does not list first.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rawFile(dataRoot: string): Record<string, any> {
  return { ...rawWithProject(dataRoot), retentionDays: 7 };
}

// The three-repo configuration with the plan of codeguru42/tasker set to plan. Each change makes a new object,
// because the repos of threeRepoConfig() share one assistant object.
function threeRepoWithPlan(
  plan: { provider: string; model: string; effort: string },
  dataRoot: string,
): ReturnType<typeof threeRepoConfig> {
  const raw = threeRepoConfig();
  const repo = raw.repos["codeguru42/tasker"];
  raw.repos["codeguru42/tasker"] = {
    ...repo,
    assistant: { ...repo.assistant, plan },
  };
  return { ...raw, dataRoot };
}

describe("model", () => {
  // The raw file of the set tests with these sessions.
  const useSessions = (sessions: Record<string, unknown> | undefined) =>
    useConfigFile((dataRoot) => {
      const raw = rawFile(dataRoot);
      raw.repos.tasker.sessions = sessions;
      return printedJson(raw);
    });

  // The output for one session role. The entry gets the defaults of config if it has no config.
  const sessionOutput = (role: string, entry: Record<string, unknown>) =>
    printedJson({ sessions: sessionsWithDefaults({ [role]: entry }) });

  // The result of a set that the loader refuses. Each issue starts with its path below sessions.
  const refused = (...issues: string[]) => ({
    code: 1,
    out: "",
    err: `${new ConfigError(issues.map((issue) => `repos.tasker.sessions.${issue}`)).message}\n`,
  });

  interface SetCase {
    name: string;
    role: string;
    before: Record<string, unknown> | undefined;
    args: string[];
    // The sessions in the file after the set.
    after: Record<string, Record<string, unknown>>;
    // The config that the command prints, if it is not the default of the provider.
    config?: Record<string, unknown>;
  }

  // Runs a set of a session role. Makes sure of the output, the note and the full text of the file.
  async function expectSet({ role, before, args, after, config }: SetCase): Promise<void> {
    const file = useSessions(before);
    const expected = JSON.parse(readFileSync(file.path, "utf8"));
    expected.repos.tasker.sessions = after;

    const result = await runModel(REPO, "--role", role, ...args);

    const printed = config === undefined ? after[role] : { ...after[role], config };
    expect(result).toEqual({ code: 0, out: sessionOutput(role, printed), err: NOTE });
    expectNothingChanged(file, printedJson(expected));
  }

  interface RefusedCase {
    name: string;
    role: string;
    before: Record<string, unknown> | undefined;
    args: string[];
    // The full list of the loader errors, each with its path below sessions.
    issues: string[];
  }

  // Runs a set of a session role that the loader refuses. Makes sure of the full error and that the file stays the same.
  async function expectRefused({ role, before, args, issues }: RefusedCase): Promise<void> {
    const file = useSessions(before);
    const text = readFileSync(file.path, "utf8");

    const result = await runModel(REPO, "--role", role, ...args);

    expect(result).toEqual(refused(...issues));
    expectNothingChanged(file, text);
  }

  // Runs the command on a file with all session roles. Makes sure of the error and that the file stays the same.
  async function expectOptionError(args: string[], err: string): Promise<void> {
    const file = useSessions(completeSessions());
    const before = readFileSync(file.path, "utf8");

    const result = await runModel(REPO, ...args);

    expect(result).toEqual({ code: 1, out: "", err });
    expectNothingChanged(file, before);
  }

  // The help text of the option with these flags, for example "--config <json>". help is the text of runHelp().
  // The text ends at the flags of the next option. An option that a description only names does not end it.
  function optionHelp(help: string, flags: string): string {
    const start = help.indexOf(`${flags} `);
    expect(start, flags).toBeGreaterThan(-1);
    const [text] = help.slice(start + flags.length).split(/ --?[a-z]+(?:-[a-z]+)*(?: <|,)/);
    return text.trim();
  }

  describe("report", () => {
    it("prints each assistant role, and null for each session role with no entry", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO);

      expect(result).toEqual({
        code: 0,
        out: printedJson({ assistant: ASSISTANT, sessions: NO_SESSION_ROLE }),
        err: "",
      });
      expectNothingChanged(file, before);
    });

    it("prints only the role that --role names", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "plan");

      expect(result).toEqual({ code: 0, out: assistantOutput("plan", ASSISTANT.plan), err: "" });
      expectNothingChanged(file, before);
    });

    it("prints the provider and the config with the defaults of each assistant role", async () => {
      useConfigFile((dataRoot) => {
        const raw = rawWithProject(dataRoot);
        raw.repos.tasker.assistant = mixedAssistant();
        return printedJson(raw);
      });

      const result = await runModel(REPO);

      expect(result).toEqual({
        code: 0,
        out: printedJson({ assistant: mixedAssistantWithDefaults(), sessions: NO_SESSION_ROLE }),
        err: "",
      });
    });

    it("prints the same values as show-config --all", async () => {
      useConfigFile((dataRoot) => {
        const raw = rawWithProject(dataRoot);
        raw.repos.tasker.assistant = mixedAssistant();
        raw.repos.tasker.sessions = { question: completeSessions().question };
        return printedJson(raw);
      });

      const shown = await runCommand(showConfig, "show-config", "--repo", REPO, "--all");
      const result = await runModel(REPO);

      const { assistant, sessions } = JSON.parse(shown.out);
      // show-config prints the keys of the file first, so the two outputs can differ in the key order.
      expect(JSON.parse(result.out)).toEqual({ assistant, sessions });
    });

    it.each(["operator", "planner"])("rejects the role %s as not a choice", async (role) => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", role);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain(`argument '${role}' is invalid`);
      expect(result.err).toContain(
        "Allowed choices are plan, execute, review, orchestrator, ticket-planner, spec-planner, question.",
      );
      expectNothingChanged(file, before);
    });

    it("leaves a file with the key planner unchanged", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawWithProject(dataRoot);
        raw.repos.tasker.sessions = { planner: { model: "opus", effort: "high" } };
        return printedJson(raw);
      });
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("repos.tasker.sessions.planner: unrecognized key");
      expectNothingChanged(file, before);
    });

    it("prints the loader errors for an invalid configuration", async () => {
      const file = useConfigFile((dataRoot) => printedJson({ ...rawWithProject(dataRoot), bogus: 1 }));
      const before = readFileSync(file.path, "utf8");
      let message = "";
      try {
        loadConfig({ TASKER_CONFIG: file.path });
      } catch (error) {
        message = (error as Error).message;
      }

      const result = await runModel(REPO);

      expect(result).toEqual({ code: 1, out: "", err: `${message}\n` });
      expect(result.err).toContain("  - bogus: unrecognized key");
      expectNothingChanged(file, before);
      expect(existsSync(file.dataRoot)).toBe(false);
    });

    it("fails for a role that does not exist", async () => {
      useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));

      const result = await runModel(REPO, "--role", "chef");

      expect(result.code).not.toBe(0);
      expect(result.out).toBe("");
    });
  });

  describe("the session roles in the report", () => {
    it("prints each session role as show-config gives it, after the assistant roles", async () => {
      const providers = { "ticket-planner": "pi" } as const;
      useSessions(completeSessions(providers));

      expect(await runModel(REPO)).toEqual({
        code: 0,
        out: printedJson({ assistant: ASSISTANT, sessions: sessionsWithDefaults(completeSessions(providers)) }),
        err: "",
      });
    });

    it("prints only orchestrator with its limits and its nested subagents for --role orchestrator", async () => {
      useSessions(completeSessions());
      const { orchestrator } = sessionsWithDefaults(completeSessions());

      const result = await runModel(REPO, "--role", "orchestrator");

      expect(result).toEqual({ code: 0, out: printedJson({ sessions: { orchestrator } }), err: "" });
      expect(orchestrator).toHaveProperty("maxTaskSubagents");
      expect(orchestrator).toHaveProperty("subagents.issue-planner.subagents.issue-draft");
    });

    it("prints null for each missing entry when only question has one", async () => {
      const { question } = completeSessions();
      useSessions({ question });

      const all = await runModel(REPO);
      const one = await runModel(REPO, "--role", "spec-planner");

      expect(all).toEqual({
        code: 0,
        out: printedJson({
          assistant: ASSISTANT,
          sessions: { ...NO_SESSION_ROLE, ...sessionsWithDefaults({ question }) },
        }),
        err: "",
      });
      expect(one).toEqual({ code: 0, out: printedJson({ sessions: { "spec-planner": null } }), err: "" });
    });

    it("prints the loader errors when orchestrator has no opener", async () => {
      const sessions = completeSessions();
      delete (sessions.orchestrator.subagents as Record<string, unknown>).opener;
      const file = useSessions(sessions);
      const before = readFileSync(file.path, "utf8");
      const issues = configIssuesOf(() => parseConfig(JSON.parse(before), {}, "/home/test"));

      const result = await runModel(REPO);

      expect(issues).toEqual([
        "repos.tasker.sessions.orchestrator.subagents.opener: Invalid input: expected object, received undefined",
      ]);
      expect(result).toEqual({ code: 1, out: "", err: `${new ConfigError(issues).message}\n` });
      expectNothingChanged(file, before);
    });

    it("changes only the model of plan in a file with session roles", async () => {
      const file = useSessions(completeSessions());
      const expected = JSON.parse(readFileSync(file.path, "utf8"));
      expected.repos.tasker.assistant.plan.model = "sonnet";

      const result = await runModel(REPO, "--role", "plan", "--model", "sonnet");

      expect(result).toMatchObject({ code: 0, err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });
  });

  describe("repo key", () => {
    it("prints the report of the repo whose key contains a slash", async () => {
      useConfigFile((dataRoot) => {
        const raw = threeRepoConfig();
        // The fork has another plan model, so a report of the fork differs from the report of codeguru42/tasker.
        raw.repos.fork.assistant = {
          ...raw.repos.fork.assistant,
          plan: { provider: "claude", model: "haiku", effort: "low" },
        };
        return printedJson({ ...raw, dataRoot });
      });

      const result = await runModel("codeguru42/tasker");

      expect(result).toEqual({
        code: 0,
        out: printedJson({ assistant: ASSISTANT, sessions: NO_SESSION_ROLE }),
        err: "",
      });
    });

    it("sets the model and the effort of a role of the repo that the key names", async () => {
      const file = useConfigFile((dataRoot) =>
        printedJson(threeRepoWithPlan({ provider: "claude", model: "sonnet", effort: "low" }, dataRoot)),
      );
      const expected = threeRepoWithPlan({ provider: "claude", model: "opus", effort: "high" }, file.dataRoot);

      const result = await runModel("codeguru42/tasker", "--model", "opus", "--role", "plan", "--effort", "high");

      expect(result).toEqual({
        code: 0,
        out: assistantOutput("plan", { provider: "claude", model: "opus", effort: "high", config: {} }),
        err: NOTE,
      });
      expect(readFileSync(file.path, "utf8")).toBe(printedJson(expected));
    });

    it("fails for a key that is not a repo key", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel("not-a-repo");

      expect(result).toEqual({ code: 1, out: "", err: "repo key not found: not-a-repo\n" });
      expectNothingChanged(file, before);
    });

    it.each(["codeguru42/tasker#5", "PROJ-5", "constructor", "__proto__"])(
      "fails for the key %s, which is not a repo key",
      async (key) => {
        const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
        const before = readFileSync(file.path, "utf8");

        const result = await runModel(key);

        expect(result).toEqual({ code: 1, out: "", err: `repo key not found: ${key}\n` });
        expectNothingChanged(file, before);
      },
    );

    it("matches the repo key in the case of the key", async () => {
      const file = useConfigFile((dataRoot) => printedJson({ ...threeRepoConfig(), dataRoot }));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel("CodeGuru42/Tasker");

      expect(result).toEqual({ code: 1, out: "", err: "repo key not found: CodeGuru42/Tasker\n" });
      expectNothingChanged(file, before);
    });

    it("rejects the option --repo", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--repo", REPO);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("error: unknown option '--repo'");
      expectNothingChanged(file, before);
    });

    it("runs a print and a set without a store folder", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));

      const printed = await runModel(REPO);
      const set = await runModel(REPO, "--model", "sonnet", "--role", "plan", "--effort", "low");

      expect(printed.code).toBe(0);
      expect(set).toEqual({
        code: 0,
        out: assistantOutput("plan", { provider: "claude", model: "sonnet", effort: "low", config: {} }),
        err: NOTE,
      });
      expect(existsSync(file.dataRoot)).toBe(false);
    });
  });

  describe("set", () => {
    it("sets the model and the effort of the role and prints the new entry and the note", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.assistant.plan = { provider: "claude", model: "claude-opus-5-5", effort: "low" };

      const result = await runModel(REPO, "--role", "plan", "--model", "claude-opus-5-5", "--effort", "low");

      expect(result).toEqual({
        code: 0,
        out: assistantOutput("plan", { provider: "claude", model: "claude-opus-5-5", effort: "low", config: {} }),
        err: NOTE,
      });
      expectNothingChanged(file, printedJson(expected));
    });

    // rawFile() with the assistant entry of mixedAssistant() and both keys in config of the pi role.
    const mixedRawFile = (dataRoot: string) => {
      const raw = rawFile(dataRoot);
      raw.repos.tasker.assistant = mixedAssistant();
      raw.repos.tasker.assistant.execute.config = { trustedExtensions: ["builtin:codemode"], correctiveTurns: 2 };
      return raw;
    };

    it("changes only the model of a pi role and keeps its provider and its config", async () => {
      const file = useConfigFile((dataRoot) => printedJson(mixedRawFile(dataRoot)));
      const expected = mixedRawFile(file.dataRoot);
      expected.repos.tasker.assistant.execute.model = PI_MODEL;

      const result = await runModel(REPO, "--role", "execute", "--model", PI_MODEL);

      expect(result).toEqual({
        code: 0,
        out: assistantOutput("execute", {
          provider: "pi",
          model: PI_MODEL,
          effort: "medium",
          config: { trustedExtensions: ["builtin:codemode"], correctiveTurns: 2 },
        }),
        err: NOTE,
      });
      expectNothingChanged(file, printedJson(expected));
    });

    it("refuses a model that the provider of the role refuses and changes nothing", async () => {
      const file = useConfigFile((dataRoot) => printedJson(mixedRawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "plan", "--model", "gpt-5");

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("repos.tasker.assistant.plan.model: is not a claude model: gpt-5");
      expectNothingChanged(file, before);
    });

    it("changes only the model of an assistant role when only the model is given", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.assistant.plan.model = "sonnet";

      const result = await runModel(REPO, "--role", "plan", "--model", "sonnet");

      expect(result).toEqual({
        code: 0,
        out: assistantOutput("plan", { provider: "claude", model: "sonnet", effort: "high", config: {} }),
        err: NOTE,
      });
      expectNothingChanged(file, printedJson(expected));
    });

    it("keeps the model when only the effort is given", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.assistant.review.effort = "low";

      const result = await runModel(REPO, "--role", "review", "--effort", "low");

      expect(result).toEqual({
        code: 0,
        out: assistantOutput("review", { provider: "claude", model: "opus", effort: "low", config: {} }),
        err: NOTE,
      });
      expectNothingChanged(file, printedJson(expected));
    });

    it("keeps a file without a final line end without one", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)).trimEnd());
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.assistant.execute.effort = "high";

      const result = await runModel(REPO, "--role", "execute", "--effort", "high");

      expect(result.code).toBe(0);
      expectNothingChanged(file, printedJson(expected).trimEnd());
    });
  });

  describe("provider and config", () => {
    const CLAUDE_PLAN = { provider: "claude", model: "opus", effort: "high" };
    const PI_EXECUTE = { provider: "pi", model: "openrouter/auto", effort: "medium" };

    // rawFile() with entry as the assistant role.
    function rawWithRole(dataRoot: string, role: string, entry: unknown): ReturnType<typeof rawFile> {
      const raw = rawFile(dataRoot);
      raw.repos.tasker.assistant[role] = entry;
      return raw;
    }

    it.each([
      {
        name: "changes the provider and the model and writes no default config",
        role: "plan",
        before: CLAUDE_PLAN,
        args: ["--provider", "pi", "--model", PI_MODEL],
        after: { provider: "pi", model: PI_MODEL, effort: "high" },
        config: { trustedExtensions: [], correctiveTurns: 1 },
      },
      {
        name: "changes only the provider",
        role: "plan",
        before: CLAUDE_PLAN,
        args: ["--provider", "codex"],
        after: { provider: "codex", model: "opus", effort: "high" },
        config: {},
      },
      {
        name: "sets the provider, the model and the effort in one run",
        role: "execute",
        before: { provider: "claude", model: "sonnet", effort: "high" },
        args: ["--provider", "pi", "--model", "openrouter/anthropic/claude-sonnet-5", "--effort", "medium"],
        after: { provider: "pi", model: "openrouter/anthropic/claude-sonnet-5", effort: "medium" },
        config: { trustedExtensions: [], correctiveTurns: 1 },
      },
      {
        name: "adds a key to the config when no provider is given",
        role: "execute",
        before: { ...PI_EXECUTE, config: { trustedExtensions: ["a", "b"] } },
        args: ["--config", '{"correctiveTurns": 2}'],
        after: { ...PI_EXECUTE, config: { trustedExtensions: ["a", "b"], correctiveTurns: 2 } },
        config: { trustedExtensions: ["a", "b"], correctiveTurns: 2 },
      },
      {
        name: "adds a key to the config when the provider stays the same",
        role: "execute",
        before: { ...PI_EXECUTE, config: { trustedExtensions: ["a", "b"] } },
        args: ["--provider", "pi", "--config", '{"correctiveTurns": 2}'],
        after: { ...PI_EXECUTE, config: { trustedExtensions: ["a", "b"], correctiveTurns: 2 } },
        config: { trustedExtensions: ["a", "b"], correctiveTurns: 2 },
      },
      {
        name: "replaces a list as a whole",
        role: "execute",
        before: { ...PI_EXECUTE, config: { trustedExtensions: ["a", "b"] } },
        args: ["--config", '{"trustedExtensions": ["c"]}'],
        after: { ...PI_EXECUTE, config: { trustedExtensions: ["c"] } },
        config: { trustedExtensions: ["c"], correctiveTurns: 1 },
      },
      {
        name: "removes a key whose new value is null",
        role: "execute",
        before: { ...PI_EXECUTE, config: { trustedExtensions: ["a", "b"], correctiveTurns: 2 } },
        args: ["--config", '{"correctiveTurns": null}'],
        after: { ...PI_EXECUTE, config: { trustedExtensions: ["a", "b"] } },
        config: { trustedExtensions: ["a", "b"], correctiveTurns: 1 },
      },
      {
        name: "removes config when null removes its last key",
        role: "execute",
        before: { ...PI_EXECUTE, config: { correctiveTurns: 2 } },
        args: ["--config", '{"correctiveTurns": null}'],
        after: PI_EXECUTE,
        config: { trustedExtensions: [], correctiveTurns: 1 },
      },
      {
        name: "adds no config for a null key that the role does not have",
        role: "execute",
        before: PI_EXECUTE,
        args: ["--config", '{"correctiveTurns": null}'],
        after: PI_EXECUTE,
        config: { trustedExtensions: [], correctiveTurns: 1 },
      },
      {
        name: "removes the old config when the provider changes with an empty object",
        role: "execute",
        before: { ...PI_EXECUTE, config: { trustedExtensions: ["a"] } },
        args: ["--provider", "claude", "--model", "opus", "--config", "{}"],
        after: { provider: "claude", model: "opus", effort: "medium" },
        config: {},
      },
      {
        name: "writes no null key into the config of a new provider",
        role: "plan",
        before: CLAUDE_PLAN,
        args: [
          "--provider",
          "pi",
          "--model",
          PI_MODEL,
          "--config",
          '{"trustedExtensions": ["builtin:codemode"], "correctiveTurns": null}',
        ],
        after: { provider: "pi", model: PI_MODEL, effort: "high", config: { trustedExtensions: ["builtin:codemode"] } },
        config: { trustedExtensions: ["builtin:codemode"], correctiveTurns: 1 },
      },
    ])("$name", async ({ role, before, args, after, config }) => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithRole(dataRoot, role, before)));

      const result = await runModel(REPO, "--role", role, ...args);

      expect(result).toEqual({ code: 0, out: assistantOutput(role, { ...after, config }), err: NOTE });
      expectNothingChanged(file, printedJson(rawWithRole(file.dataRoot, role, after)));
    });

    it.each([
      {
        name: "a model that the new provider refuses",
        role: "plan",
        before: CLAUDE_PLAN,
        args: ["--provider", "pi"],
        error: "plan.model: is not a pi model in the form <provider>/<model-id>: opus",
      },
      {
        name: "an old config that does not fit the new provider",
        role: "execute",
        before: { ...PI_EXECUTE, config: { trustedExtensions: ["a"] } },
        args: ["--provider", "claude", "--model", "opus"],
        error: "execute.config.trustedExtensions: unrecognized key",
      },
      {
        name: "a config key that the provider does not have",
        role: "plan",
        before: CLAUDE_PLAN,
        args: ["--config", '{"correctiveTurns": 2}'],
        error: "plan.config.correctiveTurns: unrecognized key",
      },
      {
        name: "the config key __proto__",
        role: "plan",
        before: CLAUDE_PLAN,
        args: ["--config", '{"__proto__": 1}'],
        error: "plan.config.__proto__: unrecognized key",
      },
    ])("prints the loader error and changes nothing for $name", async ({ role, before, args, error }) => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithRole(dataRoot, role, before)));
      const text = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", role, ...args);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain(`repos.tasker.assistant.${error}`);
      expectNothingChanged(file, text);
    });

    it.each([
      [["--role", "plan", "--config", "[]"], "--config must be a JSON object\n"],
      [["--role", "plan", "--config", "null"], "--config must be a JSON object\n"],
      [["--provider", "pi"], "name the role with --role\n"],
      [["--config", "{}"], "name the role with --role\n"],
    ])("refuses the options %j", async (args, err) => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, ...args);

      expect(result).toEqual({ code: 1, out: "", err });
      expectNothingChanged(file, before);
    });

    it.each([
      ["x with a role", ["--role", "plan", "--config", "x"], /^--config is not valid JSON: .+\n$/],
      ["an empty string", ["--role", "plan", "--config", ""], /^--config is not valid JSON: .+\n$/],
      ["x with no role", ["--config", "x"], /^name the role with --role\n--config is not valid JSON: .+\n$/],
    ])("refuses a --config that is not valid JSON: %s", async (_name, args, err) => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, ...args);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toMatch(err);
      expectNothingChanged(file, before);
    });

    it("refuses a provider that does not exist", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "plan", "--provider", "copilot");

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("Allowed choices are claude, pi, codex.");
      expectNothingChanged(file, before);
    });

    it("names the roles in the help of --provider and --config", async () => {
      const { code, help } = await runHelp(model, "model");

      expect(code).toBe(0);
      for (const flags of ["--provider <provider>", "--config <json>"]) {
        expect(optionHelp(help, flags)).toContain(
          "For an assistant role (plan, execute, review) or a session role (orchestrator, ticket-planner, spec-planner, question)",
        );
      }
      expect(optionHelp(help, "--provider <provider>")).not.toContain("accepts only");
      expect(optionHelp(help, "--config <json>")).toContain("null as the value of a key removes the key");
      expect(help).not.toContain("Only for an assistant role");
    });
  });

  describe("a set of a session role", () => {
    const PI_QUESTION = { ...sessionRole("question", "pi"), config: { correctiveTurns: 2 } };
    const NEW_QUESTION = { provider: "claude", model: "opus", effort: "high" };
    const NEW_QUESTION_ARGS = ["--provider", "claude", "--model", "opus", "--effort", "high"];
    const PROVIDER_ISSUE = 'question.provider: Invalid option: expected one of "claude"|"pi"|"codex"';

    it.each<SetCase>([
      {
        name: "changes only the model of orchestrator and prints its subagents and its limits",
        role: "orchestrator",
        before: completeSessions(),
        args: ["--model", "sonnet"],
        after: { ...completeSessions(), orchestrator: { ...sessionRole("orchestrator"), model: "sonnet" } },
      },
      {
        name: "changes only the effort of question",
        role: "question",
        before: completeSessions(),
        args: ["--effort", "max"],
        after: { ...completeSessions(), question: { ...sessionRole("question"), effort: "max" } },
      },
      {
        name: "adds the key sessions and the entry of question with no config",
        role: "question",
        before: undefined,
        args: NEW_QUESTION_ARGS,
        after: { question: NEW_QUESTION },
      },
      {
        name: "adds the entry of question next to orchestrator",
        role: "question",
        before: { orchestrator: sessionRole("orchestrator") },
        args: NEW_QUESTION_ARGS,
        after: { orchestrator: sessionRole("orchestrator"), question: NEW_QUESTION },
      },
      {
        name: "puts a key of --config on top of the old config",
        role: "question",
        before: { question: PI_QUESTION },
        args: ["--config", '{"trustedExtensions": ["a"]}'],
        after: { question: { ...PI_QUESTION, config: { correctiveTurns: 2, trustedExtensions: ["a"] } } },
        config: { trustedExtensions: ["a"], correctiveTurns: 2 },
      },
      {
        name: "removes the config when null removes its last key",
        role: "question",
        before: { question: PI_QUESTION },
        args: ["--config", '{"correctiveTurns": null}'],
        after: { question: sessionRole("question", "pi") },
      },
      {
        name: "removes the old config when the provider changes and --config is empty",
        role: "question",
        before: { question: PI_QUESTION },
        args: ["--provider", "claude", "--model", "opus", "--config", "{}"],
        after: { question: { ...sessionRole("question"), model: "opus" } },
      },
      {
        name: "writes the config of a new entry after the effort",
        role: "question",
        before: undefined,
        args: ["--provider", "pi", "--model", PI_MODEL, "--effort", "high", "--config", '{"correctiveTurns": 2}'],
        after: { question: { provider: "pi", model: PI_MODEL, effort: "high", config: { correctiveTurns: 2 } } },
        config: { trustedExtensions: [], correctiveTurns: 2 },
      },
    ])("$name", expectSet);

    it.each([
      {
        name: "a new entry with only a model",
        role: "question",
        before: undefined,
        args: ["--model", "opus"],
        issues: [
          PROVIDER_ISSUE,
          'question.effort: Invalid option: expected one of "low"|"medium"|"high"|"xhigh"|"max"',
        ],
      },
      {
        name: "a new provider that does not know a key of the old config",
        role: "question",
        before: { question: PI_QUESTION },
        args: ["--provider", "claude", "--model", "opus"],
        issues: ["question.config.correctiveTurns: unrecognized key"],
      },
      {
        name: "a new provider that does not fit the subagents that the run does not name",
        role: "spec-planner",
        before: completeSessions(),
        args: ["--provider", "pi", "--model", "openrouter/auto"],
        issues: ["write", "opener", "reuse"].map(
          (subagent) =>
            `spec-planner.subagents.${subagent}.model: is not a pi model in the form <provider>/<model-id>: claude-sonnet-5-5`,
        ),
      },
    ])("refuses $name and changes nothing", expectRefused);

    it.each(ROLES_OF_SESSIONS)("changes only the provider of %s to codex", async (role) => {
      const before = completeSessions();
      const after = { ...before, [role]: { ...before[role], provider: "codex" } };

      await expectSet({ name: role, role, before, args: ["--provider", "codex"], after });
    });

    it.each(ROLES_OF_SESSIONS)("refuses for %s a provider that does not exist and changes nothing", async (role) => {
      const file = useSessions(completeSessions());
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", role, "--provider", "gemini");

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toContain("Allowed choices are claude, pi, codex.");
      expectNothingChanged(file, before);
    });

    // The names of a list with commas, in alphabetical order.
    const sortedNames = (list: string | undefined) => list?.split(", ").sort();

    it.each([
      ["a print", []],
      ["a set", ["--model", "opus"]],
    ])("permits only the assistant roles and the session roles for %s", async (_name, args) => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "issue-draft", ...args);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("argument 'issue-draft' is invalid");
      const choices = /Allowed choices are ([^.]+)\./.exec(result.err)?.[1];
      expect(sortedNames(choices)).toEqual(["plan", "execute", "review", ...ROLES_OF_SESSIONS].sort());
      expectNothingChanged(file, before);
    });

    it("names the roles that the command prints or sets in the help", async () => {
      const { code, help } = await runHelp(model, "model");

      expect(code).toBe(0);
      expect(optionHelp(help, "--role <role>")).toContain(
        "The role to print or to set: an assistant role (plan, execute, review) or a session role (orchestrator, ticket-planner, spec-planner, question)",
      );
      expect(help).not.toContain("A set accepts only");
      expect(help).not.toContain("subagent role");
      expect(help).not.toContain("are for a session role");
    });
  });

  describe("the limits of a session role", () => {
    it.each<SetCase>([
      {
        name: "changes only the limit of the task subagents",
        role: "orchestrator",
        before: completeSessions(),
        args: ["--max-task-subagents", "5"],
        after: { ...completeSessions(), orchestrator: { ...sessionRole("orchestrator"), maxTaskSubagents: 5 } },
      },
      {
        name: "changes the limit of the planner subagents only for the role of the run",
        role: "ticket-planner",
        before: completeSessions(),
        args: ["--max-planner-subagents", "6"],
        after: {
          ...completeSessions(),
          "ticket-planner": { ...sessionRole("ticket-planner"), maxPlannerSubagents: 6 },
        },
      },
      {
        name: "changes the model and the two limits in one run",
        role: "orchestrator",
        before: completeSessions(),
        args: ["--model", "sonnet", "--max-task-subagents", "4", "--max-planner-subagents", "1"],
        after: {
          ...completeSessions(),
          orchestrator: {
            ...sessionRole("orchestrator"),
            model: "sonnet",
            maxTaskSubagents: 4,
            maxPlannerSubagents: 1,
          },
        },
      },
    ])("$name", expectSet);

    it.each([
      ["ticket-planner", "--max-task-subagents"],
      ["spec-planner", "--max-task-subagents"],
      ["question", "--max-task-subagents"],
      ["plan", "--max-task-subagents"],
      ["spec-planner", "--max-planner-subagents"],
      ["question", "--max-planner-subagents"],
      ["review", "--max-planner-subagents"],
    ])("refuses for the role %s the option %s", async (role, option) => {
      await expectOptionError(["--role", role, option, "4"], `the role ${role} does not accept ${option}\n`);
    });

    it.each(["0", "-1", "1.5", "01", "x", "", "+4", "4 "])("refuses the limit %j", async (value) => {
      await expectOptionError(
        ["--role", "orchestrator", "--max-task-subagents", value],
        `--max-task-subagents must be a whole number of 1 or more: ${value}\n`,
      );
    });

    it("refuses the limit 0 in the same argument as the option", async () => {
      await expectOptionError(
        ["--role", "orchestrator", "--max-task-subagents=0"],
        "--max-task-subagents must be a whole number of 1 or more: 0\n",
      );
    });

    it("refuses the limit 0 for the planner subagents", async () => {
      await expectOptionError(
        ["--role", "orchestrator", "--max-planner-subagents", "0"],
        "--max-planner-subagents must be a whole number of 1 or more: 0\n",
      );
    });

    it("asks for the role when a run has only a limit", async () => {
      await expectOptionError(["--max-task-subagents", "4"], "name the role with --role\n");
    });

    it("prints the loader error for a limit above the safe whole numbers", async () => {
      const file = useSessions(completeSessions());
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "orchestrator", "--max-task-subagents", "99999999999999999999");

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toContain("repos.tasker.sessions.orchestrator.maxTaskSubagents: ");
      expectNothingChanged(file, before);
    });

    it("names the roles that accept each limit in the help", async () => {
      const { code, help } = await runHelp(model, "model");

      expect(code).toBe(0);
      expect(optionHelp(help, "--max-task-subagents <count>")).toMatch(/Only for these session roles: orchestrator$/);
      expect(optionHelp(help, "--max-planner-subagents <count>")).toMatch(
        /Only for these session roles: orchestrator, ticket-planner$/,
      );
    });
  });

  describe("the subagents of a session role", () => {
    const EFFORT_ISSUE = 'Invalid option: expected one of "low"|"medium"|"high"|"xhigh"|"max"';
    const NOT_PI_ISSUE = "is not a pi model in the form <provider>/<model-id>: claude-sonnet-5-5";
    const CLAUDE_ARGS = ["--provider", "claude", "--model", "opus", "--effort", "high"];
    const PI_ARGS = ["--provider", "pi", "--model", "openrouter/auto"];

    const subagentsArgs = (subagents: unknown) => ["--subagents", JSON.stringify(subagents)];

    // The fixture of the role with the claude values of CLAUDE_ARGS.
    const newEntry = (role: "orchestrator" | "ticket-planner" | "spec-planner"): Record<string, unknown> => ({
      ...sessionRole(role),
      model: "opus",
      effort: "high",
    });

    // The complete orchestrator with changed values, which edit writes to its entry.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    function changedOrchestrator(edit: (entry: Record<string, any>) => void): Record<string, unknown> {
      const entry = sessionRole("orchestrator");
      edit(entry);
      return entry;
    }

    it.each<SetCase>([
      {
        name: "changes only the given values at both levels, with a model and a limit in one run",
        role: "orchestrator",
        before: completeSessions(),
        args: [
          "--model",
          "sonnet",
          "--max-task-subagents",
          "4",
          ...subagentsArgs({
            write: { effort: "high" },
            "issue-planner": { subagents: { "issue-draft": { model: "sonnet" } } },
          }),
        ],
        after: {
          ...completeSessions(),
          orchestrator: changedOrchestrator((entry) => {
            entry.model = "sonnet";
            entry.maxTaskSubagents = 4;
            entry.subagents.write.effort = "high";
            entry.subagents["issue-planner"].subagents["issue-draft"].model = "sonnet";
          }),
        },
      },
      {
        name: "changes no value for an empty object",
        role: "orchestrator",
        before: completeSessions(),
        args: subagentsArgs({}),
        after: completeSessions(),
      },
      {
        name: "changes no value for a subagent with an empty object",
        role: "orchestrator",
        before: completeSessions(),
        args: subagentsArgs({ write: {} }),
        after: completeSessions(),
      },
      {
        name: "adds a complete entry of spec-planner",
        role: "spec-planner",
        before: { question: sessionRole("question") },
        args: [...subagentsArgs(newEntry("spec-planner").subagents), ...CLAUDE_ARGS],
        after: { question: sessionRole("question"), "spec-planner": newEntry("spec-planner") },
      },
      {
        name: "adds the key sessions and a complete entry of orchestrator from all options",
        role: "orchestrator",
        before: undefined,
        args: [
          ...subagentsArgs(newEntry("orchestrator").subagents),
          "--max-planner-subagents",
          "4",
          "--max-task-subagents",
          "2",
          "--config",
          "{}",
          ...CLAUDE_ARGS,
        ],
        after: { orchestrator: newEntry("orchestrator") },
      },
      {
        name: "changes the provider together with each model of spec-planner",
        role: "spec-planner",
        before: completeSessions(),
        args: [
          ...PI_ARGS,
          ...subagentsArgs({ write: { model: PI_MODEL }, opener: { model: PI_MODEL }, reuse: { model: PI_MODEL } }),
        ],
        after: {
          ...completeSessions(),
          "spec-planner": {
            provider: "pi",
            model: "openrouter/auto",
            effort: "max",
            subagents: {
              write: { model: PI_MODEL, effort: "medium" },
              opener: { model: PI_MODEL, effort: "medium" },
              reuse: { model: PI_MODEL, effort: "medium" },
            },
          },
        },
      },
    ])("$name", expectSet);

    it.each<RefusedCase>([
      {
        name: "a new entry of ticket-planner with no limit",
        role: "ticket-planner",
        before: undefined,
        args: [...CLAUDE_ARGS, ...subagentsArgs(newEntry("ticket-planner").subagents)],
        issues: ["ticket-planner.maxPlannerSubagents: Invalid input: expected number, received undefined"],
      },
      {
        name: "a new entry of spec-planner with a subagent that has no effort",
        role: "spec-planner",
        before: undefined,
        args: [
          ...CLAUDE_ARGS,
          ...subagentsArgs({ ...(newEntry("spec-planner").subagents as object), write: { model: "opus" } }),
        ],
        issues: [`spec-planner.subagents.write.effort: ${EFFORT_ISSUE}`],
      },
      {
        name: "a new provider with a new model for only one subagent",
        role: "spec-planner",
        before: completeSessions(),
        args: [...PI_ARGS, ...subagentsArgs({ write: { model: PI_MODEL } })],
        issues: [
          `spec-planner.subagents.opener.model: ${NOT_PI_ISSUE}`,
          `spec-planner.subagents.reuse.model: ${NOT_PI_ISSUE}`,
        ],
      },
      {
        name: "a model of another provider at both levels",
        role: "orchestrator",
        before: completeSessions(),
        args: subagentsArgs({
          write: { model: "gpt-5" },
          "issue-planner": { subagents: { "issue-draft": { model: "gpt-5" } } },
        }),
        issues: [
          "orchestrator.subagents.issue-planner.subagents.issue-draft.model: is not a claude model: gpt-5",
          "orchestrator.subagents.write.model: is not a claude model: gpt-5",
        ],
      },
      {
        name: "a subagent of another role",
        role: "orchestrator",
        before: completeSessions(),
        args: subagentsArgs({ "ticket-list": { model: "opus", effort: "high" } }),
        issues: ["orchestrator.subagents.ticket-list: unrecognized key"],
      },
      {
        name: "a provider for a subagent",
        role: "orchestrator",
        before: completeSessions(),
        args: subagentsArgs({ write: { provider: "pi" } }),
        issues: ["orchestrator.subagents.write.provider: unrecognized key"],
      },
      {
        name: "the subagent name __proto__",
        role: "orchestrator",
        before: completeSessions(),
        args: ["--subagents", '{"__proto__": {"model": "opus"}}'],
        issues: ["orchestrator.subagents.__proto__: unrecognized key"],
      },
      {
        name: "an unknown effort of a subagent",
        role: "orchestrator",
        before: completeSessions(),
        args: subagentsArgs({ write: { effort: "extreme" } }),
        issues: [`orchestrator.subagents.write.effort: ${EFFORT_ISSUE}`],
      },
    ])("refuses $name and changes nothing", expectRefused);

    // The options of a new entry of orchestrator, without --subagents.
    const ORCHESTRATOR_ARGS = [...CLAUDE_ARGS, "--max-task-subagents", "2", "--max-planner-subagents", "4"];
    const NO_OBJECT = "Invalid input: expected object, received undefined";
    const NO_MODEL = "Invalid input: expected string, received undefined";

    // The line for each missing subagent at these paths below the subagents of the role.
    const missing = (role: string, ...paths: string[]) => paths.map((path) => `${role}.subagents.${path}: is missing`);

    const PLANNER_SUBAGENTS = ["issue-draft", "issue-review", "issue-post"].map(
      (name) => `issue-planner.subagents.${name}`,
    );

    it.each<RefusedCase>([
      {
        name: "a new entry of orchestrator with no subagents",
        role: "orchestrator",
        before: undefined,
        args: ORCHESTRATOR_ARGS,
        issues: [
          `orchestrator.subagents: ${NO_OBJECT}`,
          ...missing("orchestrator", "issue-planner", ...PLANNER_SUBAGENTS, "write", "opener", "reuse", "task"),
        ],
      },
      {
        name: "a new entry of orchestrator with no issue-planner",
        role: "orchestrator",
        before: undefined,
        args: [
          ...ORCHESTRATOR_ARGS,
          // JSON.stringify leaves out a key with the value undefined.
          ...subagentsArgs({ ...(newEntry("orchestrator").subagents as object), "issue-planner": undefined }),
        ],
        issues: [
          `orchestrator.subagents.issue-planner: ${NO_OBJECT}`,
          ...missing("orchestrator", ...PLANNER_SUBAGENTS),
        ],
      },
      {
        name: "a new entry of orchestrator whose issue-planner has no subagents",
        role: "orchestrator",
        before: undefined,
        args: [
          ...ORCHESTRATOR_ARGS,
          ...subagentsArgs({
            ...(newEntry("orchestrator").subagents as object),
            "issue-planner": { model: "opus", effort: "high" },
          }),
        ],
        issues: [
          `orchestrator.subagents.issue-planner.subagents: ${NO_OBJECT}`,
          ...missing("orchestrator", ...PLANNER_SUBAGENTS),
        ],
      },
      {
        name: "a new entry of spec-planner with only a provider",
        role: "spec-planner",
        before: undefined,
        args: ["--provider", "claude"],
        issues: [
          `spec-planner.model: ${NO_MODEL}`,
          `spec-planner.effort: ${EFFORT_ISSUE}`,
          `spec-planner.subagents: ${NO_OBJECT}`,
          ...missing("spec-planner", "write", "opener", "reuse"),
        ],
      },
      {
        name: "a new entry of question with only a provider",
        role: "question",
        before: undefined,
        args: ["--provider", "claude"],
        issues: [`question.model: ${NO_MODEL}`, `question.effort: ${EFFORT_ISSUE}`],
      },
    ])("names each missing value for $name", expectRefused);

    it.each([
      ["write", { write: null }],
      ["write.model", { write: { model: null } }],
      ["issue-planner", { "issue-planner": null }],
      ["issue-planner.subagents", { "issue-planner": { subagents: null } }],
    ])("refuses null at %s and removes nothing", async (path, subagents) => {
      const file = useSessions(completeSessions());
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "orchestrator", ...subagentsArgs(subagents));

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toContain(`  - repos.tasker.sessions.orchestrator.subagents.${path}: `);
      expectNothingChanged(file, before);
    });

    it.each(["x", ""])("refuses %j, which is not valid JSON", async (text) => {
      const file = useSessions(completeSessions());
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "orchestrator", "--subagents", text);

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toMatch(/^--subagents is not valid JSON: .+\n$/);
      expectNothingChanged(file, before);
    });

    it.each(["[]", "null", "1"])("refuses %s, which is not a JSON object", async (text) => {
      await expectOptionError(["--role", "orchestrator", "--subagents", text], "--subagents must be a JSON object\n");
    });

    it.each(["question", "plan"])("refuses --subagents for the role %s", async (role) => {
      await expectOptionError(["--role", role, "--subagents", "{}"], `the role ${role} does not accept --subagents\n`);
    });

    it("asks for the role when a run has only --subagents", async () => {
      await expectOptionError(["--subagents", "{}"], "name the role with --role\n");
    });

    it("reports each problem of the options in one run", async () => {
      await expectOptionError(
        ["--role", "question", "--config", "[]", "--subagents", "[]", "--max-task-subagents", "0"],
        [
          "--config must be a JSON object",
          "--subagents must be a JSON object",
          "the role question does not accept --subagents",
          "the role question does not accept --max-task-subagents",
          "--max-task-subagents must be a whole number of 1 or more: 0",
          "",
        ].join("\n"),
      );
    });

    it("names the roles that accept --subagents in the help", async () => {
      const { code, help } = await runHelp(model, "model");

      expect(code).toBe(0);
      expect(optionHelp(help, "--subagents <json>")).toMatch(
        /Only for these session roles: orchestrator, ticket-planner, spec-planner$/,
      );
    });
  });

  describe("refusals", () => {
    it("fails before it reads the file or opens the store when a set names no role", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--model", "opus");

      expect(result).toEqual({ code: 1, out: "", err: "name the role with --role\n" });
      expectNothingChanged(file, before);
      expect(existsSync(file.dataRoot)).toBe(false);
    });

    it("refuses the model as a second argument", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "sonnet", "--role", "plan");

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("error: too many arguments for 'model'. Expected 1 argument but got 2");
      expectNothingChanged(file, before);
    });

    it("prints the loader error and changes nothing for an empty model", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "plan", "--model", "");

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("repos.tasker.assistant.plan.model: ");
      expectNothingChanged(file, before);
    });

    it("names the role before it checks the repo key", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel("not-a-repo", "--model", "opus");

      expect(result).toEqual({ code: 1, out: "", err: "name the role with --role\n" });
      expectNothingChanged(file, before);
      expect(existsSync(file.dataRoot)).toBe(false);
    });

    it("prints the loader errors, not the repo key error, for an invalid configuration", async () => {
      const file = useConfigFile((dataRoot) => printedJson({ ...rawWithProject(dataRoot), bogus: 1 }));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel("not-a-repo");

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("  - bogus: unrecognized key");
      expect(result.err).not.toContain("repo key not found");
      expectNothingChanged(file, before);
    });

    it("prints the loader errors and changes nothing for a model that the provider refuses", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");
      const badRaw = rawFile(file.dataRoot);
      badRaw.repos.tasker.assistant.plan.model = "gpt-5";
      const message = new ConfigError(configIssuesOf(() => parseConfig(badRaw, {}, "/home/test"))).message;

      const result = await runModel(REPO, "--role", "plan", "--model", "gpt-5");

      expect(result).toEqual({ code: 1, out: "", err: `${message}\n` });
      expect(result.err).toContain("repos.tasker.assistant.plan.model: is not a claude model: gpt-5");
      expectNothingChanged(file, before);
    });

    it.each(["claude-code", "copilot"])(
      "prints the loader error and changes nothing for the provider %s",
      async (id) => {
        const file = useConfigFile((dataRoot) => {
          const raw = rawFile(dataRoot);
          raw.repos.tasker.assistant.plan.provider = id;
          return printedJson(raw);
        });
        const before = readFileSync(file.path, "utf8");

        const result = await runModel(REPO, "--role", "plan", "--model", "opus");

        expect(result.code).toBe(1);
        expect(result.out).toBe("");
        expect(result.err).toContain(providerIssue("plan"));
        expectNothingChanged(file, before);
      },
    );

    it.each([
      ["opus", "is not a pi model in the form <provider>/<model-id>: opus"],
      ["openrouter/auto:max", "ends in the pi thinking level :max: openrouter/auto:max"],
    ])("prints the loader error and changes nothing for the pi model %s", async (badModel, error) => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.assistant.plan = { provider: "pi", model: PI_MODEL, effort: "high" };
        return printedJson(raw);
      });
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "plan", "--model", badModel);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain(`repos.tasker.assistant.plan.model: ${error}`);
      expectNothingChanged(file, before);
    });

    it("fails for an effort that does not exist", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "plan", "--effort", "extreme");

      expect(result.code).not.toBe(0);
      expect(result.out).toBe("");
      expectNothingChanged(file, before);
    });

    it("prints the loader errors and changes nothing for xhigh on an assistant role", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");
      const badRaw = rawFile(file.dataRoot);
      badRaw.repos.tasker.assistant.plan.effort = "xhigh";
      const message = new ConfigError(configIssuesOf(() => parseConfig(badRaw, {}, "/home/test"))).message;

      const result = await runModel(REPO, "--role", "plan", "--effort", "xhigh");

      expect(result).toEqual({ code: 1, out: "", err: `${message}\n` });
      expect(result.err).toContain("repos.tasker.assistant.plan.effort");
      expectNothingChanged(file, before);
    });

    it("names the efforts of an assistant role and the repo key in the help", async () => {
      const { code, help } = await runHelp(model, "model");

      expect(code).toBe(0);
      expect(optionHelp(help, "--effort <effort>")).toContain("An assistant role does not accept xhigh and max");
      expect(help).toContain("<repo>");
      expect(help).toContain("--model <model>");
      expect(help).not.toContain("[model]");
      expect(help).toContain("repos");
      expect(help).not.toContain("<issue>");
      expect(help).not.toContain("--repo");
      expect(help).not.toMatch(/\boperator\b/);
    });
  });
});
