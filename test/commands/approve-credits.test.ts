import { describe, expect, it } from "vitest";
import { approveCredits } from "../../src/commands/approve-credits.js";
import { transitionTask, transitionWithReopenStart } from "../../src/state/machine.js";
import { stubAssistantRuns } from "../helpers/assistant-run.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import { plannedLine, resumedLine } from "../helpers/command-output.js";
import { expectSameConfigFile } from "../helpers/config.js";
import {
  argAfter,
  claudeApprovalWarningEvent,
  claudeOverageEvent,
  TEST_SESSION_ID,
  withEventBeforeResult,
  withEventFirst,
} from "../helpers/fake-claude.js";
import { answerStream, seedReviewSession, validPlanAnswer } from "../helpers/plan.js";
import { approvedCreditsLineExpected } from "../helpers/quota.js";
import { validReviewAnswer } from "../helpers/review.js";
import { wrongStateError } from "../helpers/state-commands.js";
import {
  eventDataOf,
  latestTaskOf,
  pauseTaskFrom,
  reviewSessionRows,
  seedCreditsApprovalIn,
  withDataRootStore,
} from "../helpers/store.js";
import {
  expectCommandRefused,
  expectNoAssistantRun,
  moveTaskThrough,
  pausePlanFixtureRefine,
  pausePlanFixtureTask,
  taskBranchTipOf,
  useReopenFixture,
  usePlanFixture,
  useReviewFixture,
} from "../helpers/task-fixtures.js";
import { commitInWorktree } from "../helpers/git.js";

const KEY = "codeguru42/tasker#5";
const RESETS_AT = 1792206000;
const OLD = 1791778800;
const FEEDBACK = "Keep the loop.";
const ASK = { repo: { overagePolicy: "ask" } };

const runApprove = (key = KEY, ...extra: string[]) => runCommand(approveCredits, "approve-credits", key, ...extra);

