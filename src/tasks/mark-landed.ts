import type { Config } from "../config/schema.js";
import { errorMessage } from "../error-message.js";
import type { IssueRef } from "../issue-key/ref.js";
import { failedFrom, transitionWithMarkedLanding } from "../state/machine.js";
import { withRepoLock, withTaskLock } from "../store/locks.js";
import type { Task, TaskStore } from "../store/store.js";
import { vcsForRepo } from "../vcs/provider.js";
import { assertTaskState, requireBase, requireBranch, taskById } from "./task-state.js";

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

// Moves a task in an allowed state to landed after git finds its work on the base. With skipLandingTests, the word of the
// operator is enough: it makes no git call and does not take the lock of the clone. The task lock covers all the steps
// and does not wait. The lock of the clone covers the fetch and the tests.
export async function markLandedTask(store: TaskStore, request: MarkLandedRequest): Promise<MarkedLanded> {
  return withTaskLock(store, request.ref.repoKey, request.ref.key, () => markLandedLocked(store, request));
}

async function markLandedLocked(store: TaskStore, request: MarkLandedRequest): Promise<MarkedLanded> {
  const task = taskById(store, request.taskId);
  if (task.state !== "failed" || failedFrom(store, task.id) !== "opening_pr") {
    assertTaskState(task, "mark-landed");
  }
  if (!request.skipLandingTests) await assertWorkOnBase(store, request, task);
  transitionWithMarkedLanding(store, task.id);
  return { issueKey: task.issueKey };
}

const SKIP_HINT = `to skip the tests, use ${SKIP_LANDING_TESTS_OPTION}`;

// Throws unless a landing test finds the work of the task on its base.
async function assertWorkOnBase(store: TaskStore, request: MarkLandedRequest, task: Task): Promise<void> {
  const { taskRef, base } = await orCannotTest(task, () => ({ taskRef: requireBranch(task), base: requireBase(task) }));
  const { vcs, ctx } = vcsForRepo(request.config, task.repoKey, request.env);
  // The wrapper stands inside the lock, so the error of a busy lock keeps its own text.
  const landing = await withRepoLock(store, task.repoKey, request.repoLockWaitMs, () =>
    orCannotTest(task, () => vcs.taskRefLanding(ctx, { taskRef, base })),
  );
  if (landing.landed) return;
  const refusal = `no test finds the work of ${task.issueKey} on ${base}; tasker task mark-landed needs work that landed on the base branch; ${SKIP_HINT}`;
  throw new Error([refusal, ...landing.errors.map((error) => `a test gave no answer: ${error}`)].join("\n"));
}

// Gives the result of read. An error says that tasker cannot test the landing of the task, and it names the option.
async function orCannotTest<T>(task: Task, read: () => T | Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    throw new Error(`cannot test the landing of ${task.issueKey}: ${errorMessage(error)}; ${SKIP_HINT}`, {
      cause: error,
    });
  }
}
