import { describe, expect, it } from "vitest";
import { approveCredits } from "../../src/commands/approve-credits.js";
import { accept } from "../../src/commands/accept.js";
import { markLanded } from "../../src/commands/mark-landed.js";
import { execute } from "../../src/commands/execute.js";
import { merge } from "../../src/commands/merge.js";
import { push } from "../../src/commands/push.js";
import { openPr } from "../../src/commands/open-pr.js";
import { refine } from "../../src/commands/refine.js";
import { resume } from "../../src/commands/resume.js";
import { retry } from "../../src/commands/retry.js";
import { review } from "../../src/commands/review.js";
import { updateBranch } from "../../src/commands/update-branch.js";
import { verify } from "../../src/commands/verify.js";
import { runCommand } from "../helpers/cli.js";
import { installForgeGh, openPrTokenAnswer, OPEN_PR_FORGE_ACCOUNT } from "../helpers/forge-gh.js";
import { copyCloneBranchToOrigin, gitOutput } from "../helpers/git.js";
import { answerStream, turnResultStream, validPlanAnswer } from "../helpers/plan.js";
import { validReviewAnswer } from "../helpers/review.js";
import { failTaskFrom, latestTaskOf, pauseTaskFrom, placeTask, withDataRootStore } from "../helpers/store.js";
import {
  dropParent,
  expectCommandRefused,
  expectNoAssistantRun,
  landAndDropParent,
  landParent,
  useStackedPlanTasks,
  useStackedTasks,
  type StackedPlanTasks,
  type StackedTasks,
} from "../helpers/task-fixtures.js";

const REPO = "codeguru42/tasker";
const PARENT = "codeguru42/tasker#5";
const STACKED = "codeguru42/tasker#6";

const NOT_LANDED = `the parent ${PARENT} of ${STACKED} has not landed; land the parent first, then run tasker task update-branch ${STACKED}\n`;
const LANDED = `the parent ${PARENT} of ${STACKED} has landed; run tasker task update-branch ${STACKED} to move the task onto main first\n`;
const CANCELLED = `the parent ${PARENT} of ${STACKED} is cancelled; ${STACKED} cannot land on it\n`;

const run = (command: typeof merge, name: string) => () => runCommand(command, name, STACKED, "--repo", REPO);

describe("tasker task merge for a stacked task", () => {
  const runIt = run(merge, "merge");

  // Expects a refusal that changes nothing and leaves main on origin where it was.
  async function expectRefused(fixture: StackedTasks, error: string): Promise<void> {
    const head = await fixture.origin.branchHead("main");
    await expectCommandRefused({ dataRoot: fixture.dataRoot, key: STACKED }, runIt, error);
    expect(await fixture.origin.branchHead("main")).toBe(head);
  }

  it("refuses a stacked task while its parent is in flight", async () => {
    const fixture = await useStackedTasks();
    withDataRootStore(fixture.dataRoot, (store) => placeTask(store, fixture.stacked.task.id, "accepted"));

    await expectRefused(fixture, NOT_LANDED);
  });

  it("refuses a stacked task with no own commit while its parent is in flight", async () => {
    const fixture = await useStackedTasks({ stackedCommit: false });
    withDataRootStore(fixture.dataRoot, (store) => placeTask(store, fixture.stacked.task.id, "accepted"));

    await expectRefused(fixture, NOT_LANDED);
  });

  it("refuses a stacked task after its parent landed", async () => {
    const fixture = await useStackedTasks();
    withDataRootStore(fixture.dataRoot, (store) => placeTask(store, fixture.stacked.task.id, "accepted"));
    await landAndDropParent(fixture);

    await expectRefused(fixture, LANDED);
  });

  it("refuses a stacked task whose parent is cancelled", async () => {
    const fixture = await useStackedTasks();
    withDataRootStore(fixture.dataRoot, (store) => {
      placeTask(store, fixture.stacked.task.id, "accepted");
      placeTask(store, fixture.parent.task.id, "cancelled");
    });

    await expectRefused(fixture, CANCELLED);
  });
});

