import { closeSync, openSync, writeSync } from "node:fs";
import { makeParentFolders } from "../parent-folders.js";
import type { Io } from "../cli.js";
import type { Config } from "../config/schema.js";
import { errorMessage } from "../error-message.js";
import { checkPlanAnswer, planAnswerJsonSchema, type PlanAnswer } from "../plan/answer.js";
import { problemLines } from "../problem-lines.js";
import { transitionTask } from "../state/machine.js";
import { planRevisionPath, planTranscriptPath } from "../store/layout.js";
import { PlanFileWriteError, recordPlanRevision } from "../store/plan-file.js";
import type { PlanRevisionSource, Task, TaskStore } from "../store/store.js";
import type { ReviewRange } from "../vcs/provider.js";
import type { PreparedPlanModeRun } from "./assistant-run.js";
import {
  applyRunOutcome,
  failRun,
  pauseForQuotaApproval,
  phaseFailureMessage,
  recordSandboxCleanup,
  recordUsage,
} from "./run-outcome.js";
import type { TipGuard } from "./tip-guard.js";

export interface PlannedRevision {
  version: number;
  planPath: string;
  promptPath: string;
  answer: PlanAnswer;
}

// A result with exitCode means that the run step already printed the message.
export type PlanResult = PlannedRevision | { exitCode: number };

export interface PlanRunRequest {
  store: TaskStore;
  config: Config;
  task: Task;
  io: Io;
  // The spawning state of the run: planning or refining. The messages name it.
  phase: "planning" | "refining";
  prompt: string;
  archived: { version: string; path: string };
  version: number;
  prepared: PreparedPlanModeRun;
  // Layer 3 of the push guard, started before the run.
  tipGuard: TipGuard;
  source: PlanRevisionSource;
  feedback?: string;
  // The caller already moved the task into refining and started its run marker.
  alreadyRefining?: boolean;
  // The captured range that the run can read with no shell. Only a refine run sets it.
  readRange?: ReviewRange;
}

// The request of one plan-mode run that ends in a structured answer. A is the answer, R is the result of record.
export interface PlanModeAnswerRequest<A, R> {
  store: TaskStore;
  config: Config;
  task: Task;
  io: Io;
  // The spawning state of the run. The messages name it.
  phase: "planning" | "refining" | "reviewing";
  prompt: string;
  reviewRange?: ReviewRange;
  readRange?: ReviewRange;
  // The user feedback of a refine. The move into the phase records it.
  feedback?: string;
  // The caller already moved the task into the phase.
  alreadyInPhase?: boolean;
  prepared: PreparedPlanModeRun;
  // Layer 3 of the push guard, started before the run.
  tipGuard: TipGuard;
  transcriptPath: string;
  jsonSchema: Record<string, unknown>;
  check: (output: unknown) => { ok: true; answer: A } | { ok: false; problems: string[] };
  // The noun of the refused message: "a plan" or "findings".
  refused: string;
  // A caller can fail a valid answer before an advisory quota pause.
  answerFailure?: (answer: A) => string | undefined;
  onEntryFailure?: (error: unknown) => { exitCode: number };
  onFailure?: (message: string, times: { startedAt: string; endedAt: string }) => { exitCode: number };
  // Records the answer and moves the task. The times are the start and the end of the assistant run.
  record: (answer: A, times: { startedAt: string; endedAt: string }) => R | { exitCode: number };
}

function refusedAnswerMessage(refused: string, problems: string[]): string {
  return `the assistant returned ${refused} that tasker refuses:\n${problemLines(problems)}`;
}

class RunFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RunFailure";
  }
}

