import type { Io } from "../cli.js";
import type { Config } from "../config/schema.js";
import type { SessionOverride } from "../tasks/session-override.js";
import { executeIssue } from "./execute.js";
import { finishIssue } from "./finish.js";
import { mergeIssue } from "./merge.js";
import { openPrIssue } from "./open-pr.js";
import { planIssue } from "./plan.js";
import { pushIssue } from "./push.js";
import { refineIssue } from "./refine.js";
import { reopenIssue } from "./reopen.js";
import { reviewFeedbackIssue, reviewIssue } from "./review.js";
import { startIssue } from "./start.js";
import { verifyIssue } from "./verify.js";

// The command that runs after the move of tasker task retry or tasker task resume. The refine commands need the feedback.
export type NextRun =
  | { command: "start" | "plan" | "execute" | "verify" | "review" | "merge" | "push" | "finish" | "open-pr" }
  | { command: "refine"; feedback: string | undefined }
  | { command: "reopen"; feedback: string }
  | { command: "review-feedback"; feedback: string };

// Runs the command of next for the issue, with the steps and the output of that command. The override goes to the
// commands that can start a new assistant session. The caller refuses it for each other command.
export async function runNextCommand(
  io: Io,
  config: Config,
  issue: string,
  { repo, override }: { repo?: string; override?: SessionOverride },
  next: NextRun,
): Promise<void> {
  switch (next.command) {
    case "start":
      await startIssue(io, config, issue, { repo });
      break;
    case "plan":
      await planIssue(io, config, issue, { repo, override });
      break;
    case "refine":
      await refineIssue(io, config, issue, { repo }, next.feedback);
      break;
    case "reopen":
      await reopenIssue(io, config, issue, { repo }, next.feedback);
      break;
    case "review-feedback":
      await reviewFeedbackIssue(io, config, issue, { repo }, next.feedback);
      break;
    case "execute":
      await executeIssue(io, config, issue, { repo, override });
      break;
    case "verify":
      await verifyIssue(io, config, issue, { repo });
      break;
    case "review":
      await reviewIssue(io, config, issue, { repo, override });
      break;
    case "finish":
      await finishIssue(io, config, issue, { repo });
      break;
    case "merge":
      await mergeIssue(io, config, issue, { repo });
      break;
    case "push":
      await pushIssue(io, config, issue, { repo });
      break;
    case "open-pr":
      await openPrIssue(io, config, issue, { repo });
      break;
  }
}
