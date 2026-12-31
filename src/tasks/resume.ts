import type { Config } from "../config/schema.js";
import type { IssueRef } from "../issue-key/ref.js";
import {
  canTransition,
  originText,
  refineFeedbackOf,
  transitionFromEvents,
  transitionWithResume,
  updateStartHeadOf,
  STATES,
  type TaskState,
} from "../state/machine.js";
import { acceptsState } from "../state/commands.js";
import { withRepoLock, withTaskLock } from "../store/locks.js";
import type { NewEvent, ResumeWrites, Task, TaskEvent, TaskStore } from "../store/store.js";
import type { RetryNext } from "./retry.js";
import { originRow, type OriginTables } from "./origin-row.js";
import { configForRun, type SessionOverride, type SessionUse } from "./session-override.js";
import { vcsForRepo } from "../vcs/provider.js";
import { requireBranch, requireWorktree, taskInState } from "./task-state.js";

// The command that runs after the move of a resume. A resume has no start and no refine of findings: retry prints a
// hint for the refine values, and resume runs them. A resume also runs finish, which retry never does.
export type ResumeNext =
  Exclude<RetryNext, "start" | "refine-findings" | "reopen-hint"> | "finish" | "update-branch" | "reopen";

export interface ResumeRequest {
  ref: IssueRef;
  // The task that the lookup found. The resume reads it again under the task lock.
  taskId: number;
  config: Config;
  env: NodeJS.ProcessEnv;
  // How long the resume of an update waits for the repo lock, in milliseconds.
  repoLockWaitMs: number;
  // The values for the new session of the next command. The resume refuses them when that command starts none.
  override?: SessionOverride;
}

export interface ResumeResult {
  origin: TaskState;
  target: TaskState;
  next: ResumeNext;
  // The feedback that the move into refining recorded. Only a refine row gives it.
  feedback?: string;
  // The head that the restore put the worktree back at. Only a resume from updating_branch gives it.
  head?: string;
}

interface ResumeRow {
  // The state that the task moves to.
  target: TaskState;
  next: ResumeNext;
  // Whether the resume deletes the review session of the next review number.
  clearReview: boolean;
}

// The table of resume: the origin (the state that the task left when the run stopped) gives the row. The rows of
// refining are in REFINE_RESUME_TABLE. Of the pauses, the state machine allows only interrupted from verifying.
const RESUME_TABLE: Partial<Record<TaskState, ResumeRow>> = {
  planning: { target: "workspace_ready", next: "plan", clearReview: false },
  executing: { target: "approved", next: "execute", clearReview: false },
  verifying: { target: "executed", next: "verify", clearReview: false },
  reviewing: { target: "awaiting_work_review", next: "review", clearReview: true },
  pushing: { target: "accepted", next: "push", clearReview: false },
  opening_pr: { target: "pushed", next: "open-pr", clearReview: false },
  // The target is landed also when the task came to finishing from cleanup_failed: finish runs from landed too.
  finishing: { target: "landed", next: "finish", clearReview: false },
};

const PLAIN_REFINE_ROW: ResumeRow = {
  target: "awaiting_plan_review",
  next: "refine",
  clearReview: false,
};

// The rows of a task that stopped in refining: the origin of the refine (the state that the task left when the last
// refine started) gives the row.
const REFINE_RESUME_TABLE: Partial<Record<TaskState, ResumeRow>> = {
  awaiting_plan_review: PLAIN_REFINE_ROW,
  failed: PLAIN_REFINE_ROW,
  accepted: { target: "accepted", next: "reopen", clearReview: false },
  pushed: { target: "pushed", next: "reopen", clearReview: false },
  in_peer_review: { target: "in_peer_review", next: "reopen", clearReview: false },
  reviewed: { target: "reviewed", next: "refine", clearReview: false },
  awaiting_work_review: {
    target: "awaiting_work_review",
    next: "review-feedback",
    clearReview: false,
  },
};

