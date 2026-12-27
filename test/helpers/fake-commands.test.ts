import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { describe, expect, it } from "vitest";
import { useTempDir } from "./temp.js";
import {
  answerChecks,
  fakeAnswerScript,
  fakeBwrapSeccompPath,
  killLine,
  logEnvItems,
  pathWithFirst,
  readFakeCalls,
  usePathWithout,
  useFakeSandboxBin,
  writeFakeCommand,
  writeFakeSandboxPrograms,
} from "./fake-commands.js";

const runs = (program: string, folder: string) => spawnSync(program, [], { env: { PATH: folder } });

describe("writeFakeSandboxPrograms", () => {
  it("writes bwrap and socat that exit 0", () => {
    const bin = useTempDir("tasker-bin-");

    writeFakeSandboxPrograms(bin);

    expect(runs("bwrap", bin).status).toBe(0);
    expect(runs("socat", bin).status).toBe(0);
  });

  it("skips the names in the except list", () => {
    const bin = useTempDir("tasker-bin-");

    writeFakeSandboxPrograms(bin, ["socat"]);

    expect(runs("bwrap", bin).status).toBe(0);
    expect(existsSync(join(bin, "socat"))).toBe(false);
  });
});

describe("useFakeSandboxBin", () => {
  it("gives a new folder with bwrap and socat that exit 0", () => {
    const bin = useFakeSandboxBin();

    expect(runs("bwrap", bin).status).toBe(0);
    expect(runs("socat", bin).status).toBe(0);
  });

  it("leaves out the names in the except list", () => {
    const bin = useFakeSandboxBin(["bwrap"]);

    expect(existsSync(join(bin, "bwrap"))).toBe(false);
    expect(runs("socat", bin).status).toBe(0);
  });

  it("records bwrap arguments and runs the command after --", () => {
    const bin = useFakeSandboxBin();
    const log = join(useTempDir("tasker-bwrap-"), "args");

    const result = spawnSync("bwrap", ["--flag", "value", "--", "/bin/sh", "-c", "printf ran"], {
      env: { PATH: bin, TASKER_FAKE_BWRAP_ARGS: log },
      encoding: "utf8",
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe("ran");
    expect(readFileSync(log, "utf8").split("\0").slice(0, -1)).toEqual([
      "--flag",
      "value",
      "--",
      "/bin/sh",
      "-c",
      "printf ran",
    ]);
  });
});

describe("the fake bwrap and fd 3", () => {
  it("copies fd 3 to the seccomp file when --seccomp is an argument", () => {
    const bin = useFakeSandboxBin();
    const bytes = Buffer.from([0, 1, 2, 255, 10, 0, 7]);
    const input = join(useTempDir("tasker-seccomp-"), "input");
    writeFileSync(input, bytes);

    // The shell opens the file as fd 3, like the pipe that tasker gives to the real bwrap.
    const result = spawnSync("/bin/sh", ["-c", 'bwrap --seccomp 3 -- /bin/true 3< "$INPUT"'], {
      env: { PATH: bin, INPUT: input },
    });

    expect(result.status).toBe(0);
    expect(readFileSync(fakeBwrapSeccompPath(bin)).equals(bytes)).toBe(true);
  });

  it("writes no seccomp file without --seccomp", () => {
    const bin = useFakeSandboxBin();

    const result = spawnSync("bwrap", ["--", "/bin/true"], { env: { PATH: bin }, input: "data" });

    expect(result.status).toBe(0);
    expect(existsSync(fakeBwrapSeccompPath(bin))).toBe(false);
  });

  it("exits 1 with the bwrap message when fd 3 is closed", () => {
    const bin = useFakeSandboxBin();

    const result = spawnSync("bwrap", ["--seccomp", "3", "--", "/bin/true"], {
      env: { PATH: bin },
      encoding: "utf8",
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("bwrap: Can't read seccomp data: Bad file descriptor");
  });
});

describe("usePathWithout", () => {
  it("hides the program and keeps the other programs of its folder and of the other folders", () => {
    const withClaude = join(useTempDir("tasker-bin-"), "bin");
    const other = join(useTempDir("tasker-bin-"), "bin");
    writeFakeCommand(withClaude, "claude", "exit 0");
    writeFakeCommand(withClaude, "tool", "exit 0");
    writeFakeCommand(other, "other", "exit 0");
    const path = [withClaude, other].join(delimiter);

    const changed = usePathWithout("claude", path);

    expect(runs("claude", path).status).toBe(0);
    expect((runs("claude", changed).error as NodeJS.ErrnoException).code).toBe("ENOENT");
    expect(runs("tool", changed).status).toBe(0);
    expect(runs("other", changed).status).toBe(0);
  });

  it("keeps the exact string and the place of a folder without the program", () => {
    const withClaude = join(useTempDir("tasker-bin-"), "bin");
    const other = join(useTempDir("tasker-bin-"), "bin");
    writeFakeCommand(withClaude, "claude", "exit 0");
    writeFakeCommand(other, "other", "exit 0");

    const folders = usePathWithout("claude", [other, withClaude, other].join(delimiter)).split(delimiter);

    expect(folders).toHaveLength(3);
    expect(folders[0]).toBe(other);
    expect(folders[1]).not.toBe(withClaude);
    expect(folders[2]).toBe(other);
  });

  it("gives a PATH without the program as it is", () => {
    const other = join(useTempDir("tasker-bin-"), "bin");
    writeFakeCommand(other, "other", "exit 0");
    const path = [other, "/no/such/folder"].join(delimiter);

    expect(usePathWithout("claude", path)).toBe(path);
  });
});

describe("pathWithFirst", () => {
  it("puts the folder first on the PATH of the base env", () => {
    expect(pathWithFirst("/first", { PATH: `/a${delimiter}/b` })).toBe(`/first${delimiter}/a${delimiter}/b`);
  });

  it("gives the folder alone when the base env has no PATH", () => {
    expect(pathWithFirst("/first", {})).toBe("/first");
  });

  it("gives the folder alone when the PATH of the base env is empty", () => {
    expect(pathWithFirst("/first", { PATH: "" })).toBe("/first");
  });
});

describe("fakeAnswerScript", () => {
  const setup = () => {
    const dir = useTempDir("tasker-answer-");
    const logPath = join(dir, "tool.log");
    const bin = join(dir, "bin");
    const answers = [{ args: ["ask"], stdout: "out", stderr: "err", exitCode: 3 }];
    writeFakeCommand(bin, "tool", fakeAnswerScript("tool", logPath, answers, []));
    return { bin, logPath };
  };

  it("answers a listed call", () => {
    const { bin, logPath } = setup();

    const result = spawnSync(join(bin, "tool"), ["ask"], { env: { PATH: bin }, encoding: "utf8" });

    expect(result.stdout).toBe("out");
    expect(result.stderr).toBe("err");
    expect(result.status).toBe(3);
    expect(readFileSync(logPath, "utf8")).toContain("ask");
  });

  it("prints token-bearing lookup output and diagnostics unchanged", () => {
    const dir = useTempDir("tasker-output-");
    const token = "lookup-token-secret";
    const bin = join(dir, "bin");
    const output = `lookup output: ${token}`;
    const diagnostic = `lookup diagnostic: ${token}`;
    writeFakeCommand(
      bin,
      "tool",
      fakeAnswerScript(
        "tool",
        join(dir, "tool.log"),
        [
          {
            args: ["lookup"],
            stdoutBase64: Buffer.from(output).toString("base64"),
            stderrBase64: Buffer.from(diagnostic).toString("base64"),
          },
        ],
        [],
      ),
    );

    const result = spawnSync(join(bin, "tool"), ["lookup"], { env: { PATH: bin }, encoding: "utf8" });

    expect(result.stdout).toBe(output);
    expect(result.stderr).toBe(diagnostic);
    expect(readFileSync(join(bin, "tool"), "utf8")).not.toContain("token");
  });

  it("exits 99 for an unlisted call and logs it as unanswered", () => {
    const { bin, logPath } = setup();

    const result = spawnSync(join(bin, "tool"), ["other"], { env: { PATH: bin }, encoding: "utf8" });

    expect(result.status).toBe(99);
    expect(result.stderr).toBe("fake tool: no answer for: other\n");
    expect(readFileSync(`${logPath}.unanswered`, "utf8")).toContain("other");
  });

  it("throws for a bad delay", () => {
    expect(() => fakeAnswerScript("tool", "/x.log", [{ args: [], delaySeconds: -1 }], [])).toThrow(
      "bad delay for the fake tool: -1",
    );
  });
});

describe("killLine", () => {
  it("gives the shell line that stops the fake with the signal", () => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds killLine.
    expect(killLine("herdr", "TERM")).toBe("kill -TERM $$");
  });

  it("throws for a bad signal name", () => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds killLine.
    expect(() => void killLine("herdr", "TERM; rm")).toThrow("bad signal name for the fake herdr: TERM; rm");
  });
});

describe("logEnvItems", () => {
  it("gives the log item of each name", () => {
    expect(logEnvItems("tool", ["A", "B_1"])).toEqual(['"${A+set:$A}"', '"${B_1+set:$B_1}"']);
  });

  it("gives an empty list for no names", () => {
    expect(logEnvItems("tool", [])).toEqual([]);
  });

  it("throws for a name that starts with a digit", () => {
    expect(() => logEnvItems("tool", ["1A"])).toThrow("bad env name for the fake tool: 1A");
  });

  it("throws for a name with a hyphen", () => {
    expect(() => logEnvItems("tool", ["A-B"])).toThrow("bad env name for the fake tool: A-B");
  });

  it("round-trips with readFakeCalls", () => {
    const dir = useTempDir("tasker-env-items-");
    const logPath = join(dir, "tool.log");
    const bin = join(dir, "bin");
    writeFakeCommand(
      bin,
      "tool",
      fakeAnswerScript("tool", logPath, [{ args: ["go"] }], logEnvItems("tool", ["A", "B"])),
    );

    spawnSync(join(bin, "tool"), ["go"], { env: { PATH: bin, B: "x" } });

    expect(readFakeCalls(logPath, 0, ["A", "B"])).toEqual([
      { leading: [], args: ["go"], env: { A: undefined, B: "x" } },
    ]);
  });
});

describe("answerChecks", () => {
  it("gives no unanswered call and does not throw when there is no unanswered log", () => {
    const logPath = join(useTempDir("tasker-checks-"), "tool.log");

    const checks = answerChecks("tool", logPath);

    expect(checks.unanswered()).toEqual([]);
    expect(() => checks.assertAnswered()).not.toThrow();
  });

  it("reports an unanswered call and throws", () => {
    const dir = useTempDir("tasker-checks-");
    const logPath = join(dir, "tool.log");
    const bin = join(dir, "bin");
    writeFakeCommand(bin, "tool", fakeAnswerScript("tool", logPath, [], []));
    const checks = answerChecks("tool", logPath);

    spawnSync(join(bin, "tool"), ["x", "y"], { env: { PATH: bin } });

    expect(checks.unanswered()).toEqual([["x", "y"]]);
    expect(() => checks.assertAnswered()).toThrow("tool calls with no answer");
    rmSync(`${logPath}.unanswered`);
  });
});

describe("readFakeCalls", () => {
  it("gives undefined for an unset item and the value for set:<value>", () => {
    const dir = useTempDir("tasker-calls-");
    const logPath = join(dir, "tool.log");
    const bin = join(dir, "bin");
    const extra = ['"${A+set:$A}"', '"${B+set:$B}"'];
    writeFakeCommand(bin, "tool", fakeAnswerScript("tool", logPath, [{ args: ["go"] }], extra));

    spawnSync(join(bin, "tool"), ["go"], { env: { PATH: bin, B: "x" } });

    expect(readFakeCalls(logPath, 1, ["B"])).toEqual([{ leading: [undefined], args: ["go"], env: { B: "x" } }]);
  });
});
