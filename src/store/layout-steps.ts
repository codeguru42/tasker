import { type Dirent, lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { compareText } from "../compare-text.js";
import type { Config } from "../config/schema.js";
import { hasErrnoCode } from "../errno.js";
import { isPathSlug, milestoneFirstWord, milestoneSlug, repoSlug } from "../issue-key/path-slug.js";
import { projectOf } from "../issue-key/resolve.js";
import { issueProviderFor } from "../issues/provider.js";
import { isWholeNumberText } from "../whole-number-text.js";
import { entryAt } from "./layout-check.js";
import {
  milestonePlannerLayout,
  oldInputFilesDir,
  oldOrchestratorsDir,
  oldPaneProposalsDir,
  oldTempRoot,
  oldTicketPlannerLayout,
  orchestratorLayout,
  outsideSpecLinkLayout,
  plannerRunParents,
  questionStatesPath,
  repoFolderEntryPath,
  repoFolderPath,
  ticketPlannerRunLayout,
} from "./layout.js";

// One move of a file, a link or a folder with all files in it. Both paths are absolute. linkTarget is only for a move
// whose from is a link: the link at to gets this text as its target text.
export interface LayoutMove {
  from: string;
  to: string;
  linkTarget?: string;
}

// The data that a step can use besides the data root.
export interface LayoutStepContext {
  config: Config;
  env: NodeJS.ProcessEnv;
}

// The moves of one change of the folder layout. The step only reads, and it moves nothing itself.
export type LayoutStep = (dataRoot: string, context: LayoutStepContext) => LayoutMove[] | Promise<LayoutMove[]>;

// The folders of the data root that hold no milestone folder.
const NO_REPO_FOLDERS = ["clones", "artifacts", "prompts"];

// The entries of the folder in sorted order. A missing folder has no entry.
function entriesOf(folder: string): Dirent[] {
  try {
    return readdirSync(folder, { withFileTypes: true }).sort((a, b) => compareText(a.name, b.name));
  } catch (error) {
    if (hasErrnoCode(error, ["ENOENT"])) return [];
    throw error;
  }
}

// The names of the folders in the folder, in sorted order. A link is no folder.
function folderNames(folder: string): string[] {
  return entriesOf(folder).flatMap((entry) => (entry.isDirectory() ? [entry.name] : []));
}

function isFolder(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
}

// Each folder in a repo folder of the data root.
function repoFolderEntries(dataRoot: string): { repoFolder: string; name: string }[] {
  return folderNames(dataRoot)
    .filter((repoFolder) => !NO_REPO_FOLDERS.includes(repoFolder))
    .flatMap((repoFolder) => folderNames(repoFolderPath(dataRoot, repoFolder)).map((name) => ({ repoFolder, name })));
}

// Each milestone folder with a lower case name. The old folder of the orchestrators is no milestone folder.
function milestoneFolders(dataRoot: string): { repoFolder: string; name: string }[] {
  return repoFolderEntries(dataRoot).filter(
    ({ repoFolder, name }) =>
      isPathSlug(repoFolder) && isPathSlug(name) && name === name.toLowerCase() && name !== "orchestrators",
  );
}

// The numbers of the run folders in the folder.
function numbersIn(folder: string): number[] {
  return folderNames(folder).filter(isWholeNumberText).map(Number);
}

// Step 1 gives each milestone folder its lower case name.
function lowerCaseMilestoneFolders(dataRoot: string): LayoutMove[] {
  return repoFolderEntries(dataRoot)
    .filter(({ name }) => name !== name.toLowerCase() && isPathSlug(name))
    .map(({ repoFolder, name }) => ({
      from: repoFolderEntryPath(dataRoot, repoFolder, name),
      to: repoFolderEntryPath(dataRoot, repoFolder, name.toLowerCase()),
    }));
}

// Step 2 moves the files of each ticket planner into the folder of run 1, and each outside link next to the run folders.
function ticketPlannerRunFolders(dataRoot: string): LayoutMove[] {
  return milestoneFolders(dataRoot).flatMap(({ repoFolder, name }) => ticketPlannerMoves(dataRoot, repoFolder, name));
}

function ticketPlannerMoves(dataRoot: string, repoSlug: string, milestoneSlug: string): LayoutMove[] {
  const old = oldTicketPlannerLayout(dataRoot, repoSlug, milestoneSlug);
  if (!isFolder(old.root)) return [];
  const run = ticketPlannerRunLayout(dataRoot, repoSlug, milestoneSlug, 1);
  const outsideLinks = outsideSpecLinkLayout(dataRoot, repoSlug, milestoneSlug, 1).folder;
  const intoRun = (path: string): LayoutMove => ({ from: path, to: join(run.root, relative(old.root, path)) });

  return entriesOf(old.root).flatMap((entry) => {
    const path = join(old.root, entry.name);
    // A run folder and the folder of the new outside links already have the new form.
    if (entry.isDirectory() && (isWholeNumberText(entry.name) || path === outsideLinks)) return [];
    if (path !== old.proposals || !entry.isDirectory() || !isFolder(old.outsideSpec)) return [intoRun(path)];
    // The outside links go to another folder, so each other entry of proposals/ needs a move of its own.
    return entriesOf(old.proposals).flatMap(({ name }) => {
      const proposal = join(old.proposals, name);
      if (proposal !== old.outsideSpec) return [intoRun(proposal)];
      return entriesOf(old.outsideSpec).map((outside) => {
        const from = join(old.outsideSpec, outside.name);
        if (!outside.isSymbolicLink() || !isWholeNumberText(outside.name)) return intoRun(from);
        // The step finds the link by its path. After step 1, the old target can name a folder that is gone.
        const link = outsideSpecLinkLayout(dataRoot, repoSlug, milestoneSlug, Number(outside.name));
        return { from, to: link.linkPath, linkTarget: link.relativeTarget };
      });
    });
  });
}

// Step 3 moves each old orchestrator folder of a GitHub repo to its folder name. If the first word of a milestone title
// is the old name, the folder name is the slug of that milestone. Upper and lower case make no difference. If no title
// matches, the folder name is the old name in lower case. A folder with a name that is no path slug stays.
async function orchestratorFolders(dataRoot: string, { config, env }: LayoutStepContext): Promise<LayoutMove[]> {
  const moves: LayoutMove[] = [];
  for (const [repoKey, repo] of Object.entries(config.repos)) {
    const provider = issueProviderFor(config, repoKey);
    if (provider.id !== "github") continue;
    const slug = repoSlug(repoKey);
    const oldFolder = oldOrchestratorsDir(dataRoot, slug);
    const names = folderNames(oldFolder).filter((name) => isPathSlug(name));
    if (names.length === 0) continue;
    const milestones = await provider.milestones(projectOf(repoKey, repo.issueTracker), env);
    for (const name of names) {
      const milestone = milestones.find(({ title }) => milestoneFirstWord(title) === name.toLowerCase());
      moves.push({
        from: join(oldFolder, name),
        to: orchestratorLayout(dataRoot, slug, milestoneSlug(milestone?.title ?? name)).root,
      });
    }
  }
  return moves;
}

// A role folder of a spec planner or a ticket planner that can name input files.
interface PlannerFolder {
  questions: string;
  decisions: string;
  writer: string;
  // The names, in lower case, that the folder of this role had in the old temporary folder.
  oldSlugs: string[];
}

function plannerFolders(dataRoot: string): PlannerFolder[] {
  return repoFolderEntries(dataRoot)
    .filter(({ repoFolder, name }) => isPathSlug(repoFolder) && isPathSlug(name) && name === name.toLowerCase())
    .flatMap(({ repoFolder, name }) => {
      const parents = plannerRunParents(dataRoot, repoFolder, name);
      return [
        ...numbersIn(parents.specPlanners).map((number) => ({
          ...milestonePlannerLayout(dataRoot, repoFolder, name, number).specPlanner,
          oldSlugs: [name],
        })),
        ...numbersIn(parents.ticketPlanner).map((number) => ({
          ...ticketPlannerRunLayout(dataRoot, repoFolder, name, number),
          oldSlugs: [`m32-${name}`, name],
        })),
      ];
    });
}

// The text of a regular file and its time, or undefined for each other path.
function textAt(path: string): { text: string; mtimeNs: bigint } | undefined {
  const entry = entryAt(path);
  return entry?.isFile() ? { text: readFileSync(path, "utf8"), mtimeNs: entry.mtimeNs } : undefined;
}

// The question files and the decision artifacts of the settled questions of the role folder.
function settledTexts({ questions, decisions }: PlannerFolder): { text: string; mtimeNs: bigint }[] {
  const rows = textAt(questionStatesPath(questions))?.text.split("\n") ?? [];
  const ids = rows.flatMap((row) => {
    const [, id, state] = row.split("|").map((cell) => cell.trim());
    return state === "settled" ? [id] : [];
  });
  const artifacts = ids.length === 0 ? [] : entriesOf(decisions).map(({ name }) => name);
  return ids
    .flatMap((id) => [
      join(questions, `${id}.md`),
      ...artifacts
        .filter(
          (name) => name.startsWith(`${id}-`) && /^(?:pane-d|tab-)[1-9][0-9]*\.md$/.test(name.slice(id.length + 1)),
        )
        .map((name) => join(decisions, name)),
    ])
    .flatMap((path) => textAt(path) ?? []);
}

// The value of an option that gives a command its input file.
const INPUT_FILE_OPTION = /(?:^|\s)(?:--body-file|-F|--input)(?:=|[\s\\]+)(["']?)([^\s"'`;&|)]+)\1(?=$|[\s`;&|)])/gm;

// The paths of the text that can be old input files of the role folder.
function oldInputPaths(text: string, tempRoot: string, oldSlugs: readonly string[]): string[] {
  return [...text.matchAll(INPUT_FILE_OPTION)]
    .map((match) => match[2])
    .filter((path) => {
      const slug = basename(dirname(dirname(path)));
      return oldSlugs.includes(slug.toLowerCase()) && path === join(oldInputFilesDir(tempRoot, slug), basename(path));
    });
}

// Step 4 moves the input files of approved write actions from the old temporary folder, which the system can delete,
// into writer/ of the planner that owns them. An old path names no data root, so the step starts at the texts of this
// data root and never lists the old folder. A text can also name a draft in a command that the user did not approve. A
// write subagent writes an input file only after the approval, so an input file is newer than a text that names it. An
// older file is a draft and stays. A file that two role folders name has no clear owner, so it stays too.
function plannerInputFiles(dataRoot: string, { env }: LayoutStepContext): LayoutMove[] {
  const tempRoot = oldTempRoot(env);
  // One entry for each file on the disk, because two paths can lead to one file.
  const found = new Map<string, { from: string; writers: Set<string>; isNewer: boolean }>();
  for (const folder of plannerFolders(dataRoot)) {
    for (const { text, mtimeNs } of settledTexts(folder)) {
      for (const from of oldInputPaths(text, tempRoot, folder.oldSlugs)) {
        const entry = entryAt(from);
        if (!entry?.isFile()) continue;
        const key = `${entry.dev}:${entry.ino}`;
        const file = found.get(key) ?? { from, writers: new Set(), isNewer: false };
        file.writers.add(folder.writer);
        file.isNewer ||= entry.mtimeNs > mtimeNs;
        found.set(key, file);
      }
    }
  }
  return [...found.values()].flatMap(({ from, writers, isNewer }) =>
    isNewer && writers.size === 1 ? [...writers].map((writer) => ({ from, to: join(writer, basename(from)) })) : [],
  );
}

// An entry with a name <number>.md. A number can be larger than a safe integer, so it is a bigint.
interface ProposalEntry {
  name: string;
  number: bigint;
  isFile: boolean;
}

// The entries with a name <number>.md in the order of their numbers. A path that is no folder has no entry.
function proposalEntries(folder: string): ProposalEntry[] {
  if (!isFolder(folder)) return [];
  return entriesOf(folder)
    .flatMap((entry) => {
      const text = basename(entry.name, ".md");
      if (text === entry.name || !isWholeNumberText(text)) return [];
      return [{ name: entry.name, number: BigInt(text), isFile: entry.isFile() }];
    })
    .sort((a, b) => (a.number < b.number ? -1 : a.number > b.number ? 1 : 0));
}

// Step 5 moves the old pane proposal files of each ticket planner into the queue of the same run.
function paneProposalFiles(dataRoot: string): LayoutMove[] {
  return milestoneFolders(dataRoot).flatMap(({ repoFolder, name }) =>
    numbersIn(plannerRunParents(dataRoot, repoFolder, name).ticketPlanner).flatMap((run) =>
      paneProposalMoves(
        oldPaneProposalsDir(dataRoot, repoFolder, name, run),
        ticketPlannerRunLayout(dataRoot, repoFolder, name, run).proposals,
      ),
    ),
  );
}

// The step reports no conflict itself, because the check of the moves finds each one.
function paneProposalMoves(oldFolder: string, queue: string): LayoutMove[] {
  const oldEntries = proposalEntries(oldFolder);
  const oldFiles = oldEntries.filter(({ isFile }) => isFile);
  if (oldFiles.length === 0) return [];
  const queueEntries = proposalEntries(queue);
  // An entry of the queue takes its name, also when it is a folder or a link.
  const takenNames = new Set(queueEntries.map(({ name }) => name));
  const queueFiles = queueEntries
    .filter(({ isFile }) => isFile)
    .map(({ name }) => ({ name, bytes: readFileSync(join(queue, name)) }));
  let highest = [...oldEntries, ...queueEntries].reduce((max, { number }) => (number > max ? number : max), 0n);

  // The target of a file. After a stop between the copy and the removal, the queue already has the bytes of the file.
  const targetName = (name: string): string => {
    const bytes = readFileSync(join(oldFolder, name));
    const same = queueFiles.filter((file) => file.bytes.equals(bytes));
    if (same.length > 0) return (same.find((file) => file.name === name) ?? same[0]).name;
    if (!takenNames.has(name)) return name;
    highest += 1n;
    return `${highest}.md`;
  };
  return oldFiles.map(({ name }) => ({ from: join(oldFolder, name), to: join(queue, targetName(name)) }));
}

// The number of a step is its place in the list, from 1. The role database records a step that ran by its number.
// Append a new step at the end. Never change or move an old one.
export const layoutSteps: readonly LayoutStep[] = [
  lowerCaseMilestoneFolders,
  ticketPlannerRunFolders,
  orchestratorFolders,
  plannerInputFiles,
  paneProposalFiles,
];
