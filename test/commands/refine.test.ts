import { chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { checkPlanAnswer } from "../../src/plan/answer.js";
import { refine } from "../../src/commands/refine.js";
import { archivePrompt, promptVersion } from "../../src/prompts/archive.js";
import { openQuestionsText, PLAIN_REFINE_CONTEXT, REFINE_PROMPT_NAME } from "../../src/prompts/refine.js";
import { taskerPrompt } from "../../src/prompts/tasker-template.js";
import { transitionTask } from "../../src/state/machine.js";
import type { Task } from "../../src/store/store.js";
import { planRevisionPath, planTranscriptPath } from "../../src/store/layout.js";
import { taskLockName } from "../../src/store/locks.js";
import { approve } from "../../src/commands/approve.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import { captureAssistantStartInputs, stubAssistantRuns } from "../helpers/assistant-run.js";
import { splitRoleModelsRepo } from "../helpers/config.js";
import {
  TEST_SESSION_ID,
  claudeApprovalWarningEvent,
  claudeOverageEvent,
  claudeSample,
  withEventBeforeResult,
  withEventFirst,
} from "../helpers/fake-claude.js";
import {
  commitInWorktree,
  gitOutput,
  LARGE_CHANGE,
  LARGE_CONTENT_MARKER,
  LARGE_MESSAGE_MARKER,
  useFailingGit,
} from "../helpers/git.js";
import {
  answerStream,
  planRevisionOf,
  seedPlanSession,
  seedTaskWithPlanFiles,
  transcriptLines,
  validPlanAnswer,
} from "../helpers/plan.js";
import { REPORTED_PI_MODEL, ROUTER_PI_MODEL } from "../helpers/pi-provider.js";
import { overlapWarningText } from "../helpers/overlap.js";
import { quotaPauseLineExpected } from "../helpers/quota.js";
import { startLockHolder } from "../helpers/processes.js";
import {
  databasePathOf,
  eventDataOf,
  dayAt,
  eventsOf,
  failTaskFrom,
  failVerifyRun,
  latestTaskOf,
  lockNames,
  readRunMarker,
  replaceWithVersion26Database,
  seedCreditsApprovalIn,
  withDataRootStore,
  withRawDatabase,
} from "../helpers/store.js";
import { failureContextExpected, promotionContextExpected } from "../helpers/review.js";
import {
  expectCommandRefused,
  useLocalBase,
  expectNoAssistantRun,
  taskBranchTipOf,
  type PlanFixture,
  useRefineFixture,
  useReviewedRefineFixture,
  usePlanFixture,
} from "../helpers/task-fixtures.js";
import { wrongStateError } from "../helpers/state-commands.js";
import { refinedLine } from "../helpers/command-output.js";
import { moveBranch, moveOrigin, pushBranch, pushMessageExpected } from "../helpers/remote-push.js";

const KEY = "codeguru42/tasker#5";
const REPO = "codeguru42/tasker";
const FEEDBACK = "Use main as the base branch.";
const VERIFY_ERROR = "verify command 1 failed: npm test: exit code 1.\nboom";

// A null feedback leaves the argument out.
const runRefine = (feedback: string | null = FEEDBACK, key = KEY, ...extra: string[]) =>
  runCommand(refine, "refine", key, ...(feedback === null ? [] : [feedback]), ...extra);

// The two starts of a refine: from awaiting_plan_review with feedback, and from reviewed with none.
const STARTS = [
  { name: "a plain refine", start: useRefineFixture, feedback: FEEDBACK, from: "awaiting_plan_review" },
  { name: "a promotion", start: useReviewedRefineFixture, feedback: null, from: "reviewed" },
];

// The questions of v1: base-branch is answered by the feedback, test-runner stays open.
const V1_ANSWER = validPlanAnswer({
  questions: [
    { id: "base-branch", question: "Which branch is the base?", context: "The issue names no base branch." },
    { id: "test-runner", question: "Which test runner?", context: "The repo has two." },
  ],
});
const V2_ANSWER = validPlanAnswer({
  plan_markdown: "## Summary\n\nAdd the b module and its test, test first.\n",
  todos: [{ id: "only-todo", title: "Do the work", description: "Do all of it.", depends_on: [] }],
  questions: [V1_ANSWER.questions[1]],
});

const refinePromptPath = (dataRoot: string) =>
  join(dataRoot, "prompts", `${promptVersion(REFINE_PROMPT_NAME, taskerPrompt(REFINE_PROMPT_NAME))}.md`);

// What a run that did not start must leave: the state and the events as before, no claude call, no lock,
// no second revision, no transcript of v2 and no archive of the refine prompt.
const expectNoWrite = (
  fixture: PlanFixture,
  task: Task,
  eventsBefore: { type: string; data: unknown }[],
  state: string,
) => {
  const { dataRoot } = fixture.started;
  expect(latestTaskOf(dataRoot, KEY).state).toBe(state);
  expectNoAssistantRun(fixture);
  expect(eventsOf(dataRoot, KEY)).toEqual(eventsBefore);
  expect(planRevisionOf(dataRoot, task.id, 2)).toBeUndefined();
  expect(existsSync(planTranscriptPath(dataRoot, task, 2))).toBe(false);
  expect(existsSync(refinePromptPath(dataRoot))).toBe(false);
};

const GIT = "git --no-pager --no-optional-locks --no-replace-objects";
const normalizeIds = (text: string) => text.replace(/\b[0-9a-f]{40}\b/g, "ID");

// Starts a refine on a task with one commit of change, or with no commit when change is null. It gives the stdin.
async function refineStdinWith(change: { file: string; content: string; message: string } | null): Promise<string> {
  const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) });
  if (change !== null) await commitInWorktree(fixture.started.worktree, fixture.started.env, change);
  await runRefine();
  return fixture.claude.calls()[0].stdin;
}

