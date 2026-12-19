import type { Io } from "../cli.js";
import type { Config } from "../config/schema.js";
import type { IssueRef } from "../issue-key/ref.js";
import { runChecks } from "../doctor/run-checks.js";
import { BaseHintError } from "../issues/issue.js";
import { issueProviderFor } from "../issues/provider.js";
import { bootstrapLogPath, runBootstrap } from "../phases/bootstrap.js";
import { commandFailureMessage, readCommandLog } from "../phases/command-step.js";
import { childEnv } from "../process/child-env.js";
import { errorMessage } from "../error-message.js";
import { acceptsState } from "../state/commands.js";
import { failedFrom, failTask, transitionTask } from "../state/machine.js";
import { taskLogsDir } from "../store/layout.js";
import { withRepoLock, withTaskLock } from "../store/locks.js";
import type { Task, TaskStore } from "../store/store.js";
import { blockerBase } from "./blocker-base.js";
import { newParentId } from "./parent.js";
import {
  boardCardMoveWrite,
  hasGitHubBoardStartTarget,
  runTrackerWrite,
  trackerTargetKeys,
  trackerTargets,
} from "./tracker-write.js";
import { vcsForRepo, type ResolvedBase } from "../vcs/provider.js";

export interface StartRequest {
  config: Config;
  ref: IssueRef;
  // The raw --base.
  base?: string;
  env: NodeJS.ProcessEnv;
  // How long the start waits for the lock of the clone.
  repoLockWaitMs: number;
  // Gives the base branch when no other source has one.
  ask: () => Promise<string>;
  // Prints one note of the base resolve.
  note: (line: string) => void;
  // Starts also when the issue already has the in-progress marker.
  reclaim: boolean;
  // Gets the success lines and the warnings of the tracker writes, and the results of the tracker checks that are not ok.
  trackerIo: Pick<Io, "stdout" | "stderr">;
}

// baseSource is the source of the base. A task that was already started has none.
export type StartOutcome =
  { started: false; task: Task } | { started: true; task: Task; baseSource: ResolvedBase["source"] };

// The bootstrap failed. The tail is the text of the end of the log.
export class BootstrapFailedError extends Error {
  constructor(
    message: string,
    readonly tail: string,
  ) {
    super(message);
    this.name = "BootstrapFailedError";
  }
}

// Makes a task for the issue and takes it to workspace_ready. The task lock covers all the steps.
// It does not wait: a second start of the same issue stops at once.
export async function startTask(store: TaskStore, request: StartRequest): Promise<StartOutcome> {
  const { repoKey, key } = request.ref;
  return withTaskLock(store, repoKey, key, () => startLocked(store, request));
}

