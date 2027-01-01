import { spawn } from "node:child_process";
import { detailSuffix } from "../detail-suffix.js";
import { assertPathSet, CommandNotFoundError } from "./run-child.js";

// A running child that takes one line at a time on its stdin and answers with lines on its stdout.
export interface LineChild {
  writeLine(line: string): void;
  // The next line of stdout, without its line end. It rejects at the time limit, when the child cannot start and when
  // the child closes. The error of a close holds the exit code and the stderr of the child.
  readLine(): Promise<string>;
}

// The lines of a child that no read took yet. After fail(), a read still gets the lines that came before.
class LineQueue {
  private lines: string[] = [];
  private rest = "";
  private failure: Error | undefined;
  private reader: { resolve: (line: string) => void; reject: (error: Error) => void } | undefined;

  add(text: string): void {
    const parts = (this.rest + text).split("\n");
    this.rest = parts.pop() ?? "";
    this.lines.push(...parts);
    this.serve();
  }

  // Only the first failure counts.
  fail(error: Error): void {
    this.failure ??= error;
    this.serve();
  }

  // Drops the open lines, so that a child that writes without an end cannot hide the failure.
  failNow(error: Error): void {
    this.lines = [];
    this.fail(error);
  }

  next(): Promise<string> {
    return new Promise((resolve, reject) => {
      this.reader = { resolve, reject };
      this.serve();
    });
  }

  private serve(): void {
    const { reader } = this;
    if (reader === undefined) return;
    const line = this.lines.shift();
    if (line !== undefined) {
      this.reader = undefined;
      reader.resolve(line);
    } else if (this.failure !== undefined) {
      this.reader = undefined;
      reader.reject(this.failure);
    }
  }
}

// Starts command with args and gives the child to use. timeoutMs is the time limit for all reads of use together. When
// use ends or throws, it closes the stdin of the child and waits graceMs for its end. Then it sends SIGTERM, waits
// graceMs again and then sends SIGKILL. SIGTERM comes first, because a launcher can pass SIGTERM on to its own child,
// but not SIGKILL.
//
// It passes env as it is. The child stays in the process group of tasker.
export async function withLineChild<T>(
  command: string,
  args: readonly string[],
  { env, timeoutMs, graceMs = 1000 }: { env: NodeJS.ProcessEnv; timeoutMs: number; graceMs?: number },
  use: (child: LineChild) => Promise<T>,
): Promise<T> {
  assertPathSet(command, env);
  const child = spawn(command, [...args], { env, stdio: ["pipe", "pipe", "pipe"] });
  const queue = new LineQueue();
  let stderr = "";
  // A split at "\n" and not node:readline, because readline also splits at U+2028, which JSON text can hold.
  child.stdout.setEncoding("utf8").on("data", (text: string) => queue.add(text));
  child.stderr.setEncoding("utf8").on("data", (text: string) => (stderr += text));
  // The child can close its stdin before a write (EPIPE). Its close tells the result.
  child.stdin.on("error", () => {});
  child.on("close", (code, signal) => {
    const end = code === null ? `was stopped by signal ${String(signal)}` : `closed with exit code ${code}`;
    queue.fail(new Error(`${command} ${end}${detailSuffix(stderr.trim())}`));
  });
  // It uses exit and not close, because a grandchild can hold the pipes open.
  const ended = new Promise<void>((resolve) => {
    child.on("exit", () => resolve());
    child.on("error", (error: NodeJS.ErrnoException) => {
      queue.fail(error.code === "ENOENT" ? new CommandNotFoundError(command, "not-on-path") : error);
      resolve();
    });
  });
  const limit = setTimeout(
    () => queue.failNow(new Error(`${command} gave no answer in the time limit of ${timeoutMs} ms`)),
    timeoutMs,
  );

  try {
    return await use({
      writeLine: (line) => void child.stdin.write(`${line}\n`),
      readLine: () => queue.next(),
    });
  } finally {
    clearTimeout(limit);
    child.stdin.end();
    let grace = setTimeout(() => {
      child.kill("SIGTERM");
      grace = setTimeout(() => child.kill("SIGKILL"), graceMs);
    }, graceMs);
    await ended;
    clearTimeout(grace);
    child.stdout.destroy();
    child.stderr.destroy();
  }
}
