import { type Dirent, lstatSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { compareText } from "../compare-text.js";
import type { Config } from "../config/schema.js";
import { hasErrnoCode } from "../errno.js";
import { isPathSlug, milestoneSlug, repoSlug } from "../issue-key/path-slug.js";
import { projectOf } from "../issue-key/resolve.js";
import { issueProviderFor } from "../issues/provider.js";
import { isWholeNumberText } from "../whole-number-text.js";
import {
  oldOrchestratorsDir,
  oldTicketPlannerLayout,
  orchestratorLayout,
  outsideSpecLinkLayout,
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
  return repoFolderEntries(dataRoot)
    .filter(
      ({ repoFolder, name }) =>
        isPathSlug(repoFolder) && isPathSlug(name) && name === name.toLowerCase() && name !== "orchestrators",
    )
    .flatMap(({ repoFolder, name }) => ticketPlannerMoves(dataRoot, repoFolder, name));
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
    const titles = await provider.milestoneTitles(projectOf(repoKey, repo.issueTracker), env);
    for (const name of names) {
      const title = titles.find((text) => text.trim().split(/\s+/)[0].toLowerCase() === name.toLowerCase());
      moves.push({
        from: join(oldFolder, name),
        to: orchestratorLayout(dataRoot, slug, milestoneSlug(title ?? name)).root,
      });
    }
  }
  return moves;
}

// The number of a step is its place in the list, from 1. The role database records a step that ran by its number.
// Append a new step at the end. Never change or move an old one.
export const layoutSteps: readonly LayoutStep[] = [
  lowerCaseMilestoneFolders,
  ticketPlannerRunFolders,
  orchestratorFolders,
];