describe("refine", () => {
  it("passes the plan answer check to the provider", async () => {
    const inputs = captureAssistantStartInputs("prepareTaskPlanModeRun");
    await useRefineFixture({ stream: answerStream(V2_ANSWER) }, { answer: V1_ANSWER });

    await runRefine();

    expect(inputs).toHaveLength(1);
    expect(inputs[0].checkAnswer).toBe(checkPlanAnswer);
  });

  it("records revision v2 with the feedback and moves the task back to awaiting_plan_review", async () => {
    const stream = answerStream(V2_ANSWER);
    const fixture = await useRefineFixture({ stream }, { answer: V1_ANSWER });
    const { dataRoot } = fixture.started;
    const before = eventsOf(dataRoot, KEY);

    const result = await runRefine();

    const task = latestTaskOf(dataRoot, KEY);
    const revision = planRevisionOf(dataRoot, task.id, 2);
    const promptPath = archivePrompt(dataRoot, REFINE_PROMPT_NAME, taskerPrompt(REFINE_PROMPT_NAME)).path;
    expect(result).toEqual({
      code: 0,
      out: [
        refinedLine(KEY, 2),
        `plan: ${planRevisionPath(dataRoot, task, 2)}`,
        `prompt: ${promptPath}`,
        "todos:",
        "- only-todo: Do the work",
        "questions: 1",
        "",
      ].join("\n"),
      err: "",
    });
    expect(task.state).toBe("awaiting_plan_review");
    expect(readRunMarker(databasePathOf(dataRoot), task.id)).toBeUndefined();
    expect(revision).toMatchObject({ version: 2, source: "refine", feedback: FEEDBACK, answer: V2_ANSWER });
    expect(revision?.prompt).toMatch(/^refine@[0-9a-f]{12}$/);
    expect(readFileSync(planRevisionPath(dataRoot, task, 2), "utf8")).toBe(V2_ANSWER.plan_markdown);
    expect(readFileSync(planRevisionPath(dataRoot, task, 1), "utf8")).toBe(V1_ANSWER.plan_markdown);
    expect(eventsOf(dataRoot, KEY).slice(before.length)).toEqual([
      { type: "transition", data: { feedback: FEEDBACK, from: "awaiting_plan_review", to: "refining" } },
      { type: "sandbox_cleanup", data: { removed: [] } },
      { type: "usage", data: expect.anything() },
      { type: "plan_revision", data: { version: 2, prompt: revision!.prompt } },
      { type: "transition", data: { from: "refining", to: "awaiting_plan_review" } },
    ]);
    expect(transcriptLines(planTranscriptPath(dataRoot, task, 2))).toHaveLength(stream.length);
  });

  it("writes a sandbox_cleanup event with the sandboxCleanup of the outcome", async () => {
    const fixture = await useRefineFixture(
      { stream: answerStream(V2_ANSWER), placeholders: [".bashrc"] },
      { answer: V1_ANSWER },
    );

    await runRefine();

    expect(eventDataOf(fixture.started.dataRoot, KEY, "sandbox_cleanup")).toEqual([{ removed: [".bashrc"] }]);
  });

  it("gives the plan, the context, the feedback and the open questions on the stdin", async () => {
    const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) }, { answer: V1_ANSWER });

    await runRefine();

    const stdin = fixture.claude.calls()[0].stdin;
    expect(stdin).toContain(`<current-plan>${V1_ANSWER.plan_markdown}</current-plan>`);
    expect(stdin).toContain(`<context>${PLAIN_REFINE_CONTEXT}</context>`);
    expect(stdin).toContain(`<feedback>${FEEDBACK}</feedback>`);
    expect(stdin).toContain(`<open-questions>${openQuestionsText(V1_ANSWER.questions)}</open-questions>`);
  });

  it("gives the full ids of the base and of the branch tip, and the four Git reads, on the stdin", async () => {
    const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) });
    const { clone, env } = fixture.started;
    const base = await gitOutput({ gitDir: clone }, env, "rev-parse", "refs/remotes/origin/main^{commit}");
    const tip = await taskBranchTipOf({ clone, env, task: fixture.task });

    await runRefine();

    const stdin = fixture.claude.calls()[0].stdin;
    expect(stdin).toContain(`<base-revision>${base}</base-revision>`);
    expect(stdin).toContain(`<tip-revision>${tip}</tip-revision>`);
    expect(stdin).not.toContain("<branch-commits>");
    expect(stdin).toContain(`${GIT} log --reverse`);
    expect(stdin).toContain(`${GIT} diff --no-color`);
    expect(stdin).toContain(`${GIT} show -c --no-color`);
    expect(stdin).toContain(`${GIT} show 'TIP:path/to/file'`);
  });

  it("gives the id of a local base as the base revision", async () => {
    const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) });
    await useLocalBase({ ...fixture.started, task: fixture.task }, "refs/remotes/origin/main");
    const base = await gitOutput({ gitDir: fixture.started.clone }, fixture.started.env, "rev-parse", "refs/heads/x");

    await runRefine();

    expect(fixture.claude.calls()[0].stdin).toContain(`<base-revision>${base}</base-revision>`);
  });

  it("passes the captured range to the provider as the read range and no review range", async () => {
    const inputs = captureAssistantStartInputs("prepareTaskPlanModeRun");
    const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) });
    const { clone, env } = fixture.started;
    const baseRevision = await gitOutput({ gitDir: clone }, env, "rev-parse", "refs/remotes/origin/main^{commit}");
    const tipRevision = await taskBranchTipOf({ clone, env, task: fixture.task });

    await runRefine();

    expect(inputs).toHaveLength(1);
    expect(inputs[0].readRange).toEqual({ baseRevision, tipRevision });
    expect(inputs[0].reviewRange).toBeUndefined();
  });

  it("keeps a large commit and its large message out of the stdin", async () => {
    const small = await refineStdinWith({ file: "src/small.txt", content: "small\n", message: "small change" });
    const large = await refineStdinWith(LARGE_CHANGE);

    expect(large).not.toContain(LARGE_CONTENT_MARKER);
    expect(large).not.toContain(LARGE_MESSAGE_MARKER);
    expect(large.length).toBe(small.length);
  });

  it("gives the same stdin for a branch with no commit and a branch with one, once the ids are replaced", async () => {
    const empty = await refineStdinWith(null);
    const withCommit = await refineStdinWith({ file: "src/b.ts", content: "b\n", message: "add b" });

    expect(normalizeIds(withCommit)).toBe(normalizeIds(empty));
  });

  it("gives the hand-edited v1 plan on the stdin", async () => {
    const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) }, { answer: V1_ANSWER });
    const edited = "## Summary\n\nA hand edit of the plan.\n";
    writeFileSync(planRevisionPath(fixture.started.dataRoot, fixture.task, 1), edited);

    await runRefine();

    expect(fixture.claude.calls()[0].stdin).toContain(`<current-plan>${edited}</current-plan>`);
  });

  it("refuses a base that does not resolve and writes nothing", async () => {
    const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) });
    const { dataRoot } = fixture.started;
    withDataRootStore(dataRoot, (store) => store.updateTask(fixture.task.id, { base: "no-such-branch" }));
    const before = eventsOf(dataRoot, KEY);

    const result = await runRefine();

    expect(result.code).toBe(1);
    expectNoWrite(fixture, fixture.task, before, "awaiting_plan_review");
  });

  it("refuses when git cannot read a commit id and writes nothing", async () => {
    const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) });
    const { dataRoot } = fixture.started;
    const before = eventsOf(dataRoot, KEY);
    useFailingGit("cat-file");

    const result = await runRefine();

    expect(result.code).toBe(1);
    expect(result.err).toContain("cat-file");
    expectNoWrite(fixture, fixture.task, before, "awaiting_plan_review");
  });

  it("records an open question that the answer adds, and approve lists it", async () => {
    const answer = validPlanAnswer({
      plan_markdown: "## Summary\n\nAdd the b module, test first.\n",
      todos: [{ id: "only-todo", title: "Do the work", description: "Do all of it.", depends_on: [] }],
      questions: [{ id: "unread-diff", question: "The net diff read failed.", context: "Page 2 stays unread." }],
    });
    const fixture = await useRefineFixture({ stream: answerStream(answer) }, { answer: V1_ANSWER });

    const refined = await runRefine();
    const approved = await runCommand(approve, "approve", KEY);

    expect(refined.code).toBe(0);
    expect(planRevisionOf(fixture.started.dataRoot, fixture.task.id, 2)).toMatchObject({ version: 2 });
    expect(approved.code).toBe(0);
    expect(approved.out).toContain("at revision v2\n1 open question:\n  unread-diff: The net diff read failed.\n");
  });

  it("counts a question that the new revision leaves out as answered by the feedback", async () => {
    const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) }, { answer: V1_ANSWER });

    await runRefine();

    withDataRootStore(fixture.started.dataRoot, (store) => {
      expect(store.resolvedQuestionsThrough(fixture.task.id, 2)).toEqual([
        { question: V1_ANSWER.questions[0], state: "resolved", version: 2, answer: FEEDBACK },
      ]);
      expect(store.planQuestions(fixture.task.id, 2)).toEqual([{ question: V1_ANSWER.questions[1], state: "open" }]);
    });
  });
});

