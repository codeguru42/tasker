import type { Io } from "../cli.js";
import type { Config } from "../config/schema.js";
import type { IssueRef } from "../issue-key/ref.js";
import { issueProviderFor } from "../issues/provider.js";
import { archivePrompt } from "../prompts/archive.js";
import { PLAN_PROMPT_NAME, planIssueComments, planIssueText } from "../prompts/plan.js";
import { taskerPrompt } from "../prompts/tasker-template.js";
import { fillTemplate } from "../prompts/template.js";
import { approvedResetsAtOf } from "../state/machine.js";
import { withTaskLock } from "../store/locks.js";
import type { TaskStore } from "../store/store.js";
import { vcsForRepo } from "../vcs/provider.js";
import { prepareTaskPlanModeRun } from "./assistant-run.js";
import { runPlanRevision, type PlanResult } from "./plan-run.js";
import { assertSessionModel } from "./session-model.js";
import { configForRun, type SessionOverride } from "./session-override.js";
import { requireBranch, taskInState } from "./task-state.js";
import { startTipGuard } from "./tip-guard.js";

export interface PlanRequest {
  config: Config;
  ref: IssueRef;
  // The task that the lookup found. The plan reads it again under the task lock.
  taskId: number;
  env: NodeJS.ProcessEnv;
  io: Io;
  // The values for a new plan session. The plan refuses them when it continues a stored session.
  override?: SessionOverride;
}

// Runs the assistant in plan mode and records the next plan revision. The task lock covers all the steps. It does not wait.
export async function planTask(store: TaskStore, request: PlanRequest): Promise<PlanResult> {
  return withTaskLock(store, request.ref.repoKey, request.ref.key, () => planLocked(store, request));
}

async function planLocked(store: TaskStore, request: PlanRequest): Promise<PlanResult> {
  const { ref, env, io } = request;
  const task = taskInState(store, request.taskId, "plan");
  const stored = store.planSession(task.id);
  const config = configForRun(request.config, request.override, {
    repoKey: task.repoKey,
    issueKey: task.issueKey,
    command: "plan",
    use: stored ? { kind: "continued", session: "plan" } : { kind: "new", role: "plan" },
  });
  if (stored) await assertSessionModel(stored, env, `the plan session of ${task.issueKey}`);
  const issue = await issueProviderFor(config, ref.repoKey).fetchIssue(ref, env);
  const { vcs, ctx } = vcsForRepo(config, task.repoKey, env);
  const tipGuard = await startTipGuard(vcs, ctx, requireBranch(task));
  const template = taskerPrompt(PLAN_PROMPT_NAME);
  const prompt = fillTemplate(PLAN_PROMPT_NAME, template, {
    ISSUE_TEXT: planIssueText({ key: task.issueKey, title: issue.title, body: issue.body }),
    ISSUE_COMMENTS: planIssueComments(issue.comments),
  });
  const archived = archivePrompt(config.dataRoot, PLAN_PROMPT_NAME, template);
  const version = store.nextPlanVersion(task.id);
  const prepared = await prepareTaskPlanModeRun({
    config,
    store,
    task,
    role: "plan",
    env,
    session: stored ? { resume: true, sessionId: stored.sessionId, recorded: stored } : { resume: false },
    approvedResetsAt: approvedResetsAtOf(store, task.id),
  });
  store.recordPlanSession(task.id, {
    sessionId: prepared.sessionId,
    provider: prepared.session.provider,
    model: prepared.session.model,
    effort: prepared.session.effort,
    trustedExtensions: prepared.session.trustedExtensions,
  });
  return runPlanRevision({
    store,
    config,
    task,
    io,
    phase: "planning",
    prompt,
    archived,
    version,
    prepared,
    tipGuard,
    source: "plan",
  });
}
