import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { CommanderError } from "commander";
import { describe, expect, it, onTestFinished } from "vitest";
import { checkPlanAnswer } from "../../src/plan/answer.js";
import { plan, planIssue } from "../../src/commands/plan.js";
import { archivePrompt } from "../../src/prompts/archive.js";
import { PLAN_PROMPT_NAME } from "../../src/prompts/plan.js";
import { taskerPrompt } from "../../src/prompts/tasker-template.js";
import { transitionTask } from "../../src/state/machine.js";
import { planRevisionPath, planTranscriptPath, taskPlansDir } from "../../src/store/layout.js";
import { taskLockName } from "../../src/store/locks.js";
import { captureIo, runCommand } from "../helpers/cli.js";
import { captureAssistantStartInputs, stubAssistantRuns } from "../helpers/assistant-run.js";
import { expectSameConfigFile, mixedAssistant, withAssistant, withPiRole } from "../helpers/config.js";
import { failureOf } from "../helpers/errors.js";
import {
  TEST_SESSION_ID,
  useFakeClaudeOnPath,
  claudeApprovalWarningEvent,
  noResetsAt,
  claudeOverageEvent,
  claudeRateLimitEvent,
  claudeSample,
  withEventBeforeResult,
  withEventFirst,
} from "../helpers/fake-claude.js";
import { fakeGh, ghTokenAnswer } from "../helpers/fake-gh.js";
import {
  answerStream,
  planRevisionOf,
  seedPlanRevision,
  seedPlanSession,
  seedTaskWithPlanFiles,
  transcriptLines,
  validPlanAnswer,
} from "../helpers/plan.js";
import { overlapWarningText } from "../helpers/overlap.js";
import { quotaPauseLineExpected } from "../helpers/quota.js";
import { startLockHolder } from "../helpers/processes.js";
import {
  databasePathOf,
  dayAt,
  eventDataOf,
  eventsOf,
  latestTaskOf,
  lockNames,
  readRunMarker,
  seedCreditsApprovalIn,
  withDataRootStore,
  withRawDatabase,
} from "../helpers/store.js";
import {
  expectCommandRefused,
  expectNoAssistantRun,
  landAndDropParent,
  startTaskWithCommits,
  useChainedTasks,
  useLocalBase,
  usePlanFixture,
  useStackedTasks,
  type StartFixture,
} from "../helpers/task-fixtures.js";
import { wrongStateError } from "../helpers/state-commands.js";
import { useProcessEnv, writeFileWithParents } from "../helpers/temp.js";
import { plannedLine } from "../helpers/command-output.js";
import {
  moveBranch,
  moveOrigin,
  pushBranch,
  pushMessageExpected,
  pushScript,
  shell,
  signalTasker,
} from "../helpers/remote-push.js";

const KEY = "codeguru42/tasker#5";
const REPO = "codeguru42/tasker";

const runPlan = (key = KEY, ...extra: string[]) => runCommand(plan, "plan", key, ...extra);

type Fixture = Awaited<ReturnType<typeof usePlanFixture>>;

// The events after the events of the start, as { type, data }.
const eventsAfterStart = (fixture: Fixture) => {
  const events = eventsOf(fixture.started.dataRoot, KEY);
  const first = events.findIndex(
    (event) => event.type === "transition" && (event.data as { to?: string }).to === "planning",
  );
  return first === -1 ? [] : events.slice(first);
};

// What a failure before the run must leave: no plan session, no claude call and no lock.
const expectNoRun = (fixture: Fixture) => {
  const task = latestTaskOf(fixture.started.dataRoot, KEY);
  withDataRootStore(fixture.started.dataRoot, (store) => expect(store.planSession(task.id)).toBeUndefined());
  expectNoAssistantRun(fixture);
};

