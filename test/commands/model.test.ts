import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { model } from "../../src/commands/model.js";
import { loadConfig } from "../../src/config/load.js";
import { ConfigError, parseConfig } from "../../src/config/schema.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import { mixedAssistant, threeRepoConfig, useConfigFile, validConfig } from "../helpers/config.js";
import { configIssuesOf } from "../helpers/errors.js";
import { printedJson } from "../helpers/command-output.js";

const REPO = "tasker";

const PI_MODEL = "openrouter/deepseek/deepseek-v4.1-flash";

const NOTE =
  "note: the new model and effort apply only to new sessions. A continued session keeps the model and the effort that it started with. A continued pi session runs on the model that pi reported, if pi reported one.\n";

// The report lines of the session roles in a file with no entry for them.
const NONE_SESSIONS =
  "ticket-planner: none\norchestrator: none\nquestion: none\nspec-planner: none\n" +
  "issue-planner: none\nticket-list: none\nticket-list-review: none\n" +
  "issue-draft: none\nissue-review: none\nissue-post: none\nwrite: none\nopener: none\nreuse: none\ntask: none\n";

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
  plan: { model: string; effort: string },
  dataRoot: string,
): ReturnType<typeof threeRepoConfig> {
  const raw = threeRepoConfig();
  const repo = raw.repos["codeguru42/tasker"];
  raw.repos["codeguru42/tasker"] = {
    ...repo,
    assistant: { ...repo.assistant, models: { ...repo.assistant.models, plan } },
  };
  return { ...raw, dataRoot };
}

