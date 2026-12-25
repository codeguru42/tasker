import type { RegisterCommand } from "../cli.js";
import { markLandedTask, SKIP_LANDING_TESTS_OPTION } from "../tasks/mark-landed.js";
import {
  ISSUE_ARGUMENT_DESCRIPTION,
  loadConfigOrFail,
  orFailAsync,
  REPO_LOCK_WAIT_MS,
  REPO_OPTION_DESCRIPTION,
  withIssueTaskAsync,
} from "./shared.js";

export const markLanded: RegisterCommand = (program, io) => {
  program
    .command("mark-landed")
    .description(
      "Move a task in accepted, pushed or in_peer_review, or a task that failed in opening_pr, to landed after Git finds its work on the base branch. The command fetches origin and makes no forge calls",
    )
    .argument("<issue>", ISSUE_ARGUMENT_DESCRIPTION)
    .option("--repo <key>", REPO_OPTION_DESCRIPTION)
    .option(
      SKIP_LANDING_TESTS_OPTION,
      "Skip the Git tests and record your word that the work landed. The command then makes no Git calls and takes no clone lock",
    )
    .action(async (issue: string, options: { repo?: string; skipLandingTests?: boolean }) => {
      const config = loadConfigOrFail(io);
      const marked = await orFailAsync(io, () =>
        withIssueTaskAsync(io, config, issue, { repo: options.repo }, (store, found, ref) =>
          markLandedTask(store, {
            config,
            ref,
            taskId: found.id,
            env: process.env,
            repoLockWaitMs: REPO_LOCK_WAIT_MS,
            skipLandingTests: options.skipLandingTests === true,
          }),
        ),
      );
      io.stdout(`marked ${marked.issueKey} landed\n`);
    });
};
