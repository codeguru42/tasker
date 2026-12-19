import type { RegisterCommand } from "../cli.js";
import type { TaskEvent } from "../store/store.js";
import { ISSUE_ARGUMENT_DESCRIPTION, loadConfigOrFail, REPO_OPTION_DESCRIPTION, withIssueTask } from "./shared.js";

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
          store.listEvents(task.id).map(eventLine).join(""),
        ),
      );
    });
};

// JSON text escapes each line break, so the line stays one line.
function eventLine({ at, type, data }: TaskEvent): string {
  if (data === null) return `${at} ${type}\n`;
  return `${at} ${type} ${JSON.stringify(data)}\n`;
}
