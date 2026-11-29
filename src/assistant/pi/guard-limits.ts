import { writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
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
import { PI_ANSWER_TOOL_NAME } from "./answer-tool.js";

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

const REVIEW_READ_TOOL_NAMES = ["read", "grep", "find", "ls"] as const;

export function validReviewToolList(tools: readonly GuardTool[], reviewToolPath = guardExtensionPath): boolean {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  if (byName.size !== tools.length) return false;
  if (
    tools.some((tool) => ![...REVIEW_READ_TOOL_NAMES, PI_ANSWER_TOOL_NAME, PI_REVIEW_GIT_TOOL_NAME].includes(tool.name))
  ) {
    return false;
  }
  if (
    !REVIEW_READ_TOOL_NAMES.every((name) => {
      const expected = builtInTool(name);
      const actual = byName.get(name);
      return actual?.path === expected.path && actual.source === expected.source;
    })
  )
    return false;
  const reviewTool = byName.get(PI_REVIEW_GIT_TOOL_NAME);
  if (reviewTool?.path !== reviewToolPath || reviewTool.source !== "cli") return false;
  const answerTool = byName.get(PI_ANSWER_TOOL_NAME);
  return answerTool === undefined || (answerTool.source === "cli" && isAbsolute(answerTool.path));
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
  if (!validReviewToolList(tools)) throw new Error("the review tools do not match their trusted sources");
}

export function writeGuardLimits(input: RunInput, limits: GuardLimits): string {
  const path = guardLimitsPath(input.sessionDir, input.sessionId);
  writeFileSync(path, JSON.stringify(limits), { mode: 0o600 });
  return path;
}