// The rows of a task that stopped in updating_branch: the origin of the update (the state that the task left when
// tasker task update-branch started) gives the row, and the task goes back to it. The resume first puts the worktree back at
// the head from before the update, and then nothing runs after the move. The user runs tasker task update-branch.
const UPDATE_BRANCH_RESUME_TABLE: Partial<Record<TaskState, ResumeRow>> = Object.fromEntries(
  STATES.filter((state) => acceptsState("update-branch", state)).map((state) => [
    state,
    { target: state, next: "update-branch", clearReview: false },
  ]),
);

// The refining entry has no fallback, so resume refuses a refine origin with no row. The merging and updating_branch
// entries have none too: the merge origin (the state that the task left when the last merge started) and the update
// origin give the row. Of the pauses, the state machine allows only interrupted from merging, finishing and
// updating_branch.
const RESUME_TABLES: OriginTables<ResumeRow> = {
  rows: RESUME_TABLE,
  byOriginOf: {
    refining: { rows: REFINE_RESUME_TABLE },
    updating_branch: { rows: UPDATE_BRANCH_RESUME_TABLE },
    merging: {
      rows: {
        accepted: { target: "accepted", next: "merge", clearReview: false },
        in_peer_review: { target: "in_peer_review", next: "merge", clearReview: false },
      },
    },
  },
};

// Moves a task in quota_blocked or interrupted back to the state before the run that stopped, under the task lock,
// and says which command runs next. The caller runs that command after the lock is free.
export async function resumeTask(store: TaskStore, request: ResumeRequest): Promise<ResumeResult> {
  const { repoKey, key } = request.ref;
  return withTaskLock(store, repoKey, key, () => resumeLocked(store, request));
}

async function resumeLocked(store: TaskStore, request: ResumeRequest): Promise<ResumeResult> {
  const task = taskInState(store, request.taskId, "resume");
  const events = store.listEvents(request.taskId);
  // The guard comes first, so an update with no record needs no worktree.
  const move = resumeMoveOf(task, events, "resume", request);
  if (move.origin !== "updating_branch") {
    return restorePendingReopen(store, request, task, (restored) =>
      applyResumeMove(store, task, events, move, [], {}, restored),
    );
  }
  const head = updateStartHeadOf(events);
  if (head === undefined) {
    throw new Error(
      `the update of ${task.issueKey} recorded no start head; tasker task resume cannot restore the worktree`,
    );
  }
  // The restore is a write, so it comes after all checks. The repo lock comes after the task lock, and it covers the
  // restore because the move of the task branch changes the clone.
  return withRepoLock(store, task.repoKey, request.repoLockWaitMs, async () => {
    const { vcs, ctx } = vcsForRepo(request.config, task.repoKey, request.env);
    await vcs.restoreWorkspace(ctx, { path: requireWorktree(task), taskRef: requireBranch(task), revision: head });
    return { ...applyResumeMove(store, task, events, move, [], { head }), head };
  });
}

// Restores a reopen that stopped after its start transaction. When a head is stored, the repo lock covers both the
// Git restore and the callback. The caller clears the recovery head in its callback transaction.
export async function restorePendingReopen<T>(
  store: TaskStore,
  request: Pick<ResumeRequest, "config" | "env" | "repoLockWaitMs">,
  task: Task,
  afterRestore: (restored: boolean, head?: string) => T | Promise<T>,
): Promise<T> {
  const head = task.reopenStartHead;
  if (head === null) return afterRestore(false);
  return withRepoLock(store, task.repoKey, request.repoLockWaitMs, async () => {
    const { vcs, ctx } = vcsForRepo(request.config, task.repoKey, request.env);
    await vcs.restoreWorkspace(ctx, {
      path: requireWorktree(task),
      taskRef: requireBranch(task),
      revision: head,
    });
    return afterRestore(true, head);
  });
}

// What a resume of a task in a pause does: the state that the run left, and the row for it.
interface ResumeMove {
  origin: TaskState;
  row: ResumeRow;
}

const REOPEN_ORIGINS = new Set<TaskState>(["accepted", "pushed", "in_peer_review"]);

