import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { model } from "../../src/commands/model.js";
import { loadConfig } from "../../src/config/load.js";
import { ConfigError, parseConfig } from "../../src/config/schema.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import { issueKeyErrorMessage, threeRepoConfig, useConfigFile, validConfig } from "../helpers/config.js";
import { configIssuesOf } from "../helpers/errors.js";
import { printedJson } from "../helpers/command-output.js";
import { dayAt, seedTasks } from "../helpers/store.js";

const KEY = "codeguru42/tasker#5";

const PI_MODEL = "openrouter/deepseek/deepseek-v4.1-flash";

// The report lines of the session roles in a file with no entry for them.
const NONE_SESSIONS =
  "planner: none\norchestrator: none\nquestion: none\nspec-planner: none\n" +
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

describe("model", () => {
  describe("report", () => {
    it("prints the model and the effort of each role", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", KEY);

      expect(result).toEqual({
        code: 0,
        out: `plan: opus (effort high)\nexecute: sonnet (effort medium)\nreview: opus (effort high)\n${NONE_SESSIONS}`,
        err: "",
      });
      expectNothingChanged(file, before);
    });

    it("prints only the role that --role names", async () => {
      useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));

      const result = await runCommand(model, "model", KEY, "--role", "execute");

      expect(result).toEqual({ code: 0, out: "execute: sonnet (effort medium)\n", err: "" });
    });

    it("prints the entries of the session roles after the assistant roles", async () => {
      useConfigFile((dataRoot) => {
        const raw = rawWithProject(dataRoot);
        raw.repos.tasker.sessions = {
          models: {
            planner: { model: "opus", effort: "xhigh" },
            orchestrator: { model: "sonnet", effort: "max" },
            question: { model: "opus", effort: "max" },
            "spec-planner": { model: "sonnet", effort: "high" },
            write: { model: "opus", effort: "max" },
          },
        };
        return printedJson(raw);
      });

      const result = await runCommand(model, "model", KEY);

      expect(result).toEqual({
        code: 0,
        out:
          "plan: opus (effort high)\nexecute: sonnet (effort medium)\nreview: opus (effort high)\n" +
          "planner: opus (effort xhigh)\norchestrator: sonnet (effort max)\n" +
          "question: opus (effort max)\nspec-planner: sonnet (effort high)\n" +
          "issue-draft: none\nissue-review: none\nissue-post: none\nwrite: opus (effort max)\nopener: none\nreuse: none\ntask: none\n",
        err: "",
      });
      expect(result.out).not.toMatch(/^operator:/m);
    });

    it("rejects the role operator as not a choice", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", KEY, "--role", "operator");

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("argument 'operator' is invalid");
      expect(result.err).toContain(
        "Allowed choices are plan, execute, review, planner, orchestrator, question, spec-planner, issue-draft, issue-review, issue-post, write, opener, reuse, task.",
      );
      expectNothingChanged(file, before);
    });

    it("prints only the session role that --role names", async () => {
      useConfigFile((dataRoot) => {
        const raw = rawWithProject(dataRoot);
        raw.repos.tasker.sessions = { models: { orchestrator: { model: "opus", effort: "xhigh" } } };
        return printedJson(raw);
      });

      const none = await runCommand(model, "model", KEY, "--role", "planner");
      const entry = await runCommand(model, "model", KEY, "--role", "orchestrator");
      const question = await runCommand(model, "model", KEY, "--role", "question");
      const specPlanner = await runCommand(model, "model", KEY, "--role", "spec-planner");
      const subagent = await runCommand(model, "model", KEY, "--role", "issue-post");

      expect(none).toEqual({ code: 0, out: "planner: none\n", err: "" });
      expect(entry).toEqual({ code: 0, out: "orchestrator: opus (effort xhigh)\n", err: "" });
      expect(question).toEqual({ code: 0, out: "question: none\n", err: "" });
      expect(specPlanner).toEqual({ code: 0, out: "spec-planner: none\n", err: "" });
      expect(subagent).toEqual({ code: 0, out: "issue-post: none\n", err: "" });
    });

    it("fails for an issue key of an unknown project", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));
      const unknown = "codeguru42/unknown#5";

      const result = await runCommand(model, "model", unknown);

      expect(result).toEqual({
        code: 1,
        out: "",
        err: `${issueKeyErrorMessage(unknown, file.path)}\n`,
      });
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

      const result = await runCommand(model, "model", KEY);

      expect(result).toEqual({ code: 1, out: "", err: `${message}\n` });
      expect(result.err).toContain("  - bogus: unrecognized key");
      expectNothingChanged(file, before);
      expect(existsSync(file.dataRoot)).toBe(false);
    });

    it("fails for a role that does not exist", async () => {
      useConfigFile((dataRoot) => printedJson(rawWithProject(dataRoot)));

      const result = await runCommand(model, "model", KEY, "--role", "chef");

      expect(result.code).not.toBe(0);
      expect(result.out).toBe("");
    });
  });

  describe("repo pick", () => {
    const FORK_REPORT = `plan: haiku (effort low)\nexecute: sonnet (effort medium)\nreview: opus (effort high)\n${NONE_SESSIONS}`;
    const TASKER_REPORT = `plan: opus (effort high)\nexecute: sonnet (effort medium)\nreview: opus (effort high)\n${NONE_SESSIONS}`;

    // The config of two repos with the project of KEY: codeguru42/tasker and fork. Fork has another plan model.
    function useForkConfig(): { path: string; dataRoot: string } {
      return useConfigFile((dataRoot) => {
        const raw = threeRepoConfig();
        raw.repos.fork.assistant = {
          ...raw.repos.fork.assistant,
          models: { ...raw.repos.fork.assistant.models, plan: { model: "haiku", effort: "low" } },
        };
        return JSON.stringify({ ...raw, dataRoot });
      });
    }

    function seedForkTask(dataRoot: string): void {
      seedTasks(dataRoot, [{ issueKey: KEY, repoKey: "fork", state: "workspace_ready", at: dayAt(2) }]);
    }

    it("uses the repo of the active task when the key matches more than one repo", async () => {
      const { dataRoot } = useForkConfig();
      seedForkTask(dataRoot);

      const result = await runCommand(model, "model", KEY);

      expect(result).toEqual({ code: 0, out: FORK_REPORT, err: "" });
    });

    it("fails when the key matches more than one repo and no task is active", async () => {
      const { path } = useForkConfig();

      const result = await runCommand(model, "model", KEY);

      expect(result).toEqual({ code: 1, out: "", err: `${issueKeyErrorMessage(KEY, path)}\n` });
      expect(result.err).toContain("matches more than one repo");
    });

    it("uses the repo that --repo names, also when another repo has the active task", async () => {
      const { dataRoot } = useForkConfig();
      seedForkTask(dataRoot);

      const result = await runCommand(model, "model", KEY, "--repo", "codeguru42/tasker");

      expect(result).toEqual({ code: 0, out: TASKER_REPORT, err: "" });
    });
  });

  describe("set", () => {
    const NOTE =
      "note: the new model and effort apply only to new sessions. A continued session keeps the model and the effort that it started with. A continued pi session runs on the model that pi reported, if pi reported one.\n";

    it("sets the model and the effort of the role and prints the new line and the note", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.assistant.models.plan = { model: "claude-opus-5-5", effort: "low" };

      const result = await runCommand(model, "model", KEY, "--role", "plan", "claude-opus-5-5", "--effort", "low");

      expect(result).toEqual({ code: 0, out: "plan: claude-opus-5-5 (effort low)\n", err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });

    it("keeps the model when only the effort is given", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.assistant.models.review.effort = "low";

      const result = await runCommand(model, "model", KEY, "--role", "review", "--effort", "low");

      expect(result).toEqual({ code: 0, out: "review: opus (effort low)\n", err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });

    it("keeps a file without a final line end without one", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)).trimEnd());
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.assistant.models.execute.effort = "high";

      const result = await runCommand(model, "model", KEY, "--role", "execute", "--effort", "high");

      expect(result.code).toBe(0);
      expectNothingChanged(file, printedJson(expected).trimEnd());
    });

    it.each([
      "planner",
      "orchestrator",
      "question",
      "spec-planner",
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
      expected.repos.tasker.sessions = { models: { [role]: { model: "claude-opus-5-5", effort: "high" } } };

      const result = await runCommand(model, "model", KEY, "--role", role, "claude-opus-5-5", "--effort", "high");

      expect(result).toEqual({ code: 0, out: `${role}: claude-opus-5-5 (effort high)\n`, err: NOTE });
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
        models: { planner: { model: "claude-opus-5-5", effort: "xhigh" } },
      };

      const result = await runCommand(model, "model", KEY, "--role", "planner", "claude-opus-5-5", "--effort", "xhigh");

      expect(result).toEqual({ code: 0, out: "planner: claude-opus-5-5 (effort xhigh)\n", err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });

    it("sets a pi model of a session role under the kind pi", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { kind: "pi" };
        return printedJson(raw);
      });
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.sessions = { kind: "pi", models: { planner: { model: PI_MODEL, effort: "xhigh" } } };

      const result = await runCommand(model, "model", KEY, "--role", "planner", PI_MODEL, "--effort", "xhigh");

      expect(result).toEqual({ code: 0, out: `planner: ${PI_MODEL} (effort xhigh)\n`, err: NOTE });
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

      const result = await runCommand(model, "model", KEY, "--role", "reuse", "--effort", "max");

      expect(result).toEqual({ code: 0, out: "reuse: opus (effort max)\n", err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });

    it("keeps the model of a session role with an entry when only the effort is given", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { models: { orchestrator: { model: "opus", effort: "low" } } };
        return printedJson(raw);
      });
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.sessions = { models: { orchestrator: { model: "opus", effort: "max" } } };

      const result = await runCommand(model, "model", KEY, "--role", "orchestrator", "--effort", "max");

      expect(result).toEqual({ code: 0, out: "orchestrator: opus (effort max)\n", err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });

    it("sets a spec-planner model and effort and then reads the entry", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.sessions = {
        models: { "spec-planner": { model: "opus", effort: "high" } },
      };

      const write = await runCommand(model, "model", KEY, "--role", "spec-planner", "opus", "--effort", "high");
      expect(write).toEqual({ code: 0, out: "spec-planner: opus (effort high)\n", err: NOTE });
      expectNothingChanged(file, printedJson(expected));

      const read = await runCommand(model, "model", KEY, "--role", "spec-planner");
      expect(read).toEqual({ code: 0, out: "spec-planner: opus (effort high)\n", err: "" });
    });

    it("keeps the spec-planner model when only the effort is given", async () => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { models: { "spec-planner": { model: "opus", effort: "low" } } };
        return printedJson(raw);
      });
      const expected = rawFile(file.dataRoot);
      expected.repos.tasker.sessions = { models: { "spec-planner": { model: "opus", effort: "high" } } };

      const result = await runCommand(model, "model", KEY, "--role", "spec-planner", "--effort", "high");

      expect(result).toEqual({ code: 0, out: "spec-planner: opus (effort high)\n", err: NOTE });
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

      const result = await runCommand(model, "model", KEY, "--role", "issue-review", "sonnet");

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

      const result = await runCommand(model, "model", KEY, "--role", "orchestrator", "sonnet");

      expect(result).toEqual({ code: 0, out: "orchestrator: sonnet (effort xhigh)\n", err: NOTE });
      expectNothingChanged(file, printedJson(expected));
    });
  });

  describe("refusals", () => {
    it("fails before it reads the file or opens the store when a set names no role", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", KEY, "opus");

      expect(result).toEqual({ code: 1, out: "", err: "name the role with --role\n" });
      expectNothingChanged(file, before);
      expect(existsSync(file.dataRoot)).toBe(false);
    });

    it("prints the loader errors and changes nothing for a model that the provider refuses", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");
      const badRaw = rawFile(file.dataRoot);
      badRaw.repos.tasker.assistant.models.plan.model = "gpt-5";
      const message = new ConfigError(configIssuesOf(() => parseConfig(badRaw, {}, "/home/test"))).message;

      const result = await runCommand(model, "model", KEY, "--role", "plan", "gpt-5");

      expect(result).toEqual({ code: 1, out: "", err: `${message}\n` });
      expect(result.err).toContain("repos.tasker.assistant.models.plan.model: is not a claude-code model: gpt-5");
      expectNothingChanged(file, before);
    });

    it.each([
      ["opus", "is not a pi model in the form <provider>/<model-id>: opus"],
      ["openrouter/auto:max", "ends in the pi thinking level :max: openrouter/auto:max"],
    ])("prints the loader error and changes nothing for the pi model %s", async (badModel, error) => {
      const file = useConfigFile((dataRoot) => {
        const raw = rawFile(dataRoot);
        raw.repos.tasker.sessions = { kind: "pi", models: { planner: { model: PI_MODEL, effort: "high" } } };
        return printedJson(raw);
      });
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", KEY, "--role", "planner", badModel);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain(`repos.tasker.sessions.models.planner.model: ${error}`);
      expectNothingChanged(file, before);
    });

    it("fails for an effort that does not exist", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", KEY, "--role", "plan", "--effort", "extreme");

      expect(result.code).not.toBe(0);
      expect(result.out).toBe("");
      expectNothingChanged(file, before);
    });

    it.each([
      ["only the model is given", ["opus"]],
      ["only --effort is given", ["--effort", "high"]],
    ])("fails for a session role with no entry when %s", async (_name, args) => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", KEY, "--role", "planner", ...args);

      expect(result).toEqual({
        code: 1,
        out: "",
        err: "the role planner has no entry: give the model and --effort\n",
      });
      expectNothingChanged(file, before);
    });

    it("requires a question model entry when only the effort is given", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", KEY, "--role", "question", "--effort", "high");

      expect(result).toEqual({
        code: 1,
        out: "",
        err: "the role question has no entry: give the model and --effort\n",
      });
      expectNothingChanged(file, before);
    });

    it("requires a spec-planner entry when only the model is given", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", KEY, "--role", "spec-planner", "opus");

      expect(result).toEqual({
        code: 1,
        out: "",
        err: "the role spec-planner has no entry: give the model and --effort\n",
      });
      expectNothingChanged(file, before);
    });

    it.each(["task", "opener", "reuse"])("prints the none line for the role %s with no entry", async (role) => {
      useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));

      const result = await runCommand(model, "model", KEY, "--role", role);

      expect(result).toEqual({ code: 0, out: `${role}: none\n`, err: "" });
    });

    it.each(["task", "opener", "reuse"])(
      "requires an entry of the role %s when only the model is given",
      async (role) => {
        const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
        const before = readFileSync(file.path, "utf8");

        const result = await runCommand(model, "model", KEY, "--role", role, "sonnet");

        expect(result).toEqual({
          code: 1,
          out: "",
          err: `the role ${role} has no entry: give the model and --effort\n`,
        });
        expectNothingChanged(file, before);
      },
    );

    it("requires a write model entry when only the effort is given", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");

      const result = await runCommand(model, "model", KEY, "--role", "write", "--effort", "high");

      expect(result).toEqual({
        code: 1,
        out: "",
        err: "the role write has no entry: give the model and --effort\n",
      });
      expectNothingChanged(file, before);
    });

    it.each(["issue-review", "opener", "reuse"])(
      "prints the loader errors for a model of the role %s that the provider refuses",
      async (role) => {
        const file = useConfigFile((dataRoot) => {
          const raw = rawFile(dataRoot);
          raw.repos.tasker.sessions = { models: { [role]: { model: "opus", effort: "high" } } };
          return printedJson(raw);
        });
        const before = readFileSync(file.path, "utf8");

        const result = await runCommand(model, "model", KEY, "--role", role, "gpt-5");

        expect(result.code).toBe(1);
        expect(result.out).toBe("");
        expect(result.err).toContain(`repos.tasker.sessions.models.${role}.model: is not a claude-code model: gpt-5`);
        expectNothingChanged(file, before);
      },
    );

    it("prints the loader errors and changes nothing for xhigh on an assistant role", async () => {
      const file = useConfigFile((dataRoot) => printedJson(rawFile(dataRoot)));
      const before = readFileSync(file.path, "utf8");
      const badRaw = rawFile(file.dataRoot);
      badRaw.repos.tasker.assistant.models.plan.effort = "xhigh";
      const message = new ConfigError(configIssuesOf(() => parseConfig(badRaw, {}, "/home/test"))).message;

      const result = await runCommand(model, "model", KEY, "--role", "plan", "--effort", "xhigh");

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

      const result = await runCommand(model, "model", KEY, "--role", "question", "gpt-5");

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain("repos.tasker.sessions.models.question.model: is not a claude-code model: gpt-5");
      expectNothingChanged(file, before);
    });

    it("names the session roles and the subagent roles in the help", async () => {
      const { code, help } = await runHelp(model, "model");

      expect(code).toBe(0);
      expect(help).toContain(
        "The role to print or to set: an assistant role (plan, execute, review), a session role (planner, orchestrator, question, spec-planner) or a subagent role (issue-draft, issue-review, issue-post, write, opener, reuse, task)",
      );
      expect(help).toContain("xhigh and max are for a session role or a subagent role only");
      expect(help).toContain("each subagent role");
      expect(help).not.toMatch(/\boperator\b/);
    });
  });
});
