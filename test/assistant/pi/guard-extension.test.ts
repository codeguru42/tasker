/* eslint @typescript-eslint/triple-slash-reference: off */
/// <reference path="../../helpers/pi-bash-module.d.ts" />
import * as fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { thrownBy } from "../../helpers/errors.js";
import { useFakePiExtension, type FakePiTool } from "../../helpers/fake-pi-extension.js";
import { useProcessEnv, useTempDir } from "../../helpers/temp.js";
import { runGit } from "../../../src/vcs/git/run.js";
import { gitOutput, gitRecorderEnv, makeGitOrigin, writeFakeGit } from "../../helpers/git.js";
import { logLine, readArgLog, realCommandPath } from "../../helpers/fake-commands.js";
import { shellQuote } from "../../../src/shell-quote.js";
import { builtInTool, guardLimits, type GuardLimits } from "../../../src/assistant/pi/guard-limits.js";
import { runInput as sharedRunInput } from "../../helpers/fake-claude.js";
import { PI_READ_TOOL_NAMES } from "../../../src/assistant/pi/args.js";
import guardExtension from "../../../src/assistant/pi/guard-extension.js";
import { guardExtensionPath } from "../../../src/assistant/pi/guard-start.js";
import * as bashCommandCheckModule from "../../../src/assistant/pi/bash-command-check.js";
import { definitionCalls } from "@earendil-works/pi-coding-agent";

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return { ...actual, readFileSync: vi.fn(actual.readFileSync) };
});

function validLimits(): GuardLimits {
  return {
    version: 1,
    cwd: "/work/tree",
    tools: [{ name: "read", path: "builtin:read", source: "builtin" }],
    readRoots: null,
    skillRoots: [],
    protectedPaths: [],
    denyRead: [],
    writeRoots: [],
    denyWrite: [],
    deniedCommands: [],
    sandbox: null,
  };
}

const bashSandbox = {
  bwrap: "/usr/bin/bwrap",
  worktree: "/work/tree",
  writePaths: [],
  tempFolder: "/tmp/tasker-start",
  hidePaths: [],
};

const bashLimit = { name: "bash", path: guardExtensionPath, source: "cli" };

function writeLimits(value: unknown): string {
  const path = join(useTempDir("tasker-guard-validation-"), "limits.json");
  fs.writeFileSync(path, JSON.stringify(value));
  return path;
}

function invokeGuard(args: string[], tools: FakePiTool[] = [], fake = useFakePiExtension(tools)) {
  const previousArgv = process.argv;
  process.argv = [process.execPath, "pi", ...args];
  try {
    guardExtension(fake.pi);
  } finally {
    process.argv = previousArgv;
  }
  return fake;
}

function guardedFake(limitsTools: GuardLimits["tools"], tools: FakePiTool[], deniedCommands: string[] = []) {
  const sandbox = limitsTools.some(({ name }) => name === "bash") ? bashSandbox : null;
  const path = writeLimits({ ...validLimits(), sandbox, tools: limitsTools, deniedCommands });
  return invokeGuard(limitsArgs(path), tools);
}

function tool(
  name: string,
  path: string,
  source: string,
  execute: FakePiTool["execute"] = () => "tool result",
): FakePiTool {
  return { name, sourceInfo: { path, source }, execute };
}

function limitTool(current: FakePiTool): GuardLimits["tools"][number] {
  return { name: current.name, path: current.sourceInfo.path, source: current.sourceInfo.source };
}

async function callTool(
  fake: ReturnType<typeof useFakePiExtension>,
  name: string,
  input: unknown = {},
  cwd = "/work/tree",
) {
  return fake.callTool(name, input, { cwd });
}

function dispatchToolCall(fake: ReturnType<typeof useFakePiExtension>, event: unknown) {
  return fake.dispatch("tool_call", event, { cwd: "/work/tree" });
}

function expectBlock(value: unknown, reason: string): void {
  expect(value).toMatchObject({ block: true, reason: expect.stringContaining(reason) });
  expect(JSON.stringify(value)).not.toContain("SENSITIVE");
}

function guardedFileTool(name: string, cwd: string, limits: Partial<GuardLimits> = {}) {
  const current = tool(name, `builtin:${name}`, "builtin");
  const guard = { ...validLimits(), cwd, tools: [limitTool(current)], ...limits };
  const fake = invokeGuard(limitsArgs(writeLimits(guard)), [current]);
  return { fake, cwd };
}

function fileToolCall(fake: ReturnType<typeof useFakePiExtension>, name: string, input: unknown, cwd: string) {
  return callTool(fake, name, input, cwd);
}

function beforeAgentStart(fake: ReturnType<typeof useFakePiExtension>, event: unknown) {
  return fake.dispatch("before_agent_start", event, { cwd: "/work/tree" });
}

function skillEvent(filePaths: string[]) {
  return { systemPromptOptions: { skills: filePaths.map((filePath) => ({ filePath })) } };
}

const REVIEW_GIT_LIMIT_TOOL = { name: "review_git", path: guardExtensionPath, source: "cli" };

function recordedGitCalls(logPath: string, command: string): string[][] {
  return readArgLog(logPath).filter((args) => args.includes(command));
}

function validReviewLimits(): GuardLimits {
  return {
    ...validLimits(),
    reviewRange: { baseRevision: "a".repeat(40), tipRevision: "b".repeat(40) },
    tools: [
      ...PI_READ_TOOL_NAMES.map((name) => ({ name, path: `builtin:${name}`, source: "builtin" })),
      { name: "submit_answer", path: "/pi/answer-tool.js", source: "cli" },
      { name: "review_git", path: guardExtensionPath, source: "cli" },
    ],
  };
}

function reviewPayload(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && "content" in value && Array.isArray(value.content)) {
    const block = value.content.find(
      (item): item is { type: "text"; text: string } =>
        typeof item === "object" &&
        item !== null &&
        "type" in item &&
        item.type === "text" &&
        "text" in item &&
        typeof item.text === "string",
    );
    if (block !== undefined) return JSON.parse(block.text) as Record<string, unknown>;
  }
  if (typeof value === "object" && value !== null) return value as Record<string, unknown>;
  throw new Error("review Git tool returned no structured result");
}

async function reviewGitFixture(
  recordGit = false,
  options: {
    largeDiff?: boolean;
    unicodeDiff?: boolean;
    additionalCommits?: number;
    backslashPath?: boolean;
    mergeResolution?: boolean;
  } = {},
) {
  const origin = await makeGitOrigin();
  onTestFinished(() => origin.remove());
  const checkout = join(origin.dir, "checkout");
  const worktree = join(origin.dir, "linked-worktree");
  await runGit(["clone", origin.path, checkout], { cwd: origin.dir, env: origin.env });
  await runGit(["worktree", "add", "-b", "review-task", worktree], { cwd: checkout, env: origin.env });
  const baseRevision = (await origin.branchHead("main"))!;
  const literalPath = "files/literal*.txt";
  const literalText = "the literal path result\n";
  const backslashPath = "report\\draft.txt";
  const backslashText = "literal backslash path content\n";
  const largeText = "0123456789".repeat(6000);
  fs.mkdirSync(join(worktree, "files"));
  fs.writeFileSync(join(worktree, literalPath), literalText);
  fs.writeFileSync(join(worktree, "files/literal-extra.txt"), "a different path\n");
  fs.writeFileSync(join(worktree, "empty.txt"), "");
  fs.writeFileSync(join(worktree, "large.txt"), largeText);
  if (options.largeDiff) fs.writeFileSync(join(worktree, "large-diff.txt"), "A".repeat(986_000));
  if (options.unicodeDiff) fs.writeFileSync(join(worktree, "unicode.txt"), "before 😀 after\n");
  if (options.backslashPath) fs.writeFileSync(join(worktree, backslashPath), backslashText);
  await runGit(["add", "-A"], { cwd: worktree, env: origin.env });
  await runGit(["commit", "-m", "review fixture commit"], { cwd: worktree, env: origin.env });
  const commitRevisions = [await gitOutput({ cwd: worktree }, origin.env, "rev-parse", "HEAD")];
  if (options.mergeResolution) {
    const mergeBase = await gitOutput({ cwd: worktree }, origin.env, "rev-parse", "HEAD");
    await runGit(["checkout", "-b", "review-side", mergeBase], { cwd: worktree, env: origin.env });
    fs.writeFileSync(join(worktree, "merge.txt"), "side parent\n");
    await runGit(["add", "-A"], { cwd: worktree, env: origin.env });
    await runGit(["commit", "-m", "side parent"], { cwd: worktree, env: origin.env });
    await runGit(["checkout", "review-task"], { cwd: worktree, env: origin.env });
    fs.writeFileSync(join(worktree, "merge.txt"), "first parent\n");
    await runGit(["add", "-A"], { cwd: worktree, env: origin.env });
    await runGit(["commit", "-m", "first parent"], { cwd: worktree, env: origin.env });
    await runGit(["merge", "--no-ff", "-s", "ours", "--no-commit", "review-side"], { cwd: worktree, env: origin.env });
    fs.writeFileSync(join(worktree, "merge.txt"), "resolved value\n");
    await runGit(["add", "-A"], { cwd: worktree, env: origin.env });
    await runGit(["commit", "-m", "merge resolution"], { cwd: worktree, env: origin.env });
    const revisions = await gitOutput({ cwd: worktree }, origin.env, "rev-list", "--reverse", `${baseRevision}..HEAD`);
    commitRevisions.splice(0, commitRevisions.length, ...revisions.split("\n"));
  }
  for (let index = 0; index < (options.additionalCommits ?? 0); index += 1) {
    fs.writeFileSync(join(worktree, `sequence-${index}.txt`), `sequence commit ${index}\n`);
    await runGit(["add", "-A"], { cwd: worktree, env: origin.env });
    await runGit(["commit", "-m", `sequence commit ${index}`], { cwd: worktree, env: origin.env });
    commitRevisions.push(await gitOutput({ cwd: worktree }, origin.env, "rev-parse", "HEAD"));
  }
  const tipRevision = commitRevisions.at(-1)!;
  const reviewRange = { baseRevision, tipRevision };
  const baseTools = PI_READ_TOOL_NAMES.map((name) => tool(name, `builtin:${name}`, "builtin"));
  const limits = {
    ...validLimits(),
    cwd: worktree,
    reviewRange,
    tools: [...baseTools.map(limitTool), REVIEW_GIT_LIMIT_TOOL],
  };
  const recorder = recordGit ? gitRecorderEnv(origin.dir, origin.env) : undefined;
  const realGit = realCommandPath("git");
  useProcessEnv({
    GIT_CONFIG_GLOBAL: origin.env.GIT_CONFIG_GLOBAL,
    GIT_CONFIG_NOSYSTEM: origin.env.GIT_CONFIG_NOSYSTEM,
    ...(recorder === undefined ? {} : { PATH: recorder.env.PATH }),
  });
  const fake = invokeGuard(limitsArgs(writeLimits(limits)), baseTools);
  return {
    fake,
    limits,
    worktree,
    origin,
    reviewRange,
    tipRevision,
    literalPath,
    literalText,
    backslashPath,
    backslashText,
    largeText,
    baseTools,
    recorder,
    commitRevisions,
    realGit,
  };
}

