import { CommanderError } from "commander";
import type { Io, RegisterCommand } from "../cli.js";
import type { Config } from "../config/schema.js";
import { pushTask } from "../tasks/push.js";
import {
  ISSUE_ARGUMENT_DESCRIPTION,
  loadConfigOrFail,
  orFailAsync,
  REPO_LOCK_WAIT_MS,
  REPO_OPTION_DESCRIPTION,
  withIssueTaskAsync,
} from "./shared.js";

export const push: RegisterCommand = (program, io) => {
  program
    .command("push")
    .description("Publish the accepted task branch to origin")
    .argument("<issue>", ISSUE_ARGUMENT_DESCRIPTION)
    .option("--repo <key>", REPO_OPTION_DESCRIPTION)
    .action(async (issue: string, options: { repo?: string }) => {
      const config = loadConfigOrFail(io);
      await pushIssue(io, config, issue, { repo: options.repo });
    });
};

// The steps and output of tasker task push. tasker task retry and tasker task resume run them too.
export async function pushIssue(io: Io, config: Config, issue: string, options: { repo?: string }): Promise<void> {
  const result = await orFailAsync(io, () =>
    withIssueTaskAsync(io, config, issue, { repo: options.repo }, (store, found, ref) =>
      pushTask(store, {
        config,
        ref,
        taskId: found.id,
        env: process.env,
        io,
        repoLockWaitMs: REPO_LOCK_WAIT_MS,
      }),
    ),
  );
  if ("exitCode" in result) {
    throw new CommanderError(result.exitCode, "tasker.push", "the push did not succeed");
  }
  const line = result.pushed
    ? `pushed ${result.branch} at ${result.revision}\n`
    : `${result.branch} is already on origin at ${result.revision}\n`;
  const { review } = result;
  if (review.kind === "in_peer_review") {
    io.stdout(`${line}PR #${review.pullRequest.number} is open: ${review.pullRequest.url}\nstate: in_peer_review\n`);
  } else if (review.kind === "stays") {
    io.stdout(`${line}${review.reason}\nstate: pushed\n`);
  } else {
    if (review.kind === "warning") io.stderr(`${review.reason}\n`);
    io.stdout(`${line}state: pushed\n`);
  }
}