describe("plan", () => {
  it("passes the plan answer check to the provider", async () => {
    const inputs = captureAssistantStartInputs("prepareTaskPlanModeRun");
    await usePlanFixture({ stream: answerStream(validPlanAnswer()) });

    await runPlan();

    expect(inputs).toHaveLength(1);
    expect(inputs[0].checkAnswer).toBe(checkPlanAnswer);
  });

  it("records revision v1 and moves the task to awaiting_plan_review", async () => {
    const answer = validPlanAnswer();
    const fixture = await usePlanFixture({ stream: answerStream(answer) });

    const result = await runPlan();

    const task = latestTaskOf(fixture.started.dataRoot, KEY);
    const revision = planRevisionOf(fixture.started.dataRoot, task.id, 1);
    const promptPath = archivePrompt(fixture.started.dataRoot, PLAN_PROMPT_NAME, taskerPrompt(PLAN_PROMPT_NAME)).path;
    const archived = readFileSync(promptPath, "utf8");
    expect(archived).toContain("<issue-text>{{ISSUE_TEXT}}</issue-text>");
    expect(archived).not.toContain("{{RULE_");
    const planPath = planRevisionPath(fixture.started.dataRoot, task, 1);
    expect(result).toEqual({
      code: 0,
      out: [
        plannedLine(KEY, 1),
        `plan: ${planPath}`,
        `prompt: ${promptPath}`,
        "todos:",
        "- write-test: Add the a module",
        "- make-it-pass: Add the a module",
        "questions: 1",
        "",
      ].join("\n"),
      err: "",
    });
    expect(task.state).toBe("awaiting_plan_review");
    expect(readRunMarker(databasePathOf(fixture.started.dataRoot), task.id)).toBeUndefined();
    expect(revision).toMatchObject({ version: 1, source: "plan", feedback: null, answer });
    expect(revision?.prompt).toMatch(/^plan@[0-9a-f]{12}$/);
    expect(promptPath).toContain(revision!.prompt);
    expect(existsSync(promptPath)).toBe(true);
    expect(readFileSync(planPath, "utf8")).toBe(answer.plan_markdown);
    expect(eventsAfterStart(fixture)).toEqual([
      { type: "transition", data: { from: "workspace_ready", to: "planning" } },
      { type: "sandbox_cleanup", data: { removed: [] } },
      { type: "usage", data: expect.anything() },
      { type: "plan_revision", data: { version: 1, prompt: revision!.prompt } },
      { type: "transition", data: { from: "planning", to: "awaiting_plan_review" } },
    ]);
  });

  it("writes a sandbox_cleanup event with the sandboxCleanup of the outcome", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()), placeholders: [".bashrc"] });

    await runPlan();

    expect(eventDataOf(fixture.started.dataRoot, KEY, "sandbox_cleanup")).toEqual([{ removed: [".bashrc"] }]);
  });

  it("gives the issue text on the stdin of the assistant", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });

    await runPlan();

    const calls = fixture.claude.calls();
    expect(calls).toHaveLength(1);
    expect(calls[0].stdin).toContain(`Key: ${KEY}\nTitle: Issue 5`);
  });

  it("records the session before the spawn, with the provider, model and effort of the plan role", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });

    await runPlan();

    const task = latestTaskOf(fixture.started.dataRoot, KEY);
    const session = withDataRootStore(fixture.started.dataRoot, (store) => store.planSession(task.id));
    const argv = fixture.claude.calls()[0].argv;
    expect(argv[argv.indexOf("--session-id") + 1]).toBe(session?.sessionId);
    expect(session).toMatchObject({ provider: "claude", model: "opus", effort: "high" });
  });

  it("records the provider of the plan role when each role has its own provider", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    const { config, dataRoot, repoKey } = fixture.started;

    await planIssue(captureIo(), withAssistant(config, repoKey, mixedAssistant()), KEY, {});

    const task = latestTaskOf(dataRoot, KEY);
    expect(withDataRootStore(dataRoot, (store) => store.planSession(task.id))).toMatchObject({ provider: "claude" });
  });

  it("records the trusted extension list for a new plan session", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    const repoKey = fixture.started.repoKey;
    const baseConfig = fixture.started.config;
    const trustedExtensions = ["configured-plan-key"];
    const config = withPiRole(baseConfig, repoKey, "plan", { trustedExtensions });
    // The missing program makes sure that the test starts no real pi. tasker records the session before the start.
    useProcessEnv({ TASKER_PI_BIN: "/missing/pi" });
    await failureOf(planIssue(captureIo(), config, KEY, {}), CommanderError);
    const task = latestTaskOf(fixture.started.dataRoot, KEY);
    const session = withDataRootStore(fixture.started.dataRoot, (store) => store.planSession(task.id));
    expect(session).toMatchObject({ trustedExtensions });
  });

  it("continues a recorded plan session and records no second one", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    withDataRootStore(fixture.started.dataRoot, (store) =>
      seedPlanSession(store, latestTaskOf(fixture.started.dataRoot, KEY).id),
    );

    const result = await runPlan();

    expect(result.code).toBe(0);
    const argv = fixture.claude.calls()[0].argv;
    expect(argv[argv.indexOf("--resume") + 1]).toBe(TEST_SESSION_ID);
    expect(argv).not.toContain("--session-id");
    const rows = withDataRootStore(fixture.started.dataRoot, (store) =>
      store.planSession(latestTaskOf(fixture.started.dataRoot, KEY).id),
    );
    expect(rows?.sessionId).toBe(TEST_SESSION_ID);
  });

  it("refuses a recorded plan session whose model the provider refuses, before it writes anything", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    withDataRootStore(fixture.started.dataRoot, (store) =>
      seedPlanSession(store, latestTaskOf(fixture.started.dataRoot, KEY).id, { model: "gpt-5" }),
    );

    const result = await runPlan();

    expect(result.code).toBe(1);
    expect(result.err).toContain(
      `the plan session of ${KEY} runs on gpt-5, and claude refuses it: is not a claude model: gpt-5`,
    );
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("workspace_ready");
    expect(fixture.claude.calls()).toEqual([]);
  });

  it("writes one JSON line of the transcript for each line of the stream", async () => {
    const stream = answerStream(validPlanAnswer());
    const fixture = await usePlanFixture({ stream });

    await runPlan();

    const path = planTranscriptPath(fixture.started.dataRoot, latestTaskOf(fixture.started.dataRoot, KEY), 1);
    const lines = transcriptLines(path);
    expect(lines).toHaveLength(stream.length);
    for (const line of lines) expect(() => JSON.parse(line)).not.toThrow();
  });

  it("fails the task when the assistant fails, and a second run keeps the transcript", async () => {
    const stream = answerStream(validPlanAnswer());
    const fixture = await usePlanFixture({ stream, exitCode: 1, stderr: "boom" });

    const first = await runPlan();

    const task = latestTaskOf(fixture.started.dataRoot, KEY);
    expect(first.code).toBe(1);
    expect(first.err).toMatch(/^planning failed: .+\n$/);
    expect(task.state).toBe("failed");
    expect(planRevisionOf(fixture.started.dataRoot, task.id, 1)).toBeUndefined();
    expect(eventsAfterStart(fixture).at(-1)).toEqual({
      type: "transition",
      data: { from: "planning", to: "failed", error: first.err.trimEnd() },
    });
    const path = planTranscriptPath(fixture.started.dataRoot, task, 1);
    const firstLines = transcriptLines(path);
    expect(firstLines.length).toBeGreaterThan(0);

    withDataRootStore(fixture.started.dataRoot, (store) => transitionTask(store, task.id, "workspace_ready"));
    const second = await runPlan();

    expect(second.code).toBe(1);
    const secondLines = transcriptLines(path);
    expect(secondLines).toEqual([...firstLines, ...firstLines]);
  });

  it("blocks the task on a quota stop", async () => {
    const fixture = await usePlanFixture({ stream: claudeSample("quota-stop"), exitCode: 1 });

    const result = await runPlan();

    expect(result.code).toBe(1);
    expect(result.out).toMatch(/^planning stopped by a quota limit; /);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("quota_blocked");
    expect(
      readRunMarker(databasePathOf(fixture.started.dataRoot), latestTaskOf(fixture.started.dataRoot, KEY).id),
    ).toBeUndefined();
  });

  it("fails the task for an answer that tasker refuses, and writes no row", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer({ todos: [] })) });

    const result = await runPlan();

    const message = "the assistant returned a plan that tasker refuses:\n  - todos: a plan with no todos is not a plan";
    const task = latestTaskOf(fixture.started.dataRoot, KEY);
    expect(result).toEqual({ code: 1, out: "", err: `${message}\n` });
    expect(task.state).toBe("failed");
    expect(eventsAfterStart(fixture).at(-1)).toEqual({
      type: "transition",
      data: { from: "planning", to: "failed", error: message },
    });
    expect(planRevisionOf(fixture.started.dataRoot, task.id, 1)).toBeUndefined();
  });

  it("fails the task with no planning failed prefix when the plan file cannot be written", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    const task = latestTaskOf(fixture.started.dataRoot, KEY);
    const plansDir = taskPlansDir(fixture.started.dataRoot, task);
    writeFileWithParents(plansDir, "a file, not a folder");

    const result = await runPlan();

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/^cannot write the plan file of revision v1: .+\n$/);
    expect(result.err).not.toContain("planning failed:");
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("failed");
    expect(planRevisionOf(fixture.started.dataRoot, task.id, 1)).toBeUndefined();
  });

  it("fails the task with planning failed when the last transaction throws after the plan file is written", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    const task = latestTaskOf(fixture.started.dataRoot, KEY);
    withRawDatabase(databasePathOf(fixture.started.dataRoot), (db) =>
      db.exec(
        "CREATE TRIGGER refuse_plan_revision BEFORE INSERT ON plan_revisions BEGIN SELECT RAISE(ABORT, 'refused by the test'); END",
      ),
    );

    const result = await runPlan();

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/^planning failed: .*refused by the test.*\n$/);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("failed");
    expect(planRevisionOf(fixture.started.dataRoot, task.id, 1)).toBeUndefined();
    expect(existsSync(planRevisionPath(fixture.started.dataRoot, task, 1))).toBe(true);
    expect(eventsAfterStart(fixture).at(-1)).toEqual({
      type: "transition",
      data: { from: "planning", to: "failed", error: result.err.trimEnd() },
    });
  });

  it("replaces a stale v1.md with the plan", async () => {
    const answer = validPlanAnswer();
    const fixture = await usePlanFixture({ stream: answerStream(answer) });
    const path = planRevisionPath(fixture.started.dataRoot, latestTaskOf(fixture.started.dataRoot, KEY), 1);
    writeFileWithParents(path, "left by a stopped run");

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(readFileSync(path, "utf8")).toBe(answer.plan_markdown);
  });

  it("fails the task with planning failed when an error occurs after the move to planning", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    const path = planTranscriptPath(fixture.started.dataRoot, latestTaskOf(fixture.started.dataRoot, KEY), 1);
    mkdirSync(path, { recursive: true });

    const result = await runPlan();

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/^planning failed: .+\n$/);
    const task = latestTaskOf(fixture.started.dataRoot, KEY);
    expect(task.state).toBe("failed");
    expect(eventsAfterStart(fixture).at(-1)).toEqual({
      type: "transition",
      data: { from: "planning", to: "failed", error: result.err.trimEnd() },
    });
    expect(readRunMarker(databasePathOf(fixture.started.dataRoot), task.id)).toBeUndefined();
  });

  describe("a failure before the run", () => {
    it("fails for an issue with no task", async () => {
      const fixture = await usePlanFixture({});

      const result = await runPlan("codeguru42/tasker#6");

      expect(result.code).toBe(1);
      expect(result.err).toBe(`no task for the issue codeguru42/tasker#6 in the repo ${REPO}\n`);
      expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("workspace_ready");
      expectNoRun(fixture);
    });

    it("fails at once when another process holds the task lock", async () => {
      const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
      const name = taskLockName(REPO, KEY);
      const holder = startLockHolder(databasePathOf(fixture.started.dataRoot), name);
      await holder.attempt;

      const result = await runPlan();

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toMatch(new RegExp(`^the lock ${name} is busy: process ${holder.pid} took it at .+\\n$`));
      expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("workspace_ready");
      expect(
        withDataRootStore(fixture.started.dataRoot, (store) =>
          store.planSession(latestTaskOf(fixture.started.dataRoot, KEY).id),
        ),
      ).toBeUndefined();
      expect(fixture.claude.calls()).toEqual([]);
      expect(lockNames(fixture.started.dataRoot)).toEqual([name]);
    });

    it("fails when the issue cannot be read", async () => {
      const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
      fakeGh(dirname(fixture.started.configPath), {}, [
        ghTokenAnswer("codeguru42", "gho_test"),
        {
          args: ["issue", "view", "5", "-R", REPO, "--json", "number,title,body,url,labels,state,comments"],
          stderr: "no such issue",
          exitCode: 1,
        },
      ]);

      const result = await runPlan();

      expect(result.code).toBe(1);
      expect(result.err).not.toBe("");
      expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("workspace_ready");
      expectNoRun(fixture);
    });

    it("fails for a task that is not in workspace_ready, and reads no issue", async () => {
      const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
      withDataRootStore(fixture.started.dataRoot, (store) =>
        transitionTask(store, latestTaskOf(fixture.started.dataRoot, KEY).id, "failed", { error: "earlier" }),
      );
      const ghCalls = fixture.started.gh.calls().length;

      const result = await runPlan();

      expect(result).toEqual({
        code: 1,
        out: "",
        err: `${wrongStateError("failed", KEY, "plan", "workspace_ready")}\n`,
      });
      expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("failed");
      expect(fixture.started.gh.calls()).toHaveLength(ghCalls);
      expectNoRun(fixture);
    });

    it("fails when the prompt cannot be archived", async () => {
      const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
      const prompts = join(fixture.started.dataRoot, "prompts");
      chmodSync(prompts, 0o555);
      onTestFinished(() => chmodSync(prompts, 0o755));

      const result = await runPlan();

      expect(result.code).toBe(1);
      expect(result.err).not.toBe("");
      expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("workspace_ready");
      expectNoRun(fixture);
    });
  });
});