async function startLocked(store: TaskStore, request: StartRequest): Promise<StartOutcome> {
  const { config, ref, env } = request;
  const repo = config.repos[ref.repoKey];
  const issueProvider = issueProviderFor(config, ref.repoKey);
  const checks = issueProvider.doctorChecks([{ key: ref.repoKey, issueTracker: repo.issueTracker }]);
  if ((await runChecks(checks, env, request.trackerIo.stderr, { hideOk: true })) !== 0) {
    throw new Error(`a required doctor check of the tracker of ${ref.repoKey} failed`);
  }
  const issue = await issueProvider.fetchIssue(ref, env);
  const active = store.findActiveTask(ref.repoKey, ref.key);
  // The table names start for the states it accepts. It cannot hold the rule for a task that failed in
  // provisioning, so that rule stays here.
  const continues =
    active !== undefined &&
    (acceptsState("start", active.state) ||
      (active.state === "failed" && failedFrom(store, active.id) === "provisioning"));
  if (active !== undefined && !continues) return { started: false, task: active };
  if (active === undefined && issue.state === "closed") throw new Error(`the issue is closed: ${ref.key}`);
  if (active === undefined && repo.issueTracker.updateOnStart && !request.reclaim) {
    // The check runs before the task exists, so a refused start leaves no task and no event.
    const marker = trackerTargets(repo.issueTracker).inProgress;
    if (marker !== undefined && issueProvider.inProgressMarker(issue, marker)) {
      throw new Error(
        `the issue ${ref.key} already has the in-progress marker ${marker}. Pass --reclaim to start it anyway, or remove the marker on the tracker.`,
      );
    }
  }
  // The blocker step comes before the task exists, so a refusal leaves no new task. A source that comes earlier
  // in the order of the resolve skips it. A bad base: label counts as a label, and the resolve throws it later.
  const hasLabel = (): boolean => {
    try {
      return issueProvider.baseBranchHint(issue) !== undefined;
    } catch (error) {
      if (error instanceof BaseHintError) return true;
      throw error;
    }
  };
  const earlierSourceGivesBase = request.base !== undefined || (active?.base ?? null) !== null || hasLabel();
  const blocker = earlierSourceGivesBase
    ? undefined
    : blockerBase(store, ref, await issueProvider.blockingIssues(ref, env));
  const task =
    active === undefined
      ? store.createTask({
          issueKey: ref.key,
          repoKey: ref.repoKey,
          state: "provisioning",
          title: issue.title,
          shortRef: ref.shortRef,
        })
      : active.state === "failed"
        ? transitionTask(store, active.id, "provisioning")
        : active;
  // Fails the task with the error of fn, then throws the error again.
  const failOnError = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (error) {
      failTask(store, task.id, errorMessage(error));
      throw error;
    }
  };
  const { vcs, ctx } = vcsForRepo(config, ref.repoKey, env);
  // The repo lock covers only the steps that use the clone. A busy lock changes no task, so it
  // wraps failOnError and not the other way round. Bootstrap runs after the lock is free.
  const { workspace, baseSource } = await withRepoLock(store, ref.repoKey, request.repoLockWaitMs, () =>
    failOnError(async () => {
      await vcs.provision(ctx);
      const hint = request.base === undefined ? issueProvider.baseBranchHint(issue) : undefined;
      const resolved = await vcs.resolveBase(ctx, {
        memory: store,
        issueKey: ref.key,
        note: request.note,
        hint,
        explicit: request.base ?? (hint === undefined ? (task.base ?? undefined) : undefined),
        blocker,
        defaultBase: repo.defaultBaseBranch,
        ask: request.ask,
      });
      store.updateTask(
        task.id,
        { base: resolved.base, parentTaskId: newParentId(store, ref.repoKey, resolved.base) },
        () => ({
          type: "base",
          data: {
            base: resolved.base,
            revision: resolved.revision,
            source: resolved.source,
            // The field blocker is set only for the source "blocker". When the branch of the blocker is missing, the resolve goes on with a later source.
            ...(resolved.source === "blocker" ? { blocker: blocker?.key } : {}),
          },
        }),
      );
      resolved.notes.forEach(request.note);
      const created = await vcs.createWorkspace(ctx, {
        shortRef: task.shortRef ?? ref.shortRef,
        title: task.title ?? issue.title,
        baseRevision: resolved.revision,
      });
      // Only a fresh task branch is built on the base tip. A reused branch keeps the tip it has.
      const syncedBaseTip =
        created.state === "created" ? await vcs.taskRefRevision(ctx, { taskRef: created.taskRef }) : undefined;
      store.updateTask(task.id, { branch: created.taskRef, worktreePath: created.path, syncedBaseTip }, () => ({
        type: "workspace",
        data: {
          path: created.path,
          taskRef: created.taskRef,
          state: created.state,
          ...(syncedBaseTip === undefined ? {} : { syncedBaseTip }),
        },
      }));
      return { workspace: created, baseSource: resolved.source };
    }),
  );
  await failOnError(async () => {
    const logsDir = taskLogsDir(config.dataRoot, task);
    const log = bootstrapLogPath(logsDir);
    const timeoutMin = config.limits.bootstrapTimeoutMin;
    const result = await runBootstrap({
      commands: repo.bootstrap.commands,
      env: childEnv(env, repo.bootstrap.env),
      cwd: workspace.path,
      timeoutMs: timeoutMin * 60_000,
      logsDir,
    });
    store.appendEvent(task.id, "bootstrap", { ...result, log });
    if (result.status === "failed") {
      throw new BootstrapFailedError(
        commandFailureMessage("bootstrap", result, log, timeoutMin),
        readCommandLog(log, 20).tail,
      );
    }
  });
  const ready = transitionTask(store, task.id, "workspace_ready");
  if (repo.issueTracker.updateOnStart) {
    const { assignee } = repo.issueTracker;
    // The writes come after workspace_ready, so a failed start leaves the issue unmarked. A failed write only warns.
    await runTrackerWrite(
      store,
      task.id,
      {
        action: "assign",
        text: `assign ${ref.key} to ${assignee}`,
        success: `assigned ${ref.key} to ${assignee} on the tracker`,
        run: () => issueProvider.assign(ref, assignee, env),
      },
      request.trackerIo,
    );
    const target = trackerTargets(repo.issueTracker).inProgress;
    if (target !== undefined) {
      await runTrackerWrite(
        store,
        task.id,
        {
          action: "in_progress",
          text: `mark ${ref.key} in progress`,
          success: `marked ${ref.key} in progress on the tracker`,
          run: () => issueProvider.transitionStatus(ref, target, env),
        },
        request.trackerIo,
      );
    } else if (!hasGitHubBoardStartTarget(repo.issueTracker)) {
      const key = trackerTargetKeys(repo.issueTracker).inProgress;
      request.trackerIo.stderr(`warning: did not mark ${ref.key} in progress: issueTracker.${key} is not set\n`);
    }
    const { board } = repo.issueTracker;
    if (board?.inProgress !== undefined) {
      const target = board.inProgress;
      await runTrackerWrite(
        store,
        task.id,
        boardCardMoveWrite(
          issueProvider,
          ref,
          board,
          "board_in_progress",
          target,
          "issueTracker.board.inProgress",
          env,
        ),
        request.trackerIo,
      );
    }
  }
  return { started: true, task: ready, baseSource };
}
