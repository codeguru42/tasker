import { renameSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { markLanded } from "../../src/commands/mark-landed.js";
import { finish } from "../../src/commands/finish.js";
import { taskLockName } from "../../src/store/locks.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import { readArgLog } from "../helpers/fake-commands.js";
import { installForgeGh, OPEN_PR_FORGE_ACCOUNT } from "../helpers/forge-gh.js";
import { useFakeClaudeOnPath } from "../helpers/fake-claude.js";
import { gitRecorderEnv, gitRefusingEnv } from "../helpers/git.js";
import { startLockHolder } from "../helpers/processes.js";
import {
  databasePathOf,
  eventsOf,
  latestTaskOf,
  readRunMarker,
  rejectMarkedLandedEvent,
  seedTasks,
  withDataRootStore,
} from "../helpers/store.js";
import {
  useLocalBase,
  expectCommandRefused,
  landAcceptedTask,
  moveTaskThrough,
  seedAcceptedTask,
  useAcceptedTask,
  usePeerReviewTask,
  expectNoAssistantRun,
  useStartFixture,
  useWorkReviewTask,
  type AcceptedTask,
  type StartFixture,
} from "../helpers/task-fixtures.js";
import { useProcessEnv } from "../helpers/temp.js";
import { wrongStateError } from "../helpers/state-commands.js";
import { failTask } from "../../src/state/machine.js";

const KEY = "codeguru42/tasker#5";
const REPO = "codeguru42/tasker";
const NEEDS = "accepted, pushed or in_peer_review";

const SKIP = "--skip-landing-tests";
const SKIP_HINT = `; to skip the tests, use ${SKIP}`;
const NOT_ON_BASE = `no test finds the work of ${KEY} on main; tasker task mark-landed needs work that landed on the base branch${SKIP_HINT}\n`;

const runMarkLanded = (issueKey = KEY, ...options: string[]) =>
  runCommand(markLanded, "mark-landed", issueKey, "--repo", REPO, ...options);
const runWithoutTests = () => runMarkLanded(KEY, SKIP);

// Runs mark-landed and expects a refusal that changes nothing.
const expectRefused = async (fixture: Pick<StartFixture, "dataRoot">, error: string | RegExp) => {
  const beforeTask = latestTaskOf(fixture.dataRoot, KEY);
  const beforeEvents = eventsOf(fixture.dataRoot, KEY);
  const beforeMarker = readRunMarker(databasePathOf(fixture.dataRoot), beforeTask.id);
  await expectCommandRefused({ dataRoot: fixture.dataRoot, key: KEY }, () => runMarkLanded(), error);
  expect(latestTaskOf(fixture.dataRoot, KEY)).toEqual(beforeTask);
  expect(eventsOf(fixture.dataRoot, KEY)).toEqual(beforeEvents);
  expect(readRunMarker(databasePathOf(fixture.dataRoot), beforeTask.id)).toEqual(beforeMarker);
};

const expectSparseLanding = (
  dataRoot: string,
  taskId: number,
  before: ReturnType<typeof latestTaskOf>,
  events: ReturnType<typeof eventsOf>,
  marker: ReturnType<typeof readRunMarker>,
) => {
  const after = latestTaskOf(dataRoot, KEY);
  expect(after).toMatchObject({ ...before, state: "landed", updatedAt: expect.any(String) });
  expect(after.prNumber).toBe(before.prNumber);
  expect(eventsOf(dataRoot, KEY).slice(0, events.length)).toEqual(events);
  expect(eventsOf(dataRoot, KEY).slice(events.length)).toEqual([
    { type: "marked_landed", data: { from: "accepted", to: "landed" } },
  ]);
  expect(readRunMarker(databasePathOf(dataRoot), taskId)).toEqual(marker);
};

// Each state that mark-landed accepts: the states after accepted, and whether the last one then fails.
const STATES: { from: string; states: Parameters<typeof moveTaskThrough>[2]; fails?: boolean }[] = [
  { from: "accepted", states: [] },
  { from: "pushed", states: ["pushing", "pushed"] },
  { from: "in_peer_review", states: ["pushing", "pushed", "opening_pr", "in_peer_review"] },
  { from: "failed", states: ["pushing", "pushed", "opening_pr"], fails: true },
];

// Runs run for the accepted task after a move to the state of the row, and expects the landing: the output, the event,
// no run marker, no new gh call, no assistant run and the same head of main on origin. It gives the git calls of run.
const expectMarkedFrom = async (
  accepted: AcceptedTask,
  { from, states, fails }: (typeof STATES)[number],
  run: typeof runMarkLanded,
): Promise<string[][]> => {
  withDataRootStore(accepted.dataRoot, (store) => {
    moveTaskThrough(store, accepted.task.id, states);
    if (fails === true) failTask(store, accepted.task.id, "forge unavailable");
  });
  const head = await accepted.origin.branchHead("main");
  const recorder = gitRecorderEnv(accepted.origin.dir, process.env);
  useProcessEnv(recorder.env);
  const claude = useFakeClaudeOnPath({});
  const before = eventsOf(accepted.dataRoot, KEY);
  const ghCalls = accepted.gh.calls();

  const result = await run();
  const gitCalls = readArgLog(recorder.log);

  expect(result).toEqual({ code: 0, out: `marked ${KEY} landed\n`, err: "" });
  expect(accepted.gh.calls()).toEqual(ghCalls);
  expectNoAssistantRun({ claude, started: { dataRoot: accepted.dataRoot } });
  expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("landed");
  const events = eventsOf(accepted.dataRoot, KEY);
  expect(events.slice(0, before.length)).toEqual(before);
  expect(events.slice(before.length)).toEqual([{ type: "marked_landed", data: { from, to: "landed" } }]);
  expect(await accepted.origin.branchHead("main")).toBe(head);
  expect(readRunMarker(databasePathOf(accepted.dataRoot), accepted.task.id)).toBeUndefined();
  return gitCalls;
};

describe("tasker task mark-landed", () => {
  it.each(STATES)("marks work on the base landed from $from after a fetch", async (row) => {
    const accepted = await useAcceptedTask();
    await landAcceptedTask(accepted);

    const gitCalls = await expectMarkedFrom(accepted, row, () => runMarkLanded());

    expect(gitCalls.filter((args) => args.includes("fetch"))).toHaveLength(1);
  });

  it.each(STATES)("skips the tests and makes no git call from $from with the option", async (row) => {
    const accepted = await useAcceptedTask();

    expect(await expectMarkedFrom(accepted, row, runWithoutTests)).toEqual([]);
  });

  it("lets finish complete a task after mark-landed handles an opening-pr failure", async () => {
    const accepted = await useAcceptedTask();
    withDataRootStore(accepted.dataRoot, (store) => {
      moveTaskThrough(store, accepted.task.id, ["pushing", "pushed", "opening_pr"]);
      failTask(store, accepted.task.id, "forge unavailable");
    });

    expect((await runWithoutTests()).code).toBe(0);
    const finished = await runCommand(finish, "finish", KEY, "--repo", REPO);

    expect(finished.code).toBe(0);
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("finished");
  });

  it("marks landed when the base is a local branch of the clone", async () => {
    const accepted = await useAcceptedTask();
    await useLocalBase(accepted, accepted.revision);
    const head = await accepted.origin.branchHead("main");

    const result = await runMarkLanded();

    expect(result.code).toBe(0);
    expect(latestTaskOf(accepted.dataRoot, KEY).state).toBe("landed");
    expect(eventsOf(accepted.dataRoot, KEY).at(-1)?.data).toEqual({ from: "accepted", to: "landed" });
    expect(await accepted.origin.branchHead("main")).toBe(head);
  });

  it("refuses work that is not on the base", async () => {
    const accepted = await useAcceptedTask();
    await accepted.origin.addCommit("main");

    await expectRefused(accepted, NOT_ON_BASE);
  });

  it("refuses a task in in_peer_review whose PR did not merge, with no forge call", async () => {
    const reviewed = await usePeerReviewTask({
      repo: { forge: { provider: "github", account: OPEN_PR_FORGE_ACCOUNT } },
    });
    const forge = installForgeGh([], "tasker-mark-landed-forge-");
    const ghCalls = reviewed.gh.calls();
    expect(reviewed.task.prNumber).toBe(reviewed.prNumber);

    await expectRefused(reviewed, NOT_ON_BASE);

    expect(forge.calls()).toEqual([]);
    expect(reviewed.gh.calls()).toEqual(ghCalls);
  });

  it("refuses when the fetch fails, and lands with the option", async () => {
    const accepted = await useAcceptedTask();
    await landAcceptedTask(accepted);
    renameSync(accepted.origin.path, `${accepted.origin.path}-moved`);

    await expectRefused(
      accepted,
      new RegExp(`^cannot test the landing of ${KEY}: git fetch failed .*${SKIP_HINT}\\n$`, "s"),
    );
    expect(await runWithoutTests()).toEqual({ code: 0, out: `marked ${KEY} landed\n`, err: "" });
  });

  describe("with a git that refuses merge-tree", () => {
    const useRefusedMergeTree = async () => {
      const accepted = await useAcceptedTask();
      useProcessEnv({ PATH: gitRefusingEnv(accepted.origin.dir, process.env, "merge-tree").PATH });
      return accepted;
    };

    it("lands work on the base", async () => {
      const accepted = await useRefusedMergeTree();
      await landAcceptedTask(accepted);

      expect(await runMarkLanded()).toEqual({ code: 0, out: `marked ${KEY} landed\n`, err: "" });
    });

    it("names the git error when no test finds the work", async () => {
      const accepted = await useRefusedMergeTree();

      await expectRefused(
        accepted,
        `${NOT_ON_BASE}a test gave no answer: git merge-tree failed with exit code 129: usage: git merge-tree\n`,
      );
    });
  });

  it.each([
    ["branch", {}, null],
    ["base", { branch: "tasker/five" }, "tasker/five"],
  ])("refuses a sparse accepted task with no %s, and lands it with the option", async (missing, extra, branch) => {
    const fixture = await useStartFixture();
    const task = seedAcceptedTask(fixture, extra);
    const before = latestTaskOf(fixture.dataRoot, KEY);
    expect(before).toMatchObject({
      branch,
      base: null,
      worktreePath: null,
      acceptedRevision: null,
      publishedRevision: null,
    });
    const events = eventsOf(fixture.dataRoot, KEY);
    const marker = readRunMarker(databasePathOf(fixture.dataRoot), task.id);

    await expectRefused(
      fixture,
      `cannot test the landing of ${KEY}: the task of ${KEY} has no ${missing}${SKIP_HINT}\n`,
    );
    expect(await runWithoutTests()).toEqual({ code: 0, out: `marked ${KEY} landed\n`, err: "" });
    expectSparseLanding(fixture.dataRoot, task.id, before, events, marker);
  });

  describe("refusals", () => {
    it.each([
      ["another failure origin", "accepted"],
      ["no valid failure origin", undefined],
    ])("does not write for %s", async (_label, origin) => {
      const fixture = await useStartFixture();
      seedTasks(fixture.dataRoot, [
        {
          issueKey: KEY,
          repoKey: REPO,
          state: origin ?? "failed",
          at: "2026-01-01T00:00:00.000Z",
          ...(origin === undefined ? {} : { failWith: "other failure" }),
        },
      ]);

      await expectRefused(fixture, `${wrongStateError("failed", KEY, "mark-landed", NEEDS)}\n`);
    });

    it("refuses a task in another state", async () => {
      const work = await useWorkReviewTask();

      await expectRefused(work, `${wrongStateError("awaiting_work_review", KEY, "mark-landed", NEEDS)}\n`);
    });

    it("refuses a live task in a spawning state without changing its marker", async () => {
      const fixture = await useStartFixture();
      const [task] = seedTasks(fixture.dataRoot, [
        { issueKey: KEY, repoKey: REPO, state: "pushing", at: "2026-01-01T00:00:00.000Z" },
      ]);
      const before = latestTaskOf(fixture.dataRoot, KEY);
      const events = eventsOf(fixture.dataRoot, KEY);
      const marker = readRunMarker(databasePathOf(fixture.dataRoot), task.id);
      const result = await runMarkLanded();
      expect(result.code).toBe(1);
      expect(result.err).toContain(wrongStateError("pushing", KEY, "mark-landed", NEEDS));
      expect(latestTaskOf(fixture.dataRoot, KEY)).toEqual(before);
      expect(eventsOf(fixture.dataRoot, KEY)).toEqual(events);
      expect(readRunMarker(databasePathOf(fixture.dataRoot), task.id)).toEqual(marker);
    });

    it("does not write when task lookup fails", async () => {
      const fixture = await useStartFixture({ issues: [{ project: REPO, number: 6 }] });
      const [task] = seedTasks(fixture.dataRoot, [
        { issueKey: "codeguru42/tasker#6", repoKey: REPO, state: "accepted", at: "2026-01-01T00:00:00.000Z" },
      ]);
      const before = latestTaskOf(fixture.dataRoot, "codeguru42/tasker#6");
      const events = eventsOf(fixture.dataRoot, "codeguru42/tasker#6");
      const marker = readRunMarker(databasePathOf(fixture.dataRoot), task.id);
      const result = await runMarkLanded("codeguru42/tasker#7");
      expect(result.code).toBe(1);
      expect(result.err).toContain("no task");
      expect(latestTaskOf(fixture.dataRoot, "codeguru42/tasker#6")).toEqual(before);
      expect(eventsOf(fixture.dataRoot, "codeguru42/tasker#6")).toEqual(events);
      expect(readRunMarker(databasePathOf(fixture.dataRoot), task.id)).toEqual(marker);
    });

    it("fails at once when another process holds the task lock", async () => {
      const accepted = await useAcceptedTask();
      const name = taskLockName(REPO, KEY);
      const holder = startLockHolder(databasePathOf(accepted.dataRoot), name);
      await holder.attempt;

      await expectRefused(accepted, new RegExp(`^the lock ${name} is busy`));
    });
  });

  it("leaves the task, events and run marker unchanged when the event insert fails", async () => {
    const accepted = await useAcceptedTask();
    await landAcceptedTask(accepted);
    const beforeTask = latestTaskOf(accepted.dataRoot, KEY);
    const beforeEvents = eventsOf(accepted.dataRoot, KEY);
    const dbPath = databasePathOf(accepted.dataRoot);
    const remove = rejectMarkedLandedEvent(dbPath);
    const result = await runMarkLanded();
    remove();

    expect(result.code).toBe(1);
    expect(result.err).toContain("event rejected");
    expect(latestTaskOf(accepted.dataRoot, KEY)).toEqual(beforeTask);
    expect(eventsOf(accepted.dataRoot, KEY)).toEqual(beforeEvents);
    expect(readRunMarker(dbPath, accepted.task.id)).toBeUndefined();
  });

  it("prints the description of the command and of its options for --help", async () => {
    const { code, help } = await runHelp(markLanded, "mark-landed");

    expect(code).toBe(0);
    expect(help).toContain(
      "Move a task in accepted, pushed or in_peer_review, or a task that failed in opening_pr, to landed after Git finds its work on the base branch. The command fetches origin and makes no forge calls",
    );
    expect(help).toContain(
      "Skip the Git tests and record your word that the work landed. The command then makes no Git calls and takes no clone lock",
    );
    expect(help).toContain("Use the repo with this key when two repos share the project of the issue");
  });
});