describe("tasker task open-pr for a stacked task", () => {
  it("refuses a task whose parent landed", async () => {
    const gh = installForgeGh([], "tasker-stacked-open-pr-gh-");
    const fixture = await useStackedTasks({
      repo: { forge: { provider: "github", account: OPEN_PR_FORGE_ACCOUNT } },
    });
    withDataRootStore(fixture.dataRoot, (store) => placeTask(store, fixture.stacked.task.id, "pushed"));
    await landParent(fixture, ["accepted", "landed"]);

    await expectCommandRefused(
      { dataRoot: fixture.dataRoot, key: STACKED },
      () => runCommand(openPr, "open-pr", STACKED, "--repo", REPO),
      LANDED,
    );

    expect(gh.calls()).toEqual([]);
    expect(latestTaskOf(fixture.dataRoot, STACKED).state).toBe("pushed");
  });
});

describe("tasker task push for a stacked task whose parent landed", () => {
  it("publishes the task but keeps it in pushed", async () => {
    const gh = installForgeGh([openPrTokenAnswer()], "tasker-stacked-push-gh-");
    const fixture = await useStackedTasks({
      repo: { forge: { provider: "github", account: OPEN_PR_FORGE_ACCOUNT } },
    });
    const revision = await gitOutput({ cwd: fixture.stacked.worktree }, fixture.env, "rev-parse", "HEAD");
    withDataRootStore(fixture.dataRoot, (store) => {
      placeTask(store, fixture.stacked.task.id, "accepted");
      store.updateTask(fixture.stacked.task.id, { acceptedRevision: revision, prNumber: 12 });
    });
    await landParent(fixture, ["accepted", "landed"]);

    const result = await run(push, "push")();

    expect(result.code, result.err).toBe(0);
    expect(result.out).toContain(`${LANDED.trimEnd()}, so the task stays in pushed`);
    expect(latestTaskOf(fixture.dataRoot, STACKED).state).toBe("pushed");
    expect(gh.calls()).toEqual([]);
  });
});

describe("tasker task mark-landed for a stacked task", () => {
  const runIt = run(markLanded, "mark-landed");
  const runWithoutTests = () => runCommand(markLanded, "mark-landed", STACKED, "--repo", REPO, "--skip-landing-tests");

  async function expectLanded(fixture: StackedTasks, runMarkLanded: typeof runIt): Promise<void> {
    const head = await fixture.origin.branchHead("main");
    const result = await runMarkLanded();
    expect(result.code, result.err).toBe(0);
    expect(latestTaskOf(fixture.dataRoot, STACKED).state).toBe("landed");
    expect(await fixture.origin.branchHead("main")).toBe(head);
  }

  // No stacked guard applies to the command. These tests skip the landing tests to show only that.
  const expectDeclaredLanded = (fixture: StackedTasks) => expectLanded(fixture, runWithoutTests);

  // The stacked task in accepted, with its PR merged into the branch of the parent on origin.
  async function useMergedIntoParent(): Promise<StackedTasks> {
    const fixture = await useStackedTasks();
    withDataRootStore(fixture.dataRoot, (store) => placeTask(store, fixture.stacked.task.id, "accepted"));
    for (const { branch } of [fixture.parent, fixture.stacked]) {
      await copyCloneBranchToOrigin({ origin: fixture.origin.path, clone: fixture.clone, branch, env: fixture.env });
    }
    await fixture.origin.addMerge(fixture.parent.branch, fixture.stacked.branch);
    return fixture;
  }

  it("finds the work on the parent branch on origin when the local parent branch did not move", async () => {
    await expectLanded(await useMergedIntoParent(), runIt);
  });

  it("finds the work on the parent branch on origin when the local parent branch is gone", async () => {
    const fixture = await useMergedIntoParent();
    await dropParent(fixture);

    await expectLanded(fixture, runIt);
  });

  it("refuses when the parent branch is gone from the clone and from origin", async () => {
    const fixture = await useStackedTasks();
    withDataRootStore(fixture.dataRoot, (store) => placeTask(store, fixture.stacked.task.id, "accepted"));
    await landAndDropParent(fixture);
    const { branch } = fixture.parent;

    await expectCommandRefused(
      { dataRoot: fixture.dataRoot, key: STACKED },
      runIt,
      `cannot test the landing of ${STACKED}: no base tip exists: refs/heads/${branch}, refs/remotes/origin/${branch}; to skip the tests, use --skip-landing-tests\n`,
    );
  });

  it("marks a stacked task landed while its parent is in flight", async () => {
    const fixture = await useStackedTasks();
    withDataRootStore(fixture.dataRoot, (store) => placeTask(store, fixture.stacked.task.id, "accepted"));

    await expectDeclaredLanded(fixture);
  });

  it("marks a stacked task landed with no own commit while its parent is in flight", async () => {
    const fixture = await useStackedTasks({ stackedCommit: false });
    withDataRootStore(fixture.dataRoot, (store) => placeTask(store, fixture.stacked.task.id, "accepted"));

    await expectDeclaredLanded(fixture);
  });

  it("marks a stacked task landed after its parent landed", async () => {
    const fixture = await useStackedTasks();
    withDataRootStore(fixture.dataRoot, (store) => placeTask(store, fixture.stacked.task.id, "accepted"));
    await landAndDropParent(fixture);

    await expectDeclaredLanded(fixture);
  });

  it("marks a stacked task landed when its parent is cancelled", async () => {
    const fixture = await useStackedTasks();
    withDataRootStore(fixture.dataRoot, (store) => {
      placeTask(store, fixture.stacked.task.id, "accepted");
      placeTask(store, fixture.parent.task.id, "cancelled");
    });

    await expectDeclaredLanded(fixture);
  });
});

