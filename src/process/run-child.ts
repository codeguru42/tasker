import { type ChildProcessByStdio, spawn } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import { detailSuffix } from "../detail-suffix.js";

export interface RunChildOptions {
  cwd?: string;
  env: NodeJS.ProcessEnv;
  signal?: AbortSignal;
}

// What the child gave when it closed. code is null when a signal stopped it.
export interface ChildResult {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
}

// The command cannot start: the env has no PATH, or the command is not on the PATH of env.
export class CommandNotFoundError extends Error {
  readonly command: string;
  readonly reason: "no-path" | "not-on-path";

  constructor(command: string, reason: "no-path" | "not-on-path") {
    super(
      reason === "no-path"
        ? `${command} is not installed: the env has no PATH`
        : `${command} is not installed: ${command} was not found on PATH`,
    );
    this.name = "CommandNotFoundError";
    this.command = command;
    this.reason = reason;
  }
}

// Throws CommandNotFoundError ("no-path") when env has no PATH or an empty one.
// runChild() calls it first. A runner that must check PATH before its own checks calls it too.
export function assertPathSet(command: string, env: NodeJS.ProcessEnv): void {
  if (!env.PATH) throw new CommandNotFoundError(command, "no-path");
}

// Starts command once with args and resolves when the child closes, for every exit code
// and for a stop by a signal. The caller decides what a code other than 0 means.
//
// It calls assertPathSet() first and rejects before the child starts. As a result, Node never
// uses the PATH of tasker. It passes env as it is and does not add process.env. The child gets
// no input stream. Its stdout and stderr go to pipes, never to the terminal. The child stays in
// the process group of tasker. It decodes the output as UTF-8 when the child closes.
//
// On an AbortError, it destroys the two pipes of the child and rejects with the abort error,
// because a grandchild can hold the pipes open. ENOENT rejects with CommandNotFoundError
// ("not-on-path"). Node also reports a missing cwd as ENOENT, so a caller that passes a cwd must
// check the folder. Any other error, ENOTDIR included, passes through as it is.
export async function runChild(
  command: string,
  args: readonly string[],
  options: RunChildOptions,
): Promise<ChildResult> {
  return startChild(command, args, options).result;
}

interface StartedChild {
  child: ChildProcessByStdio<Writable | null, Readable, Readable>;
  result: Promise<ChildResult>;
}

// Starts one child for runChild() and runPipedChildren(). runChild() describes the rules. It throws when the child
// cannot start at once. Each later error rejects result.
// input goes to the stdin of the child as raw bytes. With no input, the child gets no input stream.
// With keepStdout false, the caller reads the stdout of the child, and the stdout of result is empty.
function startChild(
  command: string,
  args: readonly string[],
  options: RunChildOptions,
  { input, keepStdout = true }: { input?: Readable; keepStdout?: boolean } = {},
): StartedChild {
  assertPathSet(command, options.env);
  const child = spawn(command, [...args], {
    cwd: options.cwd,
    env: options.env,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    signal: options.signal,
  }) as StartedChild["child"];
  const result = new Promise<ChildResult>((resolve, reject) => {
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    if (keepStdout) child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.on("error", (error: NodeJS.ErrnoException) => {
      if (error.name === "AbortError") {
        child.stdin?.destroy();
        child.stdout.destroy();
        child.stderr.destroy();
        reject(error);
      } else if (error.code === "ENOENT") {
        reject(new CommandNotFoundError(command, "not-on-path"));
      } else {
        reject(error);
      }
    });
    child.on("close", (code, signal) => {
      resolve({
        code,
        signal,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
      });
    });
  });
  if (input !== undefined && child.stdin !== null) {
    // The child can close its stdin before the input ends (EPIPE). Its exit code tells the result.
    child.stdin.on("error", () => {});
    input.pipe(child.stdin);
  }
  return { child, result };
}

// What the two children of a pipe gave when they closed. The stdout of the source went to the sink.
export interface PipedChildren {
  source: Omit<ChildResult, "stdout">;
  sink: ChildResult;
}