it("continues a session that an old tasker recorded with the provider claude-code", async () => {
  const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) });
  const { dataRoot } = fixture.started;
  replaceWithVersion26Database(dataRoot);
  withRawDatabase(databasePathOf(dataRoot), (db) => db.exec("UPDATE sessions SET provider = 'claude-code'"));

  const result = await runRefine();

  expect(result.code).toBe(0);
  const argv = fixture.claude.calls()[0].argv;
  expect(argv[argv.indexOf("--resume") + 1]).toBe(TEST_SESSION_ID);
  expect(argv).not.toContain("--session-id");
  expect(argv[argv.indexOf("--model") + 1]).toBe("opus");
  expect(argv[argv.indexOf("--effort") + 1]).toBe("high");
  expect(withDataRootStore(dataRoot, (store) => store.planSession(fixture.task.id))).toMatchObject({
    sessionId: TEST_SESSION_ID,
    provider: "claude",
    model: "opus",
    effort: "high",
  });
});

describe.each(STARTS)("$name", ({ start, feedback, from }) => {
  it("continues the recorded session with its recorded model, not the configured one", async () => {
    const fixture = await start({ stream: answerStream(V2_ANSWER) }, { repo: splitRoleModelsRepo() });

    const result = await runRefine(feedback);

    expect(result.code).toBe(0);
    const argv = fixture.claude.calls()[0].argv;
    expect(argv[argv.indexOf("--resume") + 1]).toBe(TEST_SESSION_ID);
    expect(argv).not.toContain("--session-id");
    expect(argv[argv.indexOf("--model") + 1]).toBe("opus");
  });

  it("fails the task when the assistant fails", async () => {
    const fixture = await start({ stream: answerStream(V2_ANSWER), exitCode: 1, stderr: "boom" });
    const { dataRoot } = fixture.started;

    const result = await runRefine(feedback);

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/^refining failed: .+\n$/);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
    expect(planRevisionOf(dataRoot, fixture.task.id, 2)).toBeUndefined();
    expect(eventsOf(dataRoot, KEY).at(-1)).toEqual({
      type: "transition",
      data: { from: "refining", to: "failed", error: result.err.trimEnd() },
    });
  });

  it("fails the task when the assistant runs longer than the plan limit", { timeout: 15_000 }, async () => {
    const fixture = await start(
      { stream: claudeSample("plain").slice(0, 2), untilStopped: true },
      { limits: { planTimeoutMin: 0.05 } },
    );

    const result = await runRefine(feedback);

    expect(result.code).toBe(1);
    expect(result.err).toBe("refining timed out after 0.05 min\n");
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("failed");
  });

  it("blocks the task on a quota stop", async () => {
    const fixture = await start({ stream: claudeSample("quota-stop"), exitCode: 1 });

    const result = await runRefine(feedback);

    expect(result.code).toBe(1);
    expect(result.out).toMatch(/^refining stopped by a quota limit; /);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("quota_blocked");
    expect(readRunMarker(databasePathOf(fixture.started.dataRoot), fixture.task.id)).toBeUndefined();
  });

  it("fails the task for an answer that tasker refuses, and writes no v2", async () => {
    const fixture = await start({ stream: answerStream(validPlanAnswer({ todos: [] })) });

    const result = await runRefine(feedback);

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/^the assistant returned a plan that tasker refuses:/);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("failed");
    expect(planRevisionOf(fixture.started.dataRoot, fixture.task.id, 2)).toBeUndefined();
  });

  it("warns of a shared file with the last line of tasker task plan", async () => {
    const fixture = await start({
      stream: answerStream(validPlanAnswer({ files_changed: ["src/a.ts"] })),
    });
    seedTaskWithPlanFiles(
      fixture.started.dataRoot,
      { issueKey: "codeguru42/tasker#6", repoKey: REPO, state: "awaiting_plan_review", at: dayAt(3) },
      ["src/a.ts"],
    );

    const result = await runRefine(feedback);

    expect(result.code).toBe(0);
    expect(result.out).toMatch(/^refined /);
    expect(result.err).toBe(
      overlapWarningText(
        [{ issueKey: "codeguru42/tasker#6", state: "awaiting_plan_review", files: ["src/a.ts"] }],
        ["tasker does not refuse. Decide before you approve."],
      ),
    );
  });

  describe("the push guard", () => {
    it("fails the task when the branch appears on the remote", async () => {
      const fixture = await start({ stream: answerStream(V2_ANSWER), exec: pushBranch });
      const { dataRoot, origin, branch } = fixture.started;

      const result = await runRefine(feedback);

      const mainHead = await origin.branchHead("main");
      expect(result.code).toBe(1);
      expect(result.err).toBe(`${pushMessageExpected(branch, "absent", String(mainHead))}\n`);
      expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
      expect(eventDataOf(dataRoot, KEY, "usage")).toHaveLength(1);
    });

    it("fails the task when a push moves the tip", async () => {
      const fixture = await start({ stream: answerStream(V2_ANSWER), exec: moveBranch });
      const { dataRoot, origin, branch } = fixture.started;
      await origin.createBranch(branch);
      await origin.createBranch("pushed");
      const moved = await origin.addCommit("pushed");
      const mainHead = await origin.branchHead("main");

      const result = await runRefine(feedback);

      expect(result.code).toBe(1);
      expect(result.err).toBe(`${pushMessageExpected(branch, String(mainHead), moved)}\n`);
      expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
      expect(eventDataOf(dataRoot, KEY, "usage")).toHaveLength(1);
    });

    it("leaves the task in its state when the remote cannot be read before the run", async () => {
      const fixture = await start({ stream: answerStream(V2_ANSWER) });
      const { dataRoot, origin } = fixture.started;
      const before = eventsOf(dataRoot, KEY);
      renameSync(origin.path, `${origin.path}-moved`);

      const result = await runRefine(feedback);

      expect(result.code).toBe(1);
      expect(result.err.startsWith("cannot read the remote before the run: ")).toBe(true);
      expectNoWrite(fixture, fixture.task, before, from);
    });

    it("fails the task when the remote cannot be read after the run", async () => {
      const fixture = await start({ stream: answerStream(V2_ANSWER), exec: moveOrigin });
      const { dataRoot } = fixture.started;

      const result = await runRefine(feedback);

      expect(result.code).toBe(1);
      expect(result.err.startsWith("cannot read the remote after the run: ")).toBe(true);
      expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
      expect(eventDataOf(dataRoot, KEY, "usage")).toHaveLength(1);
    });
  });

  describe("a failure before the run", () => {
    it("fails at once when another process holds the task lock", async () => {
      const fixture = await start({ stream: answerStream(V2_ANSWER) });
      const { dataRoot } = fixture.started;
      const before = eventsOf(dataRoot, KEY);
      const name = taskLockName(REPO, KEY);
      const holder = startLockHolder(databasePathOf(dataRoot), name);
      await holder.attempt;

      const result = await runRefine(feedback);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toMatch(new RegExp(`^the lock ${name} is busy`));
      expect(lockNames(dataRoot)).toEqual([name]);
      expect(fixture.claude.calls()).toEqual([]);
      expect(latestTaskOf(dataRoot, KEY).state).toBe(from);
      expect(eventsOf(dataRoot, KEY)).toEqual(before);
      expect(existsSync(refinePromptPath(dataRoot))).toBe(false);
    });

    it("fails when the plan file of the newest revision is missing", async () => {
      const fixture = await start({ stream: answerStream(V2_ANSWER) });
      const { dataRoot } = fixture.started;
      const before = eventsOf(dataRoot, KEY);
      const path = planRevisionPath(dataRoot, fixture.task, 1);
      rmSync(path);

      const result = await runRefine(feedback);

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err.startsWith(`cannot read the plan file ${path} of revision v1: `)).toBe(true);
      expect(result.err.endsWith("\n")).toBe(true);
      expectNoWrite(fixture, fixture.task, before, from);
    });

    it("fails when the prompt cannot be archived", async () => {
      const fixture = await start({ stream: answerStream(V2_ANSWER) });
      const { dataRoot } = fixture.started;
      const before = eventsOf(dataRoot, KEY);
      const prompts = join(dataRoot, "prompts");
      chmodSync(prompts, 0o555);
      onTestFinished(() => chmodSync(prompts, 0o755));

      const result = await runRefine(feedback);

      expect(result.code).toBe(1);
      expect(result.err).not.toBe("");
      expectNoWrite(fixture, fixture.task, before, from);
    });
  });
});

