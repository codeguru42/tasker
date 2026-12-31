import type { Config } from "../config/schema.js";
import type { IssueRef } from "../issue-key/ref.js";
import { errorMessage } from "../error-message.js";
import { readLogTail } from "../phases/command-step.js";
import {
  originText,
  lastTransitionIndex,
  lastTransitionError,
  transitionFromEvents,
  transitionWithRetry,
  type TaskState,
} from "../state/machine.js";
import { verifyCommandLogPath } from "../store/layout.js";
import { withTaskLock } from "../store/locks.js";
import type { RetryWrites, TaskEvent, TaskStore, VerifyRun } from "../store/store.js";
import { originRow, type OriginTables } from "./origin-row.js";
import { requireBranch, requireWorktree, taskInState } from "./task-state.js";
import { restorePendingReopen } from "./resume.js";
import { configForRun, type SessionOverride, type SessionUse } from "./session-override.js";
import { vcsForRepo } from "../vcs/provider.js";

// The command that runs after the move of a retry. The three refine values run nothing: the user gives the
// feedback again, or acts on the findings again.
export type RetryNext =
  | "start"
  | "plan"
  | "refine"
  | "refine-findings"
  | "review-feedback"
  | "reopen-hint"
  | "execute"
  | "verify"
  | "review"
  | "merge"
  | "push"
  | "open-pr";

export interface RetryRequest {
  config: Config;
  ref: IssueRef;
  // The task that the lookup found. The retry reads it again under the task lock.
  taskId: number;
  resumeExecute: boolean;
  env: NodeJS.ProcessEnv;
  repoLockWaitMs: number;
  // The values for the new session of the next command. The retry refuses them when that command starts none.
  override?: SessionOverride;
}

export interface RetryResult {
  origin: TaskState;
  target: TaskState;
  next: RetryNext;
}

interface RetryRow {
  // The state that the task moves to. For provisioning it is the target that the event names, and no move happens.
  target: TaskState;
  next: RetryNext;
  // What the retry writes beside the move.
  clears: { plan?: boolean; execute?: boolean };
}

// The row of a refine that started from awaiting_plan_review or failed, and of a refine with no row of its own.
const PLAIN_REFINE_ROW: RetryRow = { target: "awaiting_plan_review", next: "refine", clears: {} };

// The table of retry: the origin (the state that the task left when it failed) gives the row. The rows of refining are
// in REFINE_RETRY_TABLE.
const RETRY_TABLE: Partial<Record<TaskState, RetryRow>> = {
  provisioning: { target: "provisioning", next: "start", clears: {} },
  planning: { target: "workspace_ready", next: "plan", clears: { plan: true } },
  executing: { target: "approved", next: "execute", clears: { execute: true } },
  verifying: { target: "executed", next: "verify", clears: {} },
  reviewing: { target: "awaiting_work_review", next: "review", clears: {} },
  accepted: { target: "accepted", next: "push", clears: {} },
  opening_pr: { target: "pushed", next: "open-pr", clears: {} },
};

// The rows of a task that failed in refining: the origin of the refine (the state that the task left when the last
// refine started) gives the row.
const REFINE_RETRY_TABLE: Partial<Record<TaskState, RetryRow>> = {
  awaiting_plan_review: PLAIN_REFINE_ROW,
  failed: PLAIN_REFINE_ROW,
  reviewed: { target: "reviewed", next: "refine-findings", clears: {} },
  awaiting_work_review: { target: "awaiting_work_review", next: "review-feedback", clears: {} },
  accepted: { target: "accepted", next: "reopen-hint", clears: {} },
  pushed: { target: "pushed", next: "reopen-hint", clears: {} },
  in_peer_review: { target: "in_peer_review", next: "reopen-hint", clears: {} },
};

// The refining entry has a fallback: a refine origin with no row keeps the row of a plain refine. The merging entry has
// none: the merge origin (the state that the task left when the last merge started) gives the row, and a merge origin
// with no row gets a refusal. The entries of quota_blocked, awaiting_quota_approval and interrupted have no fallback
// either: the state that the task left when it moved into the pause picks the row of RETRY_TABLE, and a pause origin
// with no row gets a refusal.
const RETRY_TABLES: OriginTables<RetryRow> = {
  rows: RETRY_TABLE,
  byOriginOf: {
    refining: { rows: REFINE_RETRY_TABLE, fallback: PLAIN_REFINE_ROW },
    quota_blocked: { rows: RETRY_TABLE },
    awaiting_quota_approval: { rows: RETRY_TABLE },
    interrupted: { rows: RETRY_TABLE },
    merging: {
      rows: {
        accepted: { target: "accepted", next: "merge", clears: {} },
        in_peer_review: { target: "in_peer_review", next: "merge", clears: {} },
      },
    },
    pushing: { rows: { accepted: { target: "accepted", next: "push", clears: {} } } },
  },
};

// The row of verifying with --resume-execute.
const RESUME_EXECUTE_ROW: RetryRow = { target: "approved", next: "execute", clears: {} };

// The assistant session of the command that runs after the move. A refine value only prints a hint.
function sessionUseOf(next: RetryNext, resumeExecute: boolean): SessionUse {
  switch (next) {
    case "plan":
    case "review":
      return { kind: "new", role: next };
    case "execute":
      return resumeExecute ? { kind: "continued", session: "execute" } : { kind: "new", role: "execute" };
    case "refine":
    case "refine-findings":
    case "review-feedback":
    case "reopen-hint":
      return { kind: "none" };
    default:
      return { kind: "none", next };
  }
}