describe("plan with override options", () => {
  const PI_MODEL = "openrouter/anthropic/claude-sonnet-5";

  // Runs tasker task plan with the options and a stubbed assistant. It gives the recorded plan session and the inputs
  // of the assistant runs.
  const planWith = async (fixture: Fixture, ...options: string[]) => {
    const inputs = stubAssistantRuns("prepareTaskPlanModeRun", validPlanAnswer());
    const result = await expectSameConfigFile(fixture.started.configPath, () => runPlan(KEY, ...options));
    expect(result).toMatchObject({ code: 0, err: "" });
    const task = latestTaskOf(fixture.started.dataRoot, KEY);
    expect(task.state).toBe("awaiting_plan_review");
    const session = withDataRootStore(fixture.started.dataRoot, (store) => store.planSession(task.id));
    return { session, inputs };
  };

  const expectRefusedRun = async (options: string[], error: string | RegExp) => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    await expectCommandRefused(fixture.started, () => runPlan(KEY, ...options), error);
    expectNoRun(fixture);
  };

  it("starts a pi session with the given provider, model and config, and the effort of the role", async () => {
    const fixture = await usePlanFixture({ stream: [] });

    const { session, inputs } = await planWith(
      fixture,
      ...["--provider", "pi", "--model", PI_MODEL, "--config", '{"trustedExtensions":["a"]}'],
    );

    expect(session).toMatchObject({ provider: "pi", model: PI_MODEL, effort: "high", trustedExtensions: ["a"] });
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({ model: PI_MODEL, effort: "high", trustedExtensions: ["a"] });
  });

  it("changes only the effort when the run gives only --effort", async () => {
    const fixture = await usePlanFixture({ stream: [] });

    const { session, inputs } = await planWith(fixture, "--effort", "low");

    expect(session).toMatchObject({ provider: "claude", model: "opus", effort: "low" });
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({ model: "opus", effort: "low" });
  });

  it("changes a pi role with no config in the file to codex with --provider only", async () => {
    const fixture = await usePlanFixture(
      { stream: [] },
      { repo: { assistant: { ...mixedAssistant(), plan: mixedAssistant().execute } } },
    );

    const { session } = await planWith(fixture, "--provider", "codex");

    expect(session).toMatchObject({ provider: "codex", model: "openrouter/auto", effort: "medium" });
  });

  it("refuses values that do not fit together, with the error of the loader", async () => {
    await expectRefusedRun(
      ["--provider", "pi"],
      "tasker task plan cannot use --provider: the resulting values of the role plan are not valid:\n" +
        `  - repos.${REPO}.assistant.plan.model: is not a pi model in the form <provider>/<model-id>: opus\n`,
    );
  });

  it.each([
    ["an array as --config", ["--config", "[]"], "--config must be a JSON object\n"],
    ["a --config that is not JSON", ["--config", "x"], /^--config is not valid JSON: .+\n$/],
    ["an unknown provider", ["--provider", "copilot"], /--provider.*Allowed choices are claude, pi, codex\./],
    ["an unknown effort", ["--effort", "max"], /--effort.*Allowed choices are low, medium, high\./],
  ])("refuses %s", async (_name, options, error) => {
    await expectRefusedRun(options, error);
  });

  it("refuses the options when the run continues a plan session, and names each given option", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    const { dataRoot } = fixture.started;
    const task = latestTaskOf(dataRoot, KEY);
    const session = withDataRootStore(dataRoot, (store) => seedPlanSession(store, task.id));

    await expectCommandRefused(
      fixture.started,
      () => runPlan(KEY, "--model", "sonnet", "--effort", "low"),
      `tasker task plan cannot use --model, --effort: the run continues the plan session of ${KEY}\n`,
    );

    expectNoAssistantRun(fixture);
    expect(withDataRootStore(dataRoot, (store) => store.planSession(task.id))).toEqual(session);
  });
});

