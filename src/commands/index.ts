import type { RegisterCommand } from "../cli.js";
import { abort } from "./abort.js";
import { accept } from "./accept.js";
import { approve } from "./approve.js";
import { doctor } from "./doctor.js";
import { execute } from "./execute.js";
import { finish } from "./finish.js";
import { installSkills } from "./install-skills.js";
import { markLanded } from "./mark-landed.js";
import { updateBranch } from "./update-branch.js";
import { merge } from "./merge.js";
import { openPr } from "./open-pr.js";
import { push } from "./push.js";
import { model } from "./model.js";
import { show } from "./show.js";
import { showEvents } from "./show-events.js";
import { plan } from "./plan.js";
import { refine } from "./refine.js";
import { reopen } from "./reopen.js";
import { retry } from "./retry.js";
import { resume } from "./resume.js";
import { approveCredits } from "./approve-credits.js";
import { dismissReview } from "./dismiss-review.js";
import { review } from "./review.js";
import { showBootstrap } from "./show-bootstrap.js";
import { showPlan } from "./show-plan.js";
import { showQuestions } from "./show-questions.js";
import { showReview } from "./show-review.js";
import { showVerify } from "./show-verify.js";
import { showConfig } from "./show-config.js";
import { showConfigSchema } from "./show-config-schema.js";
import { showQuota } from "./show-quota.js";
import { start } from "./start.js";
import { status } from "./status.js";
import { unapprove } from "./unapprove.js";
import { verify } from "./verify.js";
import { specPlanner } from "./spec-planner.js";
import { orchestrator } from "./orchestrator.js";
import { ticketPlanner } from "./ticket-planner.js";
import { nameCodexSession } from "./name-codex-session.js";

export const commands: RegisterCommand[] = [
  showConfig,
  showConfigSchema,
  showQuota,
  doctor,
  installSkills,
  model,
  specPlanner,
  ticketPlanner,
  orchestrator,
  nameCodexSession,
];

export const taskCommands: RegisterCommand[] = [
  show,
  showEvents,
  showBootstrap,
  showPlan,
  showQuestions,
  showVerify,
  showReview,
  start,
  plan,
  refine,
  reopen,
  approve,
  unapprove,
  execute,
  verify,
  review,
  dismissReview,
  retry,
  resume,
  approveCredits,
  accept,
  merge,
  push,
  openPr,
  markLanded,
  updateBranch,
  finish,
  abort,
  status,
];

export const registerTask: RegisterCommand = (program, io) => {
  const task = program.command("task").description("Work on tasks");
  for (const register of taskCommands) register(task, io);
};
