import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { isPathSlug, milestoneSlug as milestoneSlugOf, pathSlug } from "../issue-key/path-slug.js";
import type { Task } from "./store.js";

export interface DataRootLayout {
  root: string;
  clones: string;
  artifacts: string;
  prompts: string;
  database: string;
}

// The folder of a role, the five subfolders that each role has and the state file of its questions.
export interface RoleFolders {
  root: string;
  drafts: string;
  questions: string;
  proposals: string;
  writer: string;
  questionStates: string;
  decisions: string;
}

// The folder of one run of the ticket planner.
export interface TicketPlannerRunLayout extends RoleFolders {
  proposalStates: string;
}

// The orchestrator folder of a milestone or of a set scope.
export interface OrchestratorLayout extends RoleFolders {
  handoffs: string;
}

export interface MilestonePlannerLayout {
  root: string;
  specPlanners: {
    root: string;
    approvedSpecLink: string;
  };
  specPlanner: RoleFolders & {
    spec: string;
    workingSpec: string;
    final: string;
    finalSpec: string;
    finalHandoff: string;
  };
}

function checkRepoSlug(repoSlug: string): void {
  if (!isPathSlug(repoSlug)) throw new Error(`not a repo slug: ${JSON.stringify(repoSlug)}`);
}

// The milestone folder. Each other helper of a milestone path calls it, so its checks hold for all of them. A repo slug
// is a value that pathSlug() gives back with no change. A milestone slug is such a value in lower case. For each other
// value, the helper gives an error and no path. No helper of a milestone path makes a folder or a link.
export function milestoneDir(dataRoot: string, repoSlug: string, milestoneSlug: string): string {
  checkRepoSlug(repoSlug);
  if (!isPathSlug(milestoneSlug) || milestoneSlug !== milestoneSlug.toLowerCase()) {
    throw new Error(`not a milestone slug: ${JSON.stringify(milestoneSlug)}`);
  }
  return join(dataRoot, repoSlug, milestoneSlug);
}

function roleFolders(root: string): RoleFolders {
  const questions = join(root, "questions");
  return {
    root,
    drafts: join(root, "drafts"),
    questions,
    proposals: join(root, "proposals"),
    writer: join(root, "writer"),
    questionStates: questionStatesPath(questions),
    decisions: join(root, "decisions"),
  };
}

function specPlannersDir(milestoneRoot: string): string {
  return join(milestoneRoot, "spec-planners");
}

function ticketPlannerDir(milestoneRoot: string): string {
  return join(milestoneRoot, "ticket-planner");
}

// The parents of the numbered role folders of a milestone.
export function plannerRunParents(
  dataRoot: string,
  repoSlug: string,
  milestoneSlug: string,
): { specPlanners: string; ticketPlanner: string } {
  const root = milestoneDir(dataRoot, repoSlug, milestoneSlug);
  return { specPlanners: specPlannersDir(root), ticketPlanner: ticketPlannerDir(root) };
}

// The table with the state of each question in a questions folder.
export function questionStatesPath(questions: string): string {
  return join(questions, "question-states.md");
}

export function approvedSpecLinkPath(dataRoot: string, repoSlug: string, milestoneSlug: string): string {
  return join(specPlannersDir(milestoneDir(dataRoot, repoSlug, milestoneSlug)), "final");
}

// The file of the approved spec, behind the link.
export function approvedSpecPath(dataRoot: string, repoSlug: string, milestoneSlug: string): string {
  return join(approvedSpecLinkPath(dataRoot, repoSlug, milestoneSlug), "spec.md");
}

// The file of the handoff note of the approved spec, behind the link.
export function approvedHandoffPath(dataRoot: string, repoSlug: string, milestoneSlug: string): string {
  return join(approvedSpecLinkPath(dataRoot, repoSlug, milestoneSlug), "handoff.md");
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
  milestoneSlug: string,
  number: number,
): { linkPath: string; tempPath: string; relativeTarget: string } {
  const specPlannersRoot = specPlannersDir(milestoneDir(dataRoot, repoSlug, milestoneSlug));
  return {
    linkPath: approvedSpecLinkPath(dataRoot, repoSlug, milestoneSlug),
    tempPath: join(specPlannersRoot, `.final.${process.pid}.${randomUUID()}.tmp`),
    relativeTarget: relative(specPlannersRoot, numberedSpecPlannerFinalDir(specPlannersRoot, number)),
  };
}

// The paths of a milestone and of its spec planner with the number. initialName is the full name of the milestone.
export function milestonePlannerLayout(
  dataRoot: string,
  repoSlug: string,
  initialName: string,
  specPlannerNumber: number,
): MilestonePlannerLayout {
  // This check comes first, so that the error names the repo slug when both values are bad.
  checkRepoSlug(repoSlug);
  const milestoneSlug = milestoneSlugOf(initialName);
  const root = milestoneDir(dataRoot, repoSlug, milestoneSlug);
  const specPlannersRoot = specPlannersDir(root);
  const folders = roleFolders(numberedSpecPlannerDir(specPlannersRoot, specPlannerNumber));
  const spec = join(folders.root, "spec");
  const final = numberedSpecPlannerFinalDir(specPlannersRoot, specPlannerNumber);

  return {
    root,
    specPlanners: {
      root: specPlannersRoot,
      approvedSpecLink: approvedSpecLinkPath(dataRoot, repoSlug, milestoneSlug),
    },
    specPlanner: {
      ...folders,
      spec,
      workingSpec: join(spec, "spec.md"),
      final,
      finalSpec: join(final, "spec.md"),
      finalHandoff: join(final, "handoff.md"),
    },
  };
}