describe("the overlap warning", () => {
  const LAST = ["tasker does not refuse. Decide before you approve."];
  const OTHER = { repoKey: REPO, at: dayAt(3) };
  const issues = (...numbers: number[]) => ({
    issues: [5, ...numbers].map((number) => ({ project: REPO, number })),
  });
  const planFixture = (files: string[], ...numbers: number[]) =>
    usePlanFixture({ stream: answerStream(validPlanAnswer({ files_changed: files })) }, issues(...numbers));

  it("warns of a shared file from the plan of a task in flight", async () => {
    const fixture = await planFixture(["src/a.ts", "test/a.test.ts"]);
    seedTaskWithPlanFiles(
      fixture.started.dataRoot,
      { ...OTHER, issueKey: "codeguru42/tasker#7", state: "awaiting_plan_review" },
      ["src/a.ts"],
    );

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(result.err).toBe(
      overlapWarningText(
        [{ issueKey: "codeguru42/tasker#7", state: "awaiting_plan_review", files: ["src/a.ts"] }],
        LAST,
      ),
    );
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("awaiting_plan_review");
    const other = withDataRootStore(fixture.started.dataRoot, (store) =>
      store.findLatestTask(REPO, "codeguru42/tasker#7"),
    );
    expect(other?.state).toBe("awaiting_plan_review");
  });

  it("warns of a shared file from the branch of a task in flight", async () => {
    const fixture = await planFixture(["src/a.ts"], 6);
    await startTaskWithCommits(fixture.started, 6, ["src/a.ts"]);

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(result.err).toBe(
      overlapWarningText([{ issueKey: "codeguru42/tasker#6", state: "workspace_ready", files: ["src/a.ts"] }], LAST),
    );
  });

  it("prints no warning when no file is shared", async () => {
    const fixture = await planFixture(["src/a.ts"], 6);
    await startTaskWithCommits(fixture.started, 6, ["src/b.ts"]);
    seedTaskWithPlanFiles(
      fixture.started.dataRoot,
      { ...OTHER, issueKey: "codeguru42/tasker#7", state: "awaiting_plan_review" },
      ["docs/c.md"],
    );

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
  });

  it("ignores a task of another repo", async () => {
    const fixture = await planFixture(["src/a.ts"]);
    seedTaskWithPlanFiles(
      fixture.started.dataRoot,
      { issueKey: "codeguru42/other#7", repoKey: "codeguru42/other", state: "awaiting_plan_review", at: dayAt(3) },
      ["src/a.ts"],
    );

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
  });

  it("ignores a finished and a cancelled task", async () => {
    const fixture = await planFixture(["src/a.ts"]);
    seedTaskWithPlanFiles(fixture.started.dataRoot, { ...OTHER, issueKey: "codeguru42/tasker#7", state: "finished" }, [
      "src/a.ts",
    ]);
    seedTaskWithPlanFiles(fixture.started.dataRoot, { ...OTHER, issueKey: "codeguru42/tasker#8", state: "cancelled" }, [
      "src/a.ts",
    ]);

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
  });

  it("prints a note for a branch that is gone, and still counts the plan files", async () => {
    const fixture = await planFixture(["test/a.test.ts"], 6);
    const task = await startTaskWithCommits(fixture.started, 6, ["src/b.ts"]);
    withDataRootStore(fixture.started.dataRoot, (store) => {
      seedPlanRevision(
        store,
        task.id,
        { answer: validPlanAnswer({ files_changed: ["test/a.test.ts"] }) },
        "workspace_ready",
      );
      store.updateTask(task.id, { branch: "issue-6-gone" });
    });

    const result = await runPlan();

    expect(result.code).toBe(0);
    const lines = result.err.split("\n");
    expect(lines[0]).toMatch(
      /^note: cannot read the files of the task branch of codeguru42\/tasker#6: .*cannot resolve the task branch: issue-6-gone/,
    );
    expect(lines.slice(1).join("\n")).toBe(
      overlapWarningText(
        [{ issueKey: "codeguru42/tasker#6", state: "workspace_ready", files: ["test/a.test.ts"] }],
        LAST,
      ),
    );
  });

  it("reads no branch of another task with no base, and prints no note", async () => {
    const fixture = await planFixture(["test/a.test.ts"], 6);
    const task = await startTaskWithCommits(fixture.started, 6, ["src/b.ts"]);
    withDataRootStore(fixture.started.dataRoot, (store) => {
      seedPlanRevision(
        store,
        task.id,
        { answer: validPlanAnswer({ files_changed: ["test/a.test.ts"] }) },
        "workspace_ready",
      );
      store.updateTask(task.id, { branch: "issue-6-gone", base: null });
    });

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(result.err).not.toContain("note:");
    expect(result.err).toBe(
      overlapWarningText(
        [{ issueKey: "codeguru42/tasker#6", state: "workspace_ready", files: ["test/a.test.ts"] }],
        LAST,
      ),
    );
  });

  it("reads the files of another task with a local base", async () => {
    const fixture = await planFixture(["src/b.ts"], 6);
    const task = await startTaskWithCommits(fixture.started, 6, ["src/b.ts"]);
    await useLocalBase({ ...fixture.started, task }, "refs/remotes/origin/main");

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(result.err).toBe(
      overlapWarningText([{ issueKey: "codeguru42/tasker#6", state: "workspace_ready", files: ["src/b.ts"] }], LAST),
    );
  });

  it("orders the blocks by issue number and the files as text", async () => {
    const fixture = await planFixture(["test/a.test.ts", "src/a.ts"], 6, 10);
    await startTaskWithCommits(fixture.started, 10, ["src/a.ts"]);
    seedTaskWithPlanFiles(
      fixture.started.dataRoot,
      { ...OTHER, issueKey: "codeguru42/tasker#6", state: "awaiting_plan_review" },
      ["test/a.test.ts", "src/a.ts"],
    );

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(result.err).toBe(
      overlapWarningText(
        [
          { issueKey: "codeguru42/tasker#6", state: "awaiting_plan_review", files: ["src/a.ts", "test/a.test.ts"] },
          { issueKey: "codeguru42/tasker#10", state: "workspace_ready", files: ["src/a.ts"] },
        ],
        LAST,
      ),
    );
  });

  describe("a stacked task", () => {
    // Puts a fake claude that answers with a plan of files on PATH, then starts the task of the issue that plans.
    const startPlanningTask = async (fixture: StartFixture, issueNumber: number, files: string[]) => {
      useFakeClaudeOnPath({ stream: answerStream(validPlanAnswer({ files_changed: files })) });
      await startTaskWithCommits(fixture, issueNumber, []);
    };
    const stackedWarning = (issueKey: string, file: string) =>
      overlapWarningText([{ issueKey, state: "executed", files: [file] }], LAST);

    it("warns of the branch files of a stacked task, with no note, after its landed parent branch is gone", async () => {
      const fixture = await useStackedTasks({ issues: [{ project: REPO, number: 7 }] });
      await startPlanningTask(fixture, 7, ["stacked.txt"]);
      await landAndDropParent(fixture);

      const result = await runPlan("codeguru42/tasker#7");

      expect(result.code).toBe(0);
      expect(result.err).toBe(stackedWarning("codeguru42/tasker#6", "stacked.txt"));
    });

    it("warns of the branch files of a stacked task, with no note, after each parent of its chain landed", async () => {
      const fixture = await useChainedTasks({ issues: [{ project: REPO, number: 8 }] });
      await startPlanningTask(fixture, 8, ["chained.txt"]);
      await landAndDropParent({ ...fixture, parent: fixture.grandparent });
      await landAndDropParent(fixture);

      const result = await runPlan("codeguru42/tasker#8");

      expect(result.code).toBe(0);
      expect(result.err).toBe(stackedWarning("codeguru42/tasker#7", "chained.txt"));
    });

    it("warns of the branch files of a stacked task, with no note, when only its direct parent of a chain landed", async () => {
      const fixture = await useChainedTasks({ issues: [{ project: REPO, number: 8 }] });
      await startPlanningTask(fixture, 8, ["chained.txt"]);
      await landAndDropParent(fixture);

      const result = await runPlan("codeguru42/tasker#8");

      expect(result.code).toBe(0);
      expect(result.err).toBe(stackedWarning("codeguru42/tasker#7", "chained.txt"));
    });

    it("prints the note with the error of the walk when the landed parent has a local base and no parent", async () => {
      const fixture = await useStackedTasks({ issues: [{ project: REPO, number: 7 }] });
      await startPlanningTask(fixture, 7, ["stacked.txt"]);
      await landAndDropParent(fixture);
      withDataRootStore(fixture.dataRoot, (store) =>
        store.updateTask(fixture.parent.task.id, { base: "refs/heads/gone" }),
      );

      const result = await runPlan("codeguru42/tasker#7");

      expect(result.code).toBe(0);
      expect(result.err).toMatch(
        /^note: cannot read the files of the task branch of codeguru42\/tasker#6: the base refs\/heads\/gone of codeguru42\/tasker#5 is a local branch with no parent task; nothing moved/,
      );
    });

    it("keeps the note for a missing task branch after the parent landed", async () => {
      const fixture = await useStackedTasks({ issues: [{ project: REPO, number: 7 }] });
      await startPlanningTask(fixture, 7, ["stacked.txt"]);
      await landAndDropParent(fixture);
      withDataRootStore(fixture.dataRoot, (store) =>
        store.updateTask(fixture.stacked.task.id, { branch: "issue-6-gone" }),
      );

      const result = await runPlan("codeguru42/tasker#7");

      expect(result.code).toBe(0);
      expect(result.err).toMatch(
        /^note: cannot read the files of the task branch of codeguru42\/tasker#6: .*cannot resolve the task branch: issue-6-gone/,
      );
    });

    it("keeps the note for a missing base while the parent has not landed", async () => {
      const fixture = await useStackedTasks({ issues: [{ project: REPO, number: 7 }] });
      await startPlanningTask(fixture, 7, ["stacked.txt"]);
      withDataRootStore(fixture.dataRoot, (store) =>
        store.updateTask(fixture.stacked.task.id, { base: "refs/heads/gone" }),
      );

      const result = await runPlan("codeguru42/tasker#7");

      expect(result.code).toBe(0);
      expect(result.err).toMatch(
        /^note: cannot read the files of the task branch of codeguru42\/tasker#6: .*cannot resolve the revision: refs\/heads\/gone/,
      );
    });
  });

  it("prints no warning after a failure or a quota stop", async () => {
    for (const control of [
      { stream: answerStream(validPlanAnswer({ files_changed: ["src/a.ts"] })), exitCode: 1, stderr: "boom" },
      { stream: claudeSample("quota-stop"), exitCode: 1 },
    ]) {
      const fixture = await usePlanFixture(control);
      seedTaskWithPlanFiles(
        fixture.started.dataRoot,
        { ...OTHER, issueKey: "codeguru42/tasker#7", state: "awaiting_plan_review" },
        ["src/a.ts"],
      );

      const result = await runPlan();

      expect(result.code).toBe(1);
      expect(result.err).not.toContain("WARNING");
    }
  });
});

