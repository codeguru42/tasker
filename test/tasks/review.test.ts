import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkReviewAnswer } from "../../src/review/answer.js";
import { GitError } from "../../src/vcs/git/run.js";
import type { Config } from "../../src/config/schema.js";
import { reviewTranscriptPath } from "../../src/store/layout.js";
import { taskLockName } from "../../src/store/locks.js";
import { reviewTask } from "../../src/tasks/review.js";
import { captureIo } from "../helpers/cli.js";
import { captureAssistantStartInputs } from "../helpers/assistant-run.js";
import { withTrustedExtensions } from "../helpers/config.js";
import { answerStream } from "../helpers/plan.js";
import { useFakeClaudeOnPath } from "../helpers/fake-claude.js";
import { startLockHolder } from "../helpers/processes.js";
import { validReviewAnswer } from "../helpers/review.js";
import { gitOutput } from "../helpers/git.js";
import { shell } from "../helpers/remote-push.js";
import { realCommandPath } from "../helpers/fake-commands.js";
import { databasePathOf, latestTaskOf, lockNames, withDataRootStore, reviewSessionRows } from "../helpers/store.js";
import {
  expectRefusedWithoutChange,
  landAndDropParent,
  moveTaskThrough,
  taskRefOf,
  TO_WORK_REVIEW,
  useReviewFixture,
  useSeededTask as useSharedSeededTask,
  useStackedTasks,
} from "../helpers/task-fixtures.js";
import type { FakeClaude } from "../helpers/fake-claude.js";

const KEY = "codeguru42/tasker#5";
const REPO = "codeguru42/tasker";

interface ReviewTarget {
  dataRoot: string;
  config: Config;
  claude: FakeClaude;
  key?: string;
}

// Runs reviewTask for the latest task of KEY.
function callReview(target: ReviewTarget, key = target.key ?? KEY) {
  const io = captureIo();
  return withDataRootStore(target.dataRoot, (store) => {
    const task = store.findLatestTask(REPO, key)!;
    return reviewTask(store, {
      config: target.config,
      ref: taskRefOf({ key, repoKey: REPO }),
      taskId: task.id,
      env: process.env,
      io,
    });
  });
}

// Expects that reviewTask refuses with message, and that it wrote nothing: the state and the events as before (see
// expectRefusedWithoutChange), no review session row, no transcript and no claude call.
async function expectRefused(target: ReviewTarget, message: string) {
  const key = target.key ?? KEY;
  const error = await expectRefusedWithoutChange({ dataRoot: target.dataRoot, key }, () => callReview(target), message);
  const task = latestTaskOf(target.dataRoot, key);
  expect(reviewSessionRows(target.dataRoot, task.id)).toEqual([]);
  expect(existsSync(reviewTranscriptPath(target.dataRoot, task, 1))).toBe(false);
  expect(target.claude.calls()).toEqual([]);
  return error;
}

const CONTROL = { stream: answerStream(validReviewAnswer()) };

// A started fixture with a fake claude, and the task of KEY seeded in state with the given worktree and branch.
const useSeededTask = (change: { state: string; worktreePath?: string; branch?: string }) =>
  useSharedSeededTask(CONTROL, change);