// The most lines and the most bytes of the log tail that a fix turn gets.
const TAIL_LINES = 200;
const TAIL_BYTES = 65536;

// Moves a task in failed back to the state before the step that failed, under the task lock, and says which command
// runs next. The caller runs that command after the lock is free.
export async function retryTask(store: TaskStore, request: RetryRequest): Promise<RetryResult> {
  const { repoKey, key } = request.ref;
  return withTaskLock(store, repoKey, key, () => retryLocked(store, request));
}

async function retryLocked(store: TaskStore, request: RetryRequest): Promise<RetryResult> {
  const { config, taskId, resumeExecute } = request;
  const task = taskInState(store, taskId, "retry");
  const events = store.listEvents(taskId);
  const origin = transitionFromEvents(events, "failed");
  const mergeOrigin = task.mergeOrigin;
  const mergeRow =
    mergeOrigin === "accepted" || mergeOrigin === "in_peer_review"
      ? RETRY_TABLES.byOriginOf?.merging?.rows[mergeOrigin]
      : undefined;
  const row =
    origin === "merging" ? mergeRow : origin === undefined ? undefined : originRow(events, origin, RETRY_TABLES);
  if (origin === undefined || row === undefined) {
    if (origin === "merging") {
      throw new Error(
        `the task of ${task.issueKey} has no valid stored merge origin; use tasker task mark-landed to record an external landing`,
      );
    }
    throw new Error(
      `the task of ${task.issueKey} failed in ${originText(events, "failed")}; tasker task retry has no step for it`,
    );
  }
  if (resumeExecute && origin !== "verifying") {
    throw new Error("--resume-execute applies only to a task that failed in verifying");
  }
  const chosen = resumeExecute ? RESUME_EXECUTE_ROW : row;
  // The next command makes this check again, but only after the move. A refused retry must not move the task.
  configForRun(config, request.override, {
    repoKey: task.repoKey,
    issueKey: task.issueKey,
    command: "retry",
    use: sessionUseOf(chosen.next, resumeExecute),
  });
  const result = { origin, target: chosen.target, next: chosen.next };
  if (origin === "provisioning") {
    // The steps of tasker task start move the task from failed to provisioning.
    store.appendEvent(taskId, "retry", { origin, target: chosen.target, resumeExecute: false });
    return result;
  }
  const writes: RetryWrites = {};
  if (chosen.clears.plan === true) writes.clearPlanSession = true;
  const pinned = store.pinnedPlanRevision(taskId);
  if (chosen.clears.execute === true && pinned !== undefined) writes.clearExecuteSession = pinned.version;
  if (resumeExecute) {
    if (pinned === undefined) throw new Error(`the task of ${task.issueKey} has no pinned plan revision`);
    const run = runOfFailure(store, events);
    const logPath =
      // A chain is false for a missing run, so the code would call verifyCommandLogPath with no run. The missing run must give undefined.
      // eslint-disable-next-line @typescript-eslint/prefer-optional-chain
      run === undefined || run.failingCommand === null
        ? undefined
        : verifyCommandLogPath(config.dataRoot, task, run.number, run.failingCommand);
    writes.resumeExecute = {
      version: pinned.version,
      fixTurn: {
        verifyFailure: lastTransitionError(events, "failed") ?? "",
        verifyLogTail: logPath === undefined ? null : readLogTail(logPath, TAIL_LINES, TAIL_BYTES),
      },
    };
  }
  const retryAfterRecovery = async (restored: boolean, head?: string): Promise<RetryResult> => {
    if (restored) writes.clearReopenStartHead = true;
    try {
      transitionWithRetry(store, taskId, chosen.target, { origin, resumeExecute }, writes);
    } catch (error) {
      if (!restored || head === undefined) throw error;
      const { vcs, ctx } = vcsForRepo(config, task.repoKey, request.env);
      const restoredHead = await vcs
        .workspaceState(ctx, { path: requireWorktree(task) })
        .then((state) => state.head)
        .catch(() => head);
      throw new Error(
        `retry failed: ${errorMessage(error)}; the task branch ${requireBranch(task)} is now at ${restoredHead}`,
        { cause: error },
      );
    }
    return result;
  };
  return chosen.next === "reopen-hint"
    ? restorePendingReopen(store, request, task, retryAfterRecovery)
    : retryAfterRecovery(false);
}

// The verify run that the last move into failed recorded, or undefined.
// Three verify failures record no run, so the latest run can belong to an earlier verify, and its log does not
// belong to this error. addVerifyRun writes the verify_run event right before the transition event, in one
// transaction. So the run of this failure is the latest run only when the event right before the last
// transition to failed is a verify_run event with the number of the latest run. An equal time alone is not enough.
function runOfFailure(store: TaskStore, events: readonly TaskEvent[]): VerifyRun | undefined {
  const index = lastTransitionIndex(events, "failed");
  if (index <= 0) return undefined;
  const latest = store.latestVerifyRun(events[index].taskId);
  if (latest === undefined) return undefined;
  const before = events[index - 1];
  const data = before.data as { number?: unknown } | null;
  return before.type === "verify_run" && data?.number === latest.number ? latest : undefined;
}