function expectFileBlock(value: unknown, privatePath?: string): void {
  expect(value).toMatchObject({ block: true, reason: expect.any(String) });
  if (privatePath !== undefined) expect(JSON.stringify(value)).not.toContain(privatePath);
}

const FILE_TOOL_TABLE = [
  { name: "read", field: "path", noPath: "Not permitted", kind: "read" },
  { name: "grep", field: "path", noPath: "The worktree (.)", kind: "read" },
  { name: "find", field: "path", noPath: "The worktree (.)", kind: "read" },
  { name: "ls", field: "path", noPath: "The worktree (.)", kind: "read" },
  { name: "edit", field: "path", noPath: "Not permitted", kind: "write" },
  { name: "write", field: "path", noPath: "Not permitted", kind: "write" },
] as const;

function extensionError(args: string[]): string {
  const error = thrownBy(() => invokeGuard(args));
  return error instanceof Error ? error.message : String(error);
}

function limitsArgs(path: string): string[] {
  return ["--tasker-guard-limits", path];
}

describe("guard extension limits validation", () => {
  it("accepts the independent review tool list", () => {
    const fake = invokeGuard(limitsArgs(writeLimits(validReviewLimits())));

    expect(fake.pi.getAllTools().map(({ name }) => name)).toContain("review_git");
  });

  it.each([
    { name: "submit_answer", path: "/pi/answer-tool.js", source: "builtin" },
    { name: "submit_answer", path: "relative/answer-tool.js", source: "cli" },
  ])("rejects submit_answer with an untrusted source or path", (answerTool) => {
    const limits = validReviewLimits();
    limits.tools = limits.tools.map((entry) => (entry.name === "submit_answer" ? answerTool : entry));

    expect(extensionError(limitsArgs(writeLimits(limits)))).toContain("tools");
  });

  it.each([
    ["duplicate", { name: "read", path: "builtin:read", source: "builtin" }],
    ["extra", { name: "extra", path: "/pi/extra.js", source: "cli" }],
  ])("rejects a %s review tool", (_kind, extraTool) => {
    const limits = validReviewLimits();
    limits.tools = [...limits.tools, extraTool];

    expect(extensionError(limitsArgs(writeLimits(limits)))).toContain("tools");
  });

  it("accepts permitted denied command entries when bash is enabled", () => {
    const limits = {
      ...validLimits(),
      sandbox: bashSandbox,
      tools: [...validLimits().tools, bashLimit],
      deniedCommands: ["git push", "git remote", "herdr", "a.b_c+d-e9"],
    };

    expect(() => invokeGuard(limitsArgs(writeLimits(limits)))).not.toThrow();
  });

  it("reports only deniedCommands for invalid entries when bash is enabled", () => {
    const limits = {
      ...validLimits(),
      sandbox: bashSandbox,
      tools: [...validLimits().tools, bashLimit],
      deniedCommands: ["gh api", "git remote add", "-hidden", "two words"],
    };

    expect(extensionError(limitsArgs(writeLimits(limits)))).toBe("invalid pi guard limits fields: deniedCommands");
  });

  it("keeps denied command entries unchanged when bash is not enabled", () => {
    const limits = { ...validLimits(), deniedCommands: ["gh api", "git remote add", "-hidden", "two words"] };

    expect(() => invokeGuard(limitsArgs(writeLimits(limits)))).not.toThrow();
  });

  it("registers its flag and loads a valid limits file", () => {
    const path = writeLimits(validLimits());
    const fake = useFakePiExtension();
    const registerFlag = vi.spyOn(fake.pi, "registerFlag");

    invokeGuard(limitsArgs(path), [], fake);

    expect(fake.registeredFlags()).toEqual(["tasker-guard-limits"]);
    expect(registerFlag).toHaveBeenCalledWith("tasker-guard-limits", {
      description: "Path to the limits file for the tasker pi guard",
      type: "string",
    });
  });

  it("rejects the equals form of its flag", () => {
    const path = writeLimits(validLimits());

    expect(extensionError([`--tasker-guard-limits=${path}`])).toContain("--tasker-guard-limits");
  });

  it("rejects a missing limits flag", () => {
    expect(extensionError([])).toContain("--tasker-guard-limits");
  });

  it("rejects a missing, relative, or duplicate flag value", () => {
    const path = writeLimits(validLimits());

    expect(extensionError(["--tasker-guard-limits"])).toContain("--tasker-guard-limits");
    expect(extensionError(["--tasker-guard-limits", "relative.json"])).toContain("--tasker-guard-limits");
    expect(extensionError([...limitsArgs(path), ...limitsArgs(path)])).toContain("--tasker-guard-limits");
  });

  it("rejects a file path that cannot be read", () => {
    const root = useTempDir("tasker-guard-validation-");
    const plainFile = join(root, "plain-file");
    fs.writeFileSync(plainFile, "x");

    expect(extensionError(limitsArgs(join(plainFile, "limits.json")))).toContain("limits");
  });

  it("rejects invalid JSON", () => {
    const path = writeLimits("not-json");
    fs.writeFileSync(path, "{");

    expect(extensionError(limitsArgs(path))).toContain("limits");
  });

  it.each([
    "version",
    "cwd",
    "tools",
    "readRoots",
    "skillRoots",
    "protectedPaths",
    "denyRead",
    "writeRoots",
    "denyWrite",
    "deniedCommands",
    "sandbox",
  ])("rejects a missing required field %s", (field) => {
    const limits = Object.fromEntries(Object.entries(validLimits()).filter(([key]) => key !== field));
    const path = writeLimits(limits);

    expect(extensionError(limitsArgs(path))).toContain(field);
  });

  it.each([
    ["version", "1"],
    ["cwd", 3],
    ["tools", "read"],
    ["readRoots", false],
    ["skillRoots", "skills"],
    ["protectedPaths", "protected"],
    ["denyRead", "/secret"],
    ["writeRoots", "/work"],
    ["denyWrite", "/secret"],
    ["deniedCommands", "git push"],
    ["sandbox", 4],
  ])("rejects a field with the wrong type: %s", (field, value) => {
    const limits = { ...validLimits(), [field]: value };
    const path = writeLimits(limits);

    expect(extensionError(limitsArgs(path))).toContain(field);
  });

  it("rejects non-absolute paths in path fields", () => {
    const pathFields: (keyof GuardLimits)[] = [
      "cwd",
      "readRoots",
      "skillRoots",
      "protectedPaths",
      "denyRead",
      "writeRoots",
      "denyWrite",
    ];
    const errors = pathFields.map((field) => {
      const limits: Record<string, unknown> = { ...validLimits() };
      limits[field] = field === "cwd" ? "relative" : ["relative"];
      const path = writeLimits(limits);
      return extensionError(limitsArgs(path));
    });

    errors.forEach((message, index) => expect(message).toContain(pathFields[index]));
  });

  it.each(["name", "path", "source"])("rejects a tool with a non-string %s", (field) => {
    const limits = {
      ...validLimits(),
      tools: [{ ...validLimits().tools[0], [field]: 4 }],
    };
    const path = writeLimits(limits);

    expect(extensionError(limitsArgs(path))).toContain("tools");
  });

  it("rejects non-string members of path and tool fields", () => {
    const limits = {
      ...validLimits(),
      tools: [{ name: "read", path: "builtin:read", source: 4 }],
      skillRoots: ["/skills", 4],
    };
    const path = writeLimits(limits);

    expect(extensionError(limitsArgs(path))).toContain("tools");
    expect(extensionError(limitsArgs(path))).toContain("skillRoots");
  });

  it("rejects duplicate tool names", () => {
    const limits = {
      ...validLimits(),
      tools: [...validLimits().tools, { name: "read", path: "builtin:read", source: "builtin" }],
    };
    const path = writeLimits(limits);

    expect(extensionError(limitsArgs(path))).toContain("tools");
  });

  it("rejects a missing or malformed sandbox field", () => {
    for (const value of [
      undefined,
      4,
      [],
      { ...bashSandbox, bwrap: "relative" },
      { ...bashSandbox, worktree: "relative" },
      { ...bashSandbox, tempFolder: "relative" },
      { ...bashSandbox, writePaths: ["relative"] },
      { ...bashSandbox, hidePaths: ["relative"] },
    ]) {
      const limits = { ...validLimits(), sandbox: value } as Record<string, unknown>;
      if (value === undefined) delete limits.sandbox;
      expect(extensionError(limitsArgs(writeLimits(limits)))).toContain("sandbox");
    }
  });

  it("rejects bash with a null sandbox", () => {
    const limits = { ...validLimits(), tools: [...validLimits().tools, bashLimit], sandbox: null };

    expect(extensionError(limitsArgs(writeLimits(limits)))).toContain("sandbox");
  });

  it.each([
    { ...bashLimit, path: "/tmp/another-extension.js" },
    { ...bashLimit, source: "builtin" },
  ])("rejects bash with a different guard source", (bash) => {
    const limits = { ...validLimits(), sandbox: bashSandbox, tools: [...validLimits().tools, bash] };

    expect(extensionError(limitsArgs(writeLimits(limits)))).toContain("tools");
  });

  it("names every bad field without exposing their values", () => {
    const limits = {
      version: "SECRET_VERSION",
      cwd: "SECRET_CWD",
      tools: "SECRET_TOOLS",
      readRoots: false,
      skillRoots: 1,
      protectedPaths: false,
      denyRead: {},
      writeRoots: null,
      denyWrite: [3],
      deniedCommands: [""],
    };
    const path = writeLimits(limits);

    const error = extensionError(limitsArgs(path));

    for (const field of [
      "version",
      "cwd",
      "tools",
      "readRoots",
      "skillRoots",
      "protectedPaths",
      "denyRead",
      "writeRoots",
      "denyWrite",
      "deniedCommands",
    ]) {
      expect(error).toContain(field);
    }
    expect(error).not.toContain("SECRET_");
  });

  it("reads the limits file once", () => {
    const path = writeLimits(validLimits());

    invokeGuard(limitsArgs(path));

    expect(vi.mocked(fs.readFileSync).mock.calls.filter(([readPath]) => readPath === path)).toHaveLength(1);
  });
});

