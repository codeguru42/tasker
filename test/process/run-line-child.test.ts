import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CommandNotFoundError } from "../../src/process/run-child.js";
import { type LineChild, withLineChild } from "../../src/process/run-line-child.js";
import { pathWithFirst, writeFakeCommand } from "../helpers/fake-commands.js";
import { isAlive, readPidFile } from "../helpers/processes.js";
import { useTempDir } from "../helpers/temp.js";

const NAME = "line-program";

// A program with this shell script as its body. The script runs in the folder dir, and each other program stays on the
// PATH.
function useProgram(script: string) {
  const dir = useTempDir("tasker-line-child-");
  writeFakeCommand(join(dir, "bin"), NAME, `cd '${dir}'\n${script}`);
  const env = { ...process.env, PATH: pathWithFirst(join(dir, "bin"), process.env) };
  return {
    path: (name: string) => join(dir, name),
    run: <T>(use: (child: LineChild) => Promise<T>, { timeoutMs = 20_000, graceMs = 20_000 } = {}) =>
      withLineChild(NAME, [], { env, timeoutMs, graceMs }, use),
  };
}

const read = (child: LineChild) => child.readLine();

async function readTwo(child: LineChild): Promise<string[]> {
  return [await child.readLine(), await child.readLine()];
}

// Writes the end mark after stdin closes.
const MARK_END = "while read -r line; do :; done\necho end > mark";
// Ignores the close of stdin and SIGTERM.
const NEVER_ENDS = "trap '' TERM\necho $$ > pid\nexec sleep 30";
// Does what the npm launcher of Codex does: it starts its own child, passes SIGTERM on and waits. Both ignore the closed
// stdin. The signal ends the first wait, so a second wait is necessary. The trap is set before the script writes pid.
const LAUNCHER = [
  "sleep 30 &",
  "program=$!",
  'trap "kill -TERM $program" TERM',
  "echo $program > program",
  "echo $$ > pid",
  "wait $program",
  "wait $program",
].join("\n");
// Ignores the closed stdin, notes SIGTERM in the file term and goes on.
const GOES_ON_AFTER_TERM = [
  "trap 'echo term > term' TERM",
  "echo one",
  "echo $$ > pid",
  "while :; do sleep 0.05; done",
].join("\n");

