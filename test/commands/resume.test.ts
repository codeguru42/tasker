import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { resume } from "../../src/commands/resume.js";
import { updateBranch } from "../../src/commands/update-branch.js";
import { canonicalPath } from "../../src/real-path.js";
import { transitionWithMergeStart, transitionWithReopenStart, type TransitionDetail } from "../../src/state/machine.js";
import { GitError } from "../../src/vcs/git/run.js";
import { removeTaskWorktree } from "../../src/vcs/git/worktree.js";
import type { TaskStore } from "../../src/store/store.js";
import { stubAssistantRuns } from "../helpers/assistant-run.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import {
  installForgeGh,
  openPrListArgs,
  openPrTokenAnswer,
  OPEN_PR_FORGE_ACCOUNT as FORGE_ACCOUNT,
} from "../helpers/forge-gh.js";
import { expectSameConfigFile } from "../helpers/config.js";
import { failureOf } from "../helpers/errors.js";
import { commitInWorktree, copyCloneBranchToOrigin, gitOutput } from "../helpers/git.js";
import {
  executedLine,
  plannedLine,
  refinedLine,
  resumedLine,
  reviewedLinePrefix,
  verifiedLine,
} from "../helpers/command-output.js";
import { argAfter, TEST_EXECUTE_SESSION_ID, TEST_REVIEW_SESSION_ID, TEST_SESSION_ID } from "../helpers/fake-claude.js";
import {
  answerStream,
  planTodo,
  seedExecuteSession,
  seedExecuteTodoStates,
  seedReviewSession,
  turnResultStream,
  validPlanAnswer,
} from "../helpers/plan.js";
import { validReviewAnswer } from "../helpers/review.js";
import { deadRunNote, wrongStateError } from "../helpers/state-commands.js";
import {
  eventDataOf,
  eventsOf,
  databasePathOf,
  latestTaskOf,
  pauseRefineFrom,
  pauseTaskFrom,
  pauseTaskVia,
  readRunMarker,
  seedDeadRun,
  reviewSessionRows,
  withRawDatabase,
  withDataRootStore,
} from "../helpers/store.js";
import {
  expectCommandRefused,
  expectNoAssistantRun,
  unacceptedTipError,
  pausePlanFixtureTask,
  taskBranchTipOf,
  useAcceptedTask,
  usePeerReviewTask,
  useExecuteFixture,
  useLandedTask,
  usePublishedLandedTask,
  useMovedBaseTask,
  usePlanFixture,
  useReopenFixture,
  useRefineFixture,
  useReviewedRefineFixture,
  useReviewFixture,
  useVerifyFixture,
  useWorkReviewTask,
  type WorkReviewTask,
} from "../helpers/task-fixtures.js";

const KEY = "codeguru42/tasker#5";
const REPO = "codeguru42/tasker";
const FEEDBACK = "Keep the loop.";
const TODOS = [planTodo("a"), planTodo("b", ["a"])];
const PAUSES = ["quota_blocked", "interrupted"] as const;

const runResume = (key = KEY, ...extra: string[]) => runCommand(resume, "resume", key, ...extra);

function seedDeadReopen(dataRoot: string, taskId: number): void {
  withRawDatabase(databasePathOf(dataRoot), (db) =>
    db.prepare("DELETE FROM run_markers WHERE task_id = ?").run(taskId),
  );
  seedDeadRun(dataRoot, taskId, "refining");
}

const V2_ANSWER = validPlanAnswer({
  plan_markdown: "## Summary\n\nAdd the b module and its test, test first.\n",
  todos: [{ id: "only-todo", title: "Do the work", description: "Do all of it.", depends_on: [] }],
  questions: [],
});