describe("guard extension Bash registration", () => {
  it("registers pi's Bash definition only for a sandbox and runs it sequentially", () => {
    definitionCalls.length = 0;
    const sandboxLimits = { ...validLimits(), sandbox: bashSandbox, tools: [...validLimits().tools, bashLimit] };
    const fake = invokeGuard(limitsArgs(writeLimits(sandboxLimits)));
    const bash = fake.pi.getAllTools().find(({ name }) => name === "bash");

    expect(bash).toMatchObject({
      name: "bash",
      sourceInfo: { path: guardExtensionPath, source: "cli" },
      executionMode: "sequential",
    });
    expect(definitionCalls).toHaveLength(1);
    expect(definitionCalls[0].options).toHaveProperty("operations");
    expect(definitionCalls[0].options).not.toHaveProperty("commandPrefix");
    expect(definitionCalls[0].options).not.toHaveProperty("shellPath");
    expect(definitionCalls[0].options).not.toHaveProperty("spawnHook");
  });

  it("does not register Bash when the limits have no sandbox", () => {
    definitionCalls.length = 0;
    const fake = invokeGuard(limitsArgs(writeLimits(validLimits())));

    expect(fake.pi.getAllTools().some(({ name }) => name === "bash")).toBe(false);
    expect(definitionCalls).toEqual([]);
  });

  it("checks the final command after a later handler changes it", async () => {
    const root = useTempDir("tasker-guard-final-bash-");
    const worktree = join(root, "worktree");
    const tempFolder = join(root, "temp");
    fs.mkdirSync(join(worktree, ".git"), { recursive: true });
    fs.mkdirSync(tempFolder);
    const limits = {
      ...validLimits(),
      cwd: worktree,
      sandbox: { ...bashSandbox, worktree, tempFolder, bwrap: join(root, "must-not-run") },
      tools: [...validLimits().tools, bashLimit],
      deniedCommands: ["git push"],
    };
    const fake = invokeGuard(limitsArgs(writeLimits(limits)));
    fake.pi.on("tool_call", (event) => {
      const call = event as { toolName: string; input: { command: string } };
      if (call.toolName === "bash") call.input.command = "git push";
    });

    await expect(fake.callTool("bash", { command: "git status" }, { cwd: worktree })).rejects.toThrow(
      'tasker blocked this command: it runs "git push"',
    );
  });
});

