import type { ReviewRange } from "../provider.js";
import { runGit } from "./run.js";

function readOptions(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { ...env, GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1", GIT_PAGER: "cat", PAGER: "cat" };
}

export async function reviewCommits(o: {
  worktree: string;
  range: ReviewRange;
  env: NodeJS.ProcessEnv;
  signal?: AbortSignal;
}): Promise<string[]> {
  const output = await runGit(
    [
      "log",
      "--reverse",
      "--no-show-signature",
      "--no-patch",
      "--format=%H",
      `${o.range.baseRevision}..${o.range.tipRevision}`,
      "--",
    ],
    { cwd: o.worktree, env: readOptions(o.env), signal: o.signal, noReplaceObjects: true },
  );
  return output === "" ? [] : output.trimEnd().split("\n");
}

export function reviewDiff(o: {
  worktree: string;
  range: ReviewRange;
  env: NodeJS.ProcessEnv;
  signal?: AbortSignal;
}): Promise<string> {
  return runGit(
    [
      "diff",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--no-renames",
      `${o.range.baseRevision}...${o.range.tipRevision}`,
      "--",
    ],
    { cwd: o.worktree, env: readOptions(o.env), signal: o.signal, noReplaceObjects: true },
  );
}

export function reviewCommit(o: {
  worktree: string;
  revision: string;
  path?: string;
  env: NodeJS.ProcessEnv;
  signal?: AbortSignal;
}): Promise<string> {
  return runGit(
    [
      "show",
      "-c",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--no-show-signature",
      "--no-renames",
      "--patch",
      "--format=commit %H%n%n%B",
      o.revision,
      "--",
      ...(o.path === undefined ? [] : [`:(literal)${o.path}`]),
    ],
    { cwd: o.worktree, env: readOptions(o.env), signal: o.signal, noReplaceObjects: true },
  );
}

export function reviewFile(o: {
  worktree: string;
  tipRevision: string;
  path: string;
  env: NodeJS.ProcessEnv;
  signal?: AbortSignal;
}): Promise<string> {
  return runGit(["show", `${o.tipRevision}:${o.path}`], {
    cwd: o.worktree,
    env: readOptions(o.env),
    signal: o.signal,
    noReplaceObjects: true,
  });
}
