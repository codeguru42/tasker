import { describe, expect, it } from "vitest";
import { retry } from "../../src/commands/retry.js";
import { review } from "../../src/commands/review.js";
import { push } from "../../src/commands/push.js";
import { openPr } from "../../src/commands/open-pr.js";
import { updateBranch } from "../../src/commands/update-branch.js";
import { failedFrom, type TaskState } from "../../src/state/machine.js";
import type { TaskStore } from "../../src/store/store.js";
import { stubAssistantRuns } from "../helpers/assistant-run.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import { expectSameConfigFile } from "../helpers/config.js";
import {
  installForgeGh,
  openPrListArgs,
  openPrTokenAnswer,
  OPEN_PR_FORGE_ACCOUNT as FORGE_ACCOUNT,
} from "../helpers/forge-gh.js";
import { commitInWorktree, copyCloneBranchToOrigin, gitRecorderEnv, recordedPushCalls } from "../helpers/git.js";
import { argAfter, TEST_EXECUTE_SESSION_ID, TEST_REVIEW_SESSION_ID } from "../helpers/fake-claude.js";
import {
  answerStream,
  planTodo,
  seedExecuteSession,
  seedExecuteTodoStates,
  seedPlanSession,
  seedReviewSession,
  turnResultStream,
  validPlanAnswer,
} from "../helpers/plan.js";
import {
  eventDataOf,
  eventsOf,
  rejectPublishedEvent,
  rejectPrOpenedEvent,
  databasePathOf,
  failRefineFrom,
  failTaskFrom,
  failTaskVia,
  failVerifyRun,
  latestTaskOf,
  readRunMarker,
  reviewSessionRows,
  withDataRootStore,
} from "../helpers/store.js";
import {
  expectCommandRefused,
  expectNoAssistantRun,
  landAcceptedTask,
  unacceptedTipError,
  useAcceptedTask,
  usePeerReviewTask,
  useExecuteFixture,
  usePlanFixture,
  useReopenFixture,
  useRefineFixture,
  useReviewFixture,
  useStartedTask,
  useVerifyFixture,
} from "../helpers/task-fixtures.js";
import { useProcessEnv, useTempDir } from "../helpers/temp.js";
import { validReviewAnswer } from "../helpers/review.js";
import { wrongStateError } from "../helpers/state-commands.js";
import { executedLine, plannedLine, reviewedLinePrefix, verifiedLine } from "../helpers/command-output.js";

const KEY = "codeguru42/tasker#5";
const REPO = "codeguru42/tasker";
const TODOS = [planTodo("a"), planTodo("b", ["a"])];

const runRetry = (key = KEY, ...extra: string[]) => runCommand(retry, "retry", key, ...extra);

// The first line of the output of tasker task retry.
const firstLine = (origin: string, target: string) => `retried ${KEY}: failed in ${origin}, back in ${target}\n`;