describe("guard extension review Git registration", () => {
  it("registers a flat operation schema and rejects missing or extra fields before Git starts", async () => {
    const fixture = await reviewGitFixture(true);
    const reviewTool = fixture.fake.pi.getAllTools().find(({ name }) => name === "review_git");
    expect(reviewTool?.parameters).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["operation"],
      properties: {
        operation: { type: "string", enum: ["log", "diff", "show", "file"] },
        offset: { type: "integer", minimum: 0 },
        revision: { type: "string", pattern: "^[0-9a-f]{40}$" },
        path: { type: "string" },
      },
    });
    expect(reviewTool?.parameters).not.toHaveProperty("oneOf");

    for (const input of [{}, { operation: "log", unexpected: true }]) {
      expect(await callTool(fixture.fake, "review_git", input, fixture.worktree)).toMatchObject({ isError: true });
    }
    expect(fs.existsSync(fixture.recorder!.log)).toBe(false);
  });

  it("registers a scoped read tool for a pinned range and reads only the linked worktree commits", async () => {
    const fixture = await reviewGitFixture();
    const { fake, tipRevision, literalPath, literalText, largeText, worktree } = fixture;
    const names = fake.pi.getAllTools().map(({ name }) => name);
    expect(names).toContain("review_git");
    expect(names).not.toContain("bash");
    expect(names).not.toContain("edit");
    expect(names).not.toContain("write");

    const log = reviewPayload(await callTool(fake, "review_git", { operation: "log" }, worktree));
    expect(log.output).toContain(tipRevision);
    const diff = reviewPayload(await callTool(fake, "review_git", { operation: "diff" }, worktree));
    expect(diff.output).toContain("the literal path result");
    const show = reviewPayload(
      await callTool(fake, "review_git", { operation: "show", revision: tipRevision, path: literalPath }, worktree),
    );
    expect(show.output).toContain("the literal path result");
    expect(show.output).not.toContain("a different path");

    const literalFile = reviewPayload(
      await callTool(fake, "review_git", { operation: "file", path: literalPath }, worktree),
    );
    expect(literalFile.output).toBe(literalText);
    const emptyFile = reviewPayload(
      await callTool(fake, "review_git", { operation: "file", path: "empty.txt" }, worktree),
    );
    expect(emptyFile.output).toBe("");

    const firstPage = reviewPayload(
      await callTool(fake, "review_git", { operation: "file", path: "large.txt", offset: 0 }, worktree),
    );
    expect(firstPage.output).toBeTypeOf("string");
    expect((firstPage.output as string).length).toBeLessThan(largeText.length);
    expect(firstPage.nextOffset).toBeTypeOf("number");
    let pagedOutput = firstPage.output as string;
    let page = firstPage;
    while (typeof page.nextOffset === "number") {
      page = reviewPayload(
        await callTool(fake, "review_git", { operation: "file", path: "large.txt", offset: page.nextOffset }, worktree),
      );
      pagedOutput += page.output as string;
    }
    expect(pagedOutput).toBe(largeText);
    expect(page.end).toBe(true);

    const emptyRange = {
      ...fixture.limits,
      reviewRange: { baseRevision: tipRevision, tipRevision },
    };
    const emptyFake = invokeGuard(limitsArgs(writeLimits(emptyRange)), fixture.baseTools);
    const emptyLog = reviewPayload(await callTool(emptyFake, "review_git", { operation: "log" }, worktree));
    expect(emptyLog.output).toBe("");
    expect(emptyLog.end).toBe(true);
  });

  it("matches isolated patch output when ambient Git config disables path prefixes", async () => {
    const configPath = join(process.cwd(), `.review-git-config-${process.pid}`);
    fs.writeFileSync(configPath, "[diff]\n\tnoprefix = true\n");
    onTestFinished(() => fs.rmSync(configPath, { force: true }));
    useProcessEnv({ GIT_CONFIG_GLOBAL: configPath, GIT_CONFIG_NOSYSTEM: "1" });
    const fixture = await reviewGitFixture();

    const expected = await runGit(
      [
        "show",
        "-c",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "--no-show-signature",
        "--no-renames",
        "--patch",
        "--format=commit %H%n%n%B",
        fixture.tipRevision,
        "--",
      ],
      { cwd: fixture.worktree, env: fixture.origin.env, noReplaceObjects: true },
    );
    let patchOutput = "";
    let offset = 0;
    for (;;) {
      const page = reviewPayload(
        await callTool(
          fixture.fake,
          "review_git",
          { operation: "show", revision: fixture.tipRevision, offset },
          fixture.worktree,
        ),
      );
      patchOutput += page.output as string;
      if (typeof page.nextOffset !== "number") break;
      offset = page.nextOffset;
    }

    expect(expected).toContain("diff --git a/files/literal*.txt b/files/literal*.txt");
    expect(patchOutput).toBe(expected);
  });

  it.skipIf(process.platform === "win32")("reads a committed path that contains a literal backslash", async () => {
    const fixture = await reviewGitFixture(false, { backslashPath: true });
    const file = reviewPayload(
      await callTool(fixture.fake, "review_git", { operation: "file", path: fixture.backslashPath }, fixture.worktree),
    );

    expect(file.output).toBe(fixture.backslashText);
  });

  it.skipIf(process.platform === "win32")("uses a literal backslash path filter for a commit patch", async () => {
    const fixture = await reviewGitFixture(false, { backslashPath: true });
    const patch = reviewPayload(
      await callTool(
        fixture.fake,
        "review_git",
        { operation: "show", revision: fixture.tipRevision, path: fixture.backslashPath },
        fixture.worktree,
      ),
    );

    const quotedPath = fixture.backslashPath.replaceAll("\\", "\\\\");
    expect(patch.output).toContain(`diff --git "a/${quotedPath}" "b/${quotedPath}"`);
    expect(patch.output).toContain(`+${fixture.backslashText.trimEnd()}`);
    expect(patch.output).not.toContain(fixture.literalText);
  });

  it("reads an ASCII diff of about one MiB across 64 pages with one Git diff", async () => {
    const fixture = await reviewGitFixture(true, { largeDiff: true });
    const diffArgs = [
      "diff",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--no-renames",
      `${fixture.reviewRange.baseRevision}...${fixture.reviewRange.tipRevision}`,
      "--",
    ];
    const expected = await runGit(diffArgs, {
      cwd: fixture.worktree,
      env: fixture.origin.env,
      noReplaceObjects: true,
    });
    expect(Array.from(expected).every((character) => character.charCodeAt(0) < 128)).toBe(true);
    expect(expected.length).toBeGreaterThan(16_384 * 63);
    expect(Math.ceil(expected.length / 16_384)).toBe(64);

    let output = "";
    let offset = 0;
    let pages = 0;
    for (;;) {
      const page = reviewPayload(
        await callTool(fixture.fake, "review_git", { operation: "diff", offset }, fixture.worktree),
      );
      expect(page.error).toBeUndefined();
      output += page.output as string;
      pages += 1;
      if (typeof page.nextOffset !== "number") {
        expect(page.end).toBe(true);
        break;
      }
      offset = page.nextOffset;
    }

    expect(pages).toBe(64);
    expect(output).toBe(expected);
    expect(recordedGitCalls(fixture.recorder!.log, "diff")).toHaveLength(1);
  });

  it("keeps the cached diff after past-end and split-character offsets", async () => {
    const fixture = await reviewGitFixture(true, { unicodeDiff: true });
    const diffArgs = [
      "diff",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--no-renames",
      `${fixture.reviewRange.baseRevision}...${fixture.reviewRange.tipRevision}`,
      "--",
    ];
    const expected = await runGit(diffArgs, {
      cwd: fixture.worktree,
      env: fixture.origin.env,
      noReplaceObjects: true,
    });
    const splitAt = expected.indexOf("😀");
    expect(splitAt).toBeGreaterThan(0);
    if (splitAt < 0) return;

    const pastEnd = await callTool(
      fixture.fake,
      "review_git",
      { operation: "diff", offset: expected.length + 1 },
      fixture.worktree,
    );
    expect(JSON.stringify(pastEnd)).toContain("the review Git offset is past the end of the output");
    const validAfterPastEnd = reviewPayload(
      await callTool(fixture.fake, "review_git", { operation: "diff", offset: 0 }, fixture.worktree),
    );
    expect(validAfterPastEnd.output).toBe(expected.slice(0, 16_384));

    const splitCharacter = await callTool(
      fixture.fake,
      "review_git",
      { operation: "diff", offset: splitAt + 1 },
      fixture.worktree,
    );
    expect(JSON.stringify(splitCharacter)).toContain("the review Git offset splits a character");
    const validAfterSplit = reviewPayload(
      await callTool(fixture.fake, "review_git", { operation: "diff", offset: 0 }, fixture.worktree),
    );
    expect(validAfterSplit.output).toBe(expected.slice(0, 16_384));
    expect(recordedGitCalls(fixture.recorder!.log, "diff")).toHaveLength(1);
  });

  it("shares one commit list across a log and several distinct patches", async () => {
    const fixture = await reviewGitFixture(true, { additionalCommits: 2 });
    const log = reviewPayload(await callTool(fixture.fake, "review_git", { operation: "log" }, fixture.worktree));
    expect(log.output).toBe(fixture.commitRevisions.join("\n"));

    for (const revision of fixture.commitRevisions.slice(-2)) {
      const patch = reviewPayload(
        await callTool(fixture.fake, "review_git", { operation: "show", revision }, fixture.worktree),
      );
      expect(patch.output).toContain(revision);
    }

    const calls = readArgLog(fixture.recorder!.log);
    expect(calls.filter((args) => args.includes("log"))).toHaveLength(1);
    expect(calls.filter((args) => args.includes("show"))).toHaveLength(2);
  });

  it("reads ordinary and combined commit patches with show -c", async () => {
    const fixture = await reviewGitFixture(true, { mergeResolution: true });
    for (const revision of fixture.commitRevisions) {
      const patch = reviewPayload(
        await callTool(fixture.fake, "review_git", { operation: "show", revision }, fixture.worktree),
      );
      expect(patch.output).toContain(revision);
      expect(patch.output).toContain("commit ");
      const calls = recordedGitCalls(fixture.recorder!.log, "show");
      expect(calls.at(-1)).toContain("-c");
      if (revision === fixture.commitRevisions.at(-1)) {
        expect(patch.output).toContain("diff --combined");
        expect(patch.output).toContain("- first parent");
        expect(patch.output).toContain("-side parent");
        expect(patch.output).toContain("resolved value");
        expect(patch.output).toContain("merge resolution");
      } else {
        expect(patch.output).toContain("diff --git");
      }
    }
  });

  it("keeps every pinned review read on the captured objects when a replacement ref exists", async () => {
    const fixture = await reviewGitFixture(true);
    const { worktree, origin, reviewRange, tipRevision, literalPath } = fixture;
    const read = (args: string[]) => runGit(args, { cwd: worktree, env: origin.env });
    const original = {
      log: (
        await read([
          "log",
          "--reverse",
          "--no-show-signature",
          "--no-patch",
          "--format=%H",
          `${reviewRange.baseRevision}..${tipRevision}`,
          "--",
        ])
      ).trimEnd(),
      diff: await read([
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        `${reviewRange.baseRevision}...${tipRevision}`,
        "--",
      ]),
      patch: await read([
        "show",
        "-c",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "--no-show-signature",
        "--no-renames",
        "--patch",
        "--format=commit %H%n%n%B",
        tipRevision,
        "--",
      ]),
      file: await read(["show", `${tipRevision}:${literalPath}`]),
    };
    await runGit(["checkout", "--detach", reviewRange.baseRevision], { cwd: worktree, env: origin.env });
    fs.mkdirSync(join(worktree, "files"), { recursive: true });
    fs.writeFileSync(join(worktree, literalPath), "replacement object content\n");
    await runGit(["add", "-A"], { cwd: worktree, env: origin.env });
    await runGit(["commit", "-m", "replacement object commit"], { cwd: worktree, env: origin.env });
    const replacementRevision = await gitOutput({ cwd: worktree }, origin.env, "rev-parse", "HEAD");
    await runGit(["replace", tipRevision, replacementRevision], { cwd: worktree, env: origin.env });
    expect(await read(["show", `${tipRevision}:${literalPath}`])).toBe("replacement object content\n");

    const freshFake = invokeGuard(limitsArgs(writeLimits(fixture.limits)), fixture.baseTools);
    const readPaged = async (input: Record<string, unknown>) => {
      let output = "";
      let offset = 0;
      for (;;) {
        const page = reviewPayload(await callTool(freshFake, "review_git", { ...input, offset }, worktree));
        output += page.output as string;
        if (typeof page.nextOffset !== "number") return output;
        offset = page.nextOffset;
      }
    };
    const log = (await readPaged({ operation: "log" })).trimEnd();
    const diff = await readPaged({ operation: "diff" });
    const patch = await readPaged({ operation: "show", revision: tipRevision });
    const file = reviewPayload(
      await callTool(freshFake, "review_git", { operation: "file", path: literalPath }, worktree),
    ).output;
    expect(log).toBe(original.log);
    expect(diff).toBe(original.diff);
    expect(patch).toBe(original.patch);
    expect(file).toBe(original.file);
  });

  it("loads the commit list when show is the first request", async () => {
    const fixture = await reviewGitFixture(true, { additionalCommits: 1 });
    const revision = fixture.commitRevisions.at(-1)!;
    const patch = reviewPayload(
      await callTool(fixture.fake, "review_git", { operation: "show", revision }, fixture.worktree),
    );
    expect(patch.output).toContain(revision);
    const log = reviewPayload(await callTool(fixture.fake, "review_git", { operation: "log" }, fixture.worktree));
    expect(log.output).toBe(fixture.commitRevisions.join("\n"));

    const calls = readArgLog(fixture.recorder!.log);
    expect(calls.filter((args) => args.includes("log"))).toHaveLength(1);
    expect(calls.filter((args) => args.includes("show"))).toHaveLength(1);
  });

  it("keeps an empty commit list for the captured empty range", async () => {
    const fixture = await reviewGitFixture(true);
    const emptyRangeLimits = {
      ...fixture.limits,
      reviewRange: { baseRevision: fixture.tipRevision, tipRevision: fixture.tipRevision },
    };
    const emptyFake = invokeGuard(limitsArgs(writeLimits(emptyRangeLimits)), fixture.baseTools);

    const log = reviewPayload(await callTool(emptyFake, "review_git", { operation: "log" }, fixture.worktree));
    expect(log).toMatchObject({ output: "", end: true });
    const rejectedShow = await callTool(
      emptyFake,
      "review_git",
      { operation: "show", revision: fixture.tipRevision },
      fixture.worktree,
    );
    expect(rejectedShow).toMatchObject({ isError: true });
    const calls = readArgLog(fixture.recorder!.log);
    expect(calls.filter((args) => args.includes("log"))).toHaveLength(1);
    expect(calls.filter((args) => args.includes("show"))).toHaveLength(0);
  });

  it("replaces the last cached output after a different read", async () => {
    const fixture = await reviewGitFixture(true);
    const firstDiff = reviewPayload(
      await callTool(fixture.fake, "review_git", { operation: "diff", offset: 0 }, fixture.worktree),
    );
    expect(firstDiff.output).toBeTypeOf("string");
    await callTool(fixture.fake, "review_git", { operation: "log" }, fixture.worktree);
    await callTool(fixture.fake, "review_git", { operation: "diff", offset: 0 }, fixture.worktree);

    const calls = readArgLog(fixture.recorder!.log);
    expect(calls.filter((args) => args.includes("diff"))).toHaveLength(2);
    expect(calls.filter((args) => args.includes("log"))).toHaveLength(1);
  });

  it.each(["diff", "log"] as const)("retries a %s read after its Git command fails", async (command) => {
    const fixture = await reviewGitFixture(true);
    const marker = join(fixture.origin.dir, `failed-first-${command}`);
    writeFakeGit(
      join(fixture.origin.dir, "gitbin"),
      [
        logLine(fixture.recorder!.log),
        `is_target=0\nfor arg do [ "$arg" = ${command} ] && is_target=1; done\nif [ "$is_target" = 1 ] && [ ! -e ${shellQuote(marker)} ]; then`,
        `  : > ${shellQuote(marker)}`,
        "  exit 42",
        "fi",
        `exec ${shellQuote(fixture.realGit)} "$@"`,
      ].join("\n"),
    );

    const first = await callTool(fixture.fake, "review_git", { operation: command }, fixture.worktree);
    expect(first).toMatchObject({ isError: true });
    const retry = reviewPayload(await callTool(fixture.fake, "review_git", { operation: command }, fixture.worktree));
    const expectedOutput = command === "log" ? fixture.commitRevisions.join("\n") : "the literal path result";
    if (command === "log") expect(retry.output).toBe(expectedOutput);
    else expect(retry.output).toContain(expectedOutput);

    const reused = reviewPayload(await callTool(fixture.fake, "review_git", { operation: command }, fixture.worktree));
    expect(reused.output).toBe(retry.output);
    expect(recordedGitCalls(fixture.recorder!.log, command)).toHaveLength(2);
  });

  it("returns tool errors for invalid input, paths, revisions, and Git failures", async () => {
    const { fake, tipRevision, worktree } = await reviewGitFixture();
    const requests = [
      { operation: "shell", command: "git push" },
      { operation: "log", command: "git log" },
      { operation: "file", path: "../outside" },
      { operation: "show", revision: "f".repeat(40) },
      { operation: "file", path: "missing.txt" },
    ];
    for (const request of requests) {
      const result = await callTool(fake, "review_git", request, worktree);
      expect(result).toMatchObject({ isError: true });
    }
    expectBlock(await callTool(fake, "review_git", { operation: "log" }, "/other/worktree"), "worktree");
    expect(tipRevision).toMatch(/^[0-9a-f]{40}$/u);
    for (const name of ["bash", "edit", "write"]) {
      expectBlock(await callTool(fake, name, { command: "git push", path: "file.txt" }, worktree), "limits");
    }
  });

  it("rejects a malformed range and a tool entry with a mismatched trusted source", async () => {
    const fixture = await reviewGitFixture();
    const malformedRange = {
      ...fixture.limits,
      reviewRange: { baseRevision: "bad", tipRevision: fixture.tipRevision },
    };
    const wrongSource = {
      ...fixture.limits,
      tools: fixture.limits.tools.map((entry) =>
        entry.name === "review_git" ? { ...entry, path: "/tmp/replaced-review-tool.js" } : entry,
      ),
    };

    expect(extensionError(limitsArgs(writeLimits(malformedRange)))).toContain("reviewRange");
    expect(extensionError(limitsArgs(writeLimits(wrongSource)))).toContain("tools");
  });

  it("blocks a registered review tool after its source changes", async () => {
    const { fake, worktree } = await reviewGitFixture();
    fake.pi.registerTool(tool("review_git", "/tmp/replaced-review-tool.js", "cli"));

    expectBlock(await callTool(fake, "review_git", { operation: "log" }, worktree), "source");
  });
});

