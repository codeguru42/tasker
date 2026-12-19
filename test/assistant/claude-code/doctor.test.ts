import { describe, expect, it } from "vitest";
import { claudeLoginCheck, claudeModelCheck, claudeVersionCheck } from "../../../src/assistant/claude-code/doctor.js";
import { sandboxProgramCheck } from "../../../src/assistant/program-check.js";
import type { Check } from "../../../src/doctor/check.js";
import { createClaudeCodeProvider } from "../../../src/assistant/claude-code/provider.js";
import { validConfig } from "../../helpers/config.js";
import { useFakeClaude } from "../../helpers/fake-claude.js";
import { useFakeSandboxBin } from "../../helpers/fake-commands.js";
import { useTempDir } from "../../helpers/temp.js";

const VERSION = "2.1.299 (Claude Code)";

const NOT_INSTALLED = {
  status: "error",
  detail: "claude is not installed or not on PATH",
  remediation: "Install Claude Code and put claude on PATH.",
};

describe("claudeVersionCheck", () => {
  it("has the name, required and timeoutMs of the version check", () => {
    const check = claudeVersionCheck();

    expect({ name: check.name, required: check.required, timeoutMs: check.timeoutMs }).toEqual({
      name: "claude version",
      required: true,
      timeoutMs: 5000,
    });
  });

  it("gives ok with the first line of the version", async () => {
    const fake = useFakeClaude({ version: { stdout: `${VERSION}\nmore\n` } });

    expect(await claudeVersionCheck().run(fake.env)).toEqual({ status: "ok", detail: VERSION });
    expect(fake.calls().map((call) => call.argv)).toEqual([["--version"]]);
  });

  it("gives the fix when claude is not installed", async () => {
    const emptyBin = useTempDir("tasker-empty-bin-");

    expect(await claudeVersionCheck().run({ PATH: emptyBin })).toEqual(NOT_INSTALLED);
  });

  it("gives no fix for a non-zero exit", async () => {
    const fake = useFakeClaude({ version: { stdout: "", stderr: "broken install\nsecond\n", exitCode: 3 } });

    const result = await claudeVersionCheck().run(fake.env);

    expect(result).toEqual({ status: "error", detail: "claude --version exited 3: broken install" });
  });

  it("gives the exit code alone when stderr is empty", async () => {
    const fake = useFakeClaude({ version: { stdout: "", exitCode: 3 } });

    expect(await claudeVersionCheck().run(fake.env)).toEqual({
      status: "error",
      detail: "claude --version exited 3",
    });
  });

  it("gives the timeout result when claude is slow", async () => {
    const fake = useFakeClaude({ version: { stdout: VERSION, sleepMs: 5000 } });

    expect(await claudeVersionCheck(300).run(fake.env)).toEqual({
      status: "error",
      detail: "the check did not finish in 300 ms",
    });
  });
});

const LOGGED_IN = JSON.stringify({ loggedIn: true, email: "user@example.com", orgName: "Example Org" }, null, 2);
const LOGGED_OUT = JSON.stringify({ loggedIn: false, authMethod: "none" }, null, 2);
const NOT_LOGGED_IN = { status: "error", detail: "claude is not logged in", remediation: "Run claude auth login." };

function loginCheck(timeoutMs?: number): Check {
  return claudeLoginCheck(timeoutMs);
}

