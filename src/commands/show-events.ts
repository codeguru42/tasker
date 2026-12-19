import type { RegisterCommand } from "../cli.js";
import {
  eventText,
  ISSUE_ARGUMENT_DESCRIPTION,
  loadConfigOrFail,
  REPO_OPTION_DESCRIPTION,
  withIssueTask,
} from "./shared.js";

export const showEvents: RegisterCommand = (program, io) => {
  program
    .command("show-events")
    .description("Print each event of the task of an issue, oldest first: its time, its type and its data")
    .argument("<issue>", ISSUE_ARGUMENT_DESCRIPTION)
    .option("--repo <key>", REPO_OPTION_DESCRIPTION)
    .action(async (issue: string, options: { repo?: string }) => {
      const config = loadConfigOrFail(io);
      io.stdout(
        await withIssueTask(io, config, issue, { repo: options.repo }, (store, task) =>
          store
            .listEvents(task.id)
            .map((event) => `${eventText(event)}\n`)
            .join(""),
        ),
      );
    });
};