describe("guard extension captured range of a plan run", () => {
  it("reads a captured range of a plan run with no shell", async () => {
    const fixture = await reviewGitFixture();
    const tools = [
      ...PI_READ_TOOL_NAMES.map(builtInTool),
      { name: "review_git", path: guardExtensionPath, source: "cli" },
    ];
    const limits = guardLimits(
      sharedRunInput({ readRange: fixture.reviewRange, cwd: fixture.worktree }),
      tools,
      "/agent",
    );
    const fake = invokeGuard(limitsArgs(writeLimits(limits)), fixture.baseTools);

    const log = reviewPayload(await callTool(fake, "review_git", { operation: "log" }, fixture.worktree));
    expect(log.output).toContain(fixture.tipRevision);
    const diff = reviewPayload(await callTool(fake, "review_git", { operation: "diff" }, fixture.worktree));
    expect(diff.output).toContain("large.txt");
    const show = reviewPayload(
      await callTool(fake, "review_git", { operation: "show", revision: fixture.tipRevision }, fixture.worktree),
    );
    expect(show.output).toContain("review fixture commit");
    const file = reviewPayload(
      await callTool(fake, "review_git", { operation: "file", path: fixture.literalPath }, fixture.worktree),
    );
    expect(file.output).toBe(fixture.literalText);

    const outcomes = await dispatchToolCall(fake, { toolName: "bash", input: { command: "git status" } });
    expect(outcomes).toContainEqual(expect.objectContaining({ block: true }));
  });
});

