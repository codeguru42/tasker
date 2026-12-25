import { existsSync, statSync } from "node:fs";
import { errnoCode } from "../../errno.js";
import { errorMessage } from "../../error-message.js";
import {
  assertPathSet,
  ChildCommandError,
  type ChildResult,
  childFailureMessage,
  CommandNotFoundError,
  runChild,
  type RunChildOptions,
  runPipedChildren,
} from "../../process/run-child.js";

// Where git runs. cwd: a folder in a work tree, for any command that needs one.
// gitDir: the bare clone that tasker made, and nothing else. Git runs with
// --bare --git-dir and with the git dir as its cwd, so it has no work tree.
// tasker never sets core.worktree or core.bare=false in that clone. A non-bare
// git dir is out of scope: its configuration can give git a work tree.
// In both modes, runGit() removes the repo-local git variables of the caller (see
// REPO_LOCAL_GIT_VARS). Apart from the ssh and prompt rules of childEnv(), other
// variables, such as GIT_CONFIG_GLOBAL, reach git unchanged.
export type GitLocation = { cwd: string } | { gitDir: string };
// signal stops git with SIGTERM and rejects with an AbortError. An ssh child of git can keep running.
export type RunGitOptions = GitLocation & { env: NodeJS.ProcessEnv; signal?: AbortSignal; noReplaceObjects?: boolean };

export class GitError extends ChildCommandError {
  constructor(message: string, subcommand: string, stdout: string, stderr: string, exitCode: number | null) {
    super(message, subcommand, stdout, stderr, exitCode);
    this.name = "GitError";
  }
}

// True when error is a GitError that exited with the given code.
export function isGitExit(error: unknown, code: number): error is GitError {
  return error instanceof GitError && error.exitCode === code;
}

export class GitNotInstalledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GitNotInstalledError";
  }
}

const BATCH_SSH_COMMAND = "ssh -o BatchMode=yes";

// The repo-local git variables. The list is the output of `git rev-parse --local-env-vars`
// (git 2.47.3), plus GIT_NAMESPACE. Each of them can change the repo, the index or the
// object store that git uses, or add configuration for this one run of git.
const REPO_LOCAL_GIT_VARS: readonly string[] = [
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_CONFIG",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CONFIG_COUNT",
  "GIT_OBJECT_DIRECTORY",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_IMPLICIT_WORK_TREE",
  "GIT_GRAFT_FILE",
  "GIT_INDEX_FILE",
  "GIT_NO_REPLACE_OBJECTS",
  "GIT_REPLACE_REF_BASE",
  "GIT_PREFIX",
  "GIT_SHALLOW_FILE",
  "GIT_COMMON_DIR",
  "GIT_NAMESPACE",
];

// The pairs that GIT_CONFIG_COUNT counts. They go away with it.
const CONFIG_PAIR_VAR = /^GIT_CONFIG_(KEY|VALUE)_\d+$/;

// The env of the child: env, plus GIT_TERMINAL_PROMPT=0, which always wins.
// tasker owns the repo that it uses, so the repo-local git variables of the caller go
// away in both modes (see "How tasker uses git" in docs/dev/code/version-control.md).
// Apart from the ssh and prompt rules, no other variable is removed or changed.
// For example, GIT_CONFIG_GLOBAL and GIT_CONFIG_SYSTEM name configuration files
// that git reads. They do not choose the repo.
// Git uses a GIT_SSH_COMMAND that is present, even an empty one. So:
// the ssh command is gitSshCommand(env). When it is undefined, the GIT_SSH_COMMAND
// (an empty value) goes away, and the GIT_SSH of the caller stays. Otherwise GIT_SSH
// goes away, and GIT_SSH_COMMAND is set to the command. The command is the one of the
// caller, or ssh in batch mode, which asks no question and fails instead.
function childEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = Object.fromEntries(
    Object.entries({ ...env, GIT_TERMINAL_PROMPT: "0" }).filter(
      ([name]) => !REPO_LOCAL_GIT_VARS.includes(name) && !CONFIG_PAIR_VAR.test(name),
    ),
  );
  const command = gitSshCommand(env);
  if (command === undefined) {
    delete result.GIT_SSH_COMMAND; // an empty value; the GIT_SSH of the caller stays
    return result;
  }
  delete result.GIT_SSH;
  result.GIT_SSH_COMMAND = command;
  return result;
}

// The ssh command that git runs for env: a non-empty GIT_SSH_COMMAND of the caller,
// else undefined when a non-empty GIT_SSH of the caller stays, else the batch ssh command.
export function gitSshCommand(env: NodeJS.ProcessEnv): string | undefined {
  if (env.GIT_SSH_COMMAND) {
    return env.GIT_SSH_COMMAND;
  }
  return env.GIT_SSH ? undefined : BATCH_SSH_COMMAND;
}