describe("a promotion from reviewed", () => {
  const stream = answerStream(V2_ANSWER);
  const firstLine = (out: string) => out.split("\n")[0];

  it("records revision v2 with the source review and no feedback, and leaves the findings open", async () => {
    const fixture = await useReviewedRefineFixture({ stream });
    const { dataRoot } = fixture.started;
    const before = eventsOf(dataRoot, KEY);

    const result = await runRefine(null);

    const task = latestTaskOf(dataRoot, KEY);
    const revision = planRevisionOf(dataRoot, task.id, 2);
    expect(result.code).toBe(0);
    expect(firstLine(result.out)).toBe(refinedLine(KEY, 2));
    const stdin = fixture.claude.calls()[0].stdin;
    expect(stdin).toContain(`<context>${promotionContextExpected()}</context>`);
    expect(stdin).toContain("<feedback>None.</feedback>");
    expect(task.state).toBe("awaiting_plan_review");
    expect(revision).toMatchObject({ version: 2, source: "review", feedback: null });
    expect(eventsOf(dataRoot, KEY).slice(before.length)).toEqual([
      { type: "transition", data: { from: "reviewed", to: "refining" } },
      { type: "sandbox_cleanup", data: { removed: [] } },
      { type: "usage", data: expect.anything() },
      { type: "plan_revision", data: { version: 2, prompt: revision!.prompt } },
      { type: "transition", data: { from: "refining", to: "awaiting_plan_review" } },
    ]);
    withDataRootStore(dataRoot, (store) => {
      expect(store.latestReview(task.id)?.findings.map((entry) => entry.dismissed)).toEqual([null, null]);
    });
  });

  it("refuses promotion when the latest review failed", async () => {
    const fixture = await useReviewedRefineFixture({ stream });
    const { dataRoot } = fixture.started;
    withDataRootStore(dataRoot, (store) =>
      store.recordFailedReview(fixture.task.id, {
        number: 2,
        revision: "d".repeat(40),
        prompt: "review@000000000000",
        startedAt: dayAt(3),
        endedAt: dayAt(3),
        error: "review failed",
      }),
    );
    const before = eventsOf(dataRoot, KEY);

    const result = await runRefine(null);

    expect(result).toEqual({ code: 1, out: "", err: `the latest review of ${KEY} failed\n` });
    expectNoWrite(fixture, fixture.task, before, "reviewed");
  });

  it("gives the feedback of the operator on the stdin and stores it", async () => {
    const fixture = await useReviewedRefineFixture({ stream });

    const result = await runRefine(FEEDBACK);

    expect(result.code).toBe(0);
    expect(fixture.claude.calls()[0].stdin).toContain(`<feedback>${FEEDBACK}</feedback>`);
    expect(planRevisionOf(fixture.started.dataRoot, fixture.task.id, 2)).toMatchObject({
      source: "review",
      feedback: FEEDBACK,
    });
  });

  it("records the guidance of the operator in the move into refining", async () => {
    const fixture = await useReviewedRefineFixture({ stream });

    await runRefine(FEEDBACK);

    const moves = eventsOf(fixture.started.dataRoot, KEY).filter(
      (event) => (event.data as { to?: string }).to === "refining",
    );
    expect(moves.map((event) => event.data)).toEqual([{ feedback: FEEDBACK, from: "reviewed", to: "refining" }]);
  });

  it("gives only the open findings, with their original positions", async () => {
    const fixture = await useReviewedRefineFixture({ stream });
    withDataRootStore(fixture.started.dataRoot, (store) => {
      store.dismissReviewFindings(fixture.task.id, 1, [1], "Not a bug.", "awaiting_work_review");
    });

    const result = await runRefine(null);

    expect(result.code).toBe(0);
    expect(fixture.claude.calls()[0].stdin).toContain(
      `<context>${promotionContextExpected({ open: ["second"] })}</context>`,
    );
  });

  it("says that no verify run is recorded when the task has none", async () => {
    const fixture = await useReviewedRefineFixture({ stream }, { verifyRun: false });

    const result = await runRefine(null);

    expect(result.code).toBe(0);
    expect(fixture.claude.calls()[0].stdin).toContain(
      `<context>${promotionContextExpected({ verifyRun: null })}</context>`,
    );
  });
});