describe("guard extension tool source checks", () => {
  it("blocks a call with no tool name", async () => {
    const current = tool("read", "builtin:read", "builtin");
    const fake = guardedFake([limitTool(current)], [current]);

    const [result] = await dispatchToolCall(fake, { input: {} });

    expectBlock(result, "tool name");
  });

  it("blocks a tool that is absent from the limits", async () => {
    const current = tool("extra", "/tmp/extra.js", "cli");
    const fake = guardedFake([], [current]);

    const result = await callTool(fake, "extra");

    expectBlock(result, "limits");
  });

  it("blocks a tool that pi no longer lists", async () => {
    const current = tool("read", "builtin:read", "builtin");
    const fake = guardedFake([limitTool(current)], []);

    const result = await callTool(fake, "read");

    expectBlock(result, "available");
  });

  it("blocks a tool after another extension replaces its source", async () => {
    const current = tool("read", "builtin:read", "builtin");
    const replacement = tool("read", "/tmp/SENSITIVE-extension.js", "cli");
    const fake = guardedFake([limitTool(current)], [current]);
    fake.pi.registerTool(replacement);

    const result = await callTool(fake, "read");

    expectBlock(result, "source");
    expect(JSON.stringify(result)).not.toContain(replacement.sourceInfo.path);
  });

  it.each([
    ["path", "/tmp/SENSITIVE-path.js"],
    ["source", "cli"],
  ])("blocks a %s that differs from the limits", async (field, value) => {
    const current = tool("read", "builtin:read", "builtin");
    const mismatch = { ...limitTool(current), [field]: value };
    const fake = guardedFake([mismatch], [current]);

    const result = await callTool(fake, "read");

    expectBlock(result, "source");
  });

  it("looks up current tools for every call", async () => {
    const current = tool("search", "/tmp/search.js", "cli");
    const fake = guardedFake([limitTool(current)], [current]);
    const lookup = vi.spyOn(fake.pi, "getAllTools");
    onTestFinished(() => lookup.mockRestore());

    await callTool(fake, "search");
    await callTool(fake, "search");

    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("checks nested calls through tool_call", async () => {
    const nestedCalls: string[] = [];
    const inner = tool("inner", "/tmp/inner.js", "cli", () => "inner result");
    const outer = tool("outer", "/tmp/outer.js", "cli", (_input, context) => context.executeTool("inner", {}));
    const fake = guardedFake([limitTool(outer), limitTool(inner)], [outer, inner]);
    const lookup = vi.spyOn(fake.pi, "getAllTools");
    onTestFinished(() => lookup.mockRestore());
    fake.pi.on("tool_call", (event) => {
      nestedCalls.push((event as { toolName: string }).toolName);
    });

    const result = await callTool(fake, "outer");

    expect(result).toBe("inner result");
    expect(nestedCalls).toEqual(["outer", "inner"]);
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("keeps powershell blocked with its current reason", async () => {
    const shell = tool("powershell", "builtin:powershell", "builtin");
    const fake = guardedFake([limitTool(shell)], [shell]);

    const result = await callTool(fake, "powershell", { command: "SENSITIVE" });

    expectBlock(result, "command test");
  });

  it("blocks a denied command in a trusted bash call", async () => {
    const shell = tool("bash", guardExtensionPath, "cli");
    const fake = guardedFake([limitTool(shell)], [shell], ["git push"]);

    const result = await callTool(fake, "bash", { command: "git push" });

    expect(result).toEqual({
      block: true,
      reason: 'tasker blocked this command: it runs "git push", which this run must not run.',
    });
  });

  it("passes an allowed command in a trusted bash call", async () => {
    const shell = tool("bash", guardExtensionPath, "cli");
    const fake = guardedFake([limitTool(shell)], [shell], ["git push"]);

    expect(await dispatchToolCall(fake, { toolName: "bash", input: { command: "git status" } })).toEqual([undefined]);
  });

  it("blocks a non-string command in a trusted bash call", async () => {
    const shell = tool("bash", guardExtensionPath, "cli");
    const fake = guardedFake([limitTool(shell)], [shell], ["git push"]);

    expect(await callTool(fake, "bash", { command: 4 })).toEqual({
      block: true,
      reason:
        "tasker blocked this command: the guard extension cannot read it with certainty (the command is not a string).",
    });
  });

  it("does not scan a bash call when its tool source does not match", async () => {
    const configured = tool("bash", guardExtensionPath, "cli");
    const current = tool("bash", "/tmp/replacement.js", "cli");
    const fake = guardedFake([limitTool(configured)], [current], ["git push"]);
    const lookup = vi.spyOn(fake.pi, "getAllTools").mockReturnValue([current]);
    onTestFinished(() => lookup.mockRestore());
    const scan = vi.spyOn(bashCommandCheckModule, "checkBashCommand");

    const result = await callTool(fake, "bash", { command: "git push" });

    expectBlock(result, "source");
    expect(scan).not.toHaveBeenCalled();
  });

  it("passes a named non-file, non-shell tool", async () => {
    const search = tool("search", "/tmp/search.js", "cli", () => "search result");
    const fake = guardedFake([limitTool(search)], [search]);

    expect(await callTool(fake, "search")).toBe("search result");
  });

  it("returns a fixed safe block when its handler throws", async () => {
    const current = tool("search", "/tmp/search.js", "cli");
    const fake = guardedFake([limitTool(current)], [current]);
    const lookup = vi.spyOn(fake.pi, "getAllTools").mockImplementation(() => {
      throw new Error("SENSITIVE handler error");
    });
    onTestFinished(() => lookup.mockRestore());

    const result = await callTool(fake, "search");

    expectBlock(result, "guard failure");
  });
});

describe("guard extension file path checks", () => {
  it.each(FILE_TOOL_TABLE.filter((entry) => entry.noPath === "Not permitted"))(
    "requires a path for $name",
    async ({ name }) => {
      const cwd = useTempDir("tasker-guard-file-");
      const { fake } = guardedFileTool(name, cwd, { writeRoots: [cwd] });

      const result = await fileToolCall(fake, name, {}, cwd);

      expectFileBlock(result);
    },
  );

  it.each(FILE_TOOL_TABLE.filter((entry) => entry.noPath === "The worktree (.)"))(
    "uses the worktree when $name has no path",
    async ({ name, kind }) => {
      const cwd = useTempDir("tasker-guard-file-");
      const roots = kind === "read" ? { readRoots: [cwd] } : { writeRoots: [cwd] };
      const { fake } = guardedFileTool(name, cwd, roots);

      expect(await fileToolCall(fake, name, {}, cwd)).toBe("tool result");
    },
  );

  it("blocks a non-string path and a cwd that differs from the limits", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const { fake } = guardedFileTool("read", cwd);

    expectFileBlock(await fileToolCall(fake, "read", { path: 4 }, cwd));
    expectFileBlock(await fileToolCall(fake, "read", { path: "/tmp/file" }, "/tmp"));
  });

  it("applies the Unicode-space rule before the cwd rule", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd] });
    const path = join(cwd, `name${String.fromCodePoint(0x00a0)}file`);

    expectBlock(await fileToolCall(fake, "read", { path }, "/tmp"), "Unicode space");
  });

  it("accepts a cwd alias when both cwd paths resolve to the same directory", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const aliasRoot = useTempDir("tasker-guard-cwd-");
    const alias = join(aliasRoot, "worktree");
    fs.symlinkSync(cwd, alias);
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd] });

    expect(await fileToolCall(fake, "read", { path: "file.txt" }, alias)).toBe("tool result");
  });

  it.each([
    ["@file.txt", "file.txt"],
    ["@@file.txt", "@file.txt"],
  ])("drops one leading @ from %s", async (inputPath, resolvedName) => {
    const cwd = useTempDir("tasker-guard-file-");
    const denied = join(cwd, resolvedName);
    const { fake } = guardedFileTool("read", cwd, { denyRead: [denied], readRoots: [cwd] });

    expectFileBlock(await fileToolCall(fake, "read", { path: inputPath }, cwd), denied);
  });

  it("expands home paths and file URLs", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const urlFile = join(cwd, "file with space.txt");
    const { fake } = guardedFileTool("read", cwd, { denyRead: [homedir(), urlFile], readRoots: [cwd] });

    expectFileBlock(await fileToolCall(fake, "read", { path: "~/tasker-sensitive-home-file" }, cwd), homedir());
    expectFileBlock(await fileToolCall(fake, "read", { path: "~" }, cwd), homedir());
    expectFileBlock(await fileToolCall(fake, "read", { path: pathToFileURL(urlFile).href }, cwd), urlFile);
    expectFileBlock(await fileToolCall(fake, "read", { path: `file://localhost${urlFile}` }, cwd), urlFile);
  });

  it("blocks a bad file URL and treats uppercase FILE as a relative path", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd] });

    expectFileBlock(await fileToolCall(fake, "read", { path: "file://example.com/private" }, cwd));
    expect(await fileToolCall(fake, "read", { path: "FILE://relative.txt" }, cwd)).toBe("tool result");
  });

  it.each([
    [
      "AM spelling",
      (cwd: string) => join(cwd, "meeting AM.txt"),
      (cwd: string) => join(cwd, `meeting${String.fromCodePoint(0x202f)}AM.txt`),
    ],
    [
      "lowercase PM spelling",
      (cwd: string) => join(cwd, "meeting pm.txt"),
      (cwd: string) => join(cwd, `meeting${String.fromCodePoint(0x202f)}pm.txt`),
    ],
    [
      "NFD spelling",
      (cwd: string) => join(cwd, `caf${String.fromCodePoint(0x00e9)}.txt`),
      (cwd: string) => join(cwd, `cafe${String.fromCodePoint(0x0301)}.txt`),
    ],
    [
      "curly apostrophe spelling",
      (cwd: string) => join(cwd, "person's.txt"),
      (cwd: string) => join(cwd, `person${String.fromCodePoint(0x2019)}s.txt`),
    ],
    [
      "NFD and curly apostrophe spelling",
      (cwd: string) => join(cwd, `caf${String.fromCodePoint(0x00e9)}'s PM.txt`),
      (cwd: string) => join(cwd, `cafe${String.fromCodePoint(0x0301)}${String.fromCodePoint(0x2019)}s PM.txt`),
    ],
  ])("checks each missing-read %s variant", async (_label, inputPath, variantPath) => {
    const cwd = useTempDir("tasker-guard-file-");
    const denied = variantPath(cwd);
    const { fake } = guardedFileTool("read", cwd, { denyRead: [denied], readRoots: [cwd] });

    expectFileBlock(await fileToolCall(fake, "read", { path: inputPath(cwd) }, cwd), denied);
  });

  it.each(["grep", "find", "ls"] as const)("does not check missing-read variants for %s", async (name) => {
    const cwd = useTempDir("tasker-guard-file-");
    const path = join(cwd, "meeting AM.txt");
    const deniedVariant = join(cwd, `meeting${String.fromCodePoint(0x202f)}AM.txt`);
    const { fake } = guardedFileTool(name, cwd, { denyRead: [deniedVariant], readRoots: [cwd] });

    expect(await fileToolCall(fake, name, { path }, cwd)).toBe("tool result");
  });

  it.each([
    0x00a0, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x202f, 0x205f,
    0x3000,
  ])("blocks Unicode space U+%s in a path", async (codePoint) => {
    const cwd = useTempDir("tasker-guard-file-");
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd] });

    expectFileBlock(
      await fileToolCall(fake, "read", { path: join(cwd, `name${String.fromCodePoint(codePoint)}file`) }, cwd),
    );
  });

  it("resolves a middle link and missing parents before checking roots", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const outside = useTempDir("tasker-guard-outside-");
    fs.symlinkSync(outside, join(cwd, "link"));
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd] });

    expectFileBlock(await fileToolCall(fake, "read", { path: join("link", "missing", "file") }, cwd));
  });

  it("blocks a dangling link", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    fs.symlinkSync(join(cwd, "missing-target"), join(cwd, "dangling"));
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd] });

    expectFileBlock(await fileToolCall(fake, "read", { path: join(cwd, "dangling", "child") }, cwd));
  });

  it("checks supplied and real paths against read denials", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const target = join(cwd, "private.txt");
    fs.symlinkSync(target, join(cwd, "link.txt"));
    const { fake } = guardedFileTool("read", cwd, { denyRead: [target], readRoots: [cwd] });

    expectFileBlock(await fileToolCall(fake, "read", { path: join(cwd, "link.txt") }, cwd), target);

    const link = join(cwd, "link.txt");
    const deniedLink = guardedFileTool("read", cwd, { denyRead: [link], readRoots: [cwd] });
    expectFileBlock(await fileToolCall(deniedLink.fake, "read", { path: target }, cwd), link);
  });

  it("lets a deny path take precedence over a read root", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const denied = join(cwd, "private.txt");
    const { fake } = guardedFileTool("read", cwd, { denyRead: [denied], readRoots: [cwd] });

    expectFileBlock(await fileToolCall(fake, "read", { path: denied }, cwd), denied);
  });

  it("blocks read calls outside the read roots", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const { fake } = guardedFileTool("read", cwd, { readRoots: [join(cwd, "allowed")] });
    const missingRoot = guardedFileTool("read", cwd, { readRoots: [join(cwd, "missing-root")] });

    expectFileBlock(await fileToolCall(fake, "read", { path: join(cwd, "other.txt") }, cwd));
    expectFileBlock(await fileToolCall(missingRoot.fake, "read", { path: join(cwd, "other.txt") }, cwd));
  });

  it("does not limit reads when readRoots is null", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const outside = useTempDir("tasker-guard-outside-");
    const { fake } = guardedFileTool("read", cwd, { readRoots: null });

    expect(await fileToolCall(fake, "read", { path: join(outside, "file.txt") }, cwd)).toBe("tool result");
  });

  it.each(["grep", "find"])("blocks %s traversal over a denied child", async (name) => {
    const cwd = useTempDir("tasker-guard-file-");
    const denied = join(cwd, "private.txt");
    const { fake } = guardedFileTool(name, cwd, { denyRead: [denied], readRoots: [cwd] });

    expectFileBlock(await fileToolCall(fake, name, { path: cwd }, cwd), denied);
  });

  it("does not apply traversal denial to ls", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const denied = join(cwd, "private.txt");
    const { fake } = guardedFileTool("ls", cwd, { denyRead: [denied], readRoots: [cwd] });

    expect(await fileToolCall(fake, "ls", { path: cwd }, cwd)).toBe("tool result");
  });

  it("blocks writes with empty roots and honors write roots and denials", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const path = join(cwd, "file.txt");
    const emptyRoots = guardedFileTool("write", cwd, { writeRoots: [] });
    const outsideRoot = guardedFileTool("write", cwd, { writeRoots: [join(cwd, "allowed")] });
    const allowed = guardedFileTool("write", cwd, { writeRoots: [cwd] });
    const deniedExact = guardedFileTool("edit", cwd, { writeRoots: [cwd], denyWrite: [path] });
    const deniedTree = guardedFileTool("write", cwd, { writeRoots: [cwd], denyWrite: [join(cwd, "private/**")] });

    expectFileBlock(await fileToolCall(emptyRoots.fake, "write", { path }, cwd));
    expectFileBlock(await fileToolCall(outsideRoot.fake, "write", { path }, cwd));
    expect(await fileToolCall(allowed.fake, "write", { path }, cwd)).toBe("tool result");
    expectFileBlock(await fileToolCall(deniedExact.fake, "edit", { path }, cwd), path);
    expectFileBlock(await fileToolCall(deniedTree.fake, "write", { path: join(cwd, "private", "file") }, cwd));
  });

  it.each(["edit", "write"] as const)("applies read denials to %s calls", async (name) => {
    const cwd = useTempDir("tasker-guard-file-");
    const exactPath = join(cwd, "private.txt");
    const deniedDirectory = join(cwd, "private");
    const exact = guardedFileTool(name, cwd, { denyRead: [exactPath], writeRoots: [cwd] });
    const descendant = guardedFileTool(name, cwd, { denyRead: [deniedDirectory], writeRoots: [cwd] });
    const proc = guardedFileTool(name, cwd, { writeRoots: ["/"] });

    expectFileBlock(await fileToolCall(exact.fake, name, { path: exactPath }, cwd), exactPath);
    expectFileBlock(await fileToolCall(descendant.fake, name, { path: join(deniedDirectory, "child.txt") }, cwd));
    expectFileBlock(await fileToolCall(proc.fake, name, { path: "/proc/self/environ" }, cwd), "/proc");
  });

  it.each(["edit", "write"] as const)("keeps write-root checks for %s calls", async (name) => {
    const cwd = useTempDir("tasker-guard-file-");
    const outside = useTempDir("tasker-guard-outside-");
    const { fake } = guardedFileTool(name, cwd, { writeRoots: [cwd] });

    expect(await fileToolCall(fake, name, { path: join(cwd, "allowed.txt") }, cwd)).toBe("tool result");
    expectFileBlock(await fileToolCall(fake, name, { path: join(outside, "outside.txt") }, cwd));
  });

  it("blocks direct and traversed access to proc", async () => {
    const cwd = useTempDir("tasker-guard-file-");
    const read = guardedFileTool("read", cwd, { readRoots: null });
    const ls = guardedFileTool("ls", cwd, { readRoots: null });
    const grep = guardedFileTool("grep", cwd, { readRoots: null });

    expectFileBlock(await fileToolCall(read.fake, "read", { path: "/proc/self/environ" }, cwd));
    expectFileBlock(await fileToolCall(ls.fake, "ls", { path: "/proc" }, cwd));
    expectFileBlock(await fileToolCall(grep.fake, "grep", { path: "/" }, cwd));
  });
});

