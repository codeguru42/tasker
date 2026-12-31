import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { model } from "../../src/commands/model.js";
import { showConfig } from "../../src/commands/show-config.js";
import { loadConfig } from "../../src/config/load.js";
import { ConfigError, parseConfig, SESSION_ROLES } from "../../src/config/schema.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import {
  mixedAssistant,
  mixedAssistantWithDefaults,
  providerIssue,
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

// The printed sessions.models: null for each role, with the given entries on top.
function sessionModels(entries: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...Object.fromEntries(SESSION_ROLES.map((role) => [role, null])), ...entries };
}

// The output for one assistant role.
function assistantOutput(role: string, entry: unknown): string {
  return printedJson({ assistant: { [role]: entry } });
}

// The output for one session role or subagent role.
function sessionOutput(role: string, entry: unknown): string {
  return printedJson({ sessions: { models: { [role]: entry } } });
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
  describe("report", () => {
    it("prints each assistant role, and null for each session role with no entry", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO);

      expect(result).toEqual({
        code: 0,
        out: printedJson({ assistant: ASSISTANT, sessions: { models: sessionModels() } }),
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

    it.each([
      ["one session role", { orchestrator: { model: "opus", effort: "xhigh" } }],
      [
        "some session roles and a subagent role",
        {
          "ticket-planner": { model: "opus", effort: "xhigh" },
          orchestrator: { model: "sonnet", effort: "max" },
          question: { model: "opus", effort: "max" },
          "spec-planner": { model: "sonnet", effort: "high" },
          write: { model: "opus", effort: "max" },
        },
      ],
    ])("prints the entries of %s after the assistant roles", async (_name, models) => {
      useConfigFile((dataRoot) => {
        const raw = rawWithProject(dataRoot);
        raw.repos.tasker.sessions = { models };
        return printedJson(raw);
      });

      const result = await runModel(REPO);

      expect(result).toEqual({
        code: 0,
        out: printedJson({ assistant: ASSISTANT, sessions: { models: sessionModels(models) } }),
        err: "",
      });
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
        out: printedJson({ assistant: mixedAssistantWithDefaults(), sessions: { models: sessionModels() } }),
        err: "",
      });
    });

    it("prints the same values as show-config --all", async () => {
      useConfigFile((dataRoot) => {
        const raw = rawWithProject(dataRoot);
        raw.repos.tasker.assistant = mixedAssistant();
        raw.repos.tasker.sessions = { models: { orchestrator: { model: "opus", effort: "xhigh" } } };
        return printedJson(raw);
      });

      const shown = await runCommand(showConfig, "show-config", "--repo", REPO, "--all");
      const result = await runModel(REPO);

      const { assistant, sessions } = JSON.parse(shown.out);
      // show-config prints the keys of the file first, so the two outputs can differ in the key order.
      expect(JSON.parse(result.out)).toEqual({ assistant, sessions: { models: sessions.models } });
    });

    it.each(["operator", "planner"])("rejects the role %s as not a choice", async (role) => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", role);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain(`argument '${role}' is invalid`);
      expect(result.err).toContain(
        "Allowed choices are plan, execute, review, ticket-planner, orchestrator, question, spec-planner, issue-planner, ticket-list, ticket-list-review, issue-draft, issue-review, issue-post, write, opener, reuse, task.",
      );
      expectNothingChanged(file, before);
    });

    it("leaves a file with the key planner unchanged", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawWithProject(dataRoot);
        raw.repos.tasker.sessions = { models: { planner: { model: "opus", effort: "high" } } };
        return printedJson(raw);
      });
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("repos.tasker.sessions.models.planner: unrecognized key");
      expectNothingChanged(file, before);
    });

    it("prints only the session role that --role names", async () => {
      useConfigFile((dataRoot) => {
        const raw = rawWithProject(dataRoot);
        raw.repos.tasker.sessions = {
          models: {
            orchestrator: { model: "opus", effort: "xhigh" },
            "spec-planner": { model: "opus", effort: "high" },
          },
        };
        return printedJson(raw);
      });

      const none = await runModel(REPO, "--role", "ticket-planner");
      const entry = await runModel(REPO, "--role", "orchestrator");
      const question = await runModel(REPO, "--role", "question");
      const specPlanner = await runModel(REPO, "--role", "spec-planner");
      const subagent = await runModel(REPO, "--role", "issue-post");

      expect(none).toEqual({ code: 0, out: sessionOutput("ticket-planner", null), err: "" });
      expect(entry).toEqual({
        code: 0,
        out: sessionOutput("orchestrator", { model: "opus", effort: "xhigh" }),
        err: "",
      });
      expect(question).toEqual({ code: 0, out: sessionOutput("question", null), err: "" });
      expect(specPlanner).toEqual({
        code: 0,
        out: sessionOutput("spec-planner", { model: "opus", effort: "high" }),
        err: "",
      });
      expect(subagent).toEqual({ code: 0, out: sessionOutput("issue-post", null), err: "" });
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
        out: printedJson({ assistant: ASSISTANT, sessions: { models: sessionModels() } }),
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

    it.each([
      "ticket-planner",
      "orchestrator",
      "question",
      "spec-planner",
      "issue-planner",
      "ticket-list",
      "ticket-list-review",
      "issue-draft",
      "issue-review",
      "issue-post",
      "write",
      "opener",
      "reuse",
      "task",
    ] as const)("sets a new entry of the role %s in a file with no sessions key", async (role) => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.sessions = { models: { [role]: { model: "opus", effort: "high" } } };

      const result = await runModel(REPO, "--role", role, "--model", "opus", "--effort", "high");

      expect(result).toEqual({ code: 0, out: sessionOutput(role, { model: "opus", effort: "high" }), err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });

    it("adds the key models when sessions has no models key", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { kind: "claude" };
        return printedJson(raw);
      });
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.sessions = {
        kind: "claude",
        models: { "ticket-planner": { model: "claude-opus-5-5", effort: "xhigh" } },
      };

      const result = await runModel(
        REPO,
        "--role",
        "ticket-planner",
        "--model",
        "claude-opus-5-5",
        "--effort",
        "xhigh",
      );

      expect(result).toEqual({
        code: 0,
        out: sessionOutput("ticket-planner", { model: "claude-opus-5-5", effort: "xhigh" }),
        err: NOTE,
      });
      expectNothingChanged(file, printedJson(expected));
    });

    it("sets a pi model of a session role under the kind pi", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { kind: "pi" };
        return printedJson(raw);
      });
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.sessions = {
        kind: "pi",
        models: { "ticket-planner": { model: PI_MODEL, effort: "xhigh" } },
      };

      const result = await runModel(REPO, "--role", "ticket-planner", "--model", PI_MODEL, "--effort", "xhigh");

      expect(result).toEqual({
        code: 0,
        out: sessionOutput("ticket-planner", { model: PI_MODEL, effort: "xhigh" }),
        err: NOTE,
      });
      expectNothingChanged(file, printedJson(expected));
    });

    it("sets the effort max of the subagent role reuse with an entry", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { models: { reuse: { model: "opus", effort: "low" } } };
        return printedJson(raw);
      });
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.sessions = { models: { reuse: { model: "opus", effort: "max" } } };

      const result = await runModel(REPO, "--role", "reuse", "--effort", "max");

      expect(result).toEqual({ code: 0, out: sessionOutput("reuse", { model: "opus", effort: "max" }), err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });

    it.each([
      ["orchestrator", "max"],
      ["spec-planner", "high"],
    ] as const)("keeps the model of the session role %s when only the effort is given", async (role, effort) => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { models: { [role]: { model: "opus", effort: "low" } } };
        return printedJson(raw);
      });
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.sessions = { models: { [role]: { model: "opus", effort } } };

      const result = await runModel(REPO, "--role", role, "--effort", effort);

      expect(result).toEqual({ code: 0, out: sessionOutput(role, { model: "opus", effort }), err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });

    it("keeps the effort of a subagent role with an entry when only the model is given", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { models: { "issue-review": { model: "opus", effort: "high" } } };
        return printedJson(raw);
      });
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.sessions = { models: { "issue-review": { model: "sonnet", effort: "high" } } };

      const result = await runModel(REPO, "--role", "issue-review", "--model", "sonnet");

      expect(result).toEqual({
        code: 0,
        out: sessionOutput("issue-review", { model: "sonnet", effort: "high" }),
        err: NOTE,
      });
      expectNothingChanged(file, printedJson(expected));
    });

    it("keeps the effort of a session role with an entry when only the model is given", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { models: { orchestrator: { model: "opus", effort: "xhigh" } } };
        return printedJson(raw);
      });
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.sessions = { models: { orchestrator: { model: "sonnet", effort: "xhigh" } } };

      const result = await runModel(REPO, "--role", "orchestrator", "--model", "sonnet");

      expect(result).toEqual({
        code: 0,
        out: sessionOutput("orchestrator", { model: "sonnet", effort: "xhigh" }),
        err: NOTE,
      });
      expectNothingChanged(file, printedJson(expected));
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
      ...["orchestrator", "task"].flatMap((role): [string[], string][] => [
        [["--role", role, "--provider", "pi"], `--provider is only for an assistant role, not for the role ${role}\n`],
        [["--role", role, "--config", "{}"], `--config is only for an assistant role, not for the role ${role}\n`],
      ]),
      [
        ["--role", "orchestrator", "--provider", "pi", "--config", "[]"],
        "--provider is only for an assistant role, not for the role orchestrator\n" +
          "--config is only for an assistant role, not for the role orchestrator\n",
      ],
    ] as [string[], string][])("refuses the options %j", async (args, err) => {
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

    it("names the assistant roles in the help of --provider and --config", async () => {
      const { code, help } = await runHelp(model, "model");

      expect(code).toBe(0);
      for (const option of ["--provider <provider>", "--config <json>"]) {
        const start = help.indexOf(option);
        expect(start).toBeGreaterThan(-1);
        // The help text of the option ends at the next option.
        const [text] = help.slice(start + option.length).split(/ --?[a-z]+[ ,]/);
        expect(text).toContain("Only for an assistant role (plan, execute, review)");
      }
      expect(help).toContain("null as the value of a key removes the key");
    });
  });

  describe("a set of a session role", () => {
    const ROLES_OF_SESSIONS = ["orchestrator", "ticket-planner", "spec-planner", "question"];

    // rawFile() with an entry of each session role, so that a missing entry is not the reason of a refusal.
    function rawWithSessionRoles(dataRoot: string): ReturnType<typeof rawFile> {
      const raw = rawFile(dataRoot);
      const entry = { model: "sonnet", effort: "low" };
      raw.repos.tasker.sessions = { models: Object.fromEntries(ROLES_OF_SESSIONS.map((role) => [role, entry])) };
      return raw;
    }

    const refusal = (role: string) =>
      `the role ${role} is a session role, and tasker model does not change it: edit the configuration file by hand\n`;

    describe.each(ROLES_OF_SESSIONS)("%s", (role) => {
      it.each([
        [["--provider", "pi"]],
        [["--model", "opus"]],
        [["--effort", "high"]],
        [["--effort", "max"]],
        [["--config", "{}"]],
        [["--config", "x"]],
        [["--provider", "pi", "--model", "opus", "--effort", "high", "--config", "[]"]],
      ])("refuses the options %j with one line and changes nothing", async (args) => {
        const file = useConfigFile((dataRoot) => printedJson(rawWithSessionRoles(dataRoot)));
        const before = readFileSync(file.path, "utf8");

        const result = await runModel(REPO, "--role", role, ...args);

        expect(result).toEqual({ code: 1, out: "", err: refusal(role) });
        expectNothingChanged(file, before);
      });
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

    it("names the roles that the command prints and the roles that it sets in the help", async () => {
      const { code, help } = await runHelp(model, "model");

      expect(code).toBe(0);
      const [, printed, set] =
        /The role to print: an assistant role \(plan, execute, review\) or a session role \(([^)]+)\)\. A set accepts only an assistant role \(([^)]+)\)/.exec(
          help,
        ) ?? [];
      expect(sortedNames(printed)).toEqual([...ROLES_OF_SESSIONS].sort());
      expect(set).toBe("plan, execute, review");
      expect(help).not.toContain("subagent role");
      expect(help).not.toContain("are for a session role");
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
        raw.repos.tasker.sessions = { kind: "pi", models: { "ticket-planner": { model: PI_MODEL, effort: "high" } } };
        return printedJson(raw);
      });
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "ticket-planner", "--model", badModel);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain(`repos.tasker.sessions.models.ticket-planner.model: ${error}`);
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

    it.each([
      ["ticket-planner", "only the model is given", ["--model", "opus"]],
      ["ticket-planner", "only --effort is given", ["--effort", "high"]],
      ["question", "only --effort is given", ["--effort", "high"]],
      ["spec-planner", "only the model is given", ["--model", "opus"]],
    ] as const)("fails for session role %s with no entry when %s", async (role, _name, args) => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", role, ...args);

      expect(result).toEqual({
        code: 1,
        out: "",
        err: `the role ${role} has no entry: give --model and --effort\n`,
      });
      expectNothingChanged(file, before);
    });

    it.each(["issue-planner", "ticket-list", "ticket-list-review", "task", "opener", "reuse", "spec-planner"])(
      "prints null for the role %s with no entry",
      async (role) => {
        useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));

        const result = await runModel(REPO, "--role", role);

        expect(result).toEqual({ code: 0, out: sessionOutput(role, null), err: "" });
      },
    );

    describe.each([
      ["only the model is given", ["--model", "sonnet"]],
      ["only --effort is given", ["--effort", "high"]],
    ])("when %s", (_name, args) => {
      it.each(["issue-planner", "ticket-list", "ticket-list-review", "task", "opener", "reuse"])(
        "requires an entry of the role %s",
        async (role) => {
          const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
          const before = readFileSync(file.path, "utf8");

          const result = await runModel(REPO, "--role", role, ...args);

          expect(result).toEqual({
            code: 1,
            out: "",
            err: `the role ${role} has no entry: give --model and --effort\n`,
          });
          expectNothingChanged(file, before);
        },
      );
    });

    it("requires a write model entry when only the effort is given", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "write", "--effort", "high");

      expect(result).toEqual({
        code: 1,
        out: "",
        err: "the role write has no entry: give --model and --effort\n",
      });
      expectNothingChanged(file, before);
    });

    it.each(["issue-planner", "ticket-list", "ticket-list-review", "issue-review", "opener", "reuse"])(
      "prints the loader errors for a model of the role %s that the provider refuses",
      async (role) => {
        const file = useConfigFile((dataRoot) => {
          const raw = rawFile(dataRoot);
          raw.repos.tasker.sessions = { models: { [role]: { model: "opus", effort: "high" } } };
          return printedJson(raw);
        });
        const before = readFileSync(file.path, "utf8");

        const result = await runModel(REPO, "--role", role, "--model", "gpt-5");

        expect(result.code).toBe(1);
        expect(result.out).toBe("");
        expect(result.err).toContain(`repos.tasker.sessions.models.${role}.model: is not a claude model: gpt-5`);
        expectNothingChanged(file, before);
      },
    );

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

    it("prints the loader errors for a question model that the provider refuses", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { models: { question: { model: "opus", effort: "high" } } };
        return printedJson(raw);
      });
      const before = readFileSync(file.path, "utf8");

      const result = await runModel(REPO, "--role", "question", "--model", "gpt-5");

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("repos.tasker.sessions.models.question.model: is not a claude model: gpt-5");
      expectNothingChanged(file, before);
    });

    it("names the session roles, the subagent roles and the repo key in the help", async () => {
      const { code, help } = await runHelp(model, "model");

      expect(code).toBe(0);
      expect(help).toContain(
        "The role to print or to set: an assistant role (plan, execute, review), a session role (ticket-planner, orchestrator, question, spec-planner) or a subagent role (issue-planner, ticket-list, ticket-list-review, issue-draft, issue-review, issue-post, write, opener, reuse, task)",
      );
      expect(help).toContain("xhigh and max are for a session role or a subagent role only");
      expect(help).toContain("each subagent role");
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
