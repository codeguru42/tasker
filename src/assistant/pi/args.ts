import { upstreamOf } from "../models.js";
import type { RunInput } from "../provider.js";
import type { ReviewRange } from "../../vcs/provider.js";
import { guardStartArgs } from "./guard-start.js";
import { PI_ANSWER_TOOL_NAME } from "./answer-tool.js";
import { PI_REVIEW_GIT_TOOL_NAME } from "./review-git-name.js";

export const PI_READ_TOOL_NAMES = ["read", "grep", "find", "ls"] as const;

export const PI_EXECUTE_TOOL_NAMES = ["read", "bash", "edit", "write", "grep", "find", "ls"] as const;

export interface PiFiles {
  guardFile: string;
  answerFile: string;
}

// The range that the scoped Git tool reads. A review pins it with reviewRange. A refine run pins it with readRange.
export function pinnedRangeOf(input: RunInput): ReviewRange | undefined {
  return input.reviewRange ?? input.readRange;
}

export function piArgs(input: RunInput, files: PiFiles, limitsPath: string, schemaPath: string | undefined): string[] {
  const upstream = upstreamOf(input.model);
  if (!upstream) throw new Error(`invalid pi model: ${input.model}`);

  const hasAnswerTool = schemaPath !== undefined;
  return [
    "-p",
    "--mode",
    "json",
    "--no-approve",
    "--provider",
    upstream,
    "--model",
    `${upstream}/${input.model}`,
    "--thinking",
    input.effort,
    input.resume ? "--session" : "--session-id",
    input.sessionId,
    "--session-dir",
    input.sessionDir,
    "--tools",
    [
      ...(input.access === "workspace-write" ? PI_EXECUTE_TOOL_NAMES : PI_READ_TOOL_NAMES),
      ...(pinnedRangeOf(input) === undefined || input.access === "workspace-write" ? [] : [PI_REVIEW_GIT_TOOL_NAME]),
      ...(hasAnswerTool ? [PI_ANSWER_TOOL_NAME] : []),
    ].join(","),
    ...guardStartArgs(limitsPath, files.guardFile),
    ...(hasAnswerTool ? ["-e", files.answerFile, "--tasker-answer-schema", schemaPath] : []),
  ];
}