describe("a refine from failed", () => {
  it("records revision v2 with the feedback after a verify failure", async () => {
    const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) });
    const { dataRoot } = fixture.started;
    withDataRootStore(dataRoot, (store) => {
      store.approvePlanRevision(fixture.task.id, 1, "approved");
      failVerifyRun(store, dataRoot, fixture.task, {}, undefined, VERIFY_ERROR);
    });
    const before = eventsOf(dataRoot, KEY);

    const result = await runRefine(FEEDBACK);

    const task = latestTaskOf(dataRoot, KEY);
    const revision = planRevisionOf(dataRoot, task.id, 2);
    expect(result.code).toBe(0);
    const stdin = fixture.claude.calls()[0].stdin;
    expect(stdin).toContain(`<context>${failureContextExpected("verifying", VERIFY_ERROR)}</context>`);
    expect(stdin).toContain(`<feedback>${FEEDBACK}</feedback>`);
    expect(task.state).toBe("awaiting_plan_review");
    expect(revision).toMatchObject({ version: 2, source: "refine", feedback: FEEDBACK });
    expect(eventsOf(dataRoot, KEY).slice(before.length)).toEqual([
      { type: "transition", data: { feedback: FEEDBACK, from: "failed", to: "refining" } },
      { type: "sandbox_cleanup", data: { removed: [] } },
      { type: "usage", data: expect.anything() },
      { type: "plan_revision", data: { version: 2, prompt: revision!.prompt } },
      { type: "transition", data: { from: "refining", to: "awaiting_plan_review" } },
    ]);
  });
});

