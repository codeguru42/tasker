import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ChildCommandError,
  childFailureMessage,
  CommandNotFoundError,
  runChild,
  runPipedChildren,
  runTerminalChild,
  subcommandOf,
} from "../../src/process/run-child.js";
import { failureOf } from "../helpers/errors.js";
import { pathWithFirst, writeFakeCommand } from "../helpers/fake-commands.js";
import { readPidFile, signalListenerCounts, waitUntil } from "../helpers/processes.js";
import { shellQuote } from "../../src/shell-quote.js";
import { useTempDir } from "../helpers/temp.js";

let dir: string;
let bin: string;

const runTerminal = (cwd: string, env: NodeJS.ProcessEnv) => runTerminalChild("terminal-child", [], { cwd, env });

beforeEach(() => {
  dir = useTempDir("tasker-run-child-");
  bin = join(dir, "bin");
});

describe("runChild", () => {
  it("captures stdout and stderr", async () => {
    writeFakeCommand(bin, "tool", "printf 'out'; printf 'err' >&2");
    const result = await runChild("tool", [], { env: { PATH: bin } });
    expect(result).toEqual({ code: 0, signal: null, stdout: "out", stderr: "err" });
  });

  it("resolves with a non-zero exit code", async () => {
    writeFakeCommand(bin, "tool", "exit 3");
    const result = await runChild("tool", [], { env: { PATH: bin } });
    expect(result.code).toBe(3);
  });

  it("resolves with a null code when a signal stops the child", async () => {
    writeFakeCommand(bin, "tool", "printf 'x'; kill -TERM $$");
    const result = await runChild("tool", [], { env: { PATH: bin } });
    expect(result.code).toBeNull();
    expect(result.signal).toBe("SIGTERM");
  });

  it("runs the child in cwd", async () => {
    writeFakeCommand(bin, "tool", "pwd");
    const cwd = join(dir, "work");
    mkdirSync(cwd);
    const result = await runChild("tool", [], { cwd, env: { PATH: bin } });
    expect(result.stdout.trim()).toBe(realpathSync(cwd));
  });

  it("passes env as it is and does not add process.env", async () => {
    writeFakeCommand(bin, "tool", `printf '%s|%s' "\${FOO-unset}" "\${HOME-unset}"`);
    const result = await runChild("tool", [], { env: { PATH: bin, FOO: "x" } });
    expect(result.stdout).toBe("x|unset");
  });

  it.each([
    ["has no PATH", {}],
    ["has an empty PATH", { PATH: "" }],
  ])("rejects before the child starts when env %s", async (_name, env) => {
    const marker = join(dir, "marker");
    writeFakeCommand(bin, "tool", `touch '${marker}'`);
    const error = await failureOf(runChild("tool", [], { env }), CommandNotFoundError);
    expect(error.message).toBe("tool is not installed: the env has no PATH");
    expect(error.command).toBe("tool");
    expect(error.reason).toBe("no-path");
    expect(existsSync(marker)).toBe(false);
  });

  it("rejects when the command is not on PATH", async () => {
    mkdirSync(bin);
    const error = await failureOf(runChild("tool", [], { env: { PATH: bin } }), CommandNotFoundError);
    expect(error.message).toBe("tool is not installed: tool was not found on PATH");
    expect(error.reason).toBe("not-on-path");
  });

  it("passes the raw error when cwd is a file", async () => {
    writeFakeCommand(bin, "tool", "true");
    const file = join(dir, "file");
    writeFileSync(file, "");
    const error = await runChild("tool", [], { cwd: file, env: { PATH: bin } }).then(
      () => undefined,
      (e: unknown) => e as NodeJS.ErrnoException,
    );
    expect(error).toBeDefined();
    expect(error).not.toBeInstanceOf(CommandNotFoundError);
    expect(error?.code).toBe("ENOTDIR");
  });

  it("reports a missing cwd as not found, so the caller checks the folder", async () => {
    writeFakeCommand(bin, "tool", "true");
    const error = await failureOf(
      runChild("tool", [], { cwd: join(dir, "missing"), env: { PATH: bin } }),
      CommandNotFoundError,
    );
    expect(error.reason).toBe("not-on-path");
  });

  it("rejects with the AbortError when the signal aborts", async () => {
    writeFakeCommand(bin, "tool", "exec sleep 5");
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 100);
    const error = await runChild("tool", [], {
      env: { PATH: [bin, process.env.PATH ?? ""].join(delimiter) },
      signal: controller.signal,
    }).then(
      () => undefined,
      (e: unknown) => e as Error,
    );
    expect(error?.name).toBe("AbortError");
  });
});