// The folders of one run of the ticket planner. The first run is 1.
export function ticketPlannerRunLayout(
  dataRoot: string,
  repoSlug: string,
  milestoneSlug: string,
  run: number,
): TicketPlannerRunLayout {
  const folders = roleFolders(join(ticketPlannerDir(milestoneDir(dataRoot, repoSlug, milestoneSlug)), String(run)));
  return { ...folders, proposalStates: join(folders.root, "proposal-states.md") };
}

// The folder of the outside links. It is next to the run folders of the ticket planner.
export function outsideSpecLinksDir(dataRoot: string, repoSlug: string, milestoneSlug: string): string {
  return join(ticketPlannerDir(milestoneDir(dataRoot, repoSlug, milestoneSlug)), "outside-spec");
}

// The outside link of the spec planner with the number, in the folder of outsideSpecLinksDir().
// Its target is relative, because an absolute target breaks when the milestone folder gets a new name.
export function outsideSpecLinkLayout(
  dataRoot: string,
  repoSlug: string,
  milestoneSlug: string,
  number: number,
): { folder: string; linkPath: string; relativeTarget: string } {
  const milestoneRoot = milestoneDir(dataRoot, repoSlug, milestoneSlug);
  const folder = outsideSpecLinksDir(dataRoot, repoSlug, milestoneSlug);
  const { proposals } = roleFolders(numberedSpecPlannerDir(specPlannersDir(milestoneRoot), number));
  return {
    folder,
    linkPath: join(folder, String(number)),
    relativeTarget: relative(folder, join(proposals, "outside-spec")),
  };
}

// The folders of an orchestrator. The folder name is the milestone slug for a milestone scope, and the slug of the own
// name for a set scope.
export function orchestratorLayout(dataRoot: string, repoSlug: string, folderName: string): OrchestratorLayout {
  const folders = roleFolders(join(milestoneDir(dataRoot, repoSlug, folderName), "orchestrator"));
  return { ...folders, handoffs: join(folders.root, "handoffs") };
}

// The parent of the old orchestrator folders. Only a layout step uses it.
export function oldOrchestratorsDir(dataRoot: string, repoSlug: string): string {
  checkRepoSlug(repoSlug);
  return join(dataRoot, repoSlug, "orchestrators");
}

// The old paths of the ticket planner, from before it had run folders. Only a layout step uses them.
export function oldTicketPlannerLayout(
  dataRoot: string,
  repoSlug: string,
  milestoneSlug: string,
): { root: string; proposals: string; outsideSpec: string } {
  const root = ticketPlannerDir(milestoneDir(dataRoot, repoSlug, milestoneSlug));
  const proposals = join(root, "proposals");
  return { root, proposals, outsideSpec: join(proposals, "outside-spec") };
}

// The old folder of the pane proposal files of one run of the ticket planner. Only a layout step uses it.
export function oldPaneProposalsDir(dataRoot: string, repoSlug: string, milestoneSlug: string, run: number): string {
  return join(ticketPlannerRunLayout(dataRoot, repoSlug, milestoneSlug, run).root, "pane-proposals");
}

// A folder of the data root that can be a repo folder. A layout step gives a name from a folder list, so the helper
// makes no check.
export function repoFolderPath(dataRoot: string, repoFolder: string): string {
  return join(dataRoot, repoFolder);
}

// An entry of a repo folder. A layout step gives names from folder lists, so the helper makes no check.
export function repoFolderEntryPath(dataRoot: string, repoFolder: string, name: string): string {
  return join(repoFolderPath(dataRoot, repoFolder), name);
}

// The temporary file of the layout migration for target, in the folder of target. The name is the same for each call,
// so that a later run finds the file that a stop left. The hash keeps the name short also for a long target name.
export function layoutTempPath(target: string): string {
  const hash = createHash("sha256").update(basename(target)).digest("hex");
  return join(dirname(target), `.tasker-layout-${hash}.tmp`);
}

// True when name is the file name of a path that layoutTempPath() gives.
export function isLayoutTempName(name: string): boolean {
  return /^\.tasker-layout-[0-9a-f]{64}\.tmp$/.test(name);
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

export function roleDatabasePath(dataRoot: string): string {
  return join(dataRoot, "roles.db");
}

// The path of the role database of an older tasker. Only renamePlannerDatabase() uses it.
export function oldPlannerDatabasePath(dataRoot: string): string {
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

// The old folder for the temporary files of the sessions. Only a layout step uses it. The variable TASKER_OLD_TEMP_DIR
// names another folder, so that no test reads the real one.
export function oldTempRoot(env: NodeJS.ProcessEnv): string {
  const folder = env.TASKER_OLD_TEMP_DIR;
  return folder === undefined || folder.trim() === "" ? "/tmp/tasker" : folder;
}

// The old folder of the input files and the drafts of the planners with this slug. Only a layout step uses it.
export function oldInputFilesDir(tempRoot: string, slug: string): string {
  return join(tempRoot, slug, "drafts");
}
