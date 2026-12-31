import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkReviewAnswer } from "../../src/review/answer.js";
import { GitError } from "../../src/vcs/git/run.js";
import type { Config } from "../../src/config/schema.js";
import { reviewTranscriptPath } from "../../src/store/layout.js";
import { taskLockName } from "../../src/store/locks.js";
import { reviewTask } from "../../src/tasks/review.js";
import type { TaskStore } from "../../src/store/store.js";
import { captureIo } from "../helpers/cli.js";
import { captureAssistantStartInputs } from "../helpers/assistant-run.js";
import { mixedAssistant, withAssistant, withPiRole } from "../helpers/config.js";
import { answerStream, seedPlanRevision, seedReviewSession } from "../helpers/plan.js";
import {
  claudeApprovalWarningEvent,
  claudeSample,
  withEventBeforeResult,
  useFakeClaudeOnPath,
  type FakeClaudeControl,
} from "../helpers/fake-claude.js";
import { codexSample, useFakeCodexRun } from "../helpers/fake-codex.js";
import { startLockHolder } from "../helpers/processes.js";
import { validReviewAnswer } from "../helpers/review.js";
import { gitOutput } from "../helpers/git.js";
import { shell, signalTasker } from "../helpers/remote-push.js";
import { realCommandPath } from "../helpers/fake-commands.js";
import { treeSnapshot, useProcessEnv } from "../helpers/temp.js";
import {
  databasePathOf,
  dayAt,
  eventsOf,
  latestTaskOf,
  lockNames,
  replaceWithVersion26Database,
  withDataRootStore,
  reviewSessionRows,
  withRawDatabase,
  eventDataOf,
} from "../helpers/store.js";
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
function callReview(target: ReviewTarget, key = target.key ?? KEY, io = captureIo()) {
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
  it("records a leftover session before the next prompt and uses its following revision as feedback", async () => {
    const target = await useReviewFixture(CONTROL);
    replaceWithVersion26Database(target.dataRoot);
    withDataRootStore(
      target.dataRoot,
      (store) => seedReviewSession(store, target.task.id, 1, { sessionId: "leftover-review-1" }),
      { now: () => new Date(dayAt(2)) },
    );
    withDataRootStore(
      target.dataRoot,
      (store) =>
        seedPlanRevision(
          store,
          target.task.id,
          { source: "refine", feedback: "Keep the recovery path covered." },
          "awaiting_work_review",
        ),
      { now: () => new Date(dayAt(3)) },
    );

    const result = await callReview(target);

    const reviews = withDataRootStore(target.dataRoot, (store) => store.listReviews(target.task.id));
    expect(result).toMatchObject({ number: 2 });
    expect(reviews).toMatchObject([
      {
        number: 1,
        revision: "",
        prompt: "",
        startedAt: dayAt(2),
        endedAt: dayAt(2),
        outcome: "failed",
        error: "tasker recorded a failed review for a session with no review row",
        findings: [],
      },
      { number: 2, outcome: "completed" },
    ]);
    expect(reviewSessionRows(target.dataRoot, target.task.id).map((row) => row.review_number)).toEqual([1, 2]);
    expect(eventsOf(target.dataRoot, KEY).filter((event) => event.type === "review")).toEqual([
      expect.objectContaining({ data: expect.objectContaining({ number: 2, findings: 1 }) }),
    ]);
    const prompt = target.claude.calls()[0].stdin;
    expect(prompt).toContain("Review 1:");
    expect(prompt).toContain("tasker recorded a failed review for a session with no review row");
    expect(prompt).toContain(
      "Plan revision v1 (refine) followed this review with this user feedback: Keep the recovery path covered.",
    );
  });

  it.each([
    ["review list", "review history read refused", "listReviews"],
    ["session read", "review session read refused", "reviewSessionCreatedAt"],
  ] as const)("does not write recovery data when the %s fails", async (_label, message, method) => {
    const target = await useReviewFixture(CONTROL);
    replaceWithVersion26Database(target.dataRoot);
    withDataRootStore(
      target.dataRoot,
      (store) => seedReviewSession(store, target.task.id, 1, { sessionId: "leftover-review-1" }),
      { now: () => new Date(dayAt(2)) },
    );

    const beforeTask = latestTaskOf(target.dataRoot, KEY);
    const beforeEvents = eventsOf(target.dataRoot, KEY);
    const beforeReviews = withDataRootStore(target.dataRoot, (store) => store.listReviews(target.task.id));
    const beforeSessions = reviewSessionRows(target.dataRoot, target.task.id);
    const beforeArtifacts = {
      artifacts: treeSnapshot(join(target.dataRoot, "artifacts")),
      prompts: treeSnapshot(join(target.dataRoot, "prompts")),
    };

    await withDataRootStore(target.dataRoot, async (store) => {
      const fault = {
        [method]: () => {
          throw new Error(message);
        },
      };
      const wrapped = Object.assign({}, store, fault) as TaskStore;
      await expect(
        reviewTask(wrapped, {
          config: target.config,
          ref: taskRefOf({ key: KEY, repoKey: REPO }),
          taskId: target.task.id,
          env: process.env,
          io: captureIo(),
        }),
      ).rejects.toThrow(message);
    });

    expect(latestTaskOf(target.dataRoot, KEY)).toEqual(beforeTask);
    expect(eventsOf(target.dataRoot, KEY)).toEqual(beforeEvents);
    expect(withDataRootStore(target.dataRoot, (store) => store.listReviews(target.task.id))).toEqual(beforeReviews);
    expect(reviewSessionRows(target.dataRoot, target.task.id)).toEqual(beforeSessions);
    expect({
      artifacts: treeSnapshot(join(target.dataRoot, "artifacts")),
      prompts: treeSnapshot(join(target.dataRoot, "prompts")),
    }).toEqual(beforeArtifacts);
    expect(target.claude.calls()).toEqual([]);
  });

  it("keeps only the completed row when a read after the completion commit throws", async () => {
    const target = await useReviewFixture(CONTROL);
    const result = await withDataRootStore(target.dataRoot, (store) => {
      const task = store.getTask(target.task.id)!;
      const wrapped: TaskStore = {
        ...store,
        getReview(id, number) {
          if (id === task.id && number === 1) throw new Error("post-commit read rejected");
          return store.getReview(id, number);
        },
      };
      return reviewTask(wrapped, {
        config: target.config,
        ref: taskRefOf({ key: KEY, repoKey: REPO }),
        taskId: task.id,
        env: process.env,
        io: captureIo(),
      });
    });

    expect(result).toMatchObject({ exitCode: 1 });
    expect(withDataRootStore(target.dataRoot, (store) => store.listReviews(target.task.id))).toMatchObject([
      { outcome: "completed", error: null },
    ]);
    expect(eventsOf(target.dataRoot, KEY).filter((event) => event.type === "review")).toHaveLength(1);
  });

  it("records an entry failure and starts the next attempt under a new number", async () => {
    const target = await useReviewFixture(CONTROL);
    withRawDatabase(databasePathOf(target.dataRoot), (db) =>
      db.exec(
        "CREATE TRIGGER reject_review_entry BEFORE INSERT ON events WHEN NEW.type = 'transition' AND json_extract(NEW.data, '$.to') = 'reviewing' BEGIN SELECT RAISE(ABORT, 'entry rejected'); END",
      ),
    );

    const failed = await callReview(target);

    withRawDatabase(databasePathOf(target.dataRoot), (db) => db.exec("DROP TRIGGER reject_review_entry"));
    expect(latestTaskOf(target.dataRoot, KEY).state).toBe("awaiting_work_review");
    expect(failed).toMatchObject({ exitCode: 1 });
    expect(reviewSessionRows(target.dataRoot, target.task.id).map((row) => row.review_number)).toEqual([1]);
    expect(withDataRootStore(target.dataRoot, (store) => store.getReview(target.task.id, 1))).toMatchObject({
      outcome: "failed",
      error: expect.stringContaining("entry rejected"),
      revision: expect.stringMatching(/^[0-9a-f]{40}$/u),
      prompt: expect.stringMatching(/^review@[0-9a-f]{12}$/u),
    });

    const next = await callReview(target);

    expect(next).toMatchObject({ number: 2 });
    expect(latestTaskOf(target.dataRoot, KEY).state).toBe("reviewed");
  });

  it("records a transcript setup failure with equal times before a provider starts", async () => {
    const target = await useReviewFixture(CONTROL);
    const transcript = reviewTranscriptPath(target.dataRoot, latestTaskOf(target.dataRoot, KEY), 1);
    mkdirSync(transcript, { recursive: true });

    await callReview(target);

    const failed = withDataRootStore(target.dataRoot, (store) => store.getReview(target.task.id, 1));
    expect(latestTaskOf(target.dataRoot, KEY).state).toBe("failed");
    expect(failed).toMatchObject({ outcome: "failed", findings: [], revision: expect.any(String) });
    expect(failed?.startedAt).toBe(failed?.endedAt);
    expect(reviewSessionRows(target.dataRoot, target.task.id)).toHaveLength(1);
    expect(target.claude.calls()).toEqual([]);
    expect(eventDataOf(target.dataRoot, KEY, "usage")).toEqual([]);
  });

  it("records a rejected provider start with its captured session metadata", async () => {
    const target = await useReviewFixture(CONTROL);
    withRawDatabase(databasePathOf(target.dataRoot), (db) =>
      db.exec(
        "CREATE TRIGGER reject_review_spawn BEFORE UPDATE OF child_pid ON run_markers WHEN NEW.child_pid IS NOT NULL BEGIN SELECT RAISE(ABORT, 'provider start rejected'); END",
      ),
    );

    await callReview(target);

    const failed = withDataRootStore(target.dataRoot, (store) => store.getReview(target.task.id, 1));
    expect(latestTaskOf(target.dataRoot, KEY).state).toBe("failed");
    expect(failed).toMatchObject({
      outcome: "failed",
      error: expect.stringContaining("provider start rejected"),
      revision: expect.stringMatching(/^[0-9a-f]{40}$/u),
      prompt: expect.stringMatching(/^review@[0-9a-f]{12}$/u),
      findings: [],
    });
    expect(reviewSessionRows(target.dataRoot, target.task.id)).toHaveLength(1);
    expect(eventDataOf(target.dataRoot, KEY, "usage")).toHaveLength(1);
  });

  it.each<[string, FakeClaudeControl, string]>([
    ["quota stop", { stream: claudeSample("quota-stop"), exitCode: 1 }, "quota_blocked"],
    [
      "quota warning",
      { stream: withEventBeforeResult(claudeApprovalWarningEvent(), answerStream(validReviewAnswer())) },
      "awaiting_quota_approval",
    ],
    ["signal", { stream: [], exec: shell(signalTasker("SIGINT")), untilStopped: true }, "interrupted"],
  ])("records a failure when stdout throws after the %s pause", async (_name, control, pause) => {
    const target = await useReviewFixture(control, _name === "quota warning" ? { repo: { overagePolicy: "ask" } } : {});
    const io = captureIo();
    io.stdout = () => {
      throw new Error("stdout broke");
    };

    await callReview(target, KEY, io);

    const task = latestTaskOf(target.dataRoot, KEY);
    const failedMove = [...eventsOf(target.dataRoot, KEY)]
      .reverse()
      .find((event) => event.type === "transition" && (event.data as { to?: string }).to === "failed");
    expect(task.state).toBe("failed");
    expect(failedMove?.data).toMatchObject({
      from: pause,
      to: "failed",
      error: expect.stringContaining("stdout broke"),
    });
    expect(withDataRootStore(target.dataRoot, (store) => store.latestReview(task.id))).toMatchObject({
      outcome: "failed",
      error: (failedMove?.data as { error?: string }).error,
      findings: [],
    });
  });

  it("passes the review answer check to the provider", async () => {
    const inputs = captureAssistantStartInputs("prepareTaskPlanModeRun");
    const target = await useReviewFixture(CONTROL);

    await callReview(target);

    expect(inputs).toHaveLength(1);
    expect(inputs[0].checkAnswer).toBe(checkReviewAnswer);
  });

  it("records the provider of the review role when each role has its own provider", async () => {
    const target = await useReviewFixture(CONTROL);
    const codex = useFakeCodexRun({ stream: codexSample("plain") });
    useProcessEnv({ PATH: [codex.binDir, process.env.PATH].join(delimiter) });
    target.config = withAssistant(target.config, REPO, mixedAssistant());

    await callReview(target);

    expect(reviewSessionRows(target.dataRoot, target.task.id)).toMatchObject([{ provider: "codex" }]);
    expect(codex.calls()).toHaveLength(1);
    expect(target.claude.calls()).toEqual([]);
  });

  it("records the trusted extension list for a new review session", async () => {
    const target = await useReviewFixture(CONTROL);
    const trustedExtensions = ["configured-review-key"];
    target.config = withPiRole(target.config, REPO, "review", { trustedExtensions });
    // The missing program makes sure that the test starts no real pi. tasker records the session before the start.
    useProcessEnv({ TASKER_PI_BIN: "/missing/pi" });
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

    await expectRefused(target, `the task of ${KEY} is in executed; tasker task review needs awaiting_work_review`);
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
      `the parent ${fixture.parent.key} of ${fixture.stacked.key} has landed; run tasker task update-branch ${fixture.stacked.key} to move the task onto main first`,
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