// The assistant session of the command that runs after the move. Only a review starts a new one.
function sessionUseOf(next: ResumeNext): SessionUse {
  switch (next) {
    case "review":
      return { kind: "new", role: "review" };
    case "plan":
    case "refine":
    case "reopen":
    case "review-feedback":
      return { kind: "continued", session: "plan" };
    case "execute":
      return { kind: "continued", session: "execute" };
    case "update-branch":
      // No command runs after the move of this row.
      return { kind: "none" };
    default:
      return { kind: "none", next };
  }
}

// Finds the move of a task in a pause back to the state before the run that stopped. The caller holds the task lock and
// made sure that the task is in a pause that command accepts. It refuses an origin with no row, and an override that
// the next command cannot use. It writes nothing.
function resumeMoveOf(
  task: Task,
  events: readonly TaskEvent[],
  command: "resume" | "approve-credits",
  request: Pick<ResumeRequest, "config" | "override">,
): ResumeMove {
  // The state check made sure that the task is in a pause, so its state is a task state.
  const pause = task.state as TaskState;
  const origin = transitionFromEvents(events, pause);
  const refineOrigin = origin === "refining" ? transitionFromEvents(events, origin) : undefined;
  const mergeOrigin = task.mergeOrigin;
  const mergeRow =
    mergeOrigin === "accepted" || mergeOrigin === "in_peer_review"
      ? RESUME_TABLES.byOriginOf?.merging?.rows[mergeOrigin]
      : undefined;
  const isReopenOrigin = refineOrigin !== undefined && REOPEN_ORIGINS.has(refineOrigin);
  const isReopen = isReopenOrigin && refineFeedbackOf(events) !== undefined;
  const row =
    origin === undefined || (isReopenOrigin && !isReopen)
      ? undefined
      : origin === "merging"
        ? mergeRow
        : originRow(events, origin, RESUME_TABLES);
  // The state machine has no edge from the origin into this pause, so no run stopped that way.
  if (origin === undefined || row === undefined || !canTransition(origin, pause)) {
    if (origin === "merging" && mergeRow === undefined) {
      throw new Error(
        `the task of ${task.issueKey} has no valid stored merge origin; use tasker task mark-landed to record an external landing`,
      );
    }
    throw new Error(
      `the task of ${task.issueKey} was paused from ${originText(events, pause)}; tasker task ${command} has no step for it`,
    );
  }
  // The next command makes this check again, but only after the move. A refused command must not move the task.
  configForRun(request.config, request.override, {
    repoKey: task.repoKey,
    issueKey: task.issueKey,
    command,
    use: sessionUseOf(row.next),
  });
  return { origin, row };
}

// Moves the task back with the events of extra after the resume event, in one transaction. detail goes into the resume
// event.
function applyResumeMove(
  store: TaskStore,
  task: Task,
  events: readonly TaskEvent[],
  { origin, row }: ResumeMove,
  extra: readonly NewEvent[] = [],
  detail: { head?: string } = {},
  clearReopenStartHead = false,
): ResumeResult {
  const writes: ResumeWrites = {};
  if (row.clearReview) writes.clearReviewSession = store.nextReview(task.id);
  if (clearReopenStartHead) writes.clearReopenStartHead = true;
  transitionWithResume(store, task.id, row.target, origin, writes, extra, detail);
  const result: ResumeResult = { origin, target: row.target, next: row.next };
  const feedback = origin === "refining" ? refineFeedbackOf(events) : undefined;
  return feedback === undefined ? result : { ...result, feedback };
}

// Moves a task in a pause back to the state before the run that stopped, with the events of extra after the resume
// event, in one transaction. The caller holds the task lock and made sure that the task is in a pause that command
// accepts. It refuses an origin with no row.
export async function moveFromPause(
  store: TaskStore,
  task: Task,
  events: readonly TaskEvent[],
  command: "resume" | "approve-credits",
  extra: readonly NewEvent[],
  request: Pick<ResumeRequest, "config" | "env" | "repoLockWaitMs" | "override">,
): Promise<ResumeResult> {
  const move = resumeMoveOf(task, events, command, request);
  return restorePendingReopen(store, request, task, (restored) =>
    applyResumeMove(store, task, events, move, extra, {}, restored),
  );
}