// Runs the assistant in plan mode, writes its events to the transcript and checks its answer. The caller holds the
// task lock. A failure moves the task to failed through failRun, so a result with exitCode already printed its message.
export async function runPlanModeAnswer<A, R>(request: PlanModeAnswerRequest<A, R>): Promise<R | { exitCode: number }> {
  const {
    store,
    config,
    task,
    io,
    phase,
    prompt,
    reviewRange,
    readRange,
    feedback,
    prepared,
    tipGuard,
    transcriptPath,
    jsonSchema,
    check,
    refused,
    answerFailure,
    record,
  } = request;
  if (request.alreadyInPhase !== true) {
    try {
      transitionTask(store, task.id, phase, feedback === undefined ? undefined : { feedback });
    } catch (error) {
      if (request.onEntryFailure !== undefined) return request.onEntryFailure(error);
      throw error;
    }
  }
  let spawnedAt: string | undefined;
  try {
    const startedAt = new Date().toISOString();
    makeParentFolders(transcriptPath);
    const fd = openSync(transcriptPath, "a");
    let outcome;
    try {
      outcome = await prepared.start({
        prompt,
        ...(reviewRange === undefined ? {} : { reviewRange }),
        ...(readRange === undefined ? {} : { readRange }),
        jsonSchema,
        checkAnswer: check,
        onSpawn: (at) => {
          spawnedAt ??= at;
        },
        onEvent: (event) => writeSync(fd, `${JSON.stringify(event)}\n`),
      });
    } finally {
      closeSync(fd);
    }
    recordSandboxCleanup(store, task, outcome);
    const endedAt = new Date().toISOString();
    // A push wins over every outcome, a quota stop included. The usage of the run is still recorded.
    const pushed = await tipGuard.tipFailure();
    if (pushed !== undefined) {
      recordUsage(store, task, outcome);
      throw new RunFailure(pushed);
    }
    const result = applyRunOutcome({
      store,
      task,
      phase,
      timeoutMinutes: config.limits.planTimeoutMin,
      io,
      outcome,
      onFailure: (message) => {
        throw new RunFailure(message);
      },
      quota: { repo: config.repos[task.repoKey], prepared },
    });
    if ("exitCode" in result) return result;
    let earlyAnswer: A | undefined;
    if (answerFailure !== undefined) {
      const checked = check(result.outcome.structuredOutput);
      if (!checked.ok) {
        throw new RunFailure(refusedAnswerMessage(refused, checked.problems));
      }
      earlyAnswer = checked.answer;
      const failure = answerFailure(checked.answer);
      if (failure !== undefined) throw new RunFailure(failure);
    }
    if (result.warning !== undefined) return pauseForQuotaApproval(store, task, io, phase, result.warning);
    const checked =
      earlyAnswer === undefined ? check(result.outcome.structuredOutput) : { ok: true as const, answer: earlyAnswer };
    if (!checked.ok) {
      throw new RunFailure(refusedAnswerMessage(refused, checked.problems));
    }
    return record(checked.answer, { startedAt, endedAt });
  } catch (error) {
    const message = error instanceof RunFailure ? error.message : phaseFailureMessage(phase, errorMessage(error));
    if (request.onFailure !== undefined) {
      const endedAt = new Date().toISOString();
      return request.onFailure(message, { startedAt: spawnedAt ?? endedAt, endedAt });
    }
    return failRun(store, task, io, message);
  }
}

// Runs the assistant in plan mode and records the plan revision. The caller holds the task lock.
export function runPlanRevision(request: PlanRunRequest): Promise<PlanResult> {
  const {
    store,
    config,
    task,
    io,
    phase,
    prompt,
    archived,
    version,
    prepared,
    tipGuard,
    source,
    feedback,
    alreadyRefining,
    readRange,
  } = request;
  return runPlanModeAnswer({
    store,
    config,
    task,
    io,
    phase,
    alreadyInPhase: alreadyRefining,
    prompt,
    readRange,
    feedback,
    prepared,
    tipGuard,
    transcriptPath: planTranscriptPath(config.dataRoot, task, version),
    jsonSchema: planAnswerJsonSchema(),
    check: checkPlanAnswer,
    refused: "a plan",
    record: (answer): PlanResult => {
      try {
        recordPlanRevision(
          store,
          config.dataRoot,
          task.id,
          {
            version,
            source,
            ...(feedback === undefined ? {} : { feedback }),
            answer,
            prompt: archived.version,
          },
          "awaiting_plan_review",
        );
      } catch (error) {
        // Only the write of the plan file has its own message. Each other error goes to the outer catch.
        if (!(error instanceof PlanFileWriteError)) throw error;
        return failRun(store, task, io, error.message);
      }
      return {
        version,
        planPath: planRevisionPath(config.dataRoot, task, version),
        promptPath: archived.path,
        answer,
      };
    },
  });
}