describe("withLineChild", () => {
  it("writes each line and reads its answer", async () => {
    const { run } = useProgram('while read -r line; do echo "got $line"; done');

    const answers = await run(async (child) => {
      child.writeLine("one");
      const first = await child.readLine();
      child.writeLine("two");
      return [first, await child.readLine()];
    });

    expect(answers).toEqual(["got one", "got two"]);
  });

  it("gives the arguments and the env to the program", async () => {
    const dir = useTempDir("tasker-line-child-");
    writeFakeCommand(dir, NAME, 'echo "$1|$2|$MARK"');

    const line = await withLineChild(
      NAME,
      ["a b", "c'd"],
      { env: { PATH: dir, MARK: "mark" }, timeoutMs: 20_000 },
      read,
    );

    expect(line).toBe("a b|c'd|mark");
  });

  it("joins an answer that comes in two pieces, also in the middle of a character", async () => {
    // \303\251 are the two bytes of é.
    const { run } = useProgram("printf 'caf\\303'\nsleep 0.2\nprintf '\\251\\n'");

    expect(await run(read)).toBe("café");
  });

  it("gives two lines that come in one piece one after the other", async () => {
    const { run } = useProgram("printf 'one\\ntwo\\n'");

    expect(await run(readTwo)).toEqual(["one", "two"]);
  });

  it("rejects with CommandNotFoundError for a missing program", async () => {
    const env = { PATH: useTempDir("tasker-line-child-") };

    const result = withLineChild(NAME, [], { env, timeoutMs: 20_000 }, async (child) => {
      child.writeLine("one");
      return child.readLine();
    });

    await expect(result).rejects.toThrow(new CommandNotFoundError(NAME, "not-on-path"));
  });

  it("rejects with CommandNotFoundError for an env with no PATH", async () => {
    // The call is in a function, so that an error that it throws at once also rejects.
    const result = (async () => withLineChild(NAME, [], { env: {}, timeoutMs: 20_000 }, read))();

    await expect(result).rejects.toThrow(new CommandNotFoundError(NAME, "no-path"));
  });

  it("rejects the open read with the exit code and the stderr when the child closes", async () => {
    const { run } = useProgram("echo 'bad news' >&2\nexit 3");

    await expect(run(read)).rejects.toThrow(/exit code 3.*bad news/);
  });

  it("gives the lines before the close and then rejects the next read", async () => {
    const { run } = useProgram("echo one\nexit 0");
    let first = "";

    const result = run(async (child) => {
      first = await child.readLine();
      return child.readLine();
    });

    await expect(result).rejects.toThrow(/exit code 0/);
    expect(first).toBe("one");
  });

  it("gives the exit code after a write to a child that closed", async () => {
    const { run } = useProgram("exit 4");

    const result = run(async (child) => {
      await new Promise((done) => setTimeout(done, 300));
      child.writeLine("one");
      return child.readLine();
    });

    await expect(result).rejects.toThrow(/exit code 4/);
  });

  it("does not fail for text on stderr", async () => {
    const { run } = useProgram("echo 'a warning' >&2\necho one");

    expect(await run(read)).toBe("one");
  });

  it("rejects the open read at the time limit and ends the child", async () => {
    const { run, path } = useProgram(NEVER_ENDS);

    await expect(run(read, { timeoutMs: 500, graceMs: 50 })).rejects.toThrow(/500 ms/);

    expect(isAlive(await readPidFile(path("pid"), 1000))).toBe(false);
  });

  it("closes stdin after use ends and waits for the end of the child", async () => {
    const { run, path } = useProgram(MARK_END);

    expect(await run(() => Promise.resolve("value"))).toBe("value");

    expect(readFileSync(path("mark"), "utf8")).toBe("end\n");
  });

  it("closes stdin after use throws and rejects with the error of use", async () => {
    const { run, path } = useProgram(MARK_END);

    await expect(run(() => Promise.reject(new Error("use failed")))).rejects.toThrow("use failed");

    expect(existsSync(path("mark"))).toBe(true);
  });

  it("stops also the child of a launcher that passes SIGTERM on", { timeout: 20_000 }, async () => {
    const { run, path } = useProgram(LAUNCHER);
    let program = 0;
    let launcher = 0;

    const value = await run(
      async () => {
        program = await readPidFile(path("program"), 10_000);
        launcher = await readPidFile(path("pid"), 10_000);
        return "value";
      },
      { graceMs: 1000 },
    );

    expect(value).toBe("value");
    expect(isAlive(program), "the child of the launcher runs").toBe(false);
    expect(isAlive(launcher), "the launcher runs").toBe(false);
  });

  it(
    "sends SIGTERM and then SIGKILL after a second grace time, and keeps the result",
    { timeout: 20_000 },
    async () => {
      const { run, path } = useProgram(GOES_ON_AFTER_TERM);
      let pid = 0;
      let start = 0;

      const line = await run(
        async (child) => {
          pid = await readPidFile(path("pid"), 10_000);
          const first = await child.readLine();
          start = performance.now();
          return first;
        },
        { graceMs: 1000 },
      );
      const elapsedMs = performance.now() - start;

      expect(line).toBe("one");
      expect(existsSync(path("term")), "the child got SIGTERM").toBe(true);
      expect(isAlive(pid)).toBe(false);
      // Two grace times minus 2 ms, because a timer can end up to 2 ms before its time.
      expect(elapsedMs).toBeGreaterThan(1998);
    },
  );
});