describe("tasker task resume", () => {
  it("uses the stored peer-review origin and recovers a PR merged before resume", async () => {
    const fixture = await usePeerReviewTask({ repo: { forge: { provider: "github", account: FORGE_ACCOUNT } } });
    withDataRootStore(fixture.dataRoot, (store) => {
      pauseTaskVia(store, fixture.task.id, "accepted", "merging");
      store.updateTask(fixture.task.id, { mergeOrigin: "in_peer_review" });
    });
    const forge = installForgeGh([openPrTokenAnswer()], "tasker-resume-merge-forge-");
    forge.setMergeState("MERGED");

    const result = await runResume(KEY, "--repo", REPO);

    expect(result).toEqual({
      code: 0,
      out: `resumed ${KEY}: paused in merging, back in in_peer_review\nmerged ${KEY}\nlanded PR #42 through github\nstate: landed\n`,
      err: "",
    });
    expect(latestTaskOf(fixture.dataRoot, KEY)).toMatchObject({ state: "landed", mergeOrigin: null });
    expect(forge.calls().map(({ args }) => args)).toEqual([
      openPrTokenAnswer().args,
      ["pr", "view", "42", "--json", "state"],
    ]);
  });

  it("interrupts a dead merge run and resumes it from the stored peer-review origin", async () => {
    const fixture = await usePeerReviewTask({ repo: { forge: { provider: "github", account: FORGE_ACCOUNT } } });
    withDataRootStore(fixture.dataRoot, (store) => transitionWithMergeStart(store, fixture.task.id, "in_peer_review"));
    withRawDatabase(databasePathOf(fixture.dataRoot), (db) =>
      db.prepare("DELETE FROM run_markers WHERE task_id = ?").run(fixture.task.id),
    );
    seedDeadRun(fixture.dataRoot, fixture.task.id, "merging");
    const forge = installForgeGh([openPrTokenAnswer()], "tasker-resume-dead-merge-forge-");
    forge.setMergeState("MERGED");

    const result = await runResume(KEY, "--repo", REPO);

    expect(result.code).toBe(0);
    expect(result.out).toContain(`resumed ${KEY}: paused in merging, back in in_peer_review\n`);
    expect(result.out).toContain(`landed PR #42 through github\nstate: landed\n`);
    expect(result.err).toContain(deadRunNote(KEY, "merging"));
    expect(latestTaskOf(fixture.dataRoot, KEY)).toMatchObject({ state: "landed", mergeOrigin: null });
  });

  it("prints the mark-landed hint when an interrupted merge has no stored origin", async () => {
    const fixture = await usePeerReviewTask({ repo: { forge: { provider: "github", account: FORGE_ACCOUNT } } });
    withDataRootStore(fixture.dataRoot, (store) => {
      pauseTaskFrom(store, fixture.task.id, "merging", "interrupted");
      store.updateTask(fixture.task.id, { mergeOrigin: null });
    });

    const result = await runResume(KEY, "--repo", REPO);

    expect(result.code).toBe(1);
    expect(result.err).toContain("tasker task mark-landed");
    expect(latestTaskOf(fixture.dataRoot, KEY).state).toBe("interrupted");
  });

  it("keeps a live merge marker and refuses to resume merging", async () => {
    const fixture = await usePeerReviewTask({ repo: { forge: { provider: "github", account: FORGE_ACCOUNT } } });
    withDataRootStore(fixture.dataRoot, (store) => transitionWithMergeStart(store, fixture.task.id, "in_peer_review"));

    const result = await runResume(KEY, "--repo", REPO);

    expect(result.code).toBe(1);
    expect(result.err).toContain(wrongStateError("merging", KEY, "resume", "quota_blocked or interrupted"));
    expect(readRunMarker(databasePathOf(fixture.dataRoot), fixture.task.id)).toMatchObject({ state: "merging" });
  });

  it("adopts a PR after an interrupted create and passes through open-pr output", async () => {
    const accepted = await useAcceptedTask({ repo: { forge: { provider: "github", account: FORGE_ACCOUNT } } });
    const url = "https://github.com/codeguru42/tasker/pull/42";
    withDataRootStore(accepted.dataRoot, (store) => {
      store.updateTask(accepted.task.id, { state: "pushed", publishedRevision: accepted.revision });
      pauseTaskVia(store, accepted.task.id, "pushed", "opening_pr");
    });
    const head = accepted.task.branch!;
    const tokenAnswer = openPrTokenAnswer();
    const listArgs = openPrListArgs(head);
    const fake = installForgeGh(
      [
        tokenAnswer,
        {
          args: listArgs,
          stdout: JSON.stringify([{ number: 42, url, baseRefName: "main", isCrossRepository: false }]),
        },
      ],
      "tasker-resume-open-pr-gh-",
    );

    const result = await runResume(KEY, "--repo", REPO);

    expect(result).toEqual({
      code: 0,
      out: `resumed ${KEY}: paused in opening_pr, back in pushed\nadopted PR #42: ${url}\nstate: in_peer_review\n`,
      err: "",
    });
    expect(latestTaskOf(accepted.dataRoot, KEY)).toMatchObject({ state: "in_peer_review", prNumber: 42 });
    expect(fake.calls().map(({ args }) => args)).toEqual([tokenAnswer.args, listArgs]);
  });

  it("returns the open-pr failure code when resumed PR lookup fails", async () => {
    const accepted = await useAcceptedTask({ repo: { forge: { provider: "github", account: FORGE_ACCOUNT } } });
    withDataRootStore(accepted.dataRoot, (store) => {
      store.updateTask(accepted.task.id, { state: "pushed", publishedRevision: accepted.revision });
      pauseTaskVia(store, accepted.task.id, "pushed", "opening_pr");
    });
    const tokenAnswer = openPrTokenAnswer();
    const listArgs = openPrListArgs(accepted.task.branch!);
    const fake = installForgeGh(
      [tokenAnswer, { args: listArgs, stderr: "lookup denied", exitCode: 1 }],
      "tasker-resume-open-pr-gh-",
    );

    const result = await runResume(KEY, "--repo", REPO);

    expect(result.code).toBe(1);
    expect(result.err).toBe(
      `opening_pr failed: could not list pull requests for head ${accepted.task.branch!}: gh pr list failed with exit code 1: lookup denied\n`,
    );
    expect(fake.calls().map(({ args }) => args)).toEqual([tokenAnswer.args, listArgs]);
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("failed");
    expect(readRunMarker(databasePathOf(accepted.dataRoot), accepted.task.id)).toBeUndefined();
  });

  it.each(["accepted", "pushed", "in_peer_review"] as const)(
    "restores a stopped reopen from %s and reuses its feedback",
    async (origin) => {
      const fixture = await useReopenFixture({ stream: answerStream(V2_ANSWER) }, origin);
      const { dataRoot } = fixture.started;
      const startHead = await taskBranchTipOf({
        clone: fixture.started.clone,
        env: fixture.started.env,
        task: fixture.task,
      });
      withDataRootStore(dataRoot, (store) => transitionWithReopenStart(store, fixture.task.id, startHead, FEEDBACK));
      await commitInWorktree(fixture.started.worktree, fixture.started.env, { file: "crash-after-move.txt" });
      seedDeadReopen(dataRoot, fixture.task.id);

      const result = await runResume();

      expect(result.code).toBe(0);
      expect(result.out).toContain(resumedLine(KEY, "refining", origin));
      expect(result.out).toContain(`reopened ${KEY} as revision v2\n`);
      expect(result.out).toContain("state: awaiting_plan_review\n");
      expect(result.err).toContain(deadRunNote(KEY, "refining"));
      expect(fixture.claude.calls()).toHaveLength(1);
      expect(fixture.claude.calls()[0].stdin).toContain(`<feedback>${FEEDBACK}</feedback>`);
      expect(argAfter(fixture.claude.calls()[0].argv, "--resume")).toBe(TEST_SESSION_ID);
      expect(latestTaskOf(dataRoot, KEY)).toMatchObject({
        state: "awaiting_plan_review",
        reopenStartHead: null,
        publishedRevision: fixture.task.publishedRevision,
        prNumber: fixture.task.prNumber,
      });
      if (origin === "in_peer_review") {
        expect(fixture.task.publishedRevision).not.toBeNull();
        expect(fixture.task.prNumber).not.toBeNull();
      }
      expect(
        await taskBranchTipOf({ clone: fixture.started.clone, env: fixture.started.env, task: fixture.task }),
      ).toBe(startHead);
      expect(readRunMarker(databasePathOf(fixture.started.dataRoot), fixture.task.id)).toBeUndefined();
    },
  );

  it("resumes after completed resync without restoring its old head", async () => {
    const fixture = await useReopenFixture({ stream: answerStream(V2_ANSWER) }, "accepted");
    const { dataRoot, worktree, env, origin, clone } = fixture.started;
    const startHead = await taskBranchTipOf({ clone, env, task: fixture.task });
    withDataRootStore(dataRoot, (store) => transitionWithReopenStart(store, fixture.task.id, startHead, FEEDBACK));
    const newBase = await origin.addCommit("main", { file: "completed-resync.txt" });
    await gitOutput({ cwd: worktree }, env, "fetch", "origin");
    await gitOutput({ cwd: worktree }, env, "rebase", "origin/main");
    withDataRootStore(dataRoot, (store) => store.completeReopen(fixture.task.id, newBase));
    seedDeadReopen(dataRoot, fixture.task.id);
    const completedHead = await gitOutput({ cwd: worktree }, env, "rev-parse", "HEAD");

    const result = await runResume();

    expect(result.code).toBe(0);
    expect(result.out).toContain(resumedLine(KEY, "refining", "accepted"));
    expect(result.out).toContain(`reopened ${KEY} as revision v2\n`);
    expect(await gitOutput({ cwd: worktree }, env, "rev-parse", "HEAD")).toBe(completedHead);
    expect(latestTaskOf(dataRoot, KEY).syncedBaseTip).toBe(newBase);
  });

  it("keeps a live reopen marker and refuses to resume refining", async () => {
    const fixture = await useReopenFixture({ stream: answerStream(V2_ANSWER) });
    const startHead = await taskBranchTipOf({
      clone: fixture.started.clone,
      env: fixture.started.env,
      task: fixture.task,
    });
    withDataRootStore(fixture.started.dataRoot, (store) =>
      transitionWithReopenStart(store, fixture.task.id, startHead, FEEDBACK),
    );

    const result = await runResume();

    expect(result.code).toBe(1);
    expect(result.err).toContain(wrongStateError("refining", KEY, "resume", "quota_blocked or interrupted"));
    expect(fixture.claude.calls()).toHaveLength(0);
    expect(readRunMarker(databasePathOf(fixture.started.dataRoot), fixture.task.id)).toMatchObject({
      state: "refining",
    });
  });

  it("keeps the pause and recovery head when restoring a stopped reopen fails", async () => {
    const fixture = await useReopenFixture({ stream: answerStream(V2_ANSWER) });
    const { dataRoot, worktree } = fixture.started;
    const startHead = await taskBranchTipOf({
      clone: fixture.started.clone,
      env: fixture.started.env,
      task: fixture.task,
    });
    withDataRootStore(dataRoot, (store) => transitionWithReopenStart(store, fixture.task.id, startHead, FEEDBACK));
    await commitInWorktree(worktree, fixture.started.env, { file: "restore-failure.txt" });
    seedDeadReopen(dataRoot, fixture.task.id);
    rmSync(worktree, { recursive: true, force: true });

    const result = await runResume();

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/restore|worktree|repository/i);
    expect(latestTaskOf(dataRoot, KEY)).toMatchObject({ state: "interrupted", reopenStartHead: startHead });
    expect(fixture.claude.calls()).toHaveLength(0);
  });

  it.each(PAUSES)("continues the plan session for a task paused in %s from planning", async (pause) => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    const { dataRoot } = fixture.started;
    pausePlanFixtureTask(fixture, "planning", pause);

    const result = await runResume();

    expect(result.code).toBe(0);
    expect(result.out.startsWith(resumedLine(KEY, "planning", "workspace_ready"))).toBe(true);
    expect(result.out).toContain(plannedLine(KEY, 1));
    const calls = fixture.claude.calls();
    expect(calls).toHaveLength(1);
    expect(argAfter(calls[0].argv, "--resume")).toBe(TEST_SESSION_ID);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_plan_review");
    expect(eventDataOf(dataRoot, KEY, "resume")).toEqual([{ origin: "planning", target: "workspace_ready" }]);
  });

  describe("a task paused in refining", () => {
    const plainOrigins = ["awaiting_plan_review", "failed"] as const;
    const plainCases = PAUSES.flatMap((pause) => plainOrigins.map((refineOrigin) => ({ pause, refineOrigin })));

    it.each(plainCases)(
      "runs the same refine with the recorded feedback for $refineOrigin in $pause",
      async ({ pause, refineOrigin }) => {
        const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) });
        withDataRootStore(fixture.started.dataRoot, (store) =>
          pauseRefineFrom(store, fixture.task.id, refineOrigin, pause, FEEDBACK),
        );

        const result = await runResume();

        expect(result.code).toBe(0);
        expect(result.out.startsWith(resumedLine(KEY, "refining", "awaiting_plan_review"))).toBe(true);
        expect(result.out).toContain(refinedLine(KEY, 2));
        const calls = fixture.claude.calls();
        expect(calls).toHaveLength(1);
        expect(calls[0].stdin).toContain(`<feedback>${FEEDBACK}</feedback>`);
        expect(argAfter(calls[0].argv, "--resume")).toBe(TEST_SESSION_ID);
        expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("awaiting_plan_review");
      },
    );

    it.each(PAUSES)("runs the refine of findings with the recorded feedback in %s", async (pause) => {
      const fixture = await useReviewedRefineFixture({ stream: answerStream(V2_ANSWER) });
      withDataRootStore(fixture.started.dataRoot, (store) =>
        pauseRefineFrom(store, fixture.task.id, "reviewed", pause, FEEDBACK),
      );

      const result = await runResume();

      expect(result.code).toBe(0);
      expect(result.out.startsWith(resumedLine(KEY, "refining", "reviewed"))).toBe(true);
      expect(result.out).toContain(refinedLine(KEY, 2));
      expect(fixture.claude.calls()[0].stdin).toContain(`<feedback>${FEEDBACK}</feedback>`);
    });

    it.each(PAUSES)("runs the refine of findings with no feedback in %s", async (pause) => {
      const fixture = await useReviewedRefineFixture({ stream: answerStream(V2_ANSWER) });
      withDataRootStore(fixture.started.dataRoot, (store) =>
        pauseRefineFrom(store, fixture.task.id, "reviewed", pause),
      );

      const result = await runResume();

      expect(result.code).toBe(0);
      expect(result.out).toContain(refinedLine(KEY, 2));
      expect(fixture.claude.calls()[0].stdin).toContain("<feedback>None.</feedback>");
    });

    it.each(PAUSES)("runs the feedback form of review with the recorded feedback in %s", async (pause) => {
      const fixture = await useReviewedRefineFixture(
        { stream: answerStream(V2_ANSWER) },
        { state: "awaiting_work_review", review: null },
      );
      withDataRootStore(fixture.started.dataRoot, (store) =>
        pauseRefineFrom(store, fixture.task.id, "awaiting_work_review", pause, FEEDBACK),
      );

      const result = await runResume();

      expect(result.code).toBe(0);
      expect(result.out.startsWith(resumedLine(KEY, "refining", "awaiting_work_review"))).toBe(true);
      expect(result.out).toContain(refinedLine(KEY, 2));
      expect(fixture.claude.calls()[0].stdin).toContain(`<feedback>${FEEDBACK}</feedback>`);
    });
  });

  it.each(PAUSES)("continues the execute session and gives no turn to a done todo in %s", async (pause) => {
    const fixture = await useExecuteFixture({ stream: turnResultStream("done") }, { answer: { todos: TODOS } });
    const { dataRoot } = fixture.started;
    withDataRootStore(dataRoot, (store) => {
      seedExecuteSession(store, fixture.task.id, 1);
      seedExecuteTodoStates(store, fixture.task.id, 1, { a: "done" });
      pauseTaskFrom(store, fixture.task.id, "executing", pause);
    });

    const result = await runResume();

    expect(result.code).toBe(0);
    expect(result.out.startsWith(resumedLine(KEY, "executing", "approved"))).toBe(true);
    expect(result.out).toContain(executedLine(KEY, 1));
    expect(result.out).toContain("todos: 2 of 2 done");
    const calls = fixture.claude.calls();
    expect(calls).toHaveLength(1);
    expect(argAfter(calls[0].argv, "--resume")).toBe(TEST_EXECUTE_SESSION_ID);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("executed");
  });

  it("runs the verify again for a task paused in interrupted from verifying", async () => {
    const fixture = await useVerifyFixture({ commands: ["true"] });
    const { dataRoot } = fixture.started;
    withDataRootStore(dataRoot, (store) => pauseTaskFrom(store, fixture.task.id, "verifying", "interrupted"));

    const result = await runResume();

    expect(result.code).toBe(0);
    expect(result.out.startsWith(resumedLine(KEY, "verifying", "executed"))).toBe(true);
    expect(result.out).toContain(verifiedLine(KEY, 1));
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_work_review");
  });

  describe("a task paused in interrupted from updating_branch", () => {
    const restoredLine = (tip: string) => `restored the worktree of ${KEY} to ${tip}\n`;
    const hint = `run tasker task update-branch ${KEY} again\n`;
    const resumedOut = (tip: string) =>
      resumedLine(KEY, "updating_branch", "awaiting_work_review") + restoredLine(tip) + hint;

    // Writes the move into updating_branch with the head tip, as tasker task update-branch does. It writes the event only.
    // seedDeadRun then leaves the state and the dead run marker of the crash.
    const recordUpdate = (work: WorkReviewTask, tip: string) =>
      withDataRootStore(work.dataRoot, (store) =>
        store.appendEvent(work.task.id, "transition", {
          head: tip,
          from: "awaiting_work_review",
          to: "updating_branch",
        }),
      );

    const pauseUpdate = (work: WorkReviewTask, detail?: TransitionDetail) =>
      withDataRootStore(work.dataRoot, (store) =>
        pauseTaskVia(store, work.task.id, "awaiting_work_review", "updating_branch", detail),
      );

    it("puts back a moved head and an untracked file after a crash", async () => {
      const work = await useWorkReviewTask();
      const path = String(work.task.worktreePath);
      const tip = await taskBranchTipOf(work);
      recordUpdate(work, tip);
      seedDeadRun(work.dataRoot, work.task.id, "updating_branch");
      await commitInWorktree(path, work.env, { file: "moved.txt" });
      writeFileSync(join(path, "untracked.txt"), "x\n");

      const result = await runResume();

      expect(result).toEqual({
        code: 0,
        out: resumedOut(tip),
        err: `${deadRunNote(KEY, "updating_branch")}\n`,
      });
      expect(await taskBranchTipOf(work)).toBe(tip);
      expect(existsSync(join(path, "untracked.txt"))).toBe(false);
      expect(latestTaskOf(work.dataRoot, KEY).state).toBe("awaiting_work_review");
      expect(eventDataOf(work.dataRoot, KEY, "resume").at(-1)).toEqual({
        origin: "updating_branch",
        target: "awaiting_work_review",
        head: tip,
      });
    });

    it("puts back a worktree that a rebase stopped on a conflict", async () => {
      const work = await useMovedBaseTask({ baseChange: { file: "shared.txt", content: "base\n" } });
      const path = String(work.task.worktreePath);
      await commitInWorktree(path, work.env, { file: "shared.txt", content: "task\n" });
      const tip = await taskBranchTipOf(work);
      await gitOutput({ cwd: path }, work.env, "fetch", "origin");
      await failureOf(gitOutput({ cwd: path }, work.env, "rebase", work.baseTip), GitError);
      pauseUpdate(work, { head: tip });

      const result = await runResume();

      expect(result).toEqual({ code: 0, out: resumedOut(tip), err: "" });
      const rebaseDir = await gitOutput({ cwd: path }, work.env, "rev-parse", "--git-path", "rebase-merge");
      expect(existsSync(resolve(path, rebaseDir))).toBe(false);
      expect(await gitOutput({ cwd: path }, work.env, "symbolic-ref", "HEAD")).toBe(
        `refs/heads/${String(work.task.branch)}`,
      );
      expect(await gitOutput({ cwd: path }, work.env, "rev-parse", "HEAD")).toBe(tip);
      expect(await gitOutput({ cwd: path }, work.env, "status", "--porcelain")).toBe("");
    });

    it("keeps a worktree that is already at the head", async () => {
      const work = await useWorkReviewTask();
      const tip = await taskBranchTipOf(work);
      pauseUpdate(work, { head: tip });

      const result = await runResume();

      expect(result).toEqual({ code: 0, out: resumedOut(tip), err: "" });
      expect(await taskBranchTipOf(work)).toBe(tip);
      expect(latestTaskOf(work.dataRoot, KEY).state).toBe("awaiting_work_review");
    });

    it("refuses an update that recorded no start head", async () => {
      const work = await useWorkReviewTask();
      pauseUpdate(work);
      const count = eventsOf(work.dataRoot, KEY).length;

      const result = await runResume();

      expect(result).toEqual({
        code: 1,
        out: "",
        err: `the update of ${KEY} recorded no start head; tasker task resume cannot restore the worktree\n`,
      });
      expect(latestTaskOf(work.dataRoot, KEY).state).toBe("interrupted");
      expect(eventsOf(work.dataRoot, KEY)).toHaveLength(count);
    });

    it("refuses override options before it restores the worktree", async () => {
      const work = await useWorkReviewTask();
      pauseUpdate(work, { head: await taskBranchTipOf(work) });
      const moved = await commitInWorktree(String(work.task.worktreePath), work.env, { file: "moved.txt" });

      await expectCommandRefused(
        { dataRoot: work.dataRoot, key: KEY },
        () => runResume(KEY, "--effort", "low"),
        "tasker task resume cannot use --effort: the run starts no assistant session\n",
      );

      expect(await taskBranchTipOf(work)).toBe(moved);
    });

    it("writes nothing when the restore fails", async () => {
      const work = await useWorkReviewTask();
      const path = String(work.task.worktreePath);
      const tip = await taskBranchTipOf(work);
      pauseUpdate(work, { head: tip });
      await commitInWorktree(path, work.env, { file: "moved.txt" });
      writeFileSync(join(work.clone, "refs", "heads", `${String(work.task.branch)}.lock`), "");
      const count = eventsOf(work.dataRoot, KEY).length;

      const result = await runResume();

      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err.startsWith("cannot restore the worktree:")).toBe(true);
      expect(result.err).toContain("Run these git commands");
      expect(latestTaskOf(work.dataRoot, KEY).state).toBe("interrupted");
      expect(eventsOf(work.dataRoot, KEY)).toHaveLength(count);
    });
  });

  it.each(PAUSES)("runs the review in a new session for a task paused in %s from reviewing", async (pause) => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    const { dataRoot } = work;
    withDataRootStore(dataRoot, (store) => {
      seedReviewSession(store, work.task.id, 1);
      pauseTaskFrom(store, work.task.id, "reviewing", pause);
    });

    const result = await runResume(work.key);

    expect(result.code).toBe(0);
    expect(result.out.startsWith(resumedLine(KEY, "reviewing", "awaiting_work_review"))).toBe(true);
    expect(result.out).toContain(reviewedLinePrefix(KEY, 1));
    const calls = work.claude.calls();
    expect(calls).toHaveLength(1);
    const sessionId = argAfter(calls[0].argv, "--session-id");
    expect(sessionId).not.toBe(TEST_REVIEW_SESSION_ID);
    expect(calls[0].argv).not.toContain("--resume");
    expect(reviewSessionRows(dataRoot, work.task.id)).toMatchObject([{ review_number: 1, session_id: sessionId }]);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("reviewed");
  });

  it("runs tasker task merge for a task paused in interrupted from merging", async () => {
    const accepted = await useAcceptedTask();
    withDataRootStore(accepted.dataRoot, (store) => pauseTaskVia(store, accepted.task.id, "accepted", "merging"));

    const result = await runResume();

    expect(result.code).toBe(0);
    expect(result.out).toBe(
      resumedLine(KEY, "merging", "accepted") + `merged ${KEY}\nlanded: ${accepted.revision} on origin/main\n`,
    );
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("landed");
    expect(eventDataOf(accepted.dataRoot, KEY, "resume")).toEqual([{ origin: "merging", target: "accepted" }]);
  });

  it("runs tasker task push for a task paused in interrupted from pushing", async () => {
    const accepted = await useAcceptedTask();
    withDataRootStore(accepted.dataRoot, (store) => pauseTaskVia(store, accepted.task.id, "accepted", "pushing"));

    const result = await runResume();

    expect(result.code).toBe(0);
    expect(result.out).toBe(
      resumedLine(KEY, "pushing", "accepted") +
        `pushed ${accepted.task.branch!} at ${accepted.revision}\nstate: pushed\n`,
    );
    expect(result.err).toBe("");
    expect(latestTaskOf(accepted.dataRoot, KEY)).toMatchObject({
      state: "pushed",
      publishedRevision: accepted.revision,
    });
    expect(eventDataOf(accepted.dataRoot, KEY, "resume")).toEqual([{ origin: "pushing", target: "accepted" }]);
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
    withDataRootStore(accepted.dataRoot, (store) => pauseTaskVia(store, accepted.task.id, "accepted", "pushing"));

    const result = await runResume();

    expect(result.code).toBe(1);
    expect(result.err).toContain("pushing failed: the task branch moved on origin");
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("failed");
  });

  it("refuses a tip that is not the accepted revision after a paused merge", async () => {
    const accepted = await useAcceptedTask();
    withDataRootStore(accepted.dataRoot, (store) => pauseTaskVia(store, accepted.task.id, "accepted", "merging"));
    const tip = await commitInWorktree(accepted.task.worktreePath!, accepted.env, { file: "late.txt" });
    const head = await accepted.origin.branchHead("main");

    const result = await runResume();

    expect(result.code).toBe(1);
    expect(result.err).toContain(`${unacceptedTipError(accepted.task.branch!, tip, accepted.revision)}\n`);
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("accepted");
    expect(await accepted.origin.branchHead("main")).toBe(head);

    const updated = await runCommand(updateBranch, "update-branch", KEY, "--repo", "codeguru42/tasker");
    expect(updated.code).toBe(0);
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("executed");
  });

  it("runs tasker task finish for a task paused in interrupted from finishing", async () => {
    const landed = await useLandedTask();
    const { dataRoot, task, worktree, branch } = landed;
    withDataRootStore(dataRoot, (store) => pauseTaskFrom(store, task.id, "finishing", "interrupted"));

    const result = await runResume();

    expect(result.code).toBe(0);
    expect(result.out).toBe(
      resumedLine(KEY, "finishing", "landed") +
        `removed the worktree ${canonicalPath(worktree)}\ndeleted the branch ${branch}\nfinished ${KEY}\n`,
    );
    expect(latestTaskOf(dataRoot, KEY).state).toBe("finished");
    expect(eventDataOf(dataRoot, KEY, "resume")).toEqual([{ origin: "finishing", target: "landed" }]);
  });

  it("deletes the published branch when resume continues an interrupted finish", async () => {
    const landed = await usePublishedLandedTask();
    withDataRootStore(landed.dataRoot, (store) => pauseTaskFrom(store, landed.task.id, "finishing", "interrupted"));

    const result = await runResume();

    expect(result.code).toBe(0);
    expect(result.out).toContain(`finished ${KEY}\n`);
    expect(latestTaskOf(landed.dataRoot, KEY).state).toBe("finished");
    expect(await landed.origin.branchHead(landed.branch)).toBeUndefined();
  });

  it("runs only the branch step for a task paused in interrupted from finishing after the worktree was removed", async () => {
    const landed = await useLandedTask();
    const { dataRoot, task, worktree, branch } = landed;
    await removeTaskWorktree({ clone: landed.clone, env: landed.env, path: worktree });
    withDataRootStore(dataRoot, (store) => pauseTaskFrom(store, task.id, "finishing", "interrupted"));

    const result = await runResume();

    expect(result.code).toBe(0);
    expect(result.out).toBe(
      resumedLine(KEY, "finishing", "landed") + `deleted the branch ${branch}\nfinished ${KEY}\n`,
    );
  });

  it("moves a task with a dead run to interrupted, then resumes it", async () => {
    const fixture = await useVerifyFixture({ commands: ["true"] });
    const { dataRoot } = fixture.started;
    seedDeadRun(dataRoot, fixture.task.id, "verifying");

    const result = await runResume();

    expect(result.code).toBe(0);
    expect(result.err).toContain(deadRunNote(KEY, "verifying"));
    expect(result.out.startsWith(resumedLine(KEY, "verifying", "executed"))).toBe(true);
    withDataRootStore(dataRoot, (store) => expect(store.latestVerifyRun(fixture.task.id)?.number).toBe(1));
  });

  it("keeps the error and the exit code of a next command that fails", async () => {
    const fixture = await useVerifyFixture({ commands: ["false"] });
    const { dataRoot } = fixture.started;
    withDataRootStore(dataRoot, (store) => pauseTaskFrom(store, fixture.task.id, "verifying", "interrupted"));

    const result = await runResume();

    expect(result.code).toBe(1);
    expect(result.out).toBe(resumedLine(KEY, "verifying", "executed"));
    expect(result.err).toContain("verify command 1 failed: false: exit code 1.");
    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
    withDataRootStore(dataRoot, (store) => expect(store.latestVerifyRun(fixture.task.id)?.number).toBe(1));
  });

  it("refuses a task that is not paused and changes nothing", async () => {
    const fixture = await useVerifyFixture({ commands: ["true"] });
    const { dataRoot } = fixture.started;

    await expectCommandRefused(
      { dataRoot, key: KEY },
      () => runResume(),
      `${wrongStateError("executed", KEY, "resume", "quota_blocked or interrupted")}\n`,
    );
  });

  it("prints the description of the command and of its repo option for --help", async () => {
    const { code, help } = await runHelp(resume, "resume");

    expect(code).toBe(0);
    expect(help).toContain(
      "Move a task in quota_blocked or interrupted back to the state before the run that stopped, and run the same command again. A resume from updating_branch runs nothing",
    );
    expect(help).toContain("Use the repo with this key when two repos share the project of the issue");
  });
});