describe("tasker task merge after tasker task update-branch", () => {
  it("lands a stacked task after update-branch moved it", async () => {
    const fixture = await useStackedTasks();
    withDataRootStore(fixture.dataRoot, (store) => placeTask(store, fixture.stacked.task.id, "awaiting_work_review"));
    const accepted = await runCommand(accept, "accept", STACKED, "--repo", REPO);
    expect(accepted.code).toBe(0);
    await landParent(fixture, ["accepted", "landed"]);

    await expectCommandRefused({ dataRoot: fixture.dataRoot, key: STACKED }, run(merge, "merge"), LANDED);
    const moved = await runCommand(updateBranch, "update-branch", STACKED, "--repo", REPO);
    expect(moved.code).toBe(0);
    const result = await run(merge, "merge")();

    expect(result.code).toBe(0);
    const tip = await gitOutput({ cwd: fixture.stacked.worktree }, fixture.env, "rev-parse", "HEAD");
    expect(await fixture.origin.branchHead("main")).toBe(tip);
    expect(latestTaskOf(fixture.dataRoot, STACKED).state).toBe("landed");
  });
});

interface MovedBaseRow {
  name: string;
  // The state that the stacked task starts in. The plan of the task has v1 in every case.
  from: "awaiting_plan_review" | "approved" | "executed" | "awaiting_work_review";
  stream: string[];
  run: () => Promise<{ code: number; out: string; err: string }>;
  // The state of the task after a run that the guard lets through.
  after: string;
}

const MOVED_BASE_ROWS: MovedBaseRow[] = [
  {
    name: "accept",
    from: "awaiting_work_review",
    stream: [],
    run: () => runCommand(accept, "accept", STACKED, "--repo", REPO),
    after: "accepted",
  },
  {
    name: "review",
    from: "awaiting_work_review",
    stream: answerStream(validReviewAnswer()),
    run: () => runCommand(review, "review", STACKED, "--repo", REPO),
    after: "reviewed",
  },
  {
    name: "review with feedback",
    from: "awaiting_work_review",
    stream: answerStream(validPlanAnswer()),
    run: () => runCommand(review, "review", STACKED, "Change the plan.", "--repo", REPO),
    after: "awaiting_plan_review",
  },
  {
    name: "refine with feedback",
    from: "awaiting_plan_review",
    stream: answerStream(validPlanAnswer()),
    run: () => runCommand(refine, "refine", STACKED, "Change the plan.", "--repo", REPO),
    after: "awaiting_plan_review",
  },
  {
    name: "execute",
    from: "approved",
    stream: turnResultStream("done"),
    run: () => runCommand(execute, "execute", STACKED, "--repo", REPO),
    after: "executed",
  },
  {
    name: "verify",
    from: "executed",
    stream: [],
    run: () => runCommand(verify, "verify", STACKED, "--repo", REPO),
    after: "awaiting_work_review",
  },
];

