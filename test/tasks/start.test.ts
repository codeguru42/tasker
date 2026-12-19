import { describe, expect, it, vi } from "vitest";
import { timedCheck } from "../../src/doctor/timed-check.js";
import { issueProviderFor } from "../../src/issues/provider.js";
import { LockBusyError, repoLockName } from "../../src/store/locks.js";
import type { TaskStore } from "../../src/store/store.js";
import { createDataRoot } from "../../src/store/layout.js";
import { BootstrapFailedError, startTask, type StartRequest } from "../../src/tasks/start.js";
import { githubShortRef } from "../../src/issue-key/short-ref.js";
import { boardMoveArgs, orderedTrackerWriteCalls } from "../helpers/fake-gh.js";
import { startLockHolder } from "../helpers/processes.js";
import { eventDataOf, lockNames, withDataRootStore } from "../helpers/store.js";
import { fixtureTrackerAnswer, trackerRepo, type StartFixture, useStartFixture } from "../helpers/task-fixtures.js";

// Calls startTask with the request that the tests repeat. overrides replace its keys.
function callStart(store: TaskStore, fixture: StartFixture, overrides: Partial<StartRequest> = {}) {
  return startTask(store, {
    config: fixture.config,
    ref: { key: "codeguru42/tasker#5", repoKey: fixture.repoKey, shortRef: githubShortRef("5") },
    env: process.env,
    repoLockWaitMs: 300,
    ask: () => Promise.reject(new Error("no question expected")),
    note: () => {},
    reclaim: false,
    trackerIo: { stdout: () => {}, stderr: () => {} },
    ...overrides,
  });
}

describe("startTask with a held repo lock", () => {
  it("waits for the lock, then leaves the task in provisioning with no new event", async () => {
    const fixture = await useStartFixture();
    await withDataRootStore(fixture.dataRoot, async (store) => {
      const holder = startLockHolder(createDataRoot(fixture.dataRoot).database, repoLockName(fixture.repoKey));
      await holder.attempt;

      const error = await callStart(store, fixture).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(LockBusyError);
      expect((error as Error).message).toContain("the lock repo:codeguru42/tasker is busy");
      const task = store.findLatestTask(fixture.repoKey, "codeguru42/tasker#5");
      expect(task?.state).toBe("provisioning");
      expect(store.listEvents(task!.id).map((event) => event.type)).toEqual(["created"]);
      expect(lockNames(fixture.dataRoot)).toEqual([repoLockName(fixture.repoKey)]);
    });
  });

  it("leaves a task that failed in bootstrap in provisioning when the repo lock is busy", async () => {
    const fixture = await useStartFixture({ repo: { bootstrap: { commands: ["exit 3"], env: [] } } });
    await withDataRootStore(fixture.dataRoot, async (store) => {
      const first = await callStart(store, fixture, { repoLockWaitMs: 300_000 }).catch((caught: unknown) => caught);
      expect(first).toBeInstanceOf(BootstrapFailedError);
      const failed = store.findLatestTask(fixture.repoKey, "codeguru42/tasker#5");
      expect(failed?.state).toBe("failed");

      const holder = startLockHolder(createDataRoot(fixture.dataRoot).database, repoLockName(fixture.repoKey));
      await holder.attempt;
      const second = await callStart(store, fixture, { repoLockWaitMs: 300 }).catch((caught: unknown) => caught);

      expect(second).toBeInstanceOf(LockBusyError);
      const task = store.findLatestTask(fixture.repoKey, "codeguru42/tasker#5");
      expect(task?.state).toBe("provisioning");
      const events = store.listEvents(task!.id);
      const last = events[events.length - 1];
      expect(last).toMatchObject({ type: "transition", data: { from: "failed", to: "provisioning" } });
      const toFailed = events.filter((event) => (event.data as { to?: string }).to === "failed");
      expect(toFailed).toHaveLength(1);
      expect(lockNames(fixture.dataRoot)).toEqual([repoLockName(fixture.repoKey)]);
    });
  });

  it("goes on after an error of a check that is not required", async () => {
    const fixture = await useStartFixture();
    vi.spyOn(issueProviderFor(fixture.config, fixture.repoKey), "doctorChecks").mockReturnValue([
      timedCheck({ name: "soft", required: false, timeoutMs: 1000 }, async () => ({
        status: "error",
        detail: "broken",
      })),
    ]);
    const stderr: string[] = [];

    const outcome = await withDataRootStore(fixture.dataRoot, (store) =>
      callStart(store, fixture, { trackerIo: { stdout: () => {}, stderr: (text) => stderr.push(text) } }),
    );

    expect(outcome.task.state).toBe("workspace_ready");
    expect(stderr).toEqual(["error soft: broken\n"]);
  });
});

describe("startTask board move order", () => {
  it("records the board move after assignment", async () => {
    const boardArgs = boardMoveArgs(
      { owner: "octo", number: 42, field: "Status" },
      { project: "codeguru42/tasker", number: 5 },
      "In progress",
    );
    const fixture = await useStartFixture({
      repo: trackerRepo({ updateOnStart: true, board: { owner: "octo", number: 42, inProgress: "In progress" } }),
      ghAnswers: [fixtureTrackerAnswer("assign"), { args: boardArgs }],
    });
    const io: string[] = [];

    await withDataRootStore(fixture.dataRoot, (store) =>
      callStart(store, fixture, { trackerIo: { stdout: (text) => io.push(text), stderr: (text) => io.push(text) } }),
    );

    expect(eventDataOf(fixture.dataRoot, "codeguru42/tasker#5", "tracker_update")).toEqual([
      { action: "assign", result: "ok" },
      { action: "board_in_progress", result: "ok" },
    ]);
    expect(io).toEqual([
      "assigned codeguru42/tasker#5 to @me on the tracker\n",
      'moved the card of codeguru42/tasker#5 to "In progress" on the tracker\n',
    ]);
    const writes = orderedTrackerWriteCalls(fixture.gh);
    expect(writes.at(-1)).toEqual(boardArgs);
  });
});