describe("tasker task resume with override options", () => {
  it("starts a review session with the given values for a task paused from reviewing", async () => {
    const inputs = stubAssistantRuns("prepareTaskPlanModeRun", validReviewAnswer());
    const work = await useReviewFixture({ stream: [] });
    withDataRootStore(work.dataRoot, (store) => {
      seedReviewSession(store, work.task.id, 1);
      pauseTaskFrom(store, work.task.id, "reviewing", "quota_blocked");
    });

    const result = await expectSameConfigFile(work.configPath, () =>
      runResume(KEY, "--provider", "codex", "--model", "gpt-5"),
    );

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewed");
    const rows = reviewSessionRows(work.dataRoot, work.task.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ review_number: 1, provider: "codex", model: "gpt-5", effort: "high" });
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({ role: "review", model: "gpt-5" });
  });

  const continued = (session: string) => `the run continues the ${session} session of ${KEY}`;
  const refusals: { origin: string; pause: (store: TaskStore, taskId: number) => unknown; reason: string }[] = [
    {
      origin: "planning",
      pause: (store, id) => pauseTaskFrom(store, id, "planning", "quota_blocked"),
      reason: continued("plan"),
    },
    {
      origin: "refining",
      pause: (store, id) => pauseRefineFrom(store, id, "awaiting_plan_review", "quota_blocked", FEEDBACK),
      reason: continued("plan"),
    },
    {
      origin: "executing",
      pause: (store, id) => pauseTaskFrom(store, id, "executing", "quota_blocked"),
      reason: continued("execute"),
    },
    {
      origin: "verifying",
      pause: (store, id) => pauseTaskFrom(store, id, "verifying", "interrupted"),
      reason: "the next command, tasker task verify, runs no assistant session",
    },
  ];

  it.each(refusals)("refuses the options for a task paused from $origin", async ({ pause, reason }) => {
    const fixture = await useExecuteFixture({ stream: turnResultStream("done") });
    const { dataRoot } = fixture.started;
    const session = withDataRootStore(dataRoot, (store) => {
      const seeded = seedExecuteSession(store, fixture.task.id, 1);
      pause(store, fixture.task.id);
      return seeded;
    });

    await expectCommandRefused(
      fixture.started,
      () => runResume(KEY, "--provider", "codex"),
      `tasker task resume cannot use --provider: ${reason}\n`,
    );

    expectNoAssistantRun(fixture);
    expect(withDataRootStore(dataRoot, (store) => store.executeSession(fixture.task.id, 1))).toEqual(session);
  });

  describe("a task with a dead run in executing", () => {
    const useDeadExecute = async () => {
      const fixture = await useExecuteFixture({ stream: turnResultStream("done") });
      withDataRootStore(fixture.started.dataRoot, (store) => seedExecuteSession(store, fixture.task.id, 1));
      seedDeadRun(fixture.started.dataRoot, fixture.task.id, "executing");
      return fixture;
    };

    it("moves to interrupted before the refusal", async () => {
      const fixture = await useDeadExecute();

      const result = await runResume(KEY, "--effort", "low");

      expect(result).toEqual({
        code: 1,
        out: "",
        err: `${deadRunNote(KEY, "executing")}\n` + `tasker task resume cannot use --effort: ${continued("execute")}\n`,
      });
      expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("interrupted");
      expect(eventDataOf(fixture.started.dataRoot, KEY, "resume")).toEqual([]);
      expectNoAssistantRun(fixture);
    });

    it("stays in executing when --config is not valid JSON", async () => {
      const fixture = await useDeadExecute();

      await expectCommandRefused(
        fixture.started,
        () => runResume(KEY, "--config", "x"),
        /^--config is not valid JSON: .+\n$/,
      );

      expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("executing");
      expectNoAssistantRun(fixture);
    });
  });
});