describe("plan with a quota warning", () => {
  const RESETS_AT = 1792206000;
  const ask = { repo: { overagePolicy: "ask" } };
  const answer = () => answerStream(validPlanAnswer());

  it("pauses the task under ask and writes no revision", async () => {
    const fixture = await usePlanFixture(
      { stream: withEventBeforeResult(claudeApprovalWarningEvent(), answer()) },
      ask,
    );
    const { dataRoot } = fixture.started;

    const result = await runPlan();

    const task = latestTaskOf(dataRoot, KEY);
    expect(result).toEqual({ code: 1, out: quotaPauseLineExpected("planning", 95, RESETS_AT), err: "" });
    expect(task.state).toBe("awaiting_quota_approval");
    expect(eventsOf(dataRoot, KEY).at(-1)).toEqual({
      type: "transition",
      data: { from: "planning", to: "awaiting_quota_approval", utilization: 0.95, resetsAt: RESETS_AT },
    });
    expect(planRevisionOf(dataRoot, task.id, 1)).toBeUndefined();
    expect(readRunMarker(databasePathOf(dataRoot), task.id)).toBeUndefined();
  });

  it("does not pause for a use below the threshold", async () => {
    const fixture = await usePlanFixture({ stream: withEventBeforeResult(claudeRateLimitEvent(), answer()) }, ask);

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("awaiting_plan_review");
  });

  it("does not pause when the operator approved the window of the warning", async () => {
    const fixture = await usePlanFixture(
      { stream: withEventBeforeResult(claudeApprovalWarningEvent(), answer()) },
      ask,
    );
    seedCreditsApprovalIn(fixture.started.dataRoot, latestTaskOf(fixture.started.dataRoot, KEY).id, RESETS_AT);

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("awaiting_plan_review");
  });

  it("pauses for a warning with no reset time also when a window is approved", async () => {
    const fixture = await usePlanFixture(
      { stream: withEventBeforeResult(claudeApprovalWarningEvent(noResetsAt), answer()) },
      ask,
    );
    seedCreditsApprovalIn(fixture.started.dataRoot, latestTaskOf(fixture.started.dataRoot, KEY).id, RESETS_AT);

    const result = await runPlan();

    expect(result).toEqual({ code: 1, out: quotaPauseLineExpected("planning", 95), err: "" });
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("awaiting_quota_approval");
  });

  it("does not pause under decline", async () => {
    const fixture = await usePlanFixture({ stream: withEventBeforeResult(claudeApprovalWarningEvent(), answer()) });

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("awaiting_plan_review");
  });

  it("gives the approved window to the overage stop under decline", async () => {
    const fixture = await usePlanFixture({ stream: withEventFirst(claudeOverageEvent(), answer()) });
    seedCreditsApprovalIn(fixture.started.dataRoot, latestTaskOf(fixture.started.dataRoot, KEY).id, RESETS_AT);

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("awaiting_plan_review");
  });
});