interface Location {
  kind: "cwd" | "gitDir";
  path: string;
}

// Runs git with args (the subcommand first) and resolves with its stdout.
// Git starts one time for each call.
// Git gets no input stream, and its stdout and stderr go to pipes, not to the terminal.
// Git asks no credential question (GIT_TERMINAL_PROMPT=0), and ssh asks no question
// (BatchMode), unless the caller sets its own ssh command.
// Git stays in the process group of tasker, so a Ctrl-C stops git too.
export async function runGit(args: readonly string[], options: RunGitOptions): Promise<string> {
  const { location, commands, childOptions } = prepareGit("runGit", [args], options);
  const result = await mapStartErrors(location, runChild("git", commands[0], childOptions));
  if (result.code !== 0) throw gitFailure(args[0], result);
  return result.stdout;
}

// Runs two git commands in the same place, with the stdout of the source as the stdin of the sink.
// It resolves with the stdout of the sink. The bytes go through with no decode (see runPipedChildren()).
// The rules of runGit() hold for both commands, apart from the input of the sink.
// A signal usually stops the source only because the sink ended early. So a failure of the sink wins over that stop,
// but an exit code of the source other than 0 wins over both.
export async function pipeGit(
  args: { source: readonly string[]; sink: readonly string[] },
  options: RunGitOptions,
): Promise<string> {
  const { location, commands, childOptions } = prepareGit("pipeGit", [args.source, args.sink], options);
  const [source, sink] = commands;
  const result = await mapStartErrors(location, runPipedChildren("git", { source, sink }, childOptions));
  const sourceFailure = () => gitFailure(args.source[0], { ...result.source, stdout: "" });
  if (result.source.code !== 0 && result.source.code !== null) throw sourceFailure();
  if (result.sink.code !== 0) throw gitFailure(args.sink[0], result.sink);
  if (result.source.code === null) throw sourceFailure();
  return result.sink.stdout;
}

interface PreparedGit {
  location: Location;
  commands: string[][];
  childOptions: RunChildOptions;
}

// Tests the arguments, the PATH and the folder of a call, and gives the full arguments of each git command.
// caller is the name of the function for the error messages.
function prepareGit(caller: string, argLists: readonly (readonly string[])[], options: RunGitOptions): PreparedGit {
  for (const args of argLists) {
    if (args.length === 0) throw new Error(`${caller} needs a git subcommand`);
    if (args[0].startsWith("-")) throw new Error(`${caller} needs the git subcommand as the first argument`);
  }
  try {
    assertPathSet("git", options.env);
  } catch (error) {
    throw new GitNotInstalledError(errorMessage(error));
  }
  const location: Location =
    "gitDir" in options ? { kind: "gitDir", path: options.gitDir } : { kind: "cwd", path: options.cwd };
  if (!isFolder(location.path)) throw folderError(location);
  const globalArgs = [
    ...(location.kind === "gitDir" ? ["--bare", "--git-dir", location.path] : []),
    ...(options.noReplaceObjects ? ["--no-replace-objects"] : []),
  ];
  return {
    location,
    commands: argLists.map((args) => [...globalArgs, ...args]),
    childOptions: { cwd: location.path, env: childEnv(options.env), signal: options.signal },
  };
}

// Gives the result of run. When git cannot start, it rejects with the error for the folder or for a missing git.
async function mapStartErrors<T>(location: Location, run: Promise<T>): Promise<T> {
  try {
    return await run;
  } catch (error) {
    const notFound = error instanceof CommandNotFoundError;
    if ((notFound || errnoCode(error) === "ENOTDIR") && !isFolder(location.path)) {
      // Node reports a missing cwd as ENOENT and a cwd that is a file as ENOTDIR.
      throw folderError(location);
    }
    if (notFound) {
      throw new GitNotInstalledError(error.message);
    }
    throw error; // An AbortError and every other error pass through.
  }
}

function gitFailure(subcommand: string, { code, signal, stdout, stderr }: ChildResult): GitError {
  return new GitError(childFailureMessage("git", subcommand, code, signal, stderr), subcommand, stdout, stderr, code);
}

function isFolder(path: string): boolean {
  return existsSync(path) && statSync(path).isDirectory();
}

function folderError(location: Location): Error {
  return location.kind === "gitDir"
    ? new Error(`the git dir does not exist: ${location.path}`)
    : new Error(`the working folder does not exist: ${location.path}`);
}
