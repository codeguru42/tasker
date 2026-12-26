import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join, relative } from "node:path";
import { pathSlug } from "../issue-key/path-slug.js";
import type { Task } from "./store.js";

export interface DataRootLayout {
  root: string;
  clones: string;
  artifacts: string;
  prompts: string;
  database: string;
}

export interface MilestonePlannerLayout {
  root: string;
  specPlanners: {
    root: string;
    approvedSpecLink: string;
  };
  specPlanner: {
    root: string;
    spec: string;
    drafts: string;
    proposals: string;
    questions: string;
    questionStates: string;
    decisions: string;
    final: string;
  };
  ticketPlanner: {
    root: string;
    questions: string;
    paneProposals: string;
  };
}

export function milestoneDir(dataRoot: string, repoSlug: string, plannerSlug: string): string {
  return join(dataRoot, repoSlug, plannerSlug);
}

function specPlannersDir(milestoneRoot: string): string {
  return join(milestoneRoot, "spec-planners");
}

function ticketPlannerDir(milestoneRoot: string): string {
  return join(milestoneRoot, "ticket-planner");
}

export function approvedSpecLinkPath(dataRoot: string, repoSlug: string, plannerSlug: string): string {
  return join(specPlannersDir(milestoneDir(dataRoot, repoSlug, plannerSlug)), "final");
}

function numberedSpecPlannerDir(specPlannersRoot: string, number: number): string {
  return join(specPlannersRoot, String(number));
}

function numberedSpecPlannerFinalDir(specPlannersRoot: string, number: number): string {
  return join(numberedSpecPlannerDir(specPlannersRoot, number), "final");
}

export function approvedSpecLinkLayout(
  dataRoot: string,
  repoSlug: string,
  plannerSlug: string,
  number: number,
): { linkPath: string; tempPath: string; relativeTarget: string } {
  const milestoneRoot = milestoneDir(dataRoot, repoSlug, plannerSlug);
  const specPlannersRoot = specPlannersDir(milestoneRoot);
  return {
    linkPath: approvedSpecLinkPath(dataRoot, repoSlug, plannerSlug),
    tempPath: join(specPlannersRoot, `.final.${process.pid}.${randomUUID()}.tmp`),
    relativeTarget: relative(specPlannersRoot, numberedSpecPlannerFinalDir(specPlannersRoot, number)),
  };
}

export function ticketPlannerQuestionsDir(dataRoot: string, repoSlug: string, plannerSlug: string): string {
  return join(ticketPlannerDir(milestoneDir(dataRoot, repoSlug, plannerSlug)), "questions");
}

// The folder of the pane proposal files of the ticket planning session. It makes no folder.
export function ticketPlannerPaneProposalsDir(dataRoot: string, repoSlug: string, plannerSlug: string): string {
  return join(ticketPlannerDir(milestoneDir(dataRoot, repoSlug, plannerSlug)), "pane-proposals");
}

export function milestonePlannerLayout(
  dataRoot: string,
  repoSlug: string,
  initialName: string,
  specPlannerNumber: number,
): MilestonePlannerLayout {
  const plannerSlug = pathSlug(initialName);
  const root = milestoneDir(dataRoot, repoSlug, plannerSlug);
  const specPlannersRoot = specPlannersDir(root);
  const specPlannerRoot = numberedSpecPlannerDir(specPlannersRoot, specPlannerNumber);
  const ticketPlannerRoot = ticketPlannerDir(root);

  return {
    root,
    specPlanners: {
      root: specPlannersRoot,
      approvedSpecLink: approvedSpecLinkPath(dataRoot, repoSlug, plannerSlug),
    },
    specPlanner: {
      root: specPlannerRoot,
      spec: join(specPlannerRoot, "spec"),
      drafts: join(specPlannerRoot, "drafts"),
      proposals: join(specPlannerRoot, "proposals"),
      questions: join(specPlannerRoot, "questions"),
      questionStates: join(specPlannerRoot, "questions", "question-states.md"),
      decisions: join(specPlannerRoot, "decisions"),
      final: numberedSpecPlannerFinalDir(specPlannersRoot, specPlannerNumber),
    },
    ticketPlanner: {
      root: ticketPlannerRoot,
      questions: ticketPlannerQuestionsDir(dataRoot, repoSlug, plannerSlug),
      paneProposals: ticketPlannerPaneProposalsDir(dataRoot, repoSlug, plannerSlug),
    },
  };
}

