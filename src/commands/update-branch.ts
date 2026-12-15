import { CommanderError } from "commander";
import type { Io, RegisterCommand } from "../cli.js";
import type { Config } from "../config/schema.js";
import { showLines } from "../state/commands.js";
import { prBaseChangedLine, updateBranchTask } from "../tasks/update-branch.js";
import {
  ISSUE_ARGUMENT_DESCRIPTION,
  fail,
  loadConfigOrFail,
  orFailAsync,
  REPO_LOCK_WAIT_MS,
  REPO_OPTION_DESCRIPTION,
  withIssueTaskAsync,
} from "./shared.js";

interface UpdateBranchOptions {
  repo?: string;
  base?: string;
  strategy?: string;
  takeRemote?: boolean;
  undo?: boolean;
}

export const updateBranch: RegisterCommand = (program, io) => {
  program
    .command("update-branch")
    .description(
      "Bring the task branch current with its copy on origin, and bring the worktree of the task up to date with its base branch. Use --base to select a base branch and update the task base before syncing. If the task records a PR, --base also changes the base of that PR on the forge. If the forge cannot change it, the command prints a note. After the parent of a stacked task landed, the move onto the new base also changes the base of a recorded PR on the forge. This step runs after tasker stores the new base. The command does the first step first. It moves the branch by a fast-forward when the local tip is an ancestor of the tip on origin. For tips that have diverged, it compares the patches of the two sides. Without --take-remote, it moves the branch to origin when origin has a commit that is only on origin and no local work is at risk. It fails and lists the local commits that origin has no copy of only when local work is at risk and origin also has a commit that is only on origin. When local work is at risk and no commit is only on origin, it moves nothing and writes a note. The task goes through updating_branch. When the head moved, the task goes back to executed, or to awaiting_plan_review for an approved plan, because the old approval or verify result no longer describes the tree. A task in accepted, or a task that failed in merging, whose head is not the accepted revision also goes back to executed, because it needs a new review. A task stacked on the branch of a parent task moves onto the tip of that branch. Under the rebase strategy, the command replays the commits of the task after its synced base tip, the base tip that the task branch was last built on, with a rebase. If the head does not build on that tip, or the task has no such tip, it replays the commits after the merge base. If the merge base is newer than that tip, it replays the commits after that merge base. With --undo, the command puts the task branch and the worktree back at the head before the last run that moved the head, and puts the synced base tip back. After a run with --base, undo also restores the old base and parent",
    )
    .argument("<issue>", ISSUE_ARGUMENT_DESCRIPTION)
    .option("--repo <key>", REPO_OPTION_DESCRIPTION)
    .option(
      "--base <branch>",
      "Change the task base to this branch before syncing. If the task records a PR, also change the base of that PR on the forge",
    )
    .option(
      "--strategy <value>",
      "How to bring the branch up to date: rebase or merge. The option overrides updateBranchStrategy of the repo for one run",
    )
    .option(
      "--take-remote",
      "Move the task branch and the worktree to origin/<task branch> when the tips have diverged. The option drops the local commits that origin has no copy of. It does nothing in any other case",
    )
    .option(
      "--undo",
      "Put the task branch and the worktree back at the head before the last run of tasker task update-branch that moved the head, and put the synced base tip back. After a run with --base, also restore the old base and parent. The option cannot go with --base, --strategy or --take-remote",
    )
    .action(async (issue: string, options: UpdateBranchOptions) => {
      if (
        options.undo === true &&
        (options.strategy !== undefined || options.takeRemote === true || options.base !== undefined)
      ) {
        fail(
          io,
          options.base !== undefined
            ? "--undo cannot be combined with --base, --strategy or --take-remote"
            : "--undo cannot be combined with --strategy or --take-remote",
        );
      }
      const config = loadConfigOrFail(io);
      await updateBranchIssue(io, config, issue, options);
    });
};

async function updateBranchIssue(io: Io, config: Config, issue: string, options: UpdateBranchOptions): Promise<void> {
  const result = await orFailAsync(io, () =>
    withIssueTaskAsync(io, config, issue, { repo: options.repo }, (store, found, ref) =>
      updateBranchTask(store, {
        config,
        ref,
        taskId: found.id,
        base: options.base,
        strategy: options.strategy,
        takeRemote: options.takeRemote === true,
        undo: options.undo === true,
        env: process.env,
        io,
        repoLockWaitMs: REPO_LOCK_WAIT_MS,
      }),
    ),
  );
  if ("exitCode" in result) {
    throw new CommanderError(result.exitCode, "tasker.update-branch", "the update did not succeed");
  }
  if (result.prBaseChanged !== undefined) io.stdout(prBaseChangedLine(result.prBaseChanged));
  if ("remoteTip" in result) {
    io.stdout(`synced ${result.branch} from origin/${result.branch} at ${result.remoteTip} by ${result.sync}\n`);
  }
  if (result.how === "undo") {
    io.stdout(`undid the last update of ${result.issueKey}: ${result.startHead} back to ${result.headAfter}\n`);
  } else if (result.how === "none") {
    io.stdout(`${result.issueKey} is current with ${result.base} at ${result.baseTip}; nothing moved\n`);
  } else {
    io.stdout(
      `moved ${result.issueKey} onto ${result.base} at ${result.baseTip} by ${result.how}: ${result.headBefore} to ${result.headAfter}\n`,
    );
    if (result.replayedAfter !== undefined) {
      io.stdout(`replayed the commits of ${result.issueKey} after the synced base tip ${result.replayedAfter}\n`);
    }
  }
  if (result.unstackedFrom !== undefined) {
    io.stdout(`${result.issueKey} is no longer stacked on ${result.unstackedFrom}\n`);
  }
  if (result.stackedOn !== undefined) {
    io.stdout(`${result.issueKey} is now stacked on ${result.stackedOn}\n`);
  }
  if (result.state !== result.origin) {
    io.stdout(`demoted ${result.issueKey} from ${result.origin} to ${result.state}\n`);
  }
  if (result.undoRecorded && (result.how !== "undo" || result.undoWithBase)) {
    io.stdout(
      `previous HEAD was ${result.startHead}; run tasker task update-branch ${result.issueKey} --undo to restore it\n`,
    );
  }
  if (result.moved && result.origin === "awaiting_plan_review") {
    io.stdout(`the plan is stale; run tasker task refine ${result.issueKey} before tasker task approve\n`);
  }
  if (result.moved && result.state === "failed") {
    io.stderr("warning: tasker task retry runs the old session and plan against the moved tree\n");
  }
  io.stdout(`state: ${result.state}\n`);
  for (const line of showLines(result.state, result.issueKey)) io.stdout(`${line}\n`);
}
