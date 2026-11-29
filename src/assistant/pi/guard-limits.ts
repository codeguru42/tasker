import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { isSet } from "../../config/path.js";
import { realPathWithMissingParents } from "../../real-path.js";
import { piSkillFolders } from "./skill-folders.js";
import { invalidDeniedCommandEntries } from "./denied-command-entry.js";
import type { RunInput } from "../provider.js";
import { guardLimitsPath } from "../../store/layout.js";
import type { ReviewRange } from "../../vcs/provider.js";
import { validReviewRange } from "../../vcs/review-read.js";
import { guardExtensionPath } from "./guard-start.js";
import { PI_REVIEW_GIT_TOOL_NAME } from "./review-git-name.js";

export { PI_REVIEW_GIT_TOOL_NAME } from "./review-git-name.js";

export interface GuardTool {
  name: string;
  path: string;
  source: string;
}

export interface PiSandboxLimits {
  bwrap: string;
  worktree: string;
  writePaths: string[];
  tempFolder: string;
  hidePaths: string[];
}

export interface GuardLimits {
  version: 1;
  cwd: string;
  tools: GuardTool[];
  readRoots: string[] | null;
  skillRoots: string[];
  protectedPaths: string[];
  denyRead: string[];
  writeRoots: string[];
  denyWrite: string[];
  deniedCommands: string[];
  sandbox: PiSandboxLimits | null;
  reviewRange?: ReviewRange;
}

export function builtInTool(name: string): GuardTool {
  return { name, path: `builtin:${name}`, source: "builtin" };
}

// Resolves the base of a denied write entry through links. A /** suffix stays.
export function realDeniedWriteEntry(entry: string): string {
  const glob = entry.endsWith("/**");
  const base = glob ? entry.slice(0, -3) || "/" : entry;
  const realBase = realPathWithMissingParents(base);
  return glob ? `${realBase.replace(/\/$/u, "")}/**` : realBase;
}

export function guardLimits(input: RunInput, tools: GuardTool[], agentDir: string): GuardLimits {
  const execute = input.access === "workspace-write";
  validateReviewTools(input, tools);
  if (tools.some((tool) => tool.name === "bash")) {
    const invalid = invalidDeniedCommandEntries(input.deniedCommands);
    if (invalid.length > 0) {
      throw new Error(`invalid pi denied command entries: ${invalid.join(", ")}`);
    }
  }
  const denyRead = [...(input.sandbox?.denyRead ?? [])];
  if (!execute) {
    return {
      version: 1,
      cwd: input.cwd,
      tools,
      readRoots: null,
      skillRoots: [],
      protectedPaths: [],
      denyRead,
      writeRoots: [],
      denyWrite: [],
      deniedCommands: [...input.deniedCommands],
      sandbox: null,
      ...(input.reviewRange === undefined ? {} : { reviewRange: { ...input.reviewRange } }),
    };
  }
  const home = input.env.HOME;
  const { agentFolder, homeFolder } = piSkillFolders(agentDir, home);
  return {
    version: 1,
    cwd: input.cwd,
    tools,
    readRoots: [input.cwd],
    skillRoots: [agentFolder, homeFolder].filter((folder): folder is string => folder !== undefined),
    protectedPaths: [
      ...(isSet(home) ? [home] : []),
      agentDir,
      join(agentDir, "auth.json"),
      join(agentDir, "settings.json"),
      join(agentDir, "sessions"),
      join(agentDir, "extensions"),
    ],
    denyRead,
    writeRoots: [input.cwd],
    denyWrite: input.deniedEditPaths.map(realDeniedWriteEntry),
    deniedCommands: [...input.deniedCommands],
    sandbox: null,
  };
}

function validateReviewTools(input: RunInput, tools: readonly GuardTool[]): void {
  const reviewTool = tools.find((tool) => tool.name === PI_REVIEW_GIT_TOOL_NAME);
  if (input.reviewRange === undefined) {
    if (reviewTool !== undefined) throw new Error("the review Git tool needs a pinned review range");
    return;
  }
  if (input.access !== "read-only") throw new Error("the review Git tool requires read-only access");
  if (!validReviewRange(input.reviewRange)) throw new Error("the pinned review range is invalid");
  if (
    reviewTool?.path !== guardExtensionPath ||
    reviewTool.source !== "cli" ||
    tools.some((tool) => !["read", "grep", "find", "ls", "submit_answer", PI_REVIEW_GIT_TOOL_NAME].includes(tool.name))
  ) {
    throw new Error("the review Git tool does not match its trusted source");
  }
  for (const name of ["read", "grep", "find", "ls"]) {
    if (!tools.some((tool) => tool.name === name && tool.path === `builtin:${name}` && tool.source === "builtin")) {
      throw new Error("the review Git tool needs the read-only built-in tools");
    }
  }
  const answerTool = tools.find((tool) => tool.name === "submit_answer");
  if (answerTool !== undefined && (answerTool.source !== "cli" || !answerTool.path.startsWith("/"))) {
    throw new Error("the review answer tool does not match its trusted source");
  }
}

export function writeGuardLimits(input: RunInput, limits: GuardLimits): string {
  const path = guardLimitsPath(input.sessionDir, input.sessionId);
  writeFileSync(path, JSON.stringify(limits), { mode: 0o600 });
  return path;
}