describe("the session of refine", () => {
  it("refuses an override option, because refine always continues the plan session", async () => {
    const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) });

    await expectCommandRefused(
      fixture.started,
      () => runRefine(FEEDBACK, KEY, "--effort", "low"),
      /unknown option '--effort'/,
    );

    expectNoAssistantRun(fixture);
  });

  it.each([
    ["reported", REPORTED_PI_MODEL, REPORTED_PI_MODEL],
    ["recorded", undefined, ROUTER_PI_MODEL],
  ])("continues a pi session of a claude role on its %s model", async (_name, reportedModel, model) => {
    const inputs = stubAssistantRuns("prepareTaskPlanModeRun", V2_ANSWER);
    const fixture = await useRefineFixture(
      { stream: [] },
      { session: { provider: "pi", model: ROUTER_PI_MODEL, effort: "low", trustedExtensions: ["a"] } },
    );
    if (reportedModel !== undefined) {
      withDataRootStore(fixture.started.dataRoot, (store) =>
        store.setSessionReportedModel(fixture.task.id, TEST_SESSION_ID, reportedModel),
      );
    }

    const result = await runRefine();

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({
      sessionId: TEST_SESSION_ID,
      resume: true,
      model,
      effort: "low",
      trustedExtensions: ["a"],
    });
  });
});