describe("claudeLoginCheck", () => {
  it("has the name, required and timeoutMs of the login check", () => {
    const check = loginCheck();

    expect({ name: check.name, required: check.required, timeoutMs: check.timeoutMs }).toEqual({
      name: "claude login",
      required: true,
      timeoutMs: 5000,
    });
  });

  it("gives the fix when claude is not installed", async () => {
    const emptyBin = useTempDir("tasker-empty-bin-");

    expect(await loginCheck().run({ PATH: emptyBin })).toEqual(NOT_INSTALLED);
  });

  it("gives the timeout result when claude is slow", async () => {
    const fake = useFakeClaude({ stream: [LOGGED_OUT], exitCode: 1, sleepMs: 5000 });

    expect(await loginCheck(300).run(fake.env)).toEqual({
      status: "error",
      detail: "the check did not finish in 300 ms",
    });
  });

  it("names the signal that stopped claude", async () => {
    const fake = useFakeClaude({ stream: [LOGGED_OUT], killWith: "SIGTERM" });

    expect(await loginCheck().run(fake.env)).toEqual({
      status: "error",
      detail: "claude auth status --json was killed by SIGTERM",
    });
  });

  it("gives ok for exit 0, with no value of the output", async () => {
    const fake = useFakeClaude({ stream: [LOGGED_IN] });

    expect(await loginCheck().run(fake.env)).toEqual({ status: "ok", detail: "claude is logged in" });
    expect(fake.calls().map((call) => call.argv)).toEqual([["auth", "status", "--json"]]);
  });

  it("gives ok for exit 0 also when the output says logged out", async () => {
    const fake = useFakeClaude({ stream: [LOGGED_OUT] });

    expect(await loginCheck().run(fake.env)).toEqual({ status: "ok", detail: "claude is logged in" });
  });

  it("gives the login fix for exit 1 with loggedIn false", async () => {
    const fake = useFakeClaude({ stream: [LOGGED_OUT], exitCode: 1 });

    expect(await loginCheck().run(fake.env)).toEqual(NOT_LOGGED_IN);
  });

  it.each<[string, string[]]>([
    ["no output", []],
    ["text that is not JSON", ["Not logged in"]],
    ["JSON null", ["null"]],
    ["a JSON array", ["[]"]],
    ["loggedIn true", [LOGGED_IN]],
    ["no loggedIn", [JSON.stringify({ authMethod: "none" })]],
    ["loggedIn as a text", [JSON.stringify({ loggedIn: "false" })]],
  ])("gives no fix for exit 1 with %s", async (_, stream) => {
    const fake = useFakeClaude({ stream, exitCode: 1 });

    expect(await loginCheck().run(fake.env)).toEqual({
      status: "error",
      detail: "claude auth status --json exited 1",
    });
  });

  it("gives no fix for another exit code", async () => {
    const fake = useFakeClaude({ stream: [LOGGED_OUT], exitCode: 2 });

    expect(await loginCheck().run(fake.env)).toEqual({
      status: "error",
      detail: "claude auth status --json exited 2",
    });
  });

  it("adds the first line of stderr to the exit detail", async () => {
    const fake = useFakeClaude({ stream: [LOGGED_IN], stderr: "broken\nsecond\n", exitCode: 1 });

    expect(await loginCheck().run(fake.env)).toEqual({
      status: "error",
      detail: "claude auth status --json exited 1: broken",
    });
  });

  it("passes only the allowed names to claude", async () => {
    const fake = useFakeClaude({ stream: [LOGGED_IN] });

    await loginCheck().run({ ...fake.env, CLAUDE_CONFIG_DIR: "/config", ANTHROPIC_API_KEY: "key", SECRET: "s" });

    const [{ envNames }] = fake.calls();
    expect(envNames).toContain("CLAUDE_CONFIG_DIR");
    expect(envNames).not.toContain("ANTHROPIC_API_KEY");
    expect(envNames).not.toContain("SECRET");
  });
});

describe("sandboxProgramCheck", () => {
  it("has the name, required and timeoutMs of the check", () => {
    const check = sandboxProgramCheck("bwrap", "bubblewrap");

    expect({ name: check.name, required: check.required, timeoutMs: check.timeoutMs }).toEqual({
      name: "sandbox: bwrap",
      required: true,
      timeoutMs: 1000,
    });
  });

  it("gives ok when the program is on PATH of the env of the check", async () => {
    expect(await sandboxProgramCheck("socat", "socat").run({ PATH: useFakeSandboxBin() })).toEqual({
      status: "ok",
      detail: "socat is on PATH",
    });
  });

  it("gives the fix with the package when the program is not on PATH", async () => {
    expect(await sandboxProgramCheck("bwrap", "bubblewrap").run({ PATH: useFakeSandboxBin(["bwrap"]) })).toEqual({
      status: "error",
      detail: "bwrap is not on PATH",
      remediation: "Install the bubblewrap package and put bwrap on PATH.",
    });
  });
});

describe("claudeModelCheck", () => {
  it("has the name, required and timeoutMs of the model check", () => {
    const check = claudeModelCheck("opus");

    expect({ name: check.name, required: check.required, timeoutMs: check.timeoutMs }).toEqual({
      name: "claude model: opus",
      required: true,
      timeoutMs: 1000,
    });
  });

  it("gives ok for a claude-code model", async () => {
    expect(await claudeModelCheck("opus").run({})).toEqual({
      status: "ok",
      detail: "opus is a claude-code model",
    });
  });

  it("gives the model error for another model", async () => {
    expect(await claudeModelCheck("gpt-4").run({})).toEqual({
      status: "error",
      detail: "is not a claude-code model: gpt-4",
    });
  });
});

describe("the claude-code provider checks", () => {
  const repos = [{ key: "tasker", assistant: validConfig().repos.tasker.assistant }];

  it("gives no check for no repo", () => {
    expect(createClaudeCodeProvider().doctorChecks([])).toEqual([]);
  });

  it("gives the version check and the login check once for the repos on darwin", () => {
    const checks = createClaudeCodeProvider({ platform: "darwin" }).doctorChecks([
      ...repos,
      { ...repos[0], key: "other" },
    ]);

    expect(checks.map((check) => check.name)).toEqual(["claude version", "claude login"]);
  });

  it("gives the two sandbox program checks once for the repos on linux", () => {
    const checks = createClaudeCodeProvider({ platform: "linux" }).doctorChecks([
      ...repos,
      { ...repos[0], key: "other" },
    ]);

    expect(checks.map((check) => check.name)).toEqual([
      "claude version",
      "claude login",
      "sandbox: bwrap",
      "sandbox: socat",
    ]);
  });

  it("gives no check for no repo on linux", () => {
    expect(createClaudeCodeProvider({ platform: "linux" }).doctorChecks([])).toEqual([]);
  });

  it("gives one model check for a model", () => {
    expect(
      createClaudeCodeProvider()
        .modelChecks("opus")
        .map((check) => check.name),
    ).toEqual(["claude model: opus"]);
  });
});
