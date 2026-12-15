import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runChild } from "../src/process/run-child.js";
import { fakeHerdr, type HerdrAnswer } from "./helpers/herdr.js";
import { writeFakeCommand } from "./helpers/fake-commands.js";
import { savePid, waitUntil } from "./helpers/processes.js";
import { repoRoot } from "./helpers/processes.js";

interface PackResult {
  filename: string;
  files: { path: string; mode: number }[];
}

const scriptNames = [
  "start-tab.js",
  "wait-session-name.js",
  "close-own-tab.js",
  "open-question-pane.js",
  "reuse-question-pane.js",
  "send-pane-message.js",
  "close-question-pane.js",
  "show-question-notification.js",
] as const;
const runId = `${process.pid}-${Date.now()}`;
const worktree = fileURLToPath(repoRoot);
const scratch = join(worktree, `.test-package-${runId}`);
const archiveDir = join(scratch, "archive");
const unpackDir = join(scratch, "unpacked");
const packageDir = join(unpackDir, "package");
const otherCwd = join(scratch, "other-working-folder");
const stalePath = `dist/stale-${runId}.js`;
let paths: string[];

async function buildAndUnpack(): Promise<string[]> {
  mkdirSync(archiveDir, { recursive: true });
  mkdirSync(unpackDir, { recursive: true });
  const packed = await runChild("npm", ["pack", "--json", "--pack-destination", archiveDir], {
    cwd: worktree,
    env: process.env,
  });
  expect(packed.code, packed.stderr).toBe(0);
  const result = (JSON.parse(packed.stdout) as PackResult[])[0];
  const extracted = await runChild("tar", ["-xzf", join(archiveDir, result.filename), "-C", unpackDir], {
    cwd: worktree,
    env: process.env,
  });
  expect(extracted.code, extracted.stderr).toBe(0);
  return result.files.map(({ path }) => path);
}

function scriptPath(name: (typeof scriptNames)[number]): string {
  return join(packageDir, "herdr-scripts", name);
}

function prepareStandins(label: string, answers: readonly HerdrAnswer[], extraEnv: NodeJS.ProcessEnv = {}) {
  const dir = join(scratch, `standins-${label}`);
  mkdirSync(dir, { recursive: true });
  const herdr = fakeHerdr(dir, answers);
  const binDir = herdr.env.PATH;
  writeFakeCommand(binDir, "timeout", `exit 0`);
  return {
    herdr,
    env: {
      ...process.env,
      ...extraEnv,
      PATH: `${binDir}${delimiter}${dirname(process.execPath)}`,
    },
  };
}

function runPackedScript(name: (typeof scriptNames)[number], input: unknown, env: NodeJS.ProcessEnv, cwd = otherCwd) {
  return spawnSync(scriptPath(name), [JSON.stringify(input)], { cwd, env, encoding: "utf8" });
}

function runPackedScriptArgs(
  name: (typeof scriptNames)[number],
  args: string[],
  env: NodeJS.ProcessEnv,
  cwd = otherCwd,
) {
  return spawnSync(scriptPath(name), args, { cwd, env, encoding: "utf8" });
}

function startPackedScript(name: (typeof scriptNames)[number], input: unknown, env: NodeJS.ProcessEnv) {
  if (!existsSync(scriptPath(name))) throw new Error(`packed script is missing: ${name}`);
  const child = spawn(scriptPath(name), [JSON.stringify(input)], { cwd: otherCwd, env });
  if (child.pid === undefined) throw new Error(`failed to start ${name}`);
  savePid(child.pid);
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => (stdout += String(chunk)));
  child.stderr.on("data", (chunk) => (stderr += String(chunk)));
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) =>
    child.on("close", (code, signal) => resolve({ code, signal })),
  );
  return { exited, stdout: () => stdout, stderr: () => stderr };
}

async function publishDecision(decisionDir: string, attempt: number, value: unknown): Promise<void> {
  const temp = join(decisionDir, `.decision-${attempt}-${runId}.tmp`);
  const path = join(decisionDir, `decision-${attempt}.json`);
  writeFileSync(temp, JSON.stringify(value));
  renameSync(temp, path);
}