describe("the help of refine", () => {
  it("names the failed case", async () => {
    const { code, help } = await runHelp(refine, "refine");

    expect(code).toBe(0);
    expect(help).toContain("of a task in failed with the error of the failure and your instruction for the fix");
    expect(help).toContain("required in awaiting_plan_review and in failed");
  });
});

describe("a check before any write", () => {
  const stream = answerStream(V2_ANSWER);
  const NO_OPEN_FINDING = `the latest review of ${KEY} has no open finding; run tasker task dismiss-review or tasker task review`;

  const expectRefused = async (
    fixture: PlanFixture,
    task: Task,
    state: string,
    error: string,
    feedback: string | null = FEEDBACK,
  ) => {
    const before = eventsOf(fixture.started.dataRoot, KEY);

    const result = await runRefine(feedback);

    expect(result).toEqual({ code: 1, out: "", err: `${error}\n` });
    expectNoWrite(fixture, task, before, state);
  };

  it("refuses a task that is not in awaiting_plan_review, reviewed or failed", async () => {
    const fixture = await useRefineFixture({ stream });
    withDataRootStore(fixture.started.dataRoot, (store) => transitionTask(store, fixture.task.id, "approved"));

    await expectRefused(
      fixture,
      fixture.task,
      "approved",
      wrongStateError("approved", KEY, "refine", "awaiting_plan_review, reviewed or failed"),
    );
  });

  it("refuses a plain refine without feedback", async () => {
    const fixture = await useRefineFixture({ stream });

    await expectRefused(
      fixture,
      fixture.task,
      "awaiting_plan_review",
      "the feedback is missing; tasker task refine needs it unless the task is in reviewed",
      null,
    );
  });

  it("refuses feedback of only spaces", async () => {
    const fixture = await useRefineFixture({ stream });

    await expectRefused(fixture, fixture.task, "awaiting_plan_review", "the feedback is empty", "   ");
  });

  it("refuses feedback of only spaces in reviewed", async () => {
    const fixture = await useReviewedRefineFixture({ stream });

    await expectRefused(fixture, fixture.task, "reviewed", "the feedback is empty", "   ");
  });

  it("refuses a review with no open finding", async () => {
    const fixture = await useReviewedRefineFixture({ stream }, { review: { findings: [] } });

    await expectRefused(fixture, fixture.task, "reviewed", NO_OPEN_FINDING, null);
  });

  it("refuses a task in reviewed with no review", async () => {
    const fixture = await useReviewedRefineFixture({ stream }, { review: null });

    await expectRefused(fixture, fixture.task, "reviewed", NO_OPEN_FINDING, null);
  });

  it("refuses a task with no base", async () => {
    const fixture = await useRefineFixture({ stream });
    withDataRootStore(fixture.started.dataRoot, (store) => store.updateTask(fixture.task.id, { base: null }));

    await expectRefused(
      fixture,
      latestTaskOf(fixture.started.dataRoot, KEY),
      "awaiting_plan_review",
      `the task of ${KEY} has no base revision`,
    );
  });

  it("refuses a task with no plan revision", async () => {
    const fixture = await usePlanFixture({ stream });
    const task = latestTaskOf(fixture.started.dataRoot, KEY);
    withDataRootStore(fixture.started.dataRoot, (store) => {
      transitionTask(store, task.id, "planning");
      transitionTask(store, task.id, "awaiting_plan_review");
      seedPlanSession(store, task.id);
    });

    await expectRefused(fixture, task, "awaiting_plan_review", `the task of ${KEY} has no plan revision`);
  });

  it("refuses a task in failed with no plan revision", async () => {
    const fixture = await usePlanFixture({ stream });
    const task = latestTaskOf(fixture.started.dataRoot, KEY);
    withDataRootStore(fixture.started.dataRoot, (store) => {
      seedPlanSession(store, task.id);
      failTaskFrom(store, task.id, "planning");
    });

    await expectRefused(
      fixture,
      task,
      "failed",
      `the task of ${KEY} failed in planning and has no plan revision; run tasker task retry ${KEY}`,
    );
  });

  it("refuses a refine from failed without feedback", async () => {
    const fixture = await useRefineFixture({ stream });
    withDataRootStore(fixture.started.dataRoot, (store) => failTaskFrom(store, fixture.task.id, "verifying"));

    await expectRefused(
      fixture,
      fixture.task,
      "failed",
      "the feedback is missing; tasker task refine needs it unless the task is in reviewed",
      null,
    );
  });

  describe.each(STARTS)("$name", ({ start, feedback, from }) => {
    it("refuses a task with no plan session", async () => {
      const fixture = await start({ stream });
      withDataRootStore(fixture.started.dataRoot, (store) => store.clearPlanSession(fixture.task.id));

      await expectRefused(fixture, fixture.task, from, `the task of ${KEY} has no plan session`, feedback);
    });

    it("refuses a recorded model that the provider refuses", async () => {
      const fixture = await start({ stream }, { session: { model: "gpt-5" } });

      await expectRefused(
        fixture,
        fixture.task,
        from,
        "the plan session of codeguru42/tasker#5 runs on gpt-5, and claude refuses it: is not a claude model: gpt-5",
        feedback,
      );
    });
  });
});

