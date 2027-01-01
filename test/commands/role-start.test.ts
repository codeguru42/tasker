import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nameCommand } from "../../src/commands/role-start.js";
import { logLine, pathWithFirst, readArgLog, writeFakeCommand } from "../helpers/fake-commands.js";
import { useTempDir } from "../helpers/temp.js";

const SESSION_ID = "0b0f6a52-5d0c-4c39-9d3e-0f4f8f6f2a11";

describe("nameCommand", () => {
  it.each(["claude", "pi"] as const)("gives null for %s, because the start gives the own name", (provider) => {
    expect(nameCommand(provider, "orchestrator-m31", SESSION_ID)).toBeNull();
    expect(nameCommand(provider, "orchestrator-m31")).toBeNull();
  });

  it("gives the command with the session ID for codex", () => {
    expect(nameCommand("codex", "orchestrator-m31", SESSION_ID)).toBe(
      `tasker name-codex-session 'orchestrator-m31' --session-id '${SESSION_ID}'`,
    );
  });

  it("gives the command with no --session-id for codex without a session ID", () => {
    expect(nameCommand("codex", "ticket-planner-set-a1b2c3")).toBe(
      "tasker name-codex-session 'ticket-planner-set-a1b2c3'",
    );
  });

  it("gives a shell the own name as one unchanged argument", () => {
    const bin = useTempDir("tasker-name-command-");
    const log = join(bin, "tasker.args");
    writeFakeCommand(bin, "tasker", logLine(log));
    const ownName = "question-it's a test";

    const { status, stderr } = spawnSync("/bin/sh", ["-c", nameCommand("codex", ownName, SESSION_ID) ?? ""], {
      encoding: "utf8",
      env: { ...process.env, PATH: pathWithFirst(bin, process.env) },
    });

    expect({ status, stderr }).toEqual({ status: 0, stderr: "" });
    expect(readArgLog(log)).toEqual([["name-codex-session", ownName, "--session-id", SESSION_ID]]);
  });
});
