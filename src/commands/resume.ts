import type { Io, RegisterCommand } from "../cli.js";
import type { Config } from "../config/schema.js";
import { resumeTask, type ResumeResult } from "../tasks/resume.js";
import type { SessionOverride } from "../tasks/session-override.js";
import { runNextCommand, type NextRun } from "./next-command.js";
import { addOverrideOptions, loadRunConfigOrFail, type OverrideFlags } from "./override-options.js";
import {
  ISSUE_ARGUMENT_DESCRIPTION,
  orFailAsync,
  REPO_LOCK_WAIT_MS,
  REPO_OPTION_DESCRIPTION,
  withIssueTaskAsync,
} from "./shared.js";

export const resume: RegisterCommand = (program, io) => {
  const command = program
    .command("resume")
    .description(
      "Move a task in quota_blocked or interrupted back to the state before the run that stopped, and run the same command again. A resume from updating_branch runs nothing",
    )
    .argument("<issue>", ISSUE_ARGUMENT_DESCRIPTION)
    .option("--repo <key>", REPO_OPTION_DESCRIPTION);
  addOverrideOptions(command).action(async (issue: string, options: OverrideFlags & { repo?: string }) => {
    const { config, override } = loadRunConfigOrFail(io, options);
    // The move ends here and the store is closed, so the lock is free when the next command takes it.
    const moved = await orFailAsync(io, () =>
      withIssueTaskAsync(io, config, issue, { repo: options.repo }, async (store, found, ref) => ({
        key: found.issueKey,
        ...(await resumeTask(store, {
          ref,
          taskId: found.id,
          config,
          env: process.env,
          repoLockWaitMs: REPO_LOCK_WAIT_MS,
          override,
        })),
      })),
    );
    await runResumed(io, config, issue, { repo: options.repo, override }, moved);
  });
};

// Prints the line of the move and runs the command that comes next. The caller closed its store first, so the task
// lock is free.
export async function runResumed(
  io: Io,
  config: Config,
  issue: string,
  options: { repo?: string; override?: SessionOverride },
  moved: ResumeResult & { key: string },
): Promise<void> {
  const { key, origin, target, next, feedback, head } = moved;
  io.stdout(`resumed ${key}: paused in ${origin}, back in ${target}\n`);
  // The resume from updating_branch restored the worktree before the move, and nothing runs after it. The comment of
  // UPDATE_BRANCH_RESUME_TABLE in src/tasks/resume.ts says more. The restore and the move are done, so these lines
  // come last.
  if (next === "update-branch") {
    // A resume from updating_branch always gives the restored head.
    io.stdout(`restored the worktree of ${key} to ${head!}\n`);
    io.stdout(`run tasker task update-branch ${key} again\n`);
    return;
  }
  // A move into refining for the feedback form of review always records its feedback.
  const run: NextRun =
    next === "refine"
      ? { command: next, feedback }
      : next === "reopen" || next === "review-feedback"
        ? { command: next, feedback: feedback! }
        : { command: next };
  await runNextCommand(io, config, issue, options, run);
}
