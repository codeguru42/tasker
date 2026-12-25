import { describe, expect, it, vi } from "vitest";
import { LockBusyError, repoLockName, taskLockName } from "../../src/store/locks.js";
import { markLandedTask, type MarkLandedRequest } from "../../src/tasks/mark-landed.js";
import type { TaskStore } from "../../src/store/store.js";
import { startLockHolder } from "../helpers/processes.js";
import {
  databasePathOf,
  eventsOf,
  latestTaskOf,
  lockNames,
  readRunMarker,
  withDataRootStore,
} from "../helpers/store.js";
import { failureOf } from "../helpers/errors.js";
import {
  expectRefusedWithoutChange,
  landAcceptedTask,
  taskRefOf,
  useAcceptedTask,
  type AcceptedTask,
} from "../helpers/task-fixtures.js";

// Calls markLandedTask for the task of the fixture with a store.
const callMarkLanded = (fixture: AcceptedTask, store: TaskStore, extra: Partial<MarkLandedRequest> = {}) =>
  markLandedTask(store, {
    config: fixture.config,
    ref: taskRefOf(fixture),
    taskId: fixture.task.id,
    env: fixture.env,
    repoLockWaitMs: 0,
    skipLandingTests: false,
    ...extra,
  });

describe("markLandedTask", () => {
  it("reads an accepted task once", async () => {
    const accepted = await useAcceptedTask();
    await landAcceptedTask(accepted);

    await withDataRootStore(accepted.dataRoot, async (store) => {
      const getTask = vi.spyOn(store, "getTask");

      await callMarkLanded(accepted, store);

      expect(getTask).toHaveBeenCalledTimes(1);
    });
  });

  it("refuses when another process holds the lock of the clone", async () => {
    const accepted = await useAcceptedTask();
    await landAcceptedTask(accepted);
    const name = repoLockName(accepted.repoKey);
    const holder = startLockHolder(databasePathOf(accepted.dataRoot), name);
    await holder.attempt;

    const error = await withDataRootStore(accepted.dataRoot, (store) =>
      expectRefusedWithoutChange(accepted, () => callMarkLanded(accepted, store), `the lock ${name} is busy`),
    );

    expect(error).toBeInstanceOf(LockBusyError);
  });

  it("marks landed while the lock of the clone is busy when it skips the landing tests", async () => {
    const accepted = await useAcceptedTask();
    const holder = startLockHolder(databasePathOf(accepted.dataRoot), repoLockName(accepted.repoKey));
    await holder.attempt;

    await withDataRootStore(accepted.dataRoot, (store) => callMarkLanded(accepted, store, { skipLandingTests: true }));

    expect(latestTaskOf(accepted.dataRoot, accepted.key).state).toBe("landed");
    expect(lockNames(accepted.dataRoot)).toEqual([repoLockName(accepted.repoKey)]);
  });

  it("refuses at once when another process holds the task lock", async () => {
    const accepted = await useAcceptedTask();
    const name = taskLockName(accepted.repoKey, accepted.key);
    const holder = startLockHolder(databasePathOf(accepted.dataRoot), name);
    await holder.attempt;
    await withDataRootStore(accepted.dataRoot, (store) =>
      expectRefusedWithoutChange(accepted, () => callMarkLanded(accepted, store), `the lock ${name} is busy`),
    );
  });

  it("does not change stored data when the task id lookup fails", async () => {
    const accepted = await useAcceptedTask();
    const before = latestTaskOf(accepted.dataRoot, accepted.key);
    const events = eventsOf(accepted.dataRoot, accepted.key);
    const marker = readRunMarker(databasePathOf(accepted.dataRoot), accepted.task.id);

    const error = await withDataRootStore(accepted.dataRoot, (store) =>
      failureOf(callMarkLanded(accepted, store, { taskId: accepted.task.id + 1000 }), Error),
    );

    expect(error.message).toContain("task");
    expect(latestTaskOf(accepted.dataRoot, accepted.key)).toEqual(before);
    expect(eventsOf(accepted.dataRoot, accepted.key)).toEqual(events);
    expect(readRunMarker(databasePathOf(accepted.dataRoot), accepted.task.id)).toEqual(marker);
  });
});