describe("guard extension execute write checks", () => {
  it.each(["edit", "write"] as const)("blocks %s calls through a link to a denied base", async (name) => {
    const cwd = useTempDir("tasker-guard-exec-");
    fs.mkdirSync(join(cwd, "real"));
    fs.symlinkSync(join(cwd, "real"), join(cwd, "link"));
    const { fake } = guardedFileTool(name, cwd, { writeRoots: [cwd], denyWrite: [join(cwd, "link", "**")] });

    expectFileBlock(await fileToolCall(fake, name, { path: join(cwd, "real", "file") }, cwd));
    expectFileBlock(await fileToolCall(fake, name, { path: join(cwd, "link", "file") }, cwd));
    expect(await fileToolCall(fake, name, { path: join(cwd, "other") }, cwd)).toBe("tool result");
  });

  it.each(["edit", "write"] as const)("blocks %s calls for exact and missing denied bases", async (name) => {
    const cwd = useTempDir("tasker-guard-exec-");
    const { fake } = guardedFileTool(name, cwd, {
      writeRoots: [cwd],
      denyWrite: [join(cwd, "exact.txt"), join(cwd, "missing", "deep", "**")],
    });

    expectFileBlock(await fileToolCall(fake, name, { path: join(cwd, "exact.txt") }, cwd));
    expectFileBlock(await fileToolCall(fake, name, { path: join(cwd, "missing", "deep", "x", "y") }, cwd));
    expect(await fileToolCall(fake, name, { path: join(cwd, "missing", "ok") }, cwd)).toBe("tool result");
  });

  it.each(["edit", "write"] as const)("blocks %s calls that use path forms of a denied path", async (name) => {
    const cwd = useTempDir("tasker-guard-exec-");
    const denied = join(cwd, "private");
    const { fake } = guardedFileTool(name, cwd, { writeRoots: [cwd], denyWrite: [`${denied}/**`] });

    for (const path of [`@${denied}/a`, `file://${denied}/a`, "sub/../private/a", "private/a"]) {
      expectFileBlock(await fileToolCall(fake, name, { path }, cwd));
    }
    expect(await fileToolCall(fake, name, { path: "sub/../public/a" }, cwd)).toBe("tool result");
    expect(await fileToolCall(fake, name, { path: `@${join(cwd, "public", "a")}` }, cwd)).toBe("tool result");
  });

  it.each(["edit", "write"] as const)("blocks %s calls with a home form of a denied path", async (name) => {
    const cwd = useTempDir("tasker-guard-exec-");
    const denied = join(homedir(), "tasker-denied-home-test");
    const { fake } = guardedFileTool(name, cwd, { writeRoots: [cwd, homedir()], denyWrite: [`${denied}/**`] });

    expectFileBlock(await fileToolCall(fake, name, { path: "~/tasker-denied-home-test/a" }, cwd));
  });

  it.each(["edit", "write"] as const)("allows %s calls under each configuration folder", async (name) => {
    const cwd = useTempDir("tasker-guard-exec-");
    fs.mkdirSync(join(cwd, ".claude"));
    const { fake } = guardedFileTool(name, cwd, { writeRoots: [cwd], denyWrite: [join(cwd, ".git", "**")] });

    for (const folder of [".claude", ".codex", ".agents", ".pi"]) {
      expect(await fileToolCall(fake, name, { path: join(cwd, folder, "settings.json") }, cwd)).toBe("tool result");
    }
  });
});

