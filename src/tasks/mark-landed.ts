import type { Config } from "../config/schema.js";
import type { IssueRef } from "../issue-key/ref.js";
import { failedFrom, transitionWithMarkedLanding } from "../state/machine.js";
import { withTaskLock } from "../store/locks.js";
import type { TaskStore } from "../store/store.js";
import { assertTaskState, taskById } from "./task-state.js";

// The option of tasker task mark-landed that skips the landing tests.
export const SKIP_LANDING_TESTS_OPTION = "--skip-landing-tests";

export interface MarkLandedRequest {
  config: Config;
  ref: IssueRef;
  // The task that the lookup found. The command reads it again under the task lock.
  taskId: number;
  env: NodeJS.ProcessEnv;
  // How long the command waits for the lock of the clone.
  repoLockWaitMs: number;
  skipLandingTests: boolean;
}

export interface MarkedLanded {
  issueKey: string;
}

// Records an operator declaration that work in an allowed state landed. The task lock does not wait.
export async function markLandedTask(store: TaskStore, request: MarkLandedRequest): Promise<MarkedLanded> {
  return withTaskLock(store, request.ref.repoKey, request.ref.key, () => markLandedLocked(store, request));
}

function markLandedLocked(store: TaskStore, request: MarkLandedRequest): MarkedLanded {
  const task = taskById(store, request.taskId);
  if (task.state !== "failed" || failedFrom(store, task.id) !== "opening_pr") {
    assertTaskState(task, "mark-landed");
  }
  transitionWithMarkedLanding(store, task.id);
  return { issueKey: task.issueKey };
}
