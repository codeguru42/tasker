import type { RegisterCommand } from "../cli.js";
import { retryTask } from "../tasks/retry.js";
import { runNextCommand } from "./next-command.js";
import { addOverrideOptions, loadRunConfigOrFail, type OverrideFlags } from "./override-options.js";
import {
  ISSUE_ARGUMENT_DESCRIPTION,
  orFailAsync,
  REPO_LOCK_WAIT_MS,
  REPO_OPTION_DESCRIPTION,
  withIssueTaskAsync,
} from "./shared.js";

export const retry: RegisterCommand = (program, io) => {
  const command = program
    .command("retry")
    .description(
      "Move a task in failed back to the state before the step that failed, and run that step again. Use hint-only recovery for a failed reopen",
    )
    .argument("<issue>", ISSUE_ARGUMENT_DESCRIPTION)
    .option("--repo <key>", REPO_OPTION_DESCRIPTION)
    .option(
      "--resume-execute",
      "For a task that failed in verifying: mark every todo done and continue the execute session with one fix turn for the failure, in place of a new verify run",
    );
  addOverrideOptions(command).action(
    async (issue: string, options: OverrideFlags & { repo?: string; resumeExecute?: boolean }) => {
      const { config, override } = loadRunConfigOrFail(io, options);
      // The move ends here and the store is closed, so the lock is free when the next command takes it.
      const { key, origin, target, next } = await orFailAsync(io, () =>
        withIssueTaskAsync(io, config, issue, { repo: options.repo }, async (store, found, ref) => ({
          key: found.issueKey,
          ...(await retryTask(store, {
            config,
            ref,
            taskId: found.id,
            resumeExecute: options.resumeExecute === true,
            env: process.env,
            repoLockWaitMs: REPO_LOCK_WAIT_MS,
            override,
          })),
        })),
      );
      io.stdout(`retried ${key}: failed in ${origin}, back in ${target}\n`);
      switch (next) {
        case "refine":
          io.stdout(`run tasker task refine ${key} "<feedback>" again\n`);
          break;
        case "refine-findings":
          io.stdout(
            `run tasker task refine ${key} again to act on the findings, or tasker task dismiss-review ${key} "<reason>"\n`,
          );
          break;
        case "review-feedback":
          io.stdout(`run tasker task review ${key} "<feedback>" again\n`);
          break;
        case "reopen-hint":
          io.stdout(`run tasker task reopen ${key} "<feedback>" again\n`);
          break;
        default:
          await runNextCommand(io, config, issue, { repo: options.repo, override }, { command: next });
          break;
      }
    },
  );
};