async function readObservation(decisionDir: string, attempt: number): Promise<Record<string, unknown>> {
  const path = join(decisionDir, `observation-${attempt}.json`);
  await waitUntil(
    () => {
      try {
        readFileSync(path, "utf8");
        return true;
      } catch {
        return false;
      }
    },
    10_000,
    `script did not publish observation ${attempt}`,
  );
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

beforeAll(async () => {
  mkdirSync(scratch, { recursive: true });
  mkdirSync(otherCwd, { recursive: true });
  mkdirSync(join(worktree, "dist"), { recursive: true });
  writeFileSync(join(worktree, stalePath), "");
  paths = await buildAndUnpack();
}, 120_000);

afterAll(() => {
  rmSync(join(worktree, stalePath), { force: true });
  rmSync(scratch, { recursive: true, force: true });
});

describe("npm pack", () => {
  it("holds dist/main.js and skills/tasker/SKILL.md", () => {
    expect(paths).toContain("dist/main.js");
    expect(paths).toContain("skills/tasker/SKILL.md");
  });

  it("holds no path under src/ or test/", () => {
    expect(paths.filter((path) => path.startsWith("src/") || path.startsWith("test/"))).toEqual([]);
  });

  it("holds no stale file of dist/", () => {
    expect(paths).not.toContain(stalePath);
  });
});

describe("installed herdr scripts", () => {
  it("ships all eight scripts as executable files", () => {
    for (const name of scriptNames) {
      const path = `herdr-scripts/${name}`;
      expect(paths).toContain(path);
      expect(statSync(scriptPath(name)).mode & 0o777).toBe(0o755);
    }
  });

  it("runs the packaged message script from another working folder", () => {
    const message = 'Question: "Ready?"\nUse path C:\\tmp.';
    const standins = prepareStandins("send", [
      { args: ["pane", "send-text", "p-1", message] },
      { args: ["pane", "send-keys", "p-1", "enter"] },
    ]);
    const result = runPackedScript("send-pane-message.js", { paneId: "p-1", text: message }, standins.env);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ paneId: "p-1" });
    expect(standins.herdr.calls()).toEqual([
      ["pane", "send-text", "p-1", message],
      ["pane", "send-keys", "p-1", "enter"],
    ]);
  });

  it("runs the close and notification scripts with their supplied values", () => {
    const standins = prepareStandins("close-notify", [
      { args: ["pane", "close", "p-2"] },
      { args: ["notification", "show", "planner asks q-2: Need a decision!", "--sound", "request"] },
    ]);
    const closed = runPackedScript("close-question-pane.js", { paneId: "p-2" }, standins.env);
    const notified = runPackedScript(
      "show-question-notification.js",
      { title: "planner asks q-2: Need a decision!" },
      standins.env,
    );

    expect(closed.status).toBe(0);
    expect(notified.status).toBe(0);
    expect(standins.herdr.calls()).toEqual([
      ["pane", "close", "p-2"],
      ["notification", "show", "planner asks q-2: Need a decision!", "--sound", "request"],
    ]);
  });

  it("closes an own tab only after the identity and pane-count checks", () => {
    const standins = prepareStandins(
      "close-tab",
      [
        {
          args: ["agent", "list"],
          stdout: JSON.stringify({
            result: { agents: [{ terminal_title_stripped: "planner-x", tab_id: "t-1", pane_id: "p-1" }] },
          }),
        },
        { args: ["tab", "get", "t-1"], stdout: JSON.stringify({ result: { tab: { pane_count: 1 } } }) },
        { args: ["tab", "close", "t-1"] },
      ],
      { HERDR_TAB_ID: "t-1", HERDR_PANE_ID: "p-1" },
    );
    const result = runPackedScript("close-own-tab.js", { ownName: "planner-x" }, standins.env);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe("");
    expect(standins.herdr.calls().map((args) => args.slice(0, 2))).toEqual([
      ["agent", "list"],
      ["tab", "get"],
      ["tab", "close"],
    ]);
  });

  it("runs the name gate from a packed path", () => {
    const sessionPath = join(scratch, "session.jsonl");
    writeFileSync(sessionPath, '{"type":"session_info","name":"planner-x"}\n');
    const standins = prepareStandins("name-gate", [
      {
        args: ["agent", "list"],
        stdout: JSON.stringify({ result: { agents: [{ pane_id: "p-3", agent_session: { value: sessionPath } }] } }),
      },
    ]);
    const result = runPackedScript(
      "wait-session-name.js",
      { paneId: "p-3", expectedName: "planner-x", deadlineAt: Date.now() + 10_000 },
      standins.env,
    );

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ paneId: "p-3" });
    expect(standins.herdr.calls()).toEqual([["agent", "list"]]);
  });

  it("runs start-tab from a packed path with the caller workspace", () => {
    const standins = prepareStandins(
      "start-tab",
      [
        {
          args: ["tab", "create", "--workspace", "workspace-1", "--cwd", otherCwd, "--label", "planner", "--no-focus"],
          stdout: JSON.stringify({ result: { tab: { tab_id: "t-4" }, root_pane: { pane_id: "p-4" } } }),
        },
        {
          args: ["agent", "start", "planner-x", "--kind", "pi", "--pane", "p-4", "--", "--name", "planner-x", "ready"],
        },
      ],
      { HERDR_WORKSPACE_ID: "workspace-1" },
    );
    const result = runPackedScript(
      "start-tab.js",
      {
        cwd: otherCwd,
        label: "planner",
        agentName: "planner-x",
        kind: "pi",
        args: ["--name", "planner-x"],
        prompt: "ready",
        decisionDir: join(scratch, "start-unused"),
      },
      standins.env,
    );

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ tabId: "t-4", paneId: "p-4" });
  });

  it("reports both IDs and the start error after tab creation", () => {
    const startError = JSON.stringify({ error: { code: "agent_name_taken", message: "the agent name is taken" } });
    const standins = prepareStandins(
      "start-error-after-create",
      [
        {
          args: ["tab", "create", "--workspace", "workspace-3", "--cwd", otherCwd, "--label", "planner", "--no-focus"],
          stdout: JSON.stringify({ result: { tab: { tab_id: "t-8" }, root_pane: { pane_id: "p-8" } } }),
        },
        {
          args: ["agent", "start", "planner-z", "--kind", "pi", "--pane", "p-8", "--", "ready"],
          stderr: startError,
          exitCode: 2,
        },
      ],
      { HERDR_WORKSPACE_ID: "workspace-3" },
    );
    const result = runPackedScript(
      "start-tab.js",
      {
        cwd: otherCwd,
        label: "planner",
        agentName: "planner-z",
        kind: "pi",
        args: [],
        prompt: "ready",
        decisionDir: join(scratch, "start-error-unused"),
      },
      standins.env,
    );

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stderr)).toMatchObject({
      ok: false,
      error: {
        code: "agent_name_taken",
        stage: "start session",
        command: "agent start planner-z --kind pi --pane p-8 -- <text>",
        message: expect.stringContaining("the agent name is taken"),
        paneId: "p-8",
        tabId: "t-8",
        stdout: "",
        stderr: startError,
        exitCode: 2,
        signal: null,
      },
    });
    expect(standins.herdr.calls()).toEqual([
      ["tab", "create", "--workspace", "workspace-3", "--cwd", otherCwd, "--label", "planner", "--no-focus"],
      ["agent", "start", "planner-z", "--kind", "pi", "--pane", "p-8", "--", "ready"],
    ]);
  });

  it("reports both IDs when recovery screen reading fails", () => {
    const standins = prepareStandins(
      "start-recovery-read-failure",
      [
        {
          args: ["tab", "create", "--workspace", "workspace-4", "--cwd", otherCwd, "--label", "planner", "--no-focus"],
          stdout: JSON.stringify({ result: { tab: { tab_id: "t-9" }, root_pane: { pane_id: "p-9" } } }),
        },
        {
          args: ["agent", "start", "planner-r", "--kind", "pi", "--pane", "p-9", "--", "ready"],
          stderr: JSON.stringify({ code: "timeout", message: "late start" }),
          exitCode: 2,
        },
        { args: ["pane", "read", "p-9"], stderr: "screen read denied", exitCode: 2 },
      ],
      { HERDR_WORKSPACE_ID: "workspace-4" },
    );
    const result = runPackedScript(
      "start-tab.js",
      {
        cwd: otherCwd,
        label: "planner",
        agentName: "planner-r",
        kind: "pi",
        args: [],
        prompt: "ready",
        decisionDir: join(scratch, "recovery-read-unused"),
      },
      standins.env,
    );

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stderr)).toMatchObject({
      ok: false,
      error: {
        code: "unknown",
        stage: "read screen after start error",
        command: "pane read p-9",
        message: expect.stringContaining("screen read denied"),
        paneId: "p-9",
        tabId: "t-9",
        stdout: "",
        stderr: "screen read denied",
        exitCode: 2,
        signal: null,
      },
    });
    expect(standins.herdr.calls()).toHaveLength(3);
  });

  it("reports a rejected recovery with a separate screen and no herdr exit code", async () => {
    const decisionDir = join(scratch, "start-rejected-decision");
    mkdirSync(decisionDir, { recursive: true });
    const startError = JSON.stringify({ code: "timeout", message: "late start" });
    const standins = prepareStandins(
      "start-rejected-recovery",
      [
        {
          args: ["tab", "create", "--workspace", "workspace-5", "--cwd", otherCwd, "--label", "reviewer", "--no-focus"],
          stdout: JSON.stringify({ result: { tab: { tab_id: "t-10" }, root_pane: { pane_id: "p-10" } } }),
        },
        {
          args: [
            "agent",
            "start",
            "reviewer-v",
            "--kind",
            "claude",
            "--pane",
            "p-10",
            "--",
            "--model",
            "opus 4",
            "distinct recovery prompt",
          ],
          stderr: startError,
          exitCode: 2,
        },
        { args: ["pane", "read", "p-10"], stdout: "recovered screen" },
      ],
      { HERDR_WORKSPACE_ID: "workspace-5" },
    );
    const child = startPackedScript(
      "start-tab.js",
      {
        cwd: otherCwd,
        label: "reviewer",
        agentName: "reviewer-v",
        kind: "claude",
        args: ["--model", "opus 4"],
        prompt: "distinct recovery prompt",
        decisionDir,
      },
      standins.env,
    );

    await readObservation(decisionDir, 1);
    await publishDecision(decisionDir, 1, false);
    expect(await child.exited).toMatchObject({ code: 1 });
    expect(JSON.parse(child.stderr())).toMatchObject({
      ok: false,
      error: {
        code: "timeout",
        stage: "judge recovered tab start",
        command: 'agent start reviewer-v --kind claude --pane p-10 -- --model "opus 4" <text>',
        message: expect.stringContaining("late start"),
        paneId: "p-10",
        tabId: "t-10",
        exitCode: null,
        stdout: "",
        stderr: "late start",
        screen: "recovered screen",
      },
    });
    expect(JSON.parse(child.stderr()).error.command).not.toContain("distinct recovery prompt");
    expect(child.stdout()).toBe("");
  }, 15_000);

  it("exchanges numbered screen decisions for an open question pane", async () => {
    const decisionDir = join(scratch, "open-decisions");
    mkdirSync(decisionDir, { recursive: true });
    const standins = prepareStandins("open-question", [
      {
        args: ["pane", "split", "owner", "--direction", "right", "--cwd", otherCwd],
        stdout: JSON.stringify({ result: { pane: { pane_id: "p-5" } } }),
      },
      { args: ["agent", "start", "opener", "--kind", "pi", "--pane", "p-5", "--", "prompt"] },
      { args: ["pane", "read", "p-5"], stdout: "screen one" },
      { args: ["pane", "read", "p-5"], stdout: "screen two" },
    ]);
    const child = startPackedScript(
      "open-question-pane.js",
      { ownerPaneId: "owner", cwd: otherCwd, agentName: "opener", kind: "pi", args: [], prompt: "prompt", decisionDir },
      standins.env,
    );

    const first = await readObservation(decisionDir, 1);
    expect(first).toMatchObject({ attempt: 1, paneId: "p-5", screen: "screen one" });
    await publishDecision(decisionDir, 1, false);
    const second = await readObservation(decisionDir, 2);
    expect(second).toMatchObject({ attempt: 2, paneId: "p-5", screen: "screen two" });
    await publishDecision(decisionDir, 2, true);
    await expect(child.exited).resolves.toMatchObject({ code: 0 });
    expect(JSON.parse(child.stdout())).toMatchObject({ paneId: "p-5" });
  }, 15_000);

  it("exchanges screen decisions for reuse and stops on a malformed decision", async () => {
    const decisionDir = join(scratch, "reuse-decisions");
    mkdirSync(decisionDir, { recursive: true });
    const standins = prepareStandins("reuse-question", [
      {
        args: ["agent", "wait", "p-6", "--timeout", "600000"],
        stdout: JSON.stringify({ result: { agent: { agent_status: "idle" } } }),
      },
      {
        args: ["agent", "get", "p-6"],
        stdout: JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "old" } } } }),
      },
      { args: ["pane", "send-text", "p-6", "/clear"] },
      { args: ["pane", "send-keys", "p-6", "enter"] },
      {
        args: ["agent", "get", "p-6"],
        stdout: JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "new" } } } }),
      },
      { args: ["pane", "send-text", "p-6", "question prompt"] },
      { args: ["pane", "send-keys", "p-6", "enter"] },
      { args: ["pane", "read", "p-6"], stdout: "reuse screen" },
    ]);
    const child = startPackedScript(
      "reuse-question-pane.js",
      { paneId: "p-6", prompt: "question prompt", decisionDir },
      standins.env,
    );

    const observation = await readObservation(decisionDir, 1);
    expect(observation).toMatchObject({ attempt: 1, paneId: "p-6", screen: "reuse screen" });
    await publishDecision(decisionDir, 1, "not a boolean");
    const exited = await child.exited;
    expect(exited.code).toBe(1);
    expect(child.stderr()).toContain("decision");
    expect(standins.herdr.calls().filter((args) => args[0] === "pane" && args[1] === "read")).toHaveLength(1);
  }, 15_000);

  it("includes cleared-session details after reuse fails first-reply proof", async () => {
    const decisionDir = join(scratch, "reuse-proof-failure");
    mkdirSync(decisionDir, { recursive: true });
    const standins = prepareStandins("reuse-proof-failure", [
      {
        args: ["agent", "wait", "p-11", "--timeout", "600000"],
        stdout: JSON.stringify({
          result: { agent: { agent_status: "idle", agent_session: { value: "old-session" } } },
        }),
      },
      {
        args: ["agent", "get", "p-11"],
        stdout: JSON.stringify({
          result: { agent: { agent_status: "idle", agent_session: { value: "old-session" } } },
        }),
      },
      { args: ["pane", "send-text", "p-11", "/clear"] },
      { args: ["pane", "send-keys", "p-11", "enter"] },
      {
        args: ["agent", "get", "p-11"],
        stdout: JSON.stringify({
          result: { agent: { agent_status: "idle", agent_session: { value: "new-session" } } },
        }),
      },
      { args: ["pane", "send-text", "p-11", "question prompt"] },
      { args: ["pane", "send-keys", "p-11", "enter"] },
      ...Array.from({ length: 6 }, (_, index) => ({ args: ["pane", "read", "p-11"], stdout: `screen ${index + 1}` })),
    ]);
    const child = startPackedScript(
      "reuse-question-pane.js",
      { paneId: "p-11", prompt: "question prompt", decisionDir },
      standins.env,
    );

    for (let attempt = 1; attempt <= 6; attempt += 1) {
      const observation = await readObservation(decisionDir, attempt);
      expect(observation).toMatchObject({ attempt, paneId: "p-11", screen: `screen ${attempt}` });
      await publishDecision(decisionDir, attempt, false);
    }
    expect(await child.exited).toMatchObject({ code: 1 });
    expect(JSON.parse(child.stderr())).toMatchObject({
      ok: false,
      error: {
        code: "first_reply_not_proved",
        paneId: "p-11",
        oldSessionValue: "old-session",
        newSessionValue: "new-session",
        readsAfterClear: [{ attempt: 1, sessionValue: "new-session", status: "idle" }],
      },
    });
    expect(standins.herdr.calls()).not.toContainEqual(["pane", "close", "p-11"]);
  }, 30_000);

  it("rejects malformed JSON and invalid input before calling herdr", () => {
    const standins = prepareStandins("script-invalid-input", []);
    const malformed = runPackedScriptArgs("send-pane-message.js", ["{"], standins.env);
    const invalid = runPackedScript("send-pane-message.js", { paneId: "p-12" }, standins.env);

    expect(malformed.status).toBe(1);
    expect(JSON.parse(malformed.stderr)).toMatchObject({ ok: false });
    expect(malformed.stderr).toContain("the JSON argument is invalid");
    expect(invalid.status).toBe(1);
    expect(JSON.parse(invalid.stderr)).toMatchObject({ ok: false });
    expect(invalid.stderr).toContain("the JSON argument has invalid fields: text");
    expect(standins.herdr.calls()).toEqual([]);
  });

  it.each([
    ["accepts", true, 0],
    ["rejects", false, 1],
  ])(
    "uses one caller judgment after a known start error and %s the new tab",
    async (_label, decision, code) => {
      const decisionDir = join(scratch, `start-recovery-${String(decision)}`);
      mkdirSync(decisionDir, { recursive: true });
      const standins = prepareStandins(
        `start-recovery-${String(decision)}`,
        [
          {
            args: [
              "tab",
              "create",
              "--workspace",
              "workspace-2",
              "--cwd",
              otherCwd,
              "--label",
              "planner",
              "--no-focus",
            ],
            stdout: JSON.stringify({ result: { tab: { tab_id: "t-7" }, root_pane: { pane_id: "p-7" } } }),
          },
          {
            args: ["agent", "start", "planner-y", "--kind", "pi", "--pane", "p-7", "--", "ready"],
            stderr: JSON.stringify({ code: "timeout", message: "late start" }),
            exitCode: 1,
          },
          { args: ["pane", "read", "p-7"], stdout: "recovered screen" },
        ],
        { HERDR_WORKSPACE_ID: "workspace-2" },
      );
      const child = startPackedScript(
        "start-tab.js",
        { cwd: otherCwd, label: "planner", agentName: "planner-y", kind: "pi", args: [], prompt: "ready", decisionDir },
        standins.env,
      );

      const observation = await readObservation(decisionDir, 1);
      expect(observation).toMatchObject({
        attempt: 1,
        paneId: "p-7",
        tabId: "t-7",
        code: "timeout",
        screen: "recovered screen",
      });
      await publishDecision(decisionDir, 1, decision);
      expect(await child.exited).toMatchObject({ code });
    },
    15_000,
  );

  it("stops after an Operation not permitted command failure", () => {
    const standins = prepareStandins("permission-failure", [
      { args: ["pane", "send-text", "p-8", "body"], stderr: "Operation not permitted", exitCode: 1 },
    ]);
    const result = runPackedScript("send-pane-message.js", { paneId: "p-8", text: "body" }, standins.env);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Operation not permitted");
    expect(standins.herdr.calls()).toEqual([["pane", "send-text", "p-8", "body"]]);
  });
});

describe("package.json", () => {
  it("lists prompt-templates in files", () => {
    const text = readFileSync(join(worktree, "package.json"), "utf8");
    expect((JSON.parse(text) as { files: string[] }).files).toContain("prompt-templates");
  });
});
