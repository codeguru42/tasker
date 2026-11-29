import type { Io } from "../cli.js";
import type { Config } from "../config/schema.js";
import type { IssueRef } from "../issue-key/ref.js";
import { archivePrompt } from "../prompts/archive.js";
import { earlierReviewsText, REVIEW_PROMPT_NAME } from "../prompts/review.js";
import { taskerPrompt } from "../prompts/tasker-template.js";
import { fillTemplate } from "../prompts/template.js";
import { checkReviewAnswer, reviewAnswerJsonSchema } from "../review/answer.js";
import type { FindingEntry } from "../review/findings-text.js";
import { approvedResetsAtOf, transitionWithReview } from "../state/machine.js";
import { reviewTranscriptPath } from "../store/layout.js";
import { withTaskLock } from "../store/locks.js";
import type { TaskStore } from "../store/store.js";
import { vcsForRepo } from "../vcs/provider.js";
import { prepareTaskPlanModeRun } from "./assistant-run.js";
import { runPlanModeAnswer } from "./plan-run.js";
import { failRun } from "./run-outcome.js";
import { assertBaseMoved } from "./parent.js";
import { requireBaseRevision, requireBranch, requireWorktree, taskInState } from "./task-state.js";
import { startTipGuard } from "./tip-guard.js";

export interface ReviewRequest {
  config: Config;
  ref: IssueRef;
  // The task that the lookup found. The review reads it again under the task lock.
  taskId: number;
  env: NodeJS.ProcessEnv;
  io: Io;
}

export interface Reviewed {
  issueKey: string;
  number: number;
  findings: FindingEntry[];
  promptPath: string;
  transcriptPath: string;
}

// A result with exitCode means that the run step already printed the message.
export type ReviewResult = Reviewed | { exitCode: number };

// Reviews the committed work of the task in a new session of the assistant and records the review.
// The task lock covers all the steps. It does not wait.
export async function reviewTask(store: TaskStore, request: ReviewRequest): Promise<ReviewResult> {
  return withTaskLock(store, request.ref.repoKey, request.ref.key, () => reviewLocked(store, request));
}

async function reviewLocked(store: TaskStore, request: ReviewRequest): Promise<ReviewResult> {
  const { config, env, io } = request;
  const task = taskInState(store, request.taskId, "review");
  assertBaseMoved(store, task);
  requireWorktree(task);
  const branch = requireBranch(task);
  const { vcs, ctx } = vcsForRepo(config, task.repoKey, env);
  const baseRef = requireBaseRevision(vcs, task);
  const tipRefRevision = await vcs.taskRefRevision(ctx, { taskRef: branch });
  const baseRevision = await vcs.resolveCommitRevision(ctx, { revision: baseRef });
  const tipRevision = await vcs.resolveCommitRevision(ctx, { revision: tipRefRevision });
  const reviewRange = { baseRevision, tipRevision };
  const branchCommits = await vcs.ownCommits(ctx, { taskRef: branch, baseRevision });
  const tipGuard = await startTipGuard(vcs, ctx, branch);
  const earlier = earlierReviewsText(store.listReviews(task.id), store.listPlanRevisions(task.id));
  const template = taskerPrompt(REVIEW_PROMPT_NAME);
  const prompt = fillTemplate(REVIEW_PROMPT_NAME, template, {
    EARLIER_REVIEWS: earlier,
    BRANCH_COMMITS: branchCommits,
  });
  const archived = archivePrompt(config.dataRoot, REVIEW_PROMPT_NAME, template);
  const prepared = await prepareTaskPlanModeRun({
    config,
    store,
    task,
    role: "review",
    env,
    session: { resume: false },
    approvedResetsAt: approvedResetsAtOf(store, task.id),
  });
  const number = store.nextReview(task.id);
  store.recordReviewSession(task.id, number, {
    sessionId: prepared.sessionId,
    provider: prepared.session.provider,
    model: prepared.session.model,
    effort: prepared.session.effort,
    trustedExtensions: prepared.session.trustedExtensions,
  });
  const transcriptPath = reviewTranscriptPath(config.dataRoot, task, number);
  return runPlanModeAnswer({
    store,
    config,
    task,
    io,
    phase: "reviewing",
    prompt,
    reviewRange,
    prepared,
    tipGuard,
    transcriptPath,
    jsonSchema: reviewAnswerJsonSchema(),
    check: checkReviewAnswer,
    refused: "findings",
    answerFailure: (answer) =>
      answer.error === null
        ? undefined
        : failRun(store, task, io, `reviewing failed: the reviewer could not get the diff\n${answer.error}`),
    record: ({ findings }, { startedAt, endedAt }): Reviewed => {
      transitionWithReview(store, task.id, findings.length === 0 ? "awaiting_work_review" : "reviewed", {
        number,
        revision: tipRevision,
        prompt: archived.version,
        startedAt,
        endedAt,
        findings,
      });
      return {
        issueKey: task.issueKey,
        number,
        findings: store.getReview(task.id, number)!.findings,
        promptPath: archived.path,
        transcriptPath,
      };
    },
  });
}