export function dataRootLayout(dataRoot: string): DataRootLayout {
  return {
    root: dataRoot,
    clones: join(dataRoot, "clones"),
    artifacts: join(dataRoot, "artifacts"),
    prompts: join(dataRoot, "prompts"),
    database: join(dataRoot, "tasker.db"),
  };
}

export function plannerDatabasePath(dataRoot: string): string {
  return join(dataRoot, "planner.db");
}

// Creates the folders that are missing. It does not create the database file.
export function createDataRoot(dataRoot: string): DataRootLayout {
  const layout = dataRootLayout(dataRoot);
  for (const path of [layout.root, layout.clones, layout.artifacts, layout.prompts]) {
    mkdirSync(path, { recursive: true });
  }
  return layout;
}

// The folder of the files of one attempt. It makes no folder.
export function taskArtifactsDir(dataRoot: string, task: Pick<Task, "issueKey" | "attempt">): string {
  return join(dataRootLayout(dataRoot).artifacts, pathSlug(task.issueKey), `attempt-${task.attempt}`);
}

// The folder of the assistant sessions of one attempt. It makes no folder.
export function taskSessionsDir(dataRoot: string, task: Pick<Task, "issueKey" | "attempt">): string {
  return join(taskArtifactsDir(dataRoot, task), "sessions");
}

// The limits file for one pi session. It makes no file.
export function guardLimitsPath(sessionDir: string, sessionId: string): string {
  return join(sessionDir, `${sessionId}.guard.json`);
}

// The folder of the logs of one attempt. It makes no folder.
export function taskLogsDir(dataRoot: string, task: Pick<Task, "issueKey" | "attempt">): string {
  return join(taskArtifactsDir(dataRoot, task), "logs");
}

// The folder of the logs of one verify run. It makes no folder.
export function verifyRunDir(dataRoot: string, task: Pick<Task, "issueKey" | "attempt">, run: number): string {
  return join(taskLogsDir(dataRoot, task), `verify-run-${run}`);
}

// The log of the command at position (from 1) of one verify run. Each reader and writer takes the path from here. It makes no file.
export function verifyCommandLogPath(
  dataRoot: string,
  task: Pick<Task, "issueKey" | "attempt">,
  run: number,
  position: number,
): string {
  return join(verifyRunDir(dataRoot, task, run), `verify-${position}.log`);
}

// The folder of the plan files of one attempt. It makes no folder.
export function taskPlansDir(dataRoot: string, task: Pick<Task, "issueKey" | "attempt">): string {
  return join(taskArtifactsDir(dataRoot, task), "plans");
}

// The plan file of one revision. Each reader takes the path from here. It makes no file.
export function planRevisionPath(dataRoot: string, task: Pick<Task, "issueKey" | "attempt">, version: number): string {
  return join(taskPlansDir(dataRoot, task), `v${version}.md`);
}

// The folder of the transcripts of one attempt. It makes no folder.
export function taskTranscriptsDir(dataRoot: string, task: Pick<Task, "issueKey" | "attempt">): string {
  return join(taskArtifactsDir(dataRoot, task), "transcripts");
}

// The transcript of the planning run of one plan version: one JSON event on each line, opened for
// append. Each writer takes the path from here. It makes no file.
export function planTranscriptPath(
  dataRoot: string,
  task: Pick<Task, "issueKey" | "attempt">,
  version: number,
): string {
  return join(taskTranscriptsDir(dataRoot, task), `plan-v${version}.jsonl`);
}

// The transcript of the run of one review: one JSON event on each line, opened for append. Each writer takes the
// path from here. It makes no file.
export function reviewTranscriptPath(
  dataRoot: string,
  task: Pick<Task, "issueKey" | "attempt">,
  number: number,
): string {
  return join(taskTranscriptsDir(dataRoot, task), `review-${number}.jsonl`);
}

// The transcript of the execute runs of one plan version: one JSON event on each line, opened for append, so the
// runs of one revision share one history. Each writer takes the path from here. It makes no file.
export function executeTranscriptPath(
  dataRoot: string,
  task: Pick<Task, "issueKey" | "attempt">,
  version: number,
): string {
  return join(taskTranscriptsDir(dataRoot, task), `execute-v${version}.jsonl`);
}

// The path of the file that tasker doctor writes and deletes in dataRoot. The name is new for
// each call, so two doctors that run at the same time do not use the same file. It makes no file.
export function doctorProbePath(dataRoot: string): string {
  return join(dataRoot, `.doctor-probe-${process.pid}-${randomUUID()}`);
}

// The file that holds the JSON schema of an assistant run.
export function assistantSchemaPath(sessionDir: string, sessionId: string): string {
  return join(sessionDir, `${sessionId}.schema.json`);
}