describe("reviewTask checks", () => {
  it("passes the review answer check to the provider", async () => {
    const inputs = captureAssistantStartInputs("prepareTaskPlanModeRun");
    const target = await useReviewFixture(CONTROL);

    await callReview(target);

    expect(inputs).toHaveLength(1);
    expect(inputs[0].checkAnswer).toBe(checkReviewAnswer);
  });

  it("records the trusted extension list for a new review session", async () => {
    const target = await useReviewFixture(CONTROL);
    const trustedExtensions = ["configured-review-key"];
    target.config = withTrustedExtensions(target.config, REPO, trustedExtensions);
    await callReview(target);
    const task = latestTaskOf(target.dataRoot, KEY);
    expect(reviewSessionRows(target.dataRoot, task.id)[0]).toMatchObject({
      trusted_extensions: '["configured-review-key"]',
    });
  });

  it("passes the full remote base and tip revisions to the provider", async () => {
    const inputs = captureAssistantStartInputs("prepareTaskPlanModeRun");
    const target = await useReviewFixture(CONTROL);
    const tipRevision = await gitOutput(
      { gitDir: target.clone },
      target.env,
      "rev-parse",
      `refs/heads/${target.task.branch!}^{commit}`,
    );
    const baseRevision = await gitOutput(
      { gitDir: target.clone },
      target.env,
      "rev-parse",
      "refs/remotes/origin/main^{commit}",
    );

    await callReview(target);

    expect((inputs[0] as unknown as { reviewRange?: unknown }).reviewRange).toEqual({ baseRevision, tipRevision });
  });

  it("checks the original tip commit when a replacement ref points to a blob", async () => {
    const inputs = captureAssistantStartInputs("prepareTaskPlanModeRun");
    const target = await useReviewFixture(CONTROL);
    const tipRevision = await gitOutput(
      { gitDir: target.clone },
      target.env,
      "rev-parse",
      `refs/heads/${target.task.branch!}^{commit}`,
    );
    const blob = await gitOutput({ cwd: target.task.worktreePath! }, target.env, "hash-object", "-w", "work.txt");
    const branchRef = `refs/heads/${target.task.branch!}`;

    await gitOutput({ gitDir: target.clone }, target.env, "update-ref", `refs/replace/${tipRevision}`, blob);

    expect(await gitOutput({ gitDir: target.clone }, target.env, "show-ref", "--hash", "--", branchRef)).toBe(
      tipRevision,
    );
    await expect(
      gitOutput({ gitDir: target.clone }, target.env, "cat-file", "-e", `${tipRevision}^{commit}`),
    ).rejects.toThrow();

    await callReview(target);

    expect((inputs[0] as unknown as { reviewRange?: unknown }).reviewRange).toMatchObject({ tipRevision });
    const task = latestTaskOf(target.dataRoot, KEY);
    const review = withDataRootStore(target.dataRoot, (store) => store.getReview(task.id, 1));
    expect(review?.revision).toBe(tipRevision);
  });

  it("passes full stacked base and tip revisions to the provider", async () => {
    const fixture = await useStackedTasks();
    const claude = useFakeClaudeOnPath(CONTROL);
    const target: ReviewTarget = {
      dataRoot: fixture.dataRoot,
      config: fixture.config,
      claude,
      key: fixture.stacked.key,
    };
    const inputs = captureAssistantStartInputs("prepareTaskPlanModeRun");
    withDataRootStore(fixture.dataRoot, (store) =>
      moveTaskThrough(store, fixture.stacked.task.id, TO_WORK_REVIEW.slice(5)),
    );
    const baseRevision = await gitOutput(
      { gitDir: fixture.clone },
      fixture.env,
      "rev-parse",
      `refs/heads/${fixture.parent.branch}^{commit}`,
    );
    const tipRevision = await gitOutput(
      { gitDir: fixture.clone },
      fixture.env,
      "rev-parse",
      `refs/heads/${fixture.stacked.branch}^{commit}`,
    );

    await callReview(target, fixture.stacked.key);

    expect((inputs[0] as unknown as { reviewRange?: unknown }).reviewRange).toEqual({ baseRevision, tipRevision });
  });

  it("keeps the captured range and review row when the local task ref moves during the run", async () => {
    const inputs = captureAssistantStartInputs("prepareTaskPlanModeRun");
    const target = await useReviewFixture({
      ...CONTROL,
      exec: shell(
        `${realCommandPath("git")} update-ref "$(${realCommandPath("git")} symbolic-ref HEAD)" "$(${realCommandPath("git")} rev-parse HEAD^)"`,
      ),
    });
    const baseRevision = await gitOutput(
      { gitDir: target.clone },
      target.env,
      "rev-parse",
      "refs/remotes/origin/main^{commit}",
    );
    const tipRevision = await gitOutput(
      { gitDir: target.clone },
      target.env,
      "rev-parse",
      `refs/heads/${target.task.branch!}^{commit}`,
    );

    const result = await callReview(target);

    expect(result).toMatchObject({ number: 1 });
    expect((inputs[0] as unknown as { reviewRange?: unknown }).reviewRange).toEqual({ baseRevision, tipRevision });
    const task = latestTaskOf(target.dataRoot, KEY);
    const review = withDataRootStore(target.dataRoot, (store) => store.getReview(task.id, 1));
    expect(review?.revision).toBe(tipRevision);
  });

  it("refuses a task that is not in awaiting_work_review", async () => {
    const target = await useSeededTask({ state: "executed" });

    await expectRefused(target, `the task of ${KEY} is in executed; tasker review needs awaiting_work_review`);
  });

  it("refuses a task with no worktree", async () => {
    const target = await useSeededTask({ state: "awaiting_work_review" });

    await expectRefused(target, `the task of ${KEY} has no worktree`);
  });

  it("refuses a task with no branch", async () => {
    const target = await useSeededTask({ state: "awaiting_work_review", worktreePath: "/work/tree" });

    await expectRefused(target, `the task of ${KEY} has no branch`);
  });

  it("refuses a task with no base revision", async () => {
    const target = await useSeededTask({
      state: "awaiting_work_review",
      worktreePath: "/work/tree",
      branch: "tasker/five",
    });

    await expectRefused(target, `the task of ${KEY} has no base revision`);
  });

  it("refuses a task branch that the clone does not have", async () => {
    const work = await useReviewFixture(CONTROL);
    withDataRootStore(work.dataRoot, (store) => store.updateTask(work.task.id, { branch: "issue-99-missing" }));

    await expectRefused(work, "cannot resolve the task branch: issue-99-missing");
  });

  it("refuses a task branch whose ref points to an unreadable commit object", async () => {
    const work = await useReviewFixture(CONTROL);
    const blob = await gitOutput({ cwd: work.task.worktreePath! }, work.env, "hash-object", "-w", "work.txt");
    const refPath = join(work.clone, "refs/heads", work.task.branch!);
    mkdirSync(dirname(refPath), { recursive: true });
    writeFileSync(refPath, `${blob}\n`);

    const error = await expectRefused(work, "git ");

    expect(error).toBeInstanceOf(GitError);
  });

  it("refuses a task with a deleted base ref", async () => {
    const work = await useReviewFixture(CONTROL);
    await gitOutput({ gitDir: work.clone }, work.env, "update-ref", "-d", "refs/remotes/origin/main");

    await expectRefused(work, "cannot resolve the revision: refs/remotes/origin/main");
  });

  it("refuses review after the stacked parent lands", async () => {
    const fixture = await useStackedTasks();
    const claude = useFakeClaudeOnPath(CONTROL);
    const target: ReviewTarget = {
      dataRoot: fixture.dataRoot,
      config: fixture.config,
      claude,
      key: fixture.stacked.key,
    };
    withDataRootStore(fixture.dataRoot, (store) =>
      moveTaskThrough(store, fixture.stacked.task.id, TO_WORK_REVIEW.slice(5)),
    );
    await landAndDropParent(fixture);

    await expectRefused(
      target,
      `the parent ${fixture.parent.key} of ${fixture.stacked.key} has landed; run tasker update-branch ${fixture.stacked.key} to move the task onto main first`,
    );
  });

  it("fails at once when another process holds the task lock", async () => {
    const work = await useReviewFixture(CONTROL);
    const name = taskLockName(REPO, KEY);
    const holder = startLockHolder(databasePathOf(work.dataRoot), name);
    await holder.attempt;

    await expectRefused(work, `the lock ${name} is busy`);
    expect(lockNames(work.dataRoot)).toEqual([name]);
  });
});
