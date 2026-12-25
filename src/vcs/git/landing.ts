import { branchOfBase } from "../local-branch.js";
import type { Landing } from "../provider.js";
import { baseRevision } from "./base-branch.js";
import { fetchOrigin, isAncestor, mergeBase } from "./changes.js";
import { originRef, refRevision } from "./refs.js";
import { GitError, isGitExit, pipeGit, runGit, type RunGitOptions } from "./run.js";
import { assertTaskBranch, taskBranchRevision } from "./worktree.js";

// The flags of the two diffs whose patch IDs patchOfWholeTask() compares. They stop keys of the user configuration of
// git, such as diff.context, from changing the diff text.
const DIFF_FLAGS: readonly string[] = [
  "--no-renames",
  "--no-color",
  "--no-ext-diff",
  "--no-textconv",
  "--full-index",
  "--submodule=short",
  "--ignore-submodules=none",
  "--src-prefix=a/",
  "--dst-prefix=b/",
  "--unified=3",
  "--inter-hunk-context=0",
  "--diff-algorithm=myers",
  "--indent-heuristic",
];

// The clone, a tip of the base and the tip of the task branch. The tips are full revisions.
interface LandingInput {
  clone: string;
  env: NodeJS.ProcessEnv;
  base: string;
  task: string;
}

type LandingTest = (input: LandingInput) => Promise<boolean>;

const inClone = ({ clone, env }: LandingInput): RunGitOptions => ({ gitDir: clone, env });

const linesOf = (output: string): string[] => output.split("\n").filter((line) => line !== "");

// The base reaches the task tip: a merge commit or a fast-forward.
const taskIsAncestor: LandingTest = ({ clone, env, base, task }) =>
  isAncestor({ clone, env, ancestor: task, descendant: base });

// The base has the patch of each task commit: a rebase merge. No commit is no pass.
// git cherry leaves out merge commits, so a change that only a merge commit of the task holds does not show.
const patchOfEachCommit: LandingTest = async (input) => {
  const lines = linesOf(await runGit(["cherry", input.base, input.task], inClone(input)));
  return lines.length > 0 && lines.every((line) => line.startsWith("-"));
};

// The patch IDs of the diffs that the git command of source prints. An empty diff has no ID.
async function patchIds(input: LandingInput, source: readonly string[]): Promise<string[]> {
  const output = await pipeGit({ source, sink: ["patch-id", "--stable"] }, inClone(input));
  return linesOf(output).map((line) => line.split(" ")[0]);
}

// One commit of the base has the patch of the whole task: a squash merge.
const patchOfWholeTask: LandingTest = async (input) => {
  const { clone, env, base, task } = input;
  const start = await mergeBase({ clone, env, a: base, b: task });
  const taskIds = await patchIds(input, ["diff", ...DIFF_FLAGS, start, task, "--"]);
  if (taskIds.length === 0) return false;
  const baseIds = await patchIds(input, [
    "log",
    "-p",
    "--format=commit %H",
    "--no-merges",
    "--no-show-signature",
    ...DIFF_FLAGS,
    `${start}..${base}`,
    "--",
  ]);
  return baseIds.includes(taskIds[0]);
};

// A merge of the task into the base changes nothing. It writes tree objects to the clone. Exit code 1 means a conflict.
const mergeChangesNothing: LandingTest = async (input) => {
  const { base, task } = input;
  let output: string;
  try {
    output = await runGit(["merge-tree", "--write-tree", base, task], inClone(input));
  } catch (error) {
    if (isGitExit(error, 1)) return false;
    throw error;
  }
  const baseTree = await runGit(["rev-parse", "--verify", `${base}^{tree}`], inClone(input));
  return output.split("\n")[0] === baseTree.trim();
};

// The cheap tests come first, and each test runs for every tip of the base before the next test starts.
// patchOfWholeTask() comes last, because the log of a long base is slow.
const LANDING_TESTS: readonly LandingTest[] = [
  taskIsAncestor,
  patchOfEachCommit,
  mergeChangesNothing,
  patchOfWholeTask,
];

// The different tips of a stored base. A local base has two refs: the local branch, and the branch on origin, because a
// merge on origin does not move the local branch. A missing ref gives no tip. With no tip at all, it throws.
async function baseTips(o: { clone: string; env: NodeJS.ProcessEnv; base: string }): Promise<string[]> {
  const { clone, env, base } = o;
  const refs = [...new Set([baseRevision(base), originRef(branchOfBase(base))])];
  const tips = new Set<string>();
  for (const ref of refs) {
    const tip = await refRevision({ clone, env, ref });
    if (tip !== undefined) tips.add(tip);
  }
  if (tips.size === 0) throw new Error(`no base tip exists: ${refs.join(", ")}`);
  return [...tips];
}

// Fetches origin, then tests whether the work of the task branch is on its base. One test that passes for one tip of
// the base is enough. A bad branch name causes no fetch. A failure of the fetch or of the read of a tip rejects. A git
// failure in a test does not stop the other tests: errors holds each different message one time.
// The fetch moves and prunes refs/remotes/origin/* in the clone, so the caller holds the lock of the clone.
export async function fetchLanding(o: {
  clone: string;
  env: NodeJS.ProcessEnv;
  sshKey: string | undefined;
  branch: string;
  base: string;
}): Promise<Landing> {
  const { clone, env, sshKey, branch, base } = o;
  assertTaskBranch(branch);
  await fetchOrigin({ clone, env, sshKey });
  const task = await taskBranchRevision({ clone, env, branch });
  const tips = await baseTips({ clone, env, base });
  const errors = new Set<string>();
  for (const test of LANDING_TESTS) {
    for (const tip of tips) {
      try {
        if (await test({ clone, env, base: tip, task })) return { landed: true };
      } catch (error) {
        if (!(error instanceof GitError)) throw error;
        errors.add(error.message);
      }
    }
  }
  return { landed: false, errors: [...errors] };
}