describe("plan push guard", () => {
  const stream = answerStream(validPlanAnswer());

  it("fails the task when the branch appears on the remote", async () => {
    const fixture = await usePlanFixture({ stream, exec: pushBranch });
    const { dataRoot, origin, branch } = fixture.started;

    const result = await runPlan();

    const mainHead = await origin.branchHead("main");
    expect(result.code).toBe(1);
    expect(result.err).toBe(`${pushMessageExpected(branch, "absent", String(mainHead))}\n`);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
    expect(eventDataOf(dataRoot, KEY, "usage")).toHaveLength(1);
  });

  it("fails the task when a push moves the tip", async () => {
    const fixture = await usePlanFixture({ stream, exec: moveBranch });
    const { dataRoot, origin, branch } = fixture.started;
    await origin.createBranch(branch);
    await origin.createBranch("pushed");
    const moved = await origin.addCommit("pushed");
    const mainHead = await origin.branchHead("main");

    const result = await runPlan();

    expect(result.code).toBe(1);
    expect(result.err).toBe(`${pushMessageExpected(branch, String(mainHead), moved)}\n`);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
    expect(eventDataOf(dataRoot, KEY, "usage")).toHaveLength(1);
  });

  it("leaves the task in its state when the remote cannot be read before the run", async () => {
    const fixture = await usePlanFixture({ stream });
    const { origin, dataRoot } = fixture.started;
    renameSync(origin.path, `${origin.path}-moved`);

    const result = await runPlan();

    expect(result.code).toBe(1);
    expect(result.err.startsWith("cannot read the remote before the run: ")).toBe(true);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("workspace_ready");
    expectNoRun(fixture);
  });

  it("fails the task when the remote cannot be read after the run", async () => {
    const fixture = await usePlanFixture({ stream, exec: moveOrigin });
    const { dataRoot } = fixture.started;

    const result = await runPlan();

    expect(result.code).toBe(1);
    expect(result.err.startsWith("cannot read the remote after the run: ")).toBe(true);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
    expect(eventDataOf(dataRoot, KEY, "usage")).toHaveLength(1);
  });

  it("lets a push win over a quota stop", async () => {
    const fixture = await usePlanFixture({ stream: claudeSample("quota-stop"), exitCode: 1, exec: pushBranch });
    const { dataRoot, origin, branch } = fixture.started;

    const result = await runPlan();

    expect(result.code).toBe(1);
    expect(result.out).not.toContain("stopped by a quota limit");
    expect(result.err).toBe(`${pushMessageExpected(branch, "absent", String(await origin.branchHead("main")))}\n`);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
    expect(eventDataOf(dataRoot, KEY, "usage")).toHaveLength(1);
  });

  it("lets a push win over an interrupted run", async () => {
    const fixture = await usePlanFixture({
      stream,
      exec: shell(`${pushScript}; ${signalTasker("SIGINT")}`),
      untilStopped: true,
    });

    const result = await runPlan();

    expect(result.code).toBe(1);
    expect(result.out).not.toContain("run tasker task resume");
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("failed");
  });

  it("lets a push win over a quota warning", async () => {
    const fixture = await usePlanFixture(
      { stream: withEventBeforeResult(claudeApprovalWarningEvent(), stream), exec: pushBranch },
      { repo: { overagePolicy: "ask" } },
    );

    const result = await runPlan();

    expect(result.code).toBe(1);
    expect(result.err).toContain("push detected on ");
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("failed");
  });

  it("lets a push win over an answer that tasker refuses", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer({ todos: [] })), exec: pushBranch });
    const { origin, branch } = fixture.started;

    const result = await runPlan();

    expect(result.err).toBe(`${pushMessageExpected(branch, "absent", String(await origin.branchHead("main")))}\n`);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("failed");
  });

  it("does not fail a branch on the remote that does not move", async () => {
    const fixture = await usePlanFixture({ stream });
    await fixture.started.origin.createBranch(fixture.started.branch);

    const result = await runPlan();

    expect(result.code).toBe(0);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("awaiting_plan_review");
  });
});
