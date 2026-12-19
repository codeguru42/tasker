import { mkdirSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { thrownBy } from "../../helpers/errors.js";
import { useTempDir } from "../../helpers/temp.js";
import { PI_READ_TOOL_NAMES } from "../../../src/assistant/pi/args.js";
import {
  builtInTool,
  guardLimits,
  realDeniedWriteEntry,
  writeGuardLimits,
  type PiSandboxLimits,
} from "../../../src/assistant/pi/guard-limits.js";
import * as guardStartModule from "../../../src/assistant/pi/guard-start.js";
import { guardExtensionPath, guardStartArgs } from "../../../src/assistant/pi/guard-start.js";
import { sandboxPart } from "../../../src/assistant/pi/sandbox-part.js";
import type { RunInput } from "../../../src/assistant/provider.js";
import { guardLimitsPath } from "../../../src/store/layout.js";
import { runInput as sharedRunInput } from "../../helpers/fake-claude.js";

function makeLimits(input: RunInput, tools: { name: string; path: string; source: string }[], agentDir = "/agent") {
  return guardLimits(input, tools, agentDir);
}

function makeRealDeniedEntry(entry: string): string {
  return realDeniedWriteEntry(entry);
}

function makeSandboxPart(input: RunInput, bwrap: string, tempFolder: string): PiSandboxLimits {
  return sandboxPart(input, bwrap, tempFolder);
}

function makeStartArgs(path: string, guardFile?: string) {
  return guardStartArgs(path, guardFile);
}

function writeLimits(input: RunInput, limits: ReturnType<typeof makeLimits>) {
  return writeGuardLimits(input, limits);
}

function makeBuiltInTool(name: string) {
  return builtInTool(name);
}

function makeLimitsPath(sessionDir: string, sessionId: string) {
  return guardLimitsPath(sessionDir, sessionId);
}

function runInput(access: RunInput["access"] = "read-only"): RunInput {
  return {
    ...sharedRunInput(),
    sessionId: "session-1",
    resume: false,
    prompt: "prompt",
    cwd: "/work/tree",
    env: {},
    timeoutMs: 1000,
    sessionDir: "/sessions",
    access,
    sandbox: { allowWrite: [], denyRead: [], trackedPaths: async () => [], sharedFolder: "/shared" },
    deniedCommands: ["git push"],
    deniedEditPaths: [],
    model: "model",
    effort: "low",
  };
}

const tools = [{ name: "read", path: "builtin:read", source: "builtin" }];
const bashTool = { name: "bash", path: guardExtensionPath, source: "cli" };

describe("guardLimits agent folder type", () => {
  it("rejects a missing agent folder at compile time", () => {
    const input = sharedRunInput({ access: "workspace-write" });

    // @ts-expect-error the agent folder is a required string
    const call = () => guardLimits(input, [], undefined);

    expect(call).toBeTypeOf("function");
  });
});

describe("guardLimits", () => {
  it("accepts permitted denied command entries when bash is enabled", () => {
    for (const deniedCommands of [["git push"], ["git remote"], ["herdr"], ["a.b_c+d-e9"]]) {
      expect(makeLimits({ ...runInput(), deniedCommands }, [...tools, bashTool]).deniedCommands).toEqual(
        deniedCommands,
      );
    }
  });

  it("names every invalid denied command entry when bash is enabled", () => {
    const deniedCommands = ["gh api", "git remote add", "-hidden", "two words"];
    const error = thrownBy(() => makeLimits({ ...runInput(), deniedCommands }, [...tools, bashTool]));

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain(deniedCommands.join(", "));
  });

  it("keeps denied command entries unchanged when bash is not enabled", () => {
    const deniedCommands = ["gh api", "git remote add", "-hidden", "two words"];

    expect(makeLimits({ ...runInput(), deniedCommands }, tools).deniedCommands).toEqual(deniedCommands);
  });

  it("uses the limits fields and read-only values", () => {
    expect(makeLimits(runInput(), tools)).toEqual({
      version: 1,
      cwd: "/work/tree",
      tools,
      readRoots: null,
      skillRoots: [],
      protectedPaths: [],
      denyRead: [],
      writeRoots: [],
      denyWrite: [],
      deniedCommands: ["git push"],
      sandbox: null,
    });
  });

  it("copies sandbox read denials", () => {
    expect(
      makeLimits(
        {
          ...runInput(),
          sandbox: { allowWrite: [], denyRead: ["/secret"], trackedPaths: async () => [], sharedFolder: "/shared" },
        },
        tools,
      ).denyRead,
    ).toEqual(["/secret"]);
  });

  it("keeps the pinned range in the read-only guard limits", () => {
    const reviewRange = { baseRevision: "a".repeat(40), tipRevision: "b".repeat(40) };
    const limits = makeLimits({ ...runInput(), reviewRange }, [
      ...PI_READ_TOOL_NAMES.map(makeBuiltInTool),
      { name: "review_git", path: guardExtensionPath, source: "cli" },
    ]);

    expect(limits).toMatchObject({ reviewRange });
  });

  it("keeps the captured range of a read range run in the guard limits", () => {
    const readRange = { baseRevision: "a".repeat(40), tipRevision: "b".repeat(40) };
    const limits = makeLimits({ ...runInput(), readRange }, [
      ...PI_READ_TOOL_NAMES.map(makeBuiltInTool),
      { name: "review_git", path: guardExtensionPath, source: "cli" },
    ]);

    expect(limits).toMatchObject({ reviewRange: readRange });
  });

  it("rejects the captured range of a read range run with write access", () => {
    const readRange = { baseRevision: "a".repeat(40), tipRevision: "b".repeat(40) };
    const readRangeTools = [
      ...PI_READ_TOOL_NAMES.map(makeBuiltInTool),
      { name: "review_git", path: guardExtensionPath, source: "cli" },
    ];

    expect(() => makeLimits({ ...runInput("workspace-write"), readRange }, readRangeTools)).toThrow(
      "the review Git tool requires read-only access",
    );
  });

  it("accepts only the independent review tool list", () => {
    const reviewRange = { baseRevision: "a".repeat(40), tipRevision: "b".repeat(40) };
    const reviewTools = [
      ...PI_READ_TOOL_NAMES.map(makeBuiltInTool),
      { name: "submit_answer", path: "/pi/answer-tool.js", source: "cli" },
      { name: "review_git", path: guardExtensionPath, source: "cli" },
    ];

    expect(makeLimits({ ...runInput(), reviewRange }, reviewTools).tools).toEqual(reviewTools);
  });

  it.each([
    { name: "submit_answer", path: "/pi/answer-tool.js", source: "builtin" },
    { name: "submit_answer", path: "relative/answer-tool.js", source: "cli" },
  ])("rejects submit_answer with an untrusted source or path", (answerTool) => {
    const reviewRange = { baseRevision: "a".repeat(40), tipRevision: "b".repeat(40) };
    const reviewTools = [
      ...PI_READ_TOOL_NAMES.map(makeBuiltInTool),
      answerTool,
      { name: "review_git", path: guardExtensionPath, source: "cli" },
    ];

    expect(() => makeLimits({ ...runInput(), reviewRange }, reviewTools)).toThrow();
  });

  it.each([
    ["duplicate", [{ name: "read", path: "builtin:read", source: "builtin" }]],
    ["extra", [{ name: "extra", path: "/pi/extra.js", source: "cli" }]],
  ])("rejects a %s review tool", (_kind, extraTools) => {
    const reviewRange = { baseRevision: "a".repeat(40), tipRevision: "b".repeat(40) };
    const reviewTools = [
      ...PI_READ_TOOL_NAMES.map(makeBuiltInTool),
      { name: "submit_answer", path: "/pi/answer-tool.js", source: "cli" },
      { name: "review_git", path: guardExtensionPath, source: "cli" },
      ...extraTools,
    ];

    expect(() => makeLimits({ ...runInput(), reviewRange }, reviewTools)).toThrow();
  });

  it("rejects the review Git tool for a workspace-write run", () => {
    const reviewRange = { baseRevision: "a".repeat(40), tipRevision: "b".repeat(40) };
    const reviewTools = [
      ...PI_READ_TOOL_NAMES.map(makeBuiltInTool),
      { name: "review_git", path: guardExtensionPath, source: "cli" },
    ];

    expect(() => makeLimits({ ...runInput("workspace-write"), reviewRange }, reviewTools)).toThrow(
      "the review Git tool requires read-only access",
    );
  });

  it("sets the sandbox field to null for a read-only run", () => {
    expect(makeLimits(runInput(), tools).sandbox).toBeNull();
  });

  it("builds sandbox paths from real bind paths and unresolved hide paths", async () => {
    const root = useTempDir("tasker-pi-sandbox-part-");
    const worktree = join(root, "worktree");
    const writePath = join(root, "write");
    const tempFolder = join(root, "temp");
    mkdirSync(worktree);
    mkdirSync(writePath);
    mkdirSync(tempFolder);
    const worktreeLink = join(root, "worktree-link");
    const writeLink = join(root, "write-link");
    const tempLink = join(root, "temp-link");
    symlinkSync(worktree, worktreeLink);
    symlinkSync(writePath, writeLink);
    symlinkSync(tempFolder, tempLink);
    const input = {
      ...runInput(),
      cwd: worktreeLink,
      env: {
        XDG_CONFIG_HOME: "/x",
        SSH_AUTH_SOCK: "/s",
        DBUS_SESSION_BUS_ADDRESS: "unix:path=/tmp/a%2Cb;unix:path=/tmp/two",
        XDG_RUNTIME_DIR: "rel/run",
      },
      sandbox: {
        allowWrite: [writeLink],
        denyRead: ["/deny/raw"],
        trackedPaths: async () => [],
        sharedFolder: "/shared",
      },
    };

    expect(makeSandboxPart(input, "/usr/bin/bwrap", tempLink)).toEqual({
      bwrap: "/usr/bin/bwrap",
      worktree: realpathSync(worktree),
      writePaths: [realpathSync(writePath)],
      tempFolder: realpathSync(tempFolder),
      hidePaths: ["/deny/raw", "/x/herdr", "/s", "/tmp/a,b", "/tmp/two", resolve("rel/run"), "/var/run/docker.sock"],
    });
  });

  it("uses HOME for herdr and keeps SSH_AUTH_SOCK as given", async () => {
    const input = {
      ...runInput(),
      env: { HOME: "/h", SSH_AUTH_SOCK: "/s" },
    };

    expect(makeSandboxPart(input, "/usr/bin/bwrap", "/tmp/tasker-start")).toMatchObject({
      hidePaths: ["/h/.config/herdr", "/s", "/var/run/docker.sock"],
    });
  });

  it("makes a built-in tool source", () => {
    expect(makeBuiltInTool("read")).toEqual({ name: "read", path: "builtin:read", source: "builtin" });
  });
});

describe("guardLimits for workspace-write", () => {
  const executeTools = [
    { name: "read", path: "builtin:read", source: "builtin" },
    { name: "bash", path: guardExtensionPath, source: "cli" },
  ];

  it("gives the execute roots, denials and protected paths with HOME set", () => {
    const input = {
      ...runInput("workspace-write"),
      env: { HOME: "/home/user", PI_CODING_AGENT_DIR: "/ignored" },
      sandbox: { allowWrite: [], denyRead: ["/secret"], trackedPaths: async () => [], sharedFolder: "/shared" },
      deniedEditPaths: ["/work/tree/.git/**", "/work/tree/.env"],
    };

    expect(makeLimits(input, executeTools, "/home/user/.pi/agent")).toEqual({
      version: 1,
      cwd: "/work/tree",
      tools: executeTools,
      readRoots: ["/work/tree"],
      skillRoots: ["/home/user/.pi/agent/skills", "/home/user/.agents/skills"],
      protectedPaths: [
        "/home/user",
        "/home/user/.pi/agent",
        "/home/user/.pi/agent/auth.json",
        "/home/user/.pi/agent/settings.json",
        "/home/user/.pi/agent/sessions",
        "/home/user/.pi/agent/extensions",
      ],
      denyRead: ["/secret"],
      writeRoots: ["/work/tree"],
      denyWrite: ["/work/tree/.git/**", "/work/tree/.env"],
      deniedCommands: ["git push"],
      sandbox: null,
    });
  });

  it("leaves the HOME entries out when HOME is unset or blank", () => {
    for (const env of [{}, { HOME: "" }]) {
      const limits = makeLimits({ ...runInput("workspace-write"), env }, executeTools, "/custom/agent");

      expect(limits.skillRoots).toEqual(["/custom/agent/skills"]);
      expect(limits.protectedPaths).toEqual([
        "/custom/agent",
        "/custom/agent/auth.json",
        "/custom/agent/settings.json",
        "/custom/agent/sessions",
        "/custom/agent/extensions",
      ]);
    }
  });

  it("takes denied edit paths only and writes their real bases", () => {
    const root = useTempDir("tasker-pi-denied-");
    const real = join(root, "real");
    mkdirSync(real);
    symlinkSync(real, join(root, "link"));
    const input = {
      ...runInput("workspace-write"),
      cwd: root,
      deniedEditPaths: [join(root, "link", "file"), join(root, "link", "tree", "**"), join(root, "missing", "x")],
    };

    expect(makeLimits(input, executeTools).denyWrite).toEqual([
      join(realpathSync(root), "real", "file"),
      join(realpathSync(root), "real", "tree", "**"),
      join(realpathSync(root), "missing", "x"),
    ]);
  });

  it("validates denied command entries for a bash run", () => {
    const deniedCommands = ["gh api"];

    expect(() => makeLimits({ ...runInput("workspace-write"), deniedCommands }, executeTools)).toThrow(/gh api/u);
  });
});

describe("realDeniedWriteEntry", () => {
  it("resolves an exact entry through a link", () => {
    const root = useTempDir("tasker-pi-real-entry-");
    mkdirSync(join(root, "real"));
    symlinkSync(join(root, "real"), join(root, "link"));

    expect(makeRealDeniedEntry(join(root, "link", "file"))).toBe(join(realpathSync(root), "real", "file"));
  });

  it("keeps the glob suffix after it resolves the base", () => {
    const root = useTempDir("tasker-pi-real-entry-");
    mkdirSync(join(root, "real"));
    symlinkSync(join(root, "real"), join(root, "link"));

    expect(makeRealDeniedEntry(join(root, "link", "**"))).toBe(`${join(realpathSync(root), "real")}/**`);
  });

  it("resolves a missing base from its nearest real parent", () => {
    const root = useTempDir("tasker-pi-real-entry-");

    expect(makeRealDeniedEntry(join(root, "a", "b", "**"))).toBe(`${join(realpathSync(root), "a", "b")}/**`);
  });

  it("treats an empty glob base as the root", () => {
    expect(makeRealDeniedEntry("/**")).toBe("/**");
  });

  it("throws for a dangling link", () => {
    const root = useTempDir("tasker-pi-real-entry-");
    symlinkSync(join(root, "gone"), join(root, "dangling"));

    expect(() => makeRealDeniedEntry(join(root, "dangling", "x"))).toThrow();
  });
});

describe("guardStartArgs", () => {
  it("gives the extension flags in order", () => {
    const path = "/sessions/session-1.guard.json";
    expect(makeStartArgs(path)).toEqual([
      "--no-mcp",
      "-e",
      fileURLToPath(new URL("../../../src/assistant/pi/guard-extension.js", import.meta.url)),
      "--tasker-guard-limits",
      path,
    ]);
  });

  it("exports the default guard extension path used by its arguments", () => {
    const limitsPath = "/sessions/session-1.guard.json";
    const args = makeStartArgs(limitsPath);

    expect(guardStartModule).toHaveProperty("guardExtensionPath", args[2]);
  });

  it("uses an injected guard extension path", () => {
    const limitsPath = "/sessions/session-1.guard.json";
    const guardFile = "/temporary/guard.js";

    expect(makeStartArgs(limitsPath, guardFile)).toEqual([
      "--no-mcp",
      "-e",
      guardFile,
      "--tasker-guard-limits",
      limitsPath,
    ]);
  });
});

describe("guardLimitsPath", () => {
  it("uses the session file name", () => {
    expect(makeLimitsPath("/sessions", "session-1")).toBe("/sessions/session-1.guard.json");
  });
});

describe("writeGuardLimits", () => {
  it("writes JSON with mode 0600", () => {
    const sessionDir = useTempDir("tasker-guard-limits-");
    const input = { ...runInput(), sessionDir };
    const limits = makeLimits(input, tools);

    const path = writeLimits(input, limits);

    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(limits);
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it("throws when a parent path is a file", () => {
    const root = useTempDir("tasker-guard-limits-");
    const plainFile = join(root, "file");
    writeFileSync(plainFile, "x");
    const input = { ...runInput(), sessionDir: plainFile };
    const limits = makeLimits(input, tools);

    const error = thrownBy(() => writeLimits(input, limits));

    expect((error as NodeJS.ErrnoException).code).toBe("ENOTDIR");
  });
});
