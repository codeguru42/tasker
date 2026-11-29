import { claudeRules } from "./rules.js";
import type { RunInput } from "../provider.js";

// The arguments of claude for one session. The prompt goes to stdin, so it is not here.
// The settings, when there are any, go as inline JSON after the permission mode.
// The two tool lists take any number of values, so they come last. Each rule is its own argument.
export function claudeArgs(input: RunInput, settings?: Record<string, unknown>): string[] {
  const args = [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    input.resume ? "--resume" : "--session-id",
    input.sessionId,
    "--model",
    input.model,
    "--effort",
    input.effort,
  ];
  if (input.jsonSchema !== undefined) args.push("--json-schema", JSON.stringify(input.jsonSchema));
  const rules = claudeRules(input);
  args.push("--permission-mode", rules.permissionMode);
  if (settings !== undefined) args.push("--settings", JSON.stringify(settings));
  if (input.reviewRange !== undefined) {
    args.push("--setting-sources", "", "--strict-mcp-config", "--tools", "Read,Glob,Grep,Bash,Skill,StructuredOutput");
  }
  if (rules.allowedTools.length > 0) args.push("--allowedTools", ...rules.allowedTools);
  if (rules.disallowedTools.length > 0) args.push("--disallowedTools", ...rules.disallowedTools);
  return args;
}