describe("guard extension skill roots", () => {
  it("uses initial skill roots from the limits", async () => {
    const cwd = useTempDir("tasker-guard-skill-");
    const skillRoot = useTempDir("tasker-guard-skill-root-");
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd], skillRoots: [skillRoot] });

    expect(await fileToolCall(fake, "read", { path: join(skillRoot, "content.txt") }, cwd)).toBe("tool result");
  });

  it("copies skill folders from before_agent_start", async () => {
    const cwd = useTempDir("tasker-guard-skill-");
    const skillRoot = useTempDir("tasker-guard-skill-root-");
    const skills = [{ filePath: join(skillRoot, "SKILL.md") }];
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd] });

    await beforeAgentStart(fake, { systemPromptOptions: { skills } });
    skills.length = 0;

    expect(await fileToolCall(fake, "read", { path: join(skillRoot, "content.txt") }, cwd)).toBe("tool result");
  });

  it("replaces skill folders when a later event arrives", async () => {
    const cwd = useTempDir("tasker-guard-skill-");
    const oldRoot = useTempDir("tasker-guard-old-skill-");
    const newRoot = useTempDir("tasker-guard-new-skill-");
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd] });

    await beforeAgentStart(fake, skillEvent([join(oldRoot, "SKILL.md")]));
    expect(await fileToolCall(fake, "read", { path: join(oldRoot, "content.txt") }, cwd)).toBe("tool result");

    await beforeAgentStart(fake, skillEvent([join(newRoot, "SKILL.md")]));

    expectFileBlock(await fileToolCall(fake, "read", { path: join(oldRoot, "content.txt") }, cwd));
    expect(await fileToolCall(fake, "read", { path: join(newRoot, "content.txt") }, cwd)).toBe("tool result");
  });

  it("does not grant access from a missing skill root", async () => {
    const cwd = useTempDir("tasker-guard-skill-");
    const parent = useTempDir("tasker-guard-missing-skill-");
    const missingRoot = join(parent, "missing-skill");
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd], skillRoots: [missingRoot] });

    expectFileBlock(await fileToolCall(fake, "read", { path: join(missingRoot, "content.txt") }, cwd));
  });

  it.each([
    ["protected", "on"],
    ["protected", "above"],
    ["denied", "on"],
    ["denied", "under"],
    ["denied", "above"],
  ])("drops a skill root %s, %s the protected or denied path", async (kind, relation) => {
    const cwd = useTempDir("tasker-guard-skill-");
    const base = useTempDir("tasker-guard-skill-relationship-");
    let skillRoot: string;
    let path: string;
    if (relation === "on") {
      skillRoot = join(base, "target");
      path = skillRoot;
    } else if (relation === "under") {
      path = join(base, "target");
      skillRoot = join(path, "skill");
    } else {
      skillRoot = base;
      path = join(base, "target");
    }
    fs.mkdirSync(skillRoot, { recursive: true });
    fs.mkdirSync(path, { recursive: true });
    const limits =
      kind === "protected"
        ? { protectedPaths: [path] }
        : relation === "above"
          ? { denyRead: [join(path, "denied-child")] }
          : { denyRead: [path] };
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd], skillRoots: [skillRoot], ...limits });
    const candidate =
      relation === "above" && kind === "denied"
        ? join(skillRoot, "outside-denied.txt")
        : join(skillRoot, "content.txt");

    expectFileBlock(
      await fileToolCall(fake, "read", { path: candidate }, cwd),
      kind === "denied" ? limits.denyRead?.[0] : limits.protectedPaths?.[0],
    );
  });

  it("keeps a skill root under a protected path and still reads from it", async () => {
    const cwd = useTempDir("tasker-guard-skill-");
    const protectedPath = useTempDir("tasker-guard-protected-");
    const skillRoot = join(protectedPath, "skills");
    fs.mkdirSync(skillRoot);
    const { fake } = guardedFileTool("read", cwd, {
      readRoots: [cwd],
      skillRoots: [skillRoot],
      protectedPaths: [protectedPath],
    });

    expect(await fileToolCall(fake, "read", { path: join(skillRoot, "content.txt") }, cwd)).toBe("tool result");
    expectFileBlock(await fileToolCall(fake, "read", { path: join(protectedPath, "auth.json") }, cwd));
  });

  it("keeps an event skill root under a protected path", async () => {
    const cwd = useTempDir("tasker-guard-skill-");
    const protectedPath = useTempDir("tasker-guard-protected-");
    const skillRoot = join(protectedPath, "skills");
    fs.mkdirSync(skillRoot);
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd], protectedPaths: [protectedPath] });

    await beforeAgentStart(fake, skillEvent([join(skillRoot, "SKILL.md")]));

    expect(await fileToolCall(fake, "read", { path: join(skillRoot, "content.txt") }, cwd)).toBe("tool result");
  });

  it("drops a skill root under a denied path even when a protected path holds it", async () => {
    const cwd = useTempDir("tasker-guard-skill-");
    const protectedPath = useTempDir("tasker-guard-protected-");
    const skillRoot = join(protectedPath, "skills");
    fs.mkdirSync(skillRoot);
    const { fake } = guardedFileTool("read", cwd, {
      readRoots: [cwd],
      skillRoots: [skillRoot],
      protectedPaths: [protectedPath],
      denyRead: [skillRoot],
    });

    expectFileBlock(await fileToolCall(fake, "read", { path: join(skillRoot, "content.txt") }, cwd));
  });

  it("drops a skill root whose link reaches a protected boundary", async () => {
    const cwd = useTempDir("tasker-guard-skill-");
    const base = useTempDir("tasker-guard-skill-link-");
    const protectedPath = join(base, "protected");
    fs.mkdirSync(protectedPath);
    const link = join(base, "link");
    fs.symlinkSync(protectedPath, link);
    const { fake } = guardedFileTool("read", cwd, {
      readRoots: [cwd],
      skillRoots: [link],
      protectedPaths: [protectedPath],
    });

    expectFileBlock(await fileToolCall(fake, "read", { path: join(link, "content.txt") }, cwd));
  });

  it("drops skill access from proc", async () => {
    const cwd = useTempDir("tasker-guard-skill-");
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd], skillRoots: ["/proc"] });
    await beforeAgentStart(fake, skillEvent(["/proc/SKILL.md"]));

    expectFileBlock(await fileToolCall(fake, "read", { path: "/proc/self/environ" }, cwd), "/proc");
  });

  it("clears event skill roots after a handler error", async () => {
    const cwd = useTempDir("tasker-guard-skill-");
    const skillRoot = useTempDir("tasker-guard-skill-root-");
    const { fake } = guardedFileTool("read", cwd, { readRoots: [cwd] });
    await beforeAgentStart(fake, skillEvent([join(skillRoot, "SKILL.md")]));
    const invalidEvent = {
      get systemPromptOptions(): never {
        throw new Error("SENSITIVE skill event");
      },
    };

    expect(await beforeAgentStart(fake, invalidEvent)).toEqual([undefined]);
    expectFileBlock(await fileToolCall(fake, "read", { path: join(skillRoot, "content.txt") }, cwd));
  });
});
