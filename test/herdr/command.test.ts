import { describe, expect, it } from "vitest";
import { HerdrCommandError, provesNoSession } from "../../src/herdr/command.js";

function startError(code: string): HerdrCommandError {
  return new HerdrCommandError({
    command: "agent start",
    code,
    stage: "start",
    stdout: "",
    stderr: "",
    exitCode: 1,
    signal: null,
    message: "the start failed",
  });
}

function provesIt(error: unknown): unknown {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call
  return provesNoSession(error);
}

describe("provesNoSession", () => {
  it("is true when herdr refuses the agent name", () => {
    expect(provesIt(startError("agent_name_taken"))).toBe(true);
  });

  it.each(["timeout", "agent_name_not_found", "unknown"])("is false for the code %s", (code) => {
    expect(provesIt(startError(code))).toBe(false);
  });

  it.each([
    ["an error that is no herdr error", new Error("agent_name_taken")],
    ["no error", undefined],
  ])("is false for %s", (_name, error) => {
    expect(provesIt(error)).toBe(false);
  });
});
