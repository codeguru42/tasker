import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readArgLog } from "./fake-commands.js";
import { fakeHerdrInTemp } from "./herdr.js";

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

  it("records the arguments when a call has the wrong arity", () => {
    const herdr = fakeHerdrInTemp([{ args: ["agent", "list"] }]);

    expectUnansweredCall(herdr, ["agent"], 98);
  });

  it("records the arguments when a call has the wrong values", () => {
    const herdr = fakeHerdrInTemp([{ args: ["agent", "list"] }]);

    expectUnansweredCall(herdr, ["pane", "list"], 98);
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