describe("tasker task approve-credits", () => {
  describe("a refusal before any write", () => {
    it("refuses a task in a state that approve-credits does not accept", async () => {
      const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
      withDataRootStore(fixture.started.dataRoot, (store) =>
        moveTaskThrough(store, store.findLatestTask(fixture.started.repoKey, KEY)!.id, [
          "planning",
          "awaiting_plan_review",
          "approved",
          "executing",
          "executed",
        ]),
      );

      await expectCommandRefused(
        fixture.started,
        () => runApprove(),
        `${wrongStateError("executed", KEY, "approve-credits", "quota_blocked or awaiting_quota_approval")}\n`,
      );

      expectNoAssistantRun(fixture);
    });

    it("refuses a stop at a subscription limit", async () => {
      const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
      pausePlanFixtureTask(fixture, "planning", "quota_blocked", { cause: "rate_limit", resetsAt: RESETS_AT });

      await expectCommandRefused(
        fixture.started,
        () => runApprove(),
        `the task of ${KEY} stopped at a subscription limit, and paid usage cannot continue it; run tasker task resume ${KEY} after the reset\n`,
      );

      expectNoAssistantRun(fixture);
    });

    it("refuses a stop at the overage boundary that named no window", async () => {
      const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
      pausePlanFixtureTask(fixture, "planning", "quota_blocked", { cause: "overage" });

      await expectCommandRefused(
        fixture.started,
        () => runApprove(),
        `the task of ${KEY} stopped at the overage boundary, but the stop named no window, so an approval cannot hold; run tasker task resume ${KEY} after the reset\n`,
      );

      expectNoAssistantRun(fixture);
    });

    it("refuses a warning pause after a refine with no step", async () => {
      const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
      pausePlanFixtureRefine(fixture, "accepted", "awaiting_quota_approval");

      await expectCommandRefused(
        fixture.started,
        () => runApprove(),
        `the task of ${KEY} was paused from refining; tasker task approve-credits has no step for it\n`,
      );

      expectNoAssistantRun(fixture);
    });

    it("refuses an overage stop after a refine with no step", async () => {
      const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
      pausePlanFixtureRefine(fixture, "accepted", "quota_blocked", { cause: "overage", resetsAt: RESETS_AT });

      await expectCommandRefused(
        fixture.started,
        () => runApprove(),
        `the task of ${KEY} was paused from refining; tasker task approve-credits has no step for it\n`,
      );

      expectNoAssistantRun(fixture);
    });
  });

  it("approves the window of a warning pause, runs the plan again and does not pause", async () => {
    const fixture = await usePlanFixture(
      { stream: withEventBeforeResult(claudeApprovalWarningEvent(), answerStream(validPlanAnswer())) },
      ASK,
    );
    const { dataRoot } = fixture.started;
    pausePlanFixtureTask(fixture, "planning", "awaiting_quota_approval", { utilization: 0.95, resetsAt: RESETS_AT });

    const result = await runApprove();

    expect(result.code).toBe(0);
    expect(
      result.out.startsWith(
        approvedCreditsLineExpected(KEY, RESETS_AT) + resumedLine(KEY, "planning", "workspace_ready"),
      ),
    ).toBe(true);
    expect(result.out).toContain(plannedLine(KEY, 1));
    expect(eventDataOf(dataRoot, KEY, "credits_approved")).toEqual([{ resetsAt: RESETS_AT }]);
    const calls = fixture.claude.calls();
    expect(calls).toHaveLength(1);
    expect(argAfter(calls[0].argv, "--resume")).toBe(TEST_SESSION_ID);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_plan_review");
  });

  it("records no event for a warning pause that named no window", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    const { dataRoot } = fixture.started;
    pausePlanFixtureTask(fixture, "planning", "awaiting_quota_approval");

    const result = await runApprove();

    expect(result.code).toBe(0);
    expect(
      result.out.startsWith(approvedCreditsLineExpected(KEY) + resumedLine(KEY, "planning", "workspace_ready")),
    ).toBe(true);
    expect(result.out).toContain(plannedLine(KEY, 1));
    expect(eventDataOf(dataRoot, KEY, "credits_approved")).toEqual([]);
  });

  it("continues a stop at the overage boundary under decline", async () => {
    const fixture = await usePlanFixture({
      stream: withEventFirst(claudeOverageEvent(), answerStream(validPlanAnswer())),
    });
    const { dataRoot } = fixture.started;
    pausePlanFixtureTask(fixture, "planning", "quota_blocked", { cause: "overage", resetsAt: RESETS_AT });

    const result = await runApprove();

    expect(result.code).toBe(0);
    expect(eventDataOf(dataRoot, KEY, "credits_approved")).toEqual([{ resetsAt: RESETS_AT }]);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_plan_review");
  });

  it("records the approval and starts a review session with the values of the override options", async () => {
    const inputs = stubAssistantRuns("prepareTaskPlanModeRun", validReviewAnswer());
    const work = await useReviewFixture({ stream: [] });
    withDataRootStore(work.dataRoot, (store) => {
      seedReviewSession(store, work.task.id, 1);
      pauseTaskFrom(store, work.task.id, "reviewing", "awaiting_quota_approval", {
        utilization: 0.95,
        resetsAt: RESETS_AT,
      });
    });

    const result = await expectSameConfigFile(work.configPath, () => runApprove(KEY, "--effort", "low"));

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(eventDataOf(work.dataRoot, KEY, "credits_approved")).toEqual([{ resetsAt: RESETS_AT }]);
    const rows = reviewSessionRows(work.dataRoot, work.task.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ review_number: 1, provider: "claude", model: "opus", effort: "low" });
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({ role: "review", effort: "low" });
  });

  it("refuses override options for a pause from planning and records no approval", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()) });
    pausePlanFixtureTask(fixture, "planning", "awaiting_quota_approval", { utilization: 0.95, resetsAt: RESETS_AT });

    await expectCommandRefused(
      fixture.started,
      () => runApprove(KEY, "--effort", "low"),
      `tasker task approve-credits cannot use --effort: the run continues the plan session of ${KEY}\n`,
    );

    expect(eventDataOf(fixture.started.dataRoot, KEY, "credits_approved")).toEqual([]);
    expectNoAssistantRun(fixture);
  });

  it("lets a later approval replace an earlier one", async () => {
    const fixture = await usePlanFixture(
      { stream: withEventBeforeResult(claudeApprovalWarningEvent(), answerStream(validPlanAnswer())) },
      ASK,
    );
    const { dataRoot } = fixture.started;
    pausePlanFixtureTask(fixture, "planning", "awaiting_quota_approval", { utilization: 0.95, resetsAt: RESETS_AT });
    seedCreditsApprovalIn(dataRoot, latestTaskOf(dataRoot, KEY).id, OLD);

    const result = await runApprove();

    expect(result.code).toBe(0);
    expect(eventDataOf(dataRoot, KEY, "credits_approved")).toEqual([{ resetsAt: OLD }, { resetsAt: RESETS_AT }]);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_plan_review");
  });

  it.each(["accepted", "pushed", "in_peer_review"] as const)(
    "restores and reopens a stopped task from %s after credit approval",
    async (origin) => {
      const fixture = await useReopenFixture({ stream: answerStream(validPlanAnswer()) }, origin);
      const { dataRoot, worktree, env } = fixture.started;
      const startHead = await taskBranchTipOf({ clone: fixture.started.clone, env, task: fixture.task });
      withDataRootStore(dataRoot, (store) => {
        transitionWithReopenStart(store, fixture.task.id, startHead, FEEDBACK);
        transitionTask(store, fixture.task.id, "awaiting_quota_approval", { utilization: 0.95, resetsAt: RESETS_AT });
      });
      await commitInWorktree(worktree, env, { file: "credit-recovery.txt" });

      const result = await runApprove();

      expect(result.code).toBe(0);
      expect(result.out).toContain(`reopened ${KEY} as revision v2\n`);
      expect(result.out).toContain("state: awaiting_plan_review\n");
      expect(fixture.claude.calls()).toHaveLength(1);
      expect(fixture.claude.calls()[0].stdin).toContain(`<feedback>${FEEDBACK}</feedback>`);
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
      expect(await taskBranchTipOf({ clone: fixture.started.clone, env, task: fixture.task })).toBe(startHead);
    },
  );

  it("keeps the approval when the next command fails", async () => {
    const fixture = await usePlanFixture({ stream: answerStream(validPlanAnswer()), exitCode: 1, stderr: "boom" }, ASK);
    const { dataRoot } = fixture.started;
    pausePlanFixtureTask(fixture, "planning", "awaiting_quota_approval", { utilization: 0.95, resetsAt: RESETS_AT });

    const result = await runApprove();

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/^planning failed: .+\n$/);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
    expect(eventDataOf(dataRoot, KEY, "credits_approved")).toEqual([{ resetsAt: RESETS_AT }]);
  });

  it("prints the description of the command and of its repo option for --help", async () => {
    const { code, help } = await runHelp(approveCredits, "approve-credits");

    expect(code).toBe(0);
    expect(help).toContain(
      "Continue a task in awaiting_quota_approval, or in quota_blocked at the overage boundary, approve paid usage in its quota window, and run the same command again",
    );
    expect(help).toContain("Use the repo with this key when two repos share the project of the issue");
  });
});