describe("tasker task retry", () => {
  it("uses the stored peer-review origin and recovers a PR merged before retry", async () => {
    const fixture = await usePeerReviewTask({ repo: { forge: { provider: "github", account: FORGE_ACCOUNT } } });
    withDataRootStore(fixture.dataRoot, (store) => {
      failTaskVia(store, fixture.task.id, "accepted", "merging");
      store.updateTask(fixture.task.id, { mergeOrigin: "in_peer_review" });
    });
    const forge = installForgeGh([openPrTokenAnswer()], "tasker-retry-merge-forge-");
    forge.setMergeState("MERGED");

    const result = await runRetry(KEY, "--repo", REPO);

    expect(result).toEqual({
      code: 0,
      out: `retried ${KEY}: failed in merging, back in in_peer_review\nmerged ${KEY}\nlanded PR #42 through github\nstate: landed\n`,
      err: "",
    });
    expect(latestTaskOf(fixture.dataRoot, KEY)).toMatchObject({ state: "landed", mergeOrigin: null });
    expect(forge.calls().map(({ args }) => args)).toEqual([
      openPrTokenAnswer().args,
      ["pr", "view", "42", "--json", "state"],
    ]);
  });

  it("prints the mark-landed hint when a failed merge has no stored origin", async () => {
    const fixture = await usePeerReviewTask({ repo: { forge: { provider: "github", account: FORGE_ACCOUNT } } });
    withDataRootStore(fixture.dataRoot, (store) => {
      failTaskFrom(store, fixture.task.id, "merging");
      store.updateTask(fixture.task.id, { mergeOrigin: null });
    });

    const result = await runRetry(KEY, "--repo", REPO);

    expect(result.code).toBe(1);
    expect(result.err).toContain("tasker task mark-landed");
    expect(latestTaskOf(fixture.dataRoot, KEY).state).toBe("failed");
  });

  it("adopts a PR created before a failed record and passes through open-pr output", async () => {
    const accepted = await useAcceptedTask({ repo: { forge: { provider: "github", account: FORGE_ACCOUNT } } });
    const url = "https://github.com/codeguru42/tasker/pull/42";
    withDataRootStore(accepted.dataRoot, (store) =>
      store.updateTask(accepted.task.id, { state: "pushed", publishedRevision: accepted.revision }),
    );
    const head = accepted.task.branch!;
    const tokenAnswer = openPrTokenAnswer();
    const listArgs = openPrListArgs(head);
    const createArgs = [
      "pr",
      "create",
      "--head",
      head,
      "--base",
      "main",
      "--title",
      `${accepted.task.title ?? KEY} (${KEY})`,
      "--body",
      `Task: ${KEY}\n\n${accepted.task.title ?? KEY}`,
    ];
    const releaseRejectedEvent = rejectPrOpenedEvent(databasePathOf(accepted.dataRoot));
    const create = installForgeGh(
      [tokenAnswer, { args: listArgs, stdout: "[]" }, { args: createArgs, stdout: `${url}\n` }],
      "tasker-retry-open-pr-gh-",
    );

    const failedOpen = await runCommand(openPr, "open-pr", KEY, "--repo", REPO);
    expect(failedOpen).toEqual({
      code: 1,
      out: "",
      err: `opening_pr failed: opened PR #42 (${url}), but tasker cannot record it: event rejected\n`,
    });
    expect(create.calls().map(({ args }) => args)).toEqual([tokenAnswer.args, listArgs, createArgs]);
    expect(latestTaskOf(accepted.dataRoot, KEY)).toMatchObject({ state: "failed", prNumber: null });
    expect(eventsOf(accepted.dataRoot, KEY).some((event) => event.type === "pr_opened")).toBe(false);
    expect(readRunMarker(databasePathOf(accepted.dataRoot), accepted.task.id)).toBeUndefined();

    const retryWhileRejected = installForgeGh(
      [
        tokenAnswer,
        {
          args: listArgs,
          stdout: JSON.stringify([{ number: 42, url, baseRefName: "main", isCrossRepository: false }]),
        },
      ],
      "tasker-retry-open-pr-gh-",
    );
    const failedRetry = await runRetry(KEY, "--repo", REPO);
    expect(failedRetry.code).toBe(1);
    expect(failedRetry.err).toContain(
      `opening_pr failed: found PR #42 (${url}), but tasker cannot record it: event rejected`,
    );
    expect(latestTaskOf(accepted.dataRoot, KEY)).toMatchObject({ state: "failed", prNumber: null });
    expect(readRunMarker(databasePathOf(accepted.dataRoot), accepted.task.id)).toBeUndefined();
    expect(retryWhileRejected.calls().map(({ args }) => args)).toEqual([tokenAnswer.args, listArgs]);

    releaseRejectedEvent();

    const adoptedAfterFailure = installForgeGh(
      [
        tokenAnswer,
        {
          args: listArgs,
          stdout: JSON.stringify([{ number: 42, url, baseRefName: "main", isCrossRepository: false }]),
        },
      ],
      "tasker-retry-open-pr-gh-",
    );
    const result = await runRetry(KEY, "--repo", REPO);

    expect(result).toEqual({
      code: 0,
      out: `retried ${KEY}: failed in opening_pr, back in pushed\nadopted PR #42: ${url}\nstate: in_peer_review\n`,
      err: "",
    });
    expect(latestTaskOf(accepted.dataRoot, KEY)).toMatchObject({ state: "in_peer_review", prNumber: 42 });
    expect(adoptedAfterFailure.calls().map(({ args }) => args)).toEqual([tokenAnswer.args, listArgs]);
  });

  it("runs tasker task start for a task that failed in provisioning", async () => {
    const started = await useStartedTask();
    withDataRootStore(started.dataRoot, (store) => {
      const task = store.findLatestTask(started.repoKey, KEY)!;
      failTaskFrom(store, task.id, "provisioning");
    });

    const result = await runRetry();

    expect(result.code).toBe(0);
    expect(result.out.startsWith(firstLine("provisioning", "provisioning"))).toBe(true);
    expect(result.out).toContain("state: workspace_ready");
    expect(result.out).toContain("base source: explicit\n");
    expect(latestTaskOf(started.dataRoot, KEY).state).toBe("workspace_ready");
    expect(eventDataOf(started.dataRoot, KEY, "retry")).toEqual([
      { origin: "provisioning", target: "provisioning", resumeExecute: false },
    ]);
  });

  it("runs tasker task plan in a new session for a task that failed in planning", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    const { dataRoot, repoKey } = fixture.started;
    withDataRootStore(dataRoot, (store) => {
      const task = store.findLatestTask(repoKey, KEY)!;
      seedPlanSession(store, task.id);
      failTaskFrom(store, task.id, "planning");
    });

    const result = await runRetry();

    expect(result.code).toBe(0);
    expect(result.out.startsWith(firstLine("planning", "workspace_ready"))).toBe(true);
    expect(result.out).toContain(plannedLine(KEY, 1));
    const calls = fixture.claude.calls();
    expect(calls).toHaveLength(1);
    expect(argAfter(calls[0].argv, "--session-id")).toBeDefined();
    expect(calls[0].argv).not.toContain("--resume");
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_plan_review");
    expect(eventDataOf(dataRoot, KEY, "retry")).toEqual([
      { origin: "planning", target: "workspace_ready", resumeExecute: false, from: "failed", to: "workspace_ready" },
    ]);
  });

  it("runs tasker task review in a new session for a task that failed in reviewing", async () => {
    const work = await useReviewFixture({
      turns: [
        { stream: answerStream({ findings: [], error: "The diff read failed." }) },
        { stream: answerStream(validReviewAnswer()) },
      ],
    });
    const { dataRoot } = work;

    const failed = await runCommand(review, "review", work.key);
    expect(failed.code).toBe(1);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
    const failedReview = withDataRootStore(dataRoot, (store) => store.getReview(work.task.id, 1));
    expect(failedReview).toMatchObject({
      outcome: "failed",
      error: expect.stringContaining("reviewing failed: the reviewer could not get the diff"),
      revision: expect.stringMatching(/^[0-9a-f]{40}$/u),
      prompt: expect.stringMatching(/^review@[0-9a-f]{12}$/u),
      findings: [],
    });

    const result = await runRetry(work.key);

    expect(result.code).toBe(0);
    expect(result.out.startsWith(firstLine("reviewing", "awaiting_work_review"))).toBe(true);
    expect(result.out).toContain(reviewedLinePrefix(KEY, 2));
    const calls = work.claude.calls();
    expect(calls).toHaveLength(2);
    const sessionId = argAfter(calls[1].argv, "--session-id");
    expect(sessionId).not.toBe(TEST_REVIEW_SESSION_ID);
    expect(calls[1].argv).not.toContain("--resume");
    expect(reviewSessionRows(dataRoot, work.task.id).map((session) => session.review_number)).toEqual([1, 2]);
    expect(reviewSessionRows(dataRoot, work.task.id)[1]?.session_id).toBe(sessionId);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("reviewed");
    expect(eventDataOf(dataRoot, KEY, "retry")).toEqual([
      {
        origin: "reviewing",
        target: "awaiting_work_review",
        resumeExecute: false,
        from: "failed",
        to: "awaiting_work_review",
      },
    ]);
  });

  it("runs tasker task merge for a task that failed in merging", async () => {
    const accepted = await useAcceptedTask();
    withDataRootStore(accepted.dataRoot, (store) => failTaskVia(store, accepted.task.id, "accepted", "merging"));

    const result = await runRetry();

    expect(result.code).toBe(0);
    expect(result.out).toBe(
      firstLine("merging", "accepted") + `merged ${KEY}\nlanded: ${accepted.revision} on origin/main\n`,
    );
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("landed");
    expect(await accepted.origin.branchHead("main")).toBe(accepted.revision);
    expect(eventDataOf(accepted.dataRoot, KEY, "retry")).toEqual([
      { origin: "merging", target: "accepted", resumeExecute: false, from: "failed", to: "accepted" },
    ]);
  });

  it("runs tasker task push for a task that failed in pushing", async () => {
    const accepted = await useAcceptedTask();
    withDataRootStore(accepted.dataRoot, (store) => failTaskVia(store, accepted.task.id, "accepted", "pushing"));

    const result = await runRetry();

    expect(result.code).toBe(0);
    expect(result.out).toBe(
      firstLine("pushing", "accepted") + `pushed ${accepted.task.branch!} at ${accepted.revision}\nstate: pushed\n`,
    );
    expect(result.err).toBe("");
    expect(latestTaskOf(accepted.dataRoot, KEY)).toMatchObject({
      state: "pushed",
      publishedRevision: accepted.revision,
    });
    expect(eventDataOf(accepted.dataRoot, KEY, "retry")).toEqual([
      { origin: "pushing", target: "accepted", resumeExecute: false, from: "failed", to: "accepted" },
    ]);
  });

  it("reports a failed push and leaves the task failed", async () => {
    const accepted = await useAcceptedTask();
    await copyCloneBranchToOrigin({
      origin: accepted.origin.path,
      clone: accepted.clone,
      branch: accepted.task.branch!,
      env: accepted.env,
    });
    await accepted.origin.addCommit(accepted.task.branch!, { file: "moved.txt" });
    withDataRootStore(accepted.dataRoot, (store) => failTaskVia(store, accepted.task.id, "accepted", "pushing"));

    const result = await runRetry();

    expect(result.code).toBe(1);
    expect(result.err).toContain("pushing failed: the task branch moved on origin");
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("failed");
  });

  it("retries a real push after its store write fails without pushing again", async () => {
    const accepted = await useAcceptedTask();
    const recorder = gitRecorderEnv(useTempDir("tasker-retry-push-git-log-"), accepted.env);
    useProcessEnv(recorder.env);
    const allowPublishedEvent = rejectPublishedEvent(databasePathOf(accepted.dataRoot));

    const first = await runCommand(push, "push", KEY, "--repo", REPO);

    expect(first.code).toBe(1);
    expect(first.err).toContain(`pushed ${accepted.revision} to origin/${accepted.task.branch!}`);
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("failed");
    expect(latestTaskOf(accepted.dataRoot, KEY).publishedRevision).toBeNull();

    allowPublishedEvent();
    const retried = await runRetry();

    expect(retried.code).toBe(0);
    expect(retried.out).toContain(
      `${accepted.task.branch!} is already on origin at ${accepted.revision}\nstate: pushed\n`,
    );
    expect(recordedPushCalls(recorder.log)).toHaveLength(1);
    expect(latestTaskOf(accepted.dataRoot, KEY)).toMatchObject({
      state: "pushed",
      publishedRevision: accepted.revision,
    });
  });

  it("refuses a tip that is not the accepted revision after a failed merge", async () => {
    const accepted = await useAcceptedTask();
    withDataRootStore(accepted.dataRoot, (store) => failTaskVia(store, accepted.task.id, "accepted", "merging"));
    const tip = await commitInWorktree(accepted.task.worktreePath!, accepted.env, { file: "late.txt" });
    const head = await accepted.origin.branchHead("main");

    const result = await runRetry();

    expect(result.code).toBe(1);
    expect(result.err).toContain(`${unacceptedTipError(accepted.task.branch!, tip, accepted.revision)}\n`);
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("accepted");
    expect(await accepted.origin.branchHead("main")).toBe(head);

    const updated = await runCommand(updateBranch, "update-branch", KEY, "--repo", "codeguru42/tasker");
    expect(updated.code).toBe(0);
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("executed");
  });

  it("pushes nothing on a retry after a push that was recorded as failed", async () => {
    const accepted = await useAcceptedTask();
    await landAcceptedTask(accepted);
    const message = `merging failed: pushed ${accepted.revision} to origin/main, but tasker cannot record the result: test`;
    withDataRootStore(accepted.dataRoot, (store) =>
      failTaskVia(store, accepted.task.id, "accepted", "merging", message),
    );

    const result = await runRetry();

    expect(result.code).toBe(0);
    expect(result.out.endsWith(`already on origin/main: ${accepted.revision}. Nothing pushed.\n`)).toBe(true);
    expect(eventsOf(accepted.dataRoot, KEY).at(-1)).toMatchObject({ type: "landed", data: { pushed: false } });
    expect(await accepted.origin.branchHead("main")).toBe(accepted.revision);
  });

  const hints: { refineOrigin: TaskState; target: TaskState; hint: string }[] = [
    {
      refineOrigin: "awaiting_plan_review",
      target: "awaiting_plan_review",
      hint: `run tasker task refine ${KEY} "<feedback>" again\n`,
    },
    {
      refineOrigin: "failed",
      target: "awaiting_plan_review",
      hint: `run tasker task refine ${KEY} "<feedback>" again\n`,
    },
    {
      refineOrigin: "reviewed",
      target: "reviewed",
      hint: `run tasker task refine ${KEY} again to act on the findings, or tasker task dismiss-review ${KEY} "<reason>"\n`,
    },
    {
      refineOrigin: "awaiting_work_review",
      target: "awaiting_work_review",
      hint: `run tasker task review ${KEY} "<feedback>" again\n`,
    },
  ];

  it.each(["accepted", "pushed", "in_peer_review"] as const)(
    "prints the reopen hint for a failed reopen from %s",
    async (origin) => {
      const fixture = await useReopenFixture({ stream: answerStream(validPlanAnswer()) }, origin);
      withDataRootStore(fixture.started.dataRoot, (store) => failRefineFrom(store, fixture.task.id, origin));
      const ghCalls = fixture.started.gh.calls();

      const result = await runRetry();

      expect(result).toEqual({
        code: 0,
        out: `${firstLine("refining", origin)}run tasker task reopen ${KEY} "<feedback>" again\n`,
        err: "",
      });
      expect(fixture.claude.calls()).toEqual([]);
      expect(fixture.started.gh.calls()).toEqual(ghCalls);
      expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe(origin);
      if (origin === "in_peer_review") {
        expect(fixture.task.publishedRevision).not.toBeNull();
        expect(fixture.task.prNumber).not.toBeNull();
        expect(latestTaskOf(fixture.started.dataRoot, KEY)).toMatchObject({
          publishedRevision: fixture.task.publishedRevision,
          prNumber: fixture.task.prNumber,
        });
      }
      expect(eventDataOf(fixture.started.dataRoot, KEY, "retry")).toEqual([
        { origin: "refining", target: origin, resumeExecute: false, from: "failed", to: origin },
      ]);
    },
  );

  it.each(hints)(
    "prints a hint and runs nothing for a task that failed in refining after a refine from $refineOrigin",
    async ({ refineOrigin, target, hint }) => {
      const fixture = await useRefineFixture({ stream: answerStream(validPlanAnswer()) });
      const { dataRoot } = fixture.started;
      withDataRootStore(dataRoot, (store) => failRefineFrom(store, fixture.task.id, refineOrigin));

      const result = await runRetry();

      expect(result).toEqual({ code: 0, out: `${firstLine("refining", target)}${hint}`, err: "" });
      expect(fixture.claude.calls()).toEqual([]);
      expect(latestTaskOf(dataRoot, KEY).state).toBe(target);
      expect(eventDataOf(dataRoot, KEY, "retry")).toEqual([
        { origin: "refining", target, resumeExecute: false, from: "failed", to: target },
      ]);
    },
  );

  it.each([
    { origin: "executing" },
    { origin: "quota_blocked", before: "executing" },
    { origin: "interrupted", before: "executing" },
  ] as { origin: TaskState; before?: TaskState }[])(
    "runs tasker task execute in a new session for the todos that are not done, for a task that failed in $origin",
    async ({ origin, before }) => {
      const fixture = await useExecuteFixture({ stream: turnResultStream("done") }, { answer: { todos: TODOS } });
      const { dataRoot } = fixture.started;
      withDataRootStore(dataRoot, (store) => {
        seedExecuteSession(store, fixture.task.id, 1);
        seedExecuteTodoStates(store, fixture.task.id, 1, { a: "done" });
        if (before === undefined) failTaskFrom(store, fixture.task.id, origin);
        else failTaskVia(store, fixture.task.id, before, origin);
        expect(failedFrom(store, fixture.task.id)).toBe(origin);
      });

      const result = await runRetry();

      expect(result.code).toBe(0);
      expect(result.out.startsWith(firstLine(origin, "approved"))).toBe(true);
      expect(result.out).toContain(executedLine(KEY, 1));
      expect(result.out).toContain("todos: 2 of 2 done");
      const calls = fixture.claude.calls();
      expect(calls).toHaveLength(1);
      expect(argAfter(calls[0].argv, "--session-id")).toBeDefined();
      expect(calls[0].argv).not.toContain("--resume");
      expect(latestTaskOf(dataRoot, KEY).state).toBe("executed");
      expect(eventDataOf(dataRoot, KEY, "retry")).toEqual([
        { origin, target: "approved", resumeExecute: false, from: "failed", to: "approved" },
      ]);
    },
  );

  it("runs tasker task verify for a task that failed in verifying", async () => {
    const fixture = await useVerifyFixture({ commands: ["true"] });
    const { dataRoot } = fixture.started;
    withDataRootStore(dataRoot, (store) => failTaskFrom(store, fixture.task.id, "verifying"));

    const result = await runRetry();

    expect(result.code).toBe(0);
    expect(result.out.startsWith(firstLine("verifying", "executed"))).toBe(true);
    expect(result.out).toContain(verifiedLine(KEY, 1));
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_work_review");
    expect(eventDataOf(dataRoot, KEY, "retry")).toEqual([
      { origin: "verifying", target: "executed", resumeExecute: false, from: "failed", to: "executed" },
    ]);
  });

  it("continues the execute session with one fix turn for --resume-execute", async () => {
    const fixture = await useExecuteFixture({ stream: turnResultStream("done") }, { answer: { todos: TODOS } });
    const { dataRoot } = fixture.started;
    withDataRootStore(dataRoot, (store) => {
      seedExecuteSession(store, fixture.task.id, 1);
      failVerifyRun(
        store,
        dataRoot,
        fixture.task,
        { result: "failed", commands: ["npm test"], failingCommand: 1 },
        ["$ npm test\nboom in test\n--- exit code 1\n"],
        "verify command 1 failed: npm test: exit code 1.",
      );
    });

    const result = await runRetry(KEY, "--resume-execute");

    expect(result.code).toBe(0);
    expect(result.out.startsWith(firstLine("verifying", "approved"))).toBe(true);
    expect(result.out).toContain("fix turn: done");
    const calls = fixture.claude.calls();
    expect(calls).toHaveLength(1);
    expect(argAfter(calls[0].argv, "--resume")).toBe(TEST_EXECUTE_SESSION_ID);
    expect(calls[0].stdin).toContain("verify command 1 failed: npm test: exit code 1.");
    expect(calls[0].stdin).toContain("boom in test");
    withDataRootStore(dataRoot, (store) => {
      expect(store.executeTodoProgress(fixture.task.id, 1).map((entry) => entry.state)).toEqual(["done", "done"]);
      expect(store.executeFixTurnState(fixture.task.id, 1)).toBe("done");
    });
    expect(eventDataOf(dataRoot, KEY, "retry")).toEqual([
      { origin: "verifying", target: "approved", resumeExecute: true, from: "failed", to: "approved" },
    ]);
  });

  it("keeps the error and the exit code of a next command that fails", async () => {
    const fixture = await useVerifyFixture({ commands: ["false"] });
    const { dataRoot } = fixture.started;
    withDataRootStore(dataRoot, (store) => failTaskFrom(store, fixture.task.id, "verifying"));

    const result = await runRetry();

    expect(result.code).toBe(1);
    expect(result.out).toBe(firstLine("verifying", "executed"));
    expect(result.err).toContain("verify command 1 failed: false: exit code 1.");
    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
    withDataRootStore(dataRoot, (store) => expect(store.latestVerifyRun(fixture.task.id)?.number).toBe(1));
  });

  it("refuses a task that is not in failed and changes nothing", async () => {
    const fixture = await useVerifyFixture({ commands: ["true"] });
    const { dataRoot } = fixture.started;

    await expectCommandRefused(
      { dataRoot, key: KEY },
      () => runRetry(),
      `${wrongStateError("executed", KEY, "retry", "failed")}\n`,
    );
  });

  it("prints the description of the command and of its options for --help", async () => {
    const { code, help } = await runHelp(retry, "retry");

    expect(code).toBe(0);
    expect(help).toContain(
      "Move a task in failed back to the state before the step that failed, and run that step again",
    );
    expect(help).toContain("Use the repo with this key when two repos share the project of the issue");
    expect(help).toContain("--resume-execute");
    expect(help).toContain("For a task that failed in verifying");
    expect(help).toContain("hint-only recovery for a failed reopen");
  });
});