// Gives the stacked task its plan, approves v1 for a state after the plan, and places the task in row.from.
async function stackedAt(row: MovedBaseRow): Promise<StackedPlanTasks> {
  const fixture = await useStackedPlanTasks(
    { stream: row.stream },
    { repo: { verify: { commands: ["true"], env: [] } } },
  );
  withDataRootStore(fixture.dataRoot, (store) => {
    if (row.from !== "awaiting_plan_review") store.approvePlanRevision(fixture.stacked.task.id, 1, "approved");
    if (row.from !== "awaiting_plan_review" && row.from !== "approved") {
      placeTask(store, fixture.stacked.task.id, row.from);
    }
  });
  return fixture;
}

describe.each(MOVED_BASE_ROWS)("tasker $name for a stacked task", (row) => {
  it("refuses a task whose parent landed", async () => {
    const fixture = await stackedAt(row);
    await landAndDropParent(fixture);

    await expectCommandRefused({ dataRoot: fixture.dataRoot, key: STACKED }, row.run, LANDED);

    expectNoAssistantRun({ claude: fixture.claude, started: fixture });
  });

  it("still runs while the parent is in flight", async () => {
    const fixture = await stackedAt(row);

    const result = await row.run();

    expect(result.code).toBe(0);
    expect(latestTaskOf(fixture.dataRoot, STACKED).state).toBe(row.after);
  });
});

describe("tasker task accept for a stacked task whose parent is cancelled", () => {
  it("still accepts the task", async () => {
    const fixture = await useStackedTasks();
    withDataRootStore(fixture.dataRoot, (store) => {
      placeTask(store, fixture.stacked.task.id, "awaiting_work_review");
      placeTask(store, fixture.parent.task.id, "cancelled");
    });

    const result = await runCommand(accept, "accept", STACKED, "--repo", REPO);

    expect(result.code).toBe(0);
    expect(latestTaskOf(fixture.dataRoot, STACKED).state).toBe("accepted");
  });
});

describe("a command that moves the task and then runs the next command", () => {
  const cases = [
    {
      name: "retry",
      args: ["retry"],
      command: retry,
      out: `retried ${STACKED}: failed in executing, back in approved\n`,
      prepare: (store: Parameters<typeof failTaskFrom>[0], id: number) => failTaskFrom(store, id, "executing"),
    },
    {
      name: "resume",
      args: ["resume"],
      command: resume,
      out: `resumed ${STACKED}: paused in executing, back in approved\n`,
      prepare: (store: Parameters<typeof failTaskFrom>[0], id: number) =>
        pauseTaskFrom(store, id, "executing", "interrupted"),
    },
    {
      name: "approve-credits",
      args: ["approve-credits"],
      command: approveCredits,
      out: undefined,
      prepare: (store: Parameters<typeof failTaskFrom>[0], id: number) =>
        pauseTaskFrom(store, id, "executing", "awaiting_quota_approval"),
    },
  ];

  it.each(cases)("tasker $name leaves the task in approved when the guard refuses the next command", async (item) => {
    const fixture = await useStackedPlanTasks({ stream: turnResultStream("done") });
    withDataRootStore(fixture.dataRoot, (store) => {
      store.approvePlanRevision(fixture.stacked.task.id, 1, "approved");
      item.prepare(store, fixture.stacked.task.id);
    });
    await landAndDropParent(fixture);

    const result = await runCommand(item.command, item.args[0], STACKED, "--repo", REPO);

    expect(result.code).toBe(1);
    if (item.out !== undefined) expect(result.out).toBe(item.out);
    expect(result.err).toBe(LANDED);
    expect(latestTaskOf(fixture.dataRoot, STACKED).state).toBe("approved");
    expectNoAssistantRun({ claude: fixture.claude, started: fixture });
  });
});
