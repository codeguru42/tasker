import type { Io } from "../cli.js";
import type { Config } from "../config/schema.js";
import type { IssueRef } from "../issue-key/ref.js";
import { archivePrompt } from "../prompts/archive.js";
import { earlierReviewsText, REVIEW_PROMPT_NAME } from "../prompts/review.js";
import { taskerPrompt } from "../prompts/tasker-template.js";
import { fillTemplate } from "../prompts/template.js";
import { checkReviewAnswer, reviewAnswerJsonSchema } from "../review/answer.js";
import type { FindingEntry } from "../review/findings-text.js";
import { approvedResetsAtOf, transitionWithFailedReview, transitionWithReview } from "../state/machine.js";
import { reviewTranscriptPath } from "../store/layout.js";
import { withTaskLock } from "../store/locks.js";
import type { TaskStore } from "../store/store.js";
import { vcsForRepo } from "../vcs/provider.js";
import { prepareTaskPlanModeRun } from "./assistant-run.js";
import { capturedRange } from "./captured-range.js";
import { runPlanModeAnswer } from "./plan-run.js";
import { failRun, phaseFailureMessage } from "./run-outcome.js";
import { configForRun, type SessionOverride } from "./session-override.js";
import { assertBaseMoved } from "./parent.js";
import { requireBaseRevision, requireBranch, requireWorktree, taskInState } from "./task-state.js";
import { startTipGuard } from "./tip-guard.js";
import { errorMessage } from "../error-message.js";

export interface ReviewRequest {
  config: Config;
  ref: IssueRef;
  // The task that the lookup found. The review reads it again under the task lock.
  taskId: number;
  env: NodeJS.ProcessEnv;
  io: Io;
  // The values for the new review session.
  override?: SessionOverride;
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
  const { env, io } = request;
  const task = taskInState(store, request.taskId, "review");
  const config = configForRun(request.config, request.override, {
    repoKey: task.repoKey,
    issueKey: task.issueKey,
    command: "review",
    use: { kind: "new", role: "review" },
  });
  assertBaseMoved(store, task);
  requireWorktree(task);
  const branch = requireBranch(task);
  const { vcs, ctx } = vcsForRepo(config, task.repoKey, env);
  const reviewRange = await capturedRange(vcs, ctx, { baseRef: requireBaseRevision(vcs, task), branch });
  const tipGuard = await startTipGuard(vcs, ctx, branch);
  const reviews = store.listReviews(task.id);
  let number = store.nextReview(task.id);
  const sessionCreatedAt = store.reviewSessionCreatedAt(task.id, number);
  const planRevisions = store.listPlanRevisions(task.id);
  if (sessionCreatedAt !== undefined) {
    reviews.push(
      store.recordFailedReview(task.id, {
        number,
        revision: "",
        prompt: "",
        startedAt: sessionCreatedAt,
        endedAt: sessionCreatedAt,
        error: "tasker recorded a failed review for a session with no review row",
      }),
    );
    number = store.nextReview(task.id);
  }
  const earlier = earlierReviewsText(reviews, planRevisions);
  const template = taskerPrompt(REVIEW_PROMPT_NAME);
  const prompt = fillTemplate(REVIEW_PROMPT_NAME, template, {
    EARLIER_REVIEWS: earlier,
    BASE_REVISION: reviewRange.baseRevision,
    TIP_REVISION: reviewRange.tipRevision,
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
  store.recordReviewSession(task.id, number, {
    sessionId: prepared.sessionId,
    provider: prepared.session.provider,
    model: prepared.session.model,
    effort: prepared.session.effort,
    trustedExtensions: prepared.session.trustedExtensions,
  });
  const transcriptPath = reviewTranscriptPath(config.dataRoot, task, number);
  let reviewCommitted = false;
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
        : phaseFailureMessage("reviewing", `the reviewer could not get the diff\n${answer.error}`),
    onEntryFailure: (error) => {
      const at = new Date().toISOString();
      const message = phaseFailureMessage("reviewing", errorMessage(error));
      store.recordFailedReview(task.id, {
        number,
        revision: reviewRange.tipRevision,
        prompt: archived.version,
        startedAt: at,
        endedAt: at,
        error: message,
      });
      io.stderr(`${message}\n`);
      return { exitCode: 1 };
    },
    onFailure: (message, times) => {
      if (reviewCommitted) return failRun(store, task, io, message);
      transitionWithFailedReview(store, task.id, {
        number,
        revision: reviewRange.tipRevision,
        prompt: archived.version,
        startedAt: times.startedAt,
        endedAt: times.endedAt,
        error: message,
      });
      io.stderr(`${message}\n`);
      return { exitCode: 1 };
    },
    record: ({ findings }, { startedAt, endedAt }): Reviewed => {
      transitionWithReview(store, task.id, findings.length === 0 ? "awaiting_work_review" : "reviewed", {
        number,
        revision: reviewRange.tipRevision,
        prompt: archived.version,
        startedAt,
        endedAt,
        findings,
      });
      reviewCommitted = true;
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
