import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { basename, isAbsolute, join, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { readArgLog } from "./fake-commands.js";
import {
  ANY_ARG,
  codexArgs,
  expectedCall,
  fakeHerdrInTemp,
  herdrErrorJson,
  herdrScriptsDir,
  identityArgs,
  NEW_TAB_ID_LINES,
  newTabAnswer,
  sessionStartAnswer,
  sessionStartFailure,
} from "./herdr.js";

function expectUnansweredCall(herdr: ReturnType<typeof fakeHerdrInTemp>, args: string[], exitCode: number): void {
  try {
    const result = spawnSync("herdr", args, { env: herdr.env, encoding: "utf8" });

    expect(result.status).toBe(exitCode);
    expect(readArgLog(`${herdr.logPath}.unanswered`)).toEqual([args]);
    expect(() => herdr.assertAnswered()).toThrow();
  } finally {
    rmSync(`${herdr.logPath}.unanswered`, { force: true });
  }
}

describe("herdrScriptsDir", () => {
  it("is the absolute path of the folder of the herdr scripts", () => {
    expect(isAbsolute(herdrScriptsDir)).toBe(true);
    expect(basename(herdrScriptsDir)).toBe("herdr-scripts");
    expect(herdrScriptsDir.endsWith(sep)).toBe(false);
    expect(existsSync(join(herdrScriptsDir, "send-pane-message.js"))).toBe(true);
  });
});

describe("herdrErrorJson", () => {
  it("gives the JSON text of a herdr error", () => {
    expect(herdrErrorJson("timeout", "the agent did not start")).toBe(
      '{"error":{"code":"timeout","message":"the agent did not start"}}',
    );
  });
});

describe("expectedCall", () => {
  it("gives any text in place of ANY_ARG and keeps each other argument", () => {
    const expected = expectedCall(["tab", ANY_ARG, "w1"]);

    expect(expected).toEqual(["tab", expect.any(String), "w1"]);
    expect(["tab", "a name", "w1"]).toEqual(expected);
    expect(["tab", "a name", "w2"]).not.toEqual(expected);
  });
});

describe("newTabAnswer", () => {
  it("gives the call for the label and the IDs of NEW_TAB_ID_LINES", () => {
    const { args, stdout, exitCode } = newTabAnswer("a label");

    expect(args.join(" ")).toBe(`tab create --workspace w1 --cwd ${process.cwd()} --label a label --no-focus`);
    expect(exitCode).toBeUndefined();
    const { result } = JSON.parse(stdout ?? "") as {
      result: { tab: { tab_id: string }; root_pane: { pane_id: string } };
    };
    expect(`tab: ${result.tab.tab_id}\npane: ${result.root_pane.pane_id}\n`).toBe(NEW_TAB_ID_LINES);
  });

  it("gives the IDs of another tab", () => {
    const { stdout } = newTabAnswer("a label", { tabId: "w1:t5", paneId: "w1:p6" });

    expect(JSON.parse(stdout ?? "")).toEqual({
      result: { tab: { tab_id: "w1:t5" }, root_pane: { pane_id: "w1:p6" } },
    });
  });
});

describe("sessionStartAnswer", () => {
  const session = { agentName: "a-name", sessionArgs: ["-n", "a-name-1"], prompt: "one\ntwo\nthree" };

  it("gives a claude start with the prompt on one line", () => {
    expect(sessionStartAnswer(session)).toEqual({
      args: [
        "agent",
        "start",
        "a-name",
        "--kind",
        "claude",
        "--pane",
        "w1:p2",
        "--",
        "-n",
        "a-name-1",
        "one two three",
      ],
    });
  });

  it("gives the kind and the output", () => {
    const answer = sessionStartAnswer({ ...session, kind: "pi" }, { stderr: "stopped", exitCode: 1 });

    expect(answer).toMatchObject({ stderr: "stopped", exitCode: 1 });
    expect(answer.args[4]).toBe("pi");
  });

  it("starts the session in another pane", () => {
    expect(sessionStartAnswer({ ...session, paneId: "w1:p6" }).args.slice(5, 7)).toEqual(["--pane", "w1:p6"]);
  });
});

describe("identityArgs", () => {
  it.each(["claude", "pi"])("gives the own name and the session ID for %s", (provider) => {
    expect(identityArgs(provider, "a-name")).toEqual(["-n", "a-name", "--session-id", ANY_ARG]);
  });

  it("gives no argument for codex", () => {
    expect(identityArgs("codex", "a-name")).toEqual([]);
  });
});

describe("codexArgs", () => {
  it("gives the flags of a codex start, and sessionStartAnswer adds only the prompt", () => {
    const sessionArgs = codexArgs("gpt-5", "high");

    expect(sessionArgs).toEqual(["--approve-for-me", "--model", "gpt-5", "-c", "model_reasoning_effort=high"]);
    const { args } = sessionStartAnswer({ agentName: "a-name", kind: "codex", sessionArgs, prompt: "one\ntwo" });
    expect(args).toEqual([
      ...["agent", "start", "a-name", "--kind", "codex", "--pane", "w1:p2", "--"],
      ...sessionArgs,
      "one two",
    ]);
  });
});

describe("sessionStartFailure", () => {
  it("gives the JSON error with the code and exit code 1", () => {
    expect(sessionStartFailure("timeout")).toEqual({
      stderr: '{"error":{"code":"timeout","message":"the start failed"}}',
      exitCode: 1,
    });
  });
});

describe("the queued herdr stand-in", () => {
  it("returns answers in order when commands repeat", () => {
    const herdr = fakeHerdrInTemp([
      { args: ["agent", "list"], stdout: "first" },
      { args: ["agent", "list"], stdout: "second" },
    ]);

    const first = spawnSync("herdr", ["agent", "list"], { env: herdr.env, encoding: "utf8" });
    const second = spawnSync("herdr", ["agent", "list"], { env: herdr.env, encoding: "utf8" });

    expect(first.stdout).toBe("first");
    expect(second.stdout, second.stderr).toBe("second");
    expect(herdr.calls()).toEqual([
      ["agent", "list"],
      ["agent", "list"],
    ]);
    herdr.assertAnswered();
  });

  it("stops itself with the signal of killWith after its output", () => {
    const herdr = fakeHerdrInTemp([{ args: ["tab", "close"], stdout: "out", stderr: "err", killWith: "TERM" }]);

    const result = spawnSync("herdr", ["tab", "close"], { env: herdr.env, encoding: "utf8" });

    expect(result).toMatchObject({ stdout: "out", stderr: "err", status: null, signal: "SIGTERM" });
  });

  it("runs the shell line of runFirst before its output", () => {
    const herdr = fakeHerdrInTemp([{ args: ["tab", "close"], runFirst: "printf 'first '", stdout: "second" }]);

    const result = spawnSync("herdr", ["tab", "close"], { env: herdr.env, encoding: "utf8" });

    expect(result).toMatchObject({ stdout: "first second", status: 0 });
  });

  it("records the arguments when a call has the wrong arity", () => {
    const herdr = fakeHerdrInTemp([{ args: ["agent", "list"] }]);

    expectUnansweredCall(herdr, ["agent"], 98);
  });

  it("records the arguments when a call has the wrong values", () => {
    const herdr = fakeHerdrInTemp([{ args: ["agent", "list"] }]);

    expectUnansweredCall(herdr, ["pane", "list"], 98);
  });

  it.each(["a-name", "", 'two words and "quotes"'])("accepts the value %j at the place of ANY_ARG", (value) => {
    const herdr = fakeHerdrInTemp([{ args: ["agent", ANY_ARG, "w1:p2"], stdout: "good" }]);

    const result = spawnSync("herdr", ["agent", value, "w1:p2"], { env: herdr.env, encoding: "utf8" });

    expect(result).toMatchObject({ stdout: "good", status: 0 });
    expect(herdr.calls()).toEqual([["agent", value, "w1:p2"]]);
    herdr.assertAnswered();
  });

  it.each([
    { name: "another argument is wrong", args: ["agent", "a-name", "w1:p3"] },
    { name: "the argument of ANY_ARG is missing", args: ["agent", "w1:p2"] },
  ])("records the arguments when $name", ({ args }) => {
    const herdr = fakeHerdrInTemp([{ args: ["agent", ANY_ARG, "w1:p2"] }]);

    expectUnansweredCall(herdr, args, 98);
  });

  it("treats an empty queued argument list as zero arguments", () => {
    const herdr = fakeHerdrInTemp([{ args: [] }]);

    expectUnansweredCall(herdr, ["agent"], 98);
  });

  it("records the arguments when no answer is queued", () => {
    const herdr = fakeHerdrInTemp([]);

    expectUnansweredCall(herdr, ["agent", "list"], 99);
  });
});