describe.each(STARTS)("$name with a quota warning", ({ start, feedback }) => {
  const RESETS_AT = 1792206000;
  const ask = { repo: { overagePolicy: "ask" } };

  it("pauses the task under ask and writes no v2", async () => {
    const fixture = await start(
      { stream: withEventBeforeResult(claudeApprovalWarningEvent(), answerStream(V2_ANSWER)) },
      ask,
    );
    const { dataRoot } = fixture.started;

    const result = await runRefine(feedback);

    expect(result).toEqual({ code: 1, out: quotaPauseLineExpected("refining", 95, RESETS_AT), err: "" });
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_quota_approval");
    expect(eventsOf(dataRoot, KEY).at(-1)).toEqual({
      type: "transition",
      data: { from: "refining", to: "awaiting_quota_approval", utilization: 0.95, resetsAt: RESETS_AT },
    });
    expect(planRevisionOf(dataRoot, fixture.task.id, 2)).toBeUndefined();
    expect(readRunMarker(databasePathOf(dataRoot), fixture.task.id)).toBeUndefined();
  });

  it("does not pause under decline", async () => {
    const fixture = await start({
      stream: withEventBeforeResult(claudeApprovalWarningEvent(), answerStream(V2_ANSWER)),
    });

    const result = await runRefine(feedback);

    expect(result.code).toBe(0);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("awaiting_plan_review");
  });

  it("gives the approved window to the overage stop under decline", async () => {
    const fixture = await start({ stream: withEventFirst(claudeOverageEvent(), answerStream(V2_ANSWER)) });
    const { dataRoot } = fixture.started;
    seedCreditsApprovalIn(dataRoot, fixture.task.id, RESETS_AT);

    const result = await runRefine(feedback);

    expect(result.code).toBe(0);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_plan_review");
  });
});