// Starts command two times and pipes the stdout of the source into the stdin of the sink. The bytes go through with no
// decode, because a decode as UTF-8 can make two different inputs equal. It resolves when both children close, for
// every exit code and for a stop by a signal. The other rules of runChild() hold for both children.
//
// When the sink closes first, the source loses its stdout, so its next write ends it.
// When one child cannot start or the signal aborts, it ends the other child, waits for both and rejects with the first
// error.
export async function runPipedChildren(
  command: string,
  args: { source: readonly string[]; sink: readonly string[] },
  options: RunChildOptions,
): Promise<PipedChildren> {
  const source = startChild(command, args.source, options, { keepStdout: false });
  const errors: unknown[] = [];
  const endSource = (error: unknown) => {
    errors.push(error);
    source.child.kill();
  };
  let sink: StartedChild | undefined;
  try {
    sink = startChild(command, args.sink, options, { input: source.child.stdout });
  } catch (error) {
    endSource(error);
  }
  const [sourceResult, sinkResult] = await Promise.all([
    source.result.catch((error: unknown) => {
      errors.push(error);
      sink?.child.kill();
      return undefined;
    }),
    Promise.resolve(sink?.result)
      .catch((error: unknown) => {
        endSource(error);
        return undefined;
      })
      .finally(() => source.child.stdout.destroy()),
  ]);
  if (sourceResult === undefined || sinkResult === undefined) throw errors[0];
  const { code, signal, stderr } = sourceResult;
  return { source: { code, signal, stderr }, sink: sinkResult };
}

export interface RunTerminalChildOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
}

// Starts a child in the caller's process group and connects it to the same terminal streams.
// The promise gives the child's close result, including a stop by signal.
export function runTerminalChild(
  command: string,
  args: readonly string[],
  options: RunTerminalChildOptions,
): Promise<Pick<ChildResult, "code" | "signal">> {
  return new Promise((resolve, reject) => {
    try {
      assertPathSet(command, options.env);
    } catch (error) {
      reject(error);
      return;
    }
    let child: ReturnType<typeof spawn> | undefined;
    let settled = false;
    const onInterrupt = () => {};
    const onTerminate = () => child?.kill("SIGTERM");
    const removeListeners = () => {
      process.off("SIGINT", onInterrupt);
      process.off("SIGTERM", onTerminate);
    };
    const fail = (error: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      removeListeners();
      reject(error.code === "ENOENT" ? new CommandNotFoundError(command, "not-on-path") : error);
    };
    process.on("SIGINT", onInterrupt);
    process.on("SIGTERM", onTerminate);
    try {
      child = spawn(command, [...args], {
        cwd: options.cwd,
        env: options.env,
        stdio: "inherit",
      });
    } catch (error) {
      removeListeners();
      reject(error);
      return;
    }
    child.once("error", fail);
    child.once("close", (code, signal) => {
      if (settled) return;
      settled = true;
      removeListeners();
      resolve({ code, signal });
    });
  });
}

// The error of a child command that stopped with a failure. A tool, such as git, extends it and sets its own name.
export class ChildCommandError extends Error {
  readonly subcommand: string;
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number | null;

  constructor(message: string, subcommand: string, stdout: string, stderr: string, exitCode: number | null) {
    super(message);
    this.subcommand = subcommand;
    this.stdout = stdout;
    this.stderr = stderr;
    this.exitCode = exitCode;
  }
}

// The message for a child that did not exit with code 0. code is null when a signal stopped it.
export function childFailureMessage(
  tool: string,
  subcommand: string,
  code: number | null,
  signal: NodeJS.Signals | null,
  stderr: string,
): string {
  if (code === null) return `${tool} ${subcommand} was stopped by signal ${String(signal)}`;
  return `${tool} ${subcommand} failed with exit code ${code}${detailSuffix(stderr.trim())}`;
}

// The subcommand of a child call: args[0], plus args[1] when args[1] exists and does not start
// with "-", joined with one space. Examples:
// - issue view 7 gives "issue view".
// - api graphql -f query=... gives "api graphql".
// - api -X PATCH repos/a/b gives "api".
// - api user gives "api user".
export function subcommandOf(args: readonly string[]): string {
  const second = args[1];
  return second !== undefined && !second.startsWith("-") ? `${args[0]} ${second}` : args[0];
}