describe("runPipedChildren", () => {
  // Writes the command "tool". Its first argument selects the body that it runs.
  const writePipedTool = (source: string, sink: string) =>
    writeFakeCommand(bin, "tool", `case "$1" in\nsource)\n${source}\n;;\nsink)\n${sink}\n;;\nesac`);

  const runPiped = (options: { path?: string; signal?: AbortSignal } = {}) =>
    runPipedChildren(
      "tool",
      { source: ["source"], sink: ["sink"] },
      { env: { PATH: options.path ?? pathWithFirst(bin, process.env) }, signal: options.signal },
    );

  it("gives the sink the bytes of the source unchanged", async () => {
    writePipedTool(String.raw`printf '\351\n'`, "od -An -tx1");
    const { sink } = await runPiped();
    expect(sink.stdout.trim()).toBe("e9 0a");
  });

  it("gives the exit code and the stderr of each child", async () => {
    writePipedTool("printf 'bad source' >&2; exit 3", "cat > /dev/null; printf 'bad sink' >&2; exit 4");
    expect(await runPiped()).toEqual({
      source: { code: 3, signal: null, stderr: "bad source" },
      sink: { code: 4, signal: null, stdout: "", stderr: "bad sink" },
    });
  });

  it("resolves when the sink exits before the source ends", async () => {
    writePipedTool("while echo x; do :; done", "exit 2");
    const { sink } = await runPiped();
    expect(sink.code).toBe(2);
  });

  it("rejects when the command is not on PATH", async () => {
    mkdirSync(bin);
    const error = await failureOf(runPiped({ path: bin }), CommandNotFoundError);
    expect(error.message).toBe("tool is not installed: tool was not found on PATH");
    expect(error.reason).toBe("not-on-path");
  });

  it("rejects with the AbortError when the signal aborts", async () => {
    writePipedTool("exec sleep 5", "exec sleep 5");
    const started = Date.now();
    const error = await failureOf(runPiped({ signal: AbortSignal.timeout(100) }), Error);
    expect(error.name).toBe("AbortError");
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("runTerminalChild signals", () => {
  it("waits after SIGINT and SIGTERM, then removes its listeners", { timeout: 15_000 }, async () => {
    const markersDir = join(dir, "signal markers");
    mkdirSync(markersDir);
    const pidPath = join(dir, "child.pid");
    const eventsPath = join(markersDir, "events");
    const termPath = join(markersDir, "term.seen");
    const releasePath = join(markersDir, "release");
    const interruptAction = `printf I >> ${shellQuote(eventsPath)}`;
    const terminationAction = `printf T > ${shellQuote(termPath)}; while [ ! -f ${shellQuote(releasePath)} ]; do sleep 0.02; done`;
    writeFakeCommand(
      bin,
      "terminal-child",
      [
        `trap ${shellQuote(interruptAction)} INT`,
        `trap ${shellQuote(terminationAction)} TERM`,
        `printf '%s\\n' "$$" > ${shellQuote(pidPath)}`,
        `while [ ! -f ${shellQuote(releasePath)} ]; do sleep 0.02; done`,
      ].join("\n"),
    );
    const before = signalListenerCounts();
    let settled = false;
    const run = runTerminal(dir, { PATH: pathWithFirst(bin, process.env) }).then((result) => {
      settled = true;
      return result;
    });
    const pid = await readPidFile(pidPath, 5_000);
    expect(signalListenerCounts()).toEqual(before.map((count) => count + 1));

    process.kill(pid, "SIGINT");
    process.emit("SIGINT");
    await waitUntil(() => existsSync(eventsPath), 5_000, "the child did not record SIGINT");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(settled).toBe(false);
    expect(readFileSync(eventsPath, "utf8")).toBe("I");

    process.emit("SIGTERM");
    await waitUntil(() => existsSync(termPath), 5_000, "the child did not record SIGTERM");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(settled).toBe(false);
    writeFileSync(releasePath, "done");

    expect(await run).toEqual({ code: 0, signal: null });
    expect(signalListenerCounts()).toEqual(before);
  });
});

describe("childFailureMessage", () => {
  it("names the signal when the child has no exit code", () => {
    expect(childFailureMessage("git", "fetch", null, "SIGTERM", "x")).toBe("git fetch was stopped by signal SIGTERM");
  });

  it("gives the exit code and the trimmed stderr", () => {
    expect(childFailureMessage("git", "fetch", 128, null, "  bad\n")).toBe("git fetch failed with exit code 128: bad");
  });

  it("gives no suffix for an empty stderr", () => {
    expect(childFailureMessage("git", "fetch", 1, null, "")).toBe("git fetch failed with exit code 1");
  });
});

describe("ChildCommandError", () => {
  it("is an Error with the fields set", () => {
    const error = new ChildCommandError("boom", "fetch", "out", "err", 2);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("boom");
    expect(error.subcommand).toBe("fetch");
    expect(error.stdout).toBe("out");
    expect(error.stderr).toBe("err");
    expect(error.exitCode).toBe(2);
  });
});

describe("subcommandOf", () => {
  it.each([
    [["issue", "view", "7"], "issue view"],
    [["api", "-X", "PATCH"], "api"],
    [["api"], "api"],
    [["jira", "workitem", "view", "TEST-1"], "jira workitem"],
  ])("gives the subcommand of %j", (args, expected) => {
    expect(subcommandOf(args)).toBe(expected);
  });
});