describe("tasker task retry with override options", () => {
  const PI_MODEL = "openrouter/anthropic/claude-sonnet-5";

  it("starts an execute session with the given values for a task that failed in executing", async () => {
    const inputs = stubAssistantRuns("prepareTaskExecuteRun", { result: "done", reason: null });
    const fixture = await useExecuteFixture({ stream: [] }, { answer: { todos: TODOS } });
    const { dataRoot, configPath } = fixture.started;
    withDataRootStore(dataRoot, (store) => {
      seedExecuteSession(store, fixture.task.id, 1);
      failTaskFrom(store, fixture.task.id, "executing");
    });

    const result = await expectSameConfigFile(configPath, () =>
      runRetry(KEY, "--provider", "pi", "--model", PI_MODEL, "--config", '{"trustedExtensions":["a"]}'),
    );

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(result.out.startsWith(firstLine("executing", "approved"))).toBe(true);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("executed");
    const session = withDataRootStore(dataRoot, (store) => store.executeSession(fixture.task.id, 1));
    expect(session).toMatchObject({ provider: "pi", model: PI_MODEL, effort: "medium", trustedExtensions: ["a"] });
    expect(session?.sessionId).not.toBe(TEST_EXECUTE_SESSION_ID);
    expect(inputs.map((input) => input.model)).toEqual([PI_MODEL, PI_MODEL]);
  });

  it("starts a plan session with the given values for a task that failed in planning", async () => {
    const inputs = stubAssistantRuns("prepareTaskPlanModeRun", validPlanAnswer());
    const fixture = await usePlanFixture({ stream: [] });
    const { dataRoot } = fixture.started;
    const { id } = latestTaskOf(dataRoot, KEY);
    withDataRootStore(dataRoot, (store) => {
      seedPlanSession(store, id);
      failTaskFrom(store, id, "planning");
    });

    const result = await runRetry(KEY, "--effort", "low");

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(withDataRootStore(dataRoot, (store) => store.planSession(id))).toMatchObject({
      provider: "claude",
      model: "opus",
      effort: "low",
    });
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({ role: "plan", resume: false, effort: "low" });
  });

  it("starts a review session with the given values for a task that failed in reviewing", async () => {
    const inputs = stubAssistantRuns("prepareTaskPlanModeRun", validReviewAnswer());
    const work = await useReviewFixture({ stream: [] });
    withDataRootStore(work.dataRoot, (store) => failTaskFrom(store, work.task.id, "reviewing"));

    const result = await runRetry(KEY, "--provider", "codex", "--model", "gpt-5");

    expect(result).toMatchObject({ code: 0, err: "" });
    const rows = reviewSessionRows(work.dataRoot, work.task.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ provider: "codex", model: "gpt-5", effort: "high" });
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({ role: "review", model: "gpt-5" });
  });

  it("uses the values of the configuration when a retry after a codex review gives no option", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    withDataRootStore(work.dataRoot, (store) => {
      seedReviewSession(store, work.task.id, 1, { provider: "codex", model: "gpt-5" });
      failTaskFrom(store, work.task.id, "reviewing");
    });

    const result = await runRetry();

    expect(result.code).toBe(0);
    expect(reviewSessionRows(work.dataRoot, work.task.id)).toMatchObject([
      { review_number: 1, provider: "codex", model: "gpt-5" },
      { review_number: 2, provider: "claude", model: "opus", effort: "high" },
    ]);
  });

  const failFrom = (origin: TaskState) => (store: TaskStore, taskId: number) => failTaskFrom(store, taskId, origin);
  const refusals: {
    name: string;
    fail: (store: TaskStore, taskId: number) => unknown;
    options: string[];
    error: string;
  }[] = [
    {
      name: "values that do not fit, for a task that failed in executing",
      fail: failFrom("executing"),
      options: ["--provider", "pi"],
      error:
        "--provider: the resulting values of the role execute are not valid:\n" +
        `  - repos.${REPO}.assistant.execute.model: is not a pi model in the form <provider>/<model-id>: sonnet`,
    },
    {
      name: "the options for a task that failed in verifying",
      fail: failFrom("verifying"),
      options: ["--effort", "low"],
      error: "--effort: the next command, tasker task verify, runs no assistant session",
    },
    {
      name: "the options with --resume-execute",
      fail: failFrom("verifying"),
      options: ["--resume-execute", "--effort", "low"],
      error: `--effort: the run continues the execute session of ${KEY}`,
    },
    {
      name: "the options for a task that failed in refining, with no hint",
      fail: (store, taskId) => failRefineFrom(store, taskId, "awaiting_plan_review"),
      options: ["--effort", "low"],
      error: "--effort: the run starts no assistant session",
    },
    {
      name: "the options for a task that failed in provisioning, with no retry event",
      fail: failFrom("provisioning"),
      options: ["--effort", "low"],
      error: "--effort: the next command, tasker task start, runs no assistant session",
    },
  ];

  it.each(refusals)("refuses $name", async ({ fail, options, error }) => {
    const fixture = await useExecuteFixture({ stream: turnResultStream("done") }, { answer: { todos: TODOS } });
    const { dataRoot } = fixture.started;
    const session = withDataRootStore(dataRoot, (store) => {
      const seeded = seedExecuteSession(store, fixture.task.id, 1);
      fail(store, fixture.task.id);
      return seeded;
    });

    await expectCommandRefused(
      fixture.started,
      () => runRetry(KEY, ...options),
      `tasker task retry cannot use ${error}\n`,
    );

    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
    expectNoAssistantRun(fixture);
    expect(withDataRootStore(dataRoot, (store) => store.executeSession(fixture.task.id, 1))).toEqual(session);
  });
});