describe("model", () => {
  describe("report", () => {
    it("prints the model and the effort of each role", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", REPO);

      expect(result).toEqual({
        code: 0,
        out: `plan: opus (effort high)\nexecute: sonnet (effort medium)\nreview: opus (effort high)\n${NONE_SESSIONS}`,
        err: "",
      });
      expectNothingChanged(file, before);
    });

    it("prints only the role that --role names", async () => {
      useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));

      const result = await runCommand(model, "model", REPO, "--role", "plan");

      expect(result).toEqual({ code: 0, out: "plan: opus (effort high)\n", err: "" });
    });

    it("prints the entries of the session roles after the assistant roles", async () => {
      useConfigFile((dataRoot) => {
        const raw = rawWithProject(dataRoot);
        raw.repos.tasker.sessions = {
          models: {
            "ticket-planner": { model: "opus", effort: "xhigh" },
            orchestrator: { model: "sonnet", effort: "max" },
            question: { model: "opus", effort: "max" },
            "spec-planner": { model: "sonnet", effort: "high" },
            write: { model: "opus", effort: "max" },
          },
        };
        return printedJson(raw);
      });

      const result = await runCommand(model, "model", REPO);

      expect(result).toEqual({
        code: 0,
        out:
          "plan: opus (effort high)\nexecute: sonnet (effort medium)\nreview: opus (effort high)\n" +
          "ticket-planner: opus (effort xhigh)\norchestrator: sonnet (effort max)\n" +
          "question: opus (effort max)\nspec-planner: sonnet (effort high)\n" +
          "issue-planner: none\nticket-list: none\nticket-list-review: none\n" +
          "issue-draft: none\nissue-review: none\nissue-post: none\nwrite: opus (effort max)\nopener: none\nreuse: none\ntask: none\n",
        err: "",
      });
      expect(result.out).not.toMatch(/^operator:/m);
    });

    it.each(["operator", "planner"])("rejects the role %s as not a choice", async (role) => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", REPO, "--role", role);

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

      const result = await runCommand(model, "model", REPO);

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

      const none = await runCommand(model, "model", REPO, "--role", "ticket-planner");
      const entry = await runCommand(model, "model", REPO, "--role", "orchestrator");
      const question = await runCommand(model, "model", REPO, "--role", "question");
      const specPlanner = await runCommand(model, "model", REPO, "--role", "spec-planner");
      const subagent = await runCommand(model, "model", REPO, "--role", "issue-post");

      expect(none).toEqual({ code: 0, out: "ticket-planner: none\n", err: "" });
      expect(entry).toEqual({ code: 0, out: "orchestrator: opus (effort xhigh)\n", err: "" });
      expect(question).toEqual({ code: 0, out: "question: none\n", err: "" });
      expect(specPlanner).toEqual({ code: 0, out: "spec-planner: opus (effort high)\n", err: "" });
      expect(subagent).toEqual({ code: 0, out: "issue-post: none\n", err: "" });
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

      const result = await runCommand(model, "model", REPO);

      expect(result).toEqual({ code: 1, out: "", err: `${message}\n` });
      expect(result.err).toContain("  - bogus: unrecognized key");
      expectNothingChanged(file, before);
      expect(existsSync(file.dataRoot)).toBe(false);
    });

    it("fails for a role that does not exist", async () => {
      useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));

      const result = await runCommand(model, "model", REPO, "--role", "chef");

      expect(result.code).not.toBe(0);
      expect(result.out).toBe("");
    });
  });

  describe("repo key", () => {
    const THREE_REPO_TASKER_REPORT = `plan: opus (effort high)\nexecute: sonnet (effort medium)\nreview: opus (effort high)\n${NONE_SESSIONS}`;

    it("prints the report of the repo whose key contains a slash", async () => {
      useConfigFile((dataRoot) => {
        const raw = threeRepoConfig();
        // The fork has another plan model, so a report of the fork differs from the report of codeguru42/tasker.
        raw.repos.fork.assistant = {
          ...raw.repos.fork.assistant,
          models: { ...raw.repos.fork.assistant.models, plan: { model: "haiku", effort: "low" } },
        };
        return printedJson({ ...raw, dataRoot });
      });

      const result = await runCommand(model, "model", "codeguru42/tasker");

      expect(result).toEqual({ code: 0, out: THREE_REPO_TASKER_REPORT, err: "" });
    });

    it("sets the model and the effort of a role of the repo that the key names", async () => {
      const file = useConfigFile((dataRoot) =>
        printedJson(threeRepoWithPlan({ model: "sonnet", effort: "low" }, dataRoot)),
      );
      const expected = threeRepoWithPlan({ model: "opus", effort: "high" }, file.dataRoot);

      const result = await runCommand(
        model,
        "model",
        "codeguru42/tasker",
        "opus",
        "--role",
        "plan",
        "--effort",
        "high",
      );

      expect(result).toEqual({ code: 0, out: "plan: opus (effort high)\n", err: NOTE });
      expect(readFileSync(file.path, "utf8")).toBe(printedJson(expected));
    });

    it("fails for a key that is not a repo key", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", "not-a-repo");

      expect(result).toEqual({ code: 1, out: "", err: "repo key not found: not-a-repo\n" });
      expectNothingChanged(file, before);
    });

    it.each(["codeguru42/tasker#5", "PROJ-5", "constructor", "__proto__"])(
      "fails for the key %s, which is not a repo key",
      async (key) => {
        const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
        const before = readFileSync(file.path, "utf8");

        const result = await runCommand(model, "model", key);

        expect(result).toEqual({ code: 1, out: "", err: `repo key not found: ${key}\n` });
        expectNothingChanged(file, before);
      },
    );

    it("matches the repo key in the case of the key", async () => {
      const file = useConfigFile((dataRoot) => printedJson({ ...threeRepoConfig(), dataRoot }));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", "CodeGuru42/Tasker");

      expect(result).toEqual({ code: 1, out: "", err: "repo key not found: CodeGuru42/Tasker\n" });
      expectNothingChanged(file, before);
    });

    it("rejects the option --repo", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", REPO, "--repo", REPO);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("error: unknown option '--repo'");
      expectNothingChanged(file, before);
    });

    it("runs a print and a set without a store folder", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));

      const printed = await runCommand(model, "model", REPO);
      const set = await runCommand(model, "model", REPO, "sonnet", "--role", "plan", "--effort", "low");

      expect(printed.code).toBe(0);
      expect(set).toEqual({ code: 0, out: "plan: sonnet (effort low)\n", err: NOTE });
      expect(existsSync(file.dataRoot)).toBe(false);
    });
  });

  describe("set", () => {
    it("sets the model and the effort of the role and prints the new line and the note", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.assistant.models.plan = { model: "claude-opus-5-5", effort: "low" };

      const result = await runCommand(model, "model", REPO, "--role", "plan", "claude-opus-5-5", "--effort", "low");

      expect(result).toEqual({ code: 0, out: "plan: claude-opus-5-5 (effort low)\n", err: NOTE });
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

      const result = await runCommand(model, "model", REPO, "--role", "execute", PI_MODEL);

      expect(result).toEqual({ code: 0, out: `execute: ${PI_MODEL} (effort medium)\n`, err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });

    it("refuses a model that the provider of the role refuses and changes nothing", async () => {
      const file = useConfigFile((dataRoot) => printedJson(mixedRawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", REPO, "--role", "plan", "gpt-5");

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("repos.tasker.assistant.plan.model: is not a claude model: gpt-5");
      expectNothingChanged(file, before);
    });

    it("keeps the model when only the effort is given", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.assistant.models.review.effort = "low";

      const result = await runCommand(model, "model", REPO, "--role", "review", "--effort", "low");

      expect(result).toEqual({ code: 0, out: "review: opus (effort low)\n", err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });

    it("keeps a file without a final line end without one", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)).trimEnd());
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.assistant.models.execute.effort = "high";

      const result = await runCommand(model, "model", REPO, "--role", "execute", "--effort", "high");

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

      const result = await runCommand(model, "model", REPO, "--role", role, "opus", "--effort", "high");

      expect(result).toEqual({ code: 0, out: `${role}: opus (effort high)\n`, err: NOTE });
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

      const result = await runCommand(
        model,
        "model",
        REPO,
        "--role",
        "ticket-planner",
        "claude-opus-5-5",
        "--effort",
        "xhigh",
      );

      expect(result).toEqual({ code: 0, out: "ticket-planner: claude-opus-5-5 (effort xhigh)\n", err: NOTE });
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

      const result = await runCommand(model, "model", REPO, "--role", "ticket-planner", PI_MODEL, "--effort", "xhigh");

      expect(result).toEqual({ code: 0, out: `ticket-planner: ${PI_MODEL} (effort xhigh)\n`, err: NOTE });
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

      const result = await runCommand(model, "model", REPO, "--role", "reuse", "--effort", "max");

      expect(result).toEqual({ code: 0, out: "reuse: opus (effort max)\n", err: NOTE });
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

      const result = await runCommand(model, "model", REPO, "--role", role, "--effort", effort);

      expect(result).toEqual({ code: 0, out: `${role}: opus (effort ${effort})\n`, err: NOTE });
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

      const result = await runCommand(model, "model", REPO, "--role", "issue-review", "sonnet");

      expect(result).toEqual({ code: 0, out: "issue-review: sonnet (effort high)\n", err: NOTE });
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

      const result = await runCommand(model, "model", REPO, "--role", "orchestrator", "sonnet");

      expect(result).toEqual({ code: 0, out: "orchestrator: sonnet (effort xhigh)\n", err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });
  });

  describe("refusals", () => {
    it("fails before it reads the file or opens the store when a set names no role", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", REPO, "opus");

      expect(result).toEqual({ code: 1, out: "", err: "name the role with --role\n" });
      expectNothingChanged(file, before);
      expect(existsSync(file.dataRoot)).toBe(false);
    });

    it("names the role before it checks the repo key", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", "not-a-repo", "opus");

      expect(result).toEqual({ code: 1, out: "", err: "name the role with --role\n" });
      expectNothingChanged(file, before);
      expect(existsSync(file.dataRoot)).toBe(false);
    });

    it("prints the loader errors, not the repo key error, for an invalid configuration", async () => {
      const file = useConfigFile((dataRoot) => printedJson({ ...rawWithProject(dataRoot), bogus: 1 }));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", "not-a-repo");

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
      badRaw.repos.tasker.assistant.models.plan.model = "gpt-5";
      const message = new ConfigError(configIssuesOf(() => parseConfig(badRaw, {}, "/home/test"))).message;

      const result = await runCommand(model, "model", REPO, "--role", "plan", "gpt-5");

      expect(result).toEqual({ code: 1, out: "", err: `${message}\n` });
      expect(result.err).toContain("repos.tasker.assistant.models.plan.model: is not a claude model: gpt-5");
      expectNothingChanged(file, before);
    });

    it.each(["claude-code", "copilot"])(
      "prints the loader error and changes nothing for the provider %s",
      async (id) => {
        const file = useConfigFile((dataRoot) => {
          const raw = rawFile(dataRoot);
          raw.repos.tasker.assistant.provider = id;
          return printedJson(raw);
        });
        const before = readFileSync(file.path, "utf8");

        const result = await runCommand(model, "model", REPO, "--role", "plan", "opus");

        expect(result.code).toBe(1);
        expect(result.out).toBe("");
        expect(result.err).toContain(
          'repos.tasker.assistant.provider: Invalid option: expected one of "claude"|"pi"|"codex"',
        );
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

      const result = await runCommand(model, "model", REPO, "--role", "ticket-planner", badModel);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain(`repos.tasker.sessions.models.ticket-planner.model: ${error}`);
      expectNothingChanged(file, before);
    });

    it("fails for an effort that does not exist", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", REPO, "--role", "plan", "--effort", "extreme");

      expect(result.code).not.toBe(0);
      expect(result.out).toBe("");
      expectNothingChanged(file, before);
    });

    it.each([
      ["ticket-planner", "only the model is given", ["opus"]],
      ["ticket-planner", "only --effort is given", ["--effort", "high"]],
      ["question", "only --effort is given", ["--effort", "high"]],
      ["spec-planner", "only the model is given", ["opus"]],
    ] as const)("fails for session role %s with no entry when %s", async (role, _name, args) => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", REPO, "--role", role, ...args);

      expect(result).toEqual({
        code: 1,
        out: "",
        err: `the role ${role} has no entry: give the model and --effort\n`,
      });
      expectNothingChanged(file, before);
    });

    it.each(["issue-planner", "ticket-list", "ticket-list-review", "task", "opener", "reuse", "spec-planner"])(
      "prints the none line for the role %s with no entry",
      async (role) => {
        useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));

        const result = await runCommand(model, "model", REPO, "--role", role);

        expect(result).toEqual({ code: 0, out: `${role}: none\n`, err: "" });
      },
    );

    describe.each([
      ["only the model is given", ["sonnet"]],
      ["only --effort is given", ["--effort", "high"]],
    ])("when %s", (_name, args) => {
      it.each(["issue-planner", "ticket-list", "ticket-list-review", "task", "opener", "reuse"])(
        "requires an entry of the role %s",
        async (role) => {
          const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
          const before = readFileSync(file.path, "utf8");

          const result = await runCommand(model, "model", REPO, "--role", role, ...args);

          expect(result).toEqual({
            code: 1,
            out: "",
            err: `the role ${role} has no entry: give the model and --effort\n`,
          });
          expectNothingChanged(file, before);
        },
      );
    });

    it("requires a write model entry when only the effort is given", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", REPO, "--role", "write", "--effort", "high");

      expect(result).toEqual({
        code: 1,
        out: "",
        err: "the role write has no entry: give the model and --effort\n",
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

        const result = await runCommand(model, "model", REPO, "--role", role, "gpt-5");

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
      badRaw.repos.tasker.assistant.models.plan.effort = "xhigh";
      const message = new ConfigError(configIssuesOf(() => parseConfig(badRaw, {}, "/home/test"))).message;

      const result = await runCommand(model, "model", REPO, "--role", "plan", "--effort", "xhigh");

      expect(result).toEqual({ code: 1, out: "", err: `${message}\n` });
      expect(result.err).toContain("repos.tasker.assistant.models.plan.effort");
      expectNothingChanged(file, before);
    });

    it("prints the loader errors for a question model that the provider refuses", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { models: { question: { model: "opus", effort: "high" } } };
        return printedJson(raw);
      });
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", REPO, "--role", "question", "gpt-5");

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
      expect(help).toContain("repos");
      expect(help).not.toContain("<issue>");
      expect(help).not.toContain("--repo");
      expect(help).not.toMatch(/\boperator\b/);
    });
  });
});
