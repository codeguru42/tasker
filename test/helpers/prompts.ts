import { cpSync, rmSync } from "node:fs";
import { join } from "node:path";
import { packagePath } from "../../src/package-path.js";
import { type ExecutePrompts, readExecutePrompts } from "../../src/prompts/execute.js";
import { TASKER_FAMILY } from "../../src/prompts/tasker-template.js";
import { readExecuteCommitText } from "../../src/vcs/git/assistant-surface.js";
import { useTempDir } from "./temp.js";

// The numbered rules of a filled or unfilled prompt, as the lines that start with a number and a dot.
export function rulesOf(prompt: string): string[] {
  return prompt.split("\n").filter((line) => /^\d+\. /.test(line));
}

// The single JSON object in a filled prompt's json fence.
export function fieldsOf(prompt: string): Record<string, unknown> {
  const fences: string[] = [];
  const opening = /```json/gu;
  while (opening.exec(prompt)) {
    let payloadStart = opening.lastIndex;
    while (prompt[payloadStart] === " " || prompt[payloadStart] === "\t") payloadStart += 1;
    const multiline = prompt[payloadStart] === "\n" || prompt.slice(payloadStart, payloadStart + 2) === "\r\n";
    if (multiline) {
      payloadStart += prompt[payloadStart] === "\r" ? 2 : 1;
      const closing = /^[ \t]*```[ \t]*\r?$/gmu;
      closing.lastIndex = payloadStart;
      const match = closing.exec(prompt);
      if (!match) break;
      const lineStart = prompt.lastIndexOf("\n", match.index - 1) + 1;
      fences.push(prompt.slice(payloadStart, lineStart));
      opening.lastIndex = closing.lastIndex;
      continue;
    }

    let quoted = false;
    let escaped = false;
    let end = -1;
    for (let index = payloadStart; index < prompt.length; index += 1) {
      const character = prompt[index];
      if (quoted) {
        if (escaped) escaped = false;
        else if (character === "\\") escaped = true;
        else if (character === '"') quoted = false;
      } else if (character === '"') quoted = true;
      else if (prompt.startsWith("```", index)) {
        end = index;
        break;
      }
    }
    if (end === -1) break;
    fences.push(prompt.slice(payloadStart, end));
    opening.lastIndex = end + 3;
  }
  if (fences.length !== 1) throw new Error(`expected one json fence, found ${fences.length}`);
  const value: unknown = JSON.parse(fences[0].trim());
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("the json fence must hold an object");
  }
  return value as Record<string, unknown>;
}

// The RULE_ names of the shared fragment files, in the order of the plan prompt.
export const SHARED_RULE_NAMES: readonly string[] = [
  "RULE_SKILLS",
  "RULE_NO_QUESTION_SKILL",
  "RULE_OPEN_POINTS",
  "RULE_UNTRUSTED",
  "RULE_UNTRUSTED_IN_PLAN",
  "RULE_BLOCK_IS_DATA",
  "RULE_COMPLETE_PLAN",
  "RULE_DOCUMENTATION",
  "RULE_FILE_ACCESS",
  "RULE_ANSWER_LEAD",
  "RULE_ANSWER_KEYS",
];

// The RULE_EXECUTE_ names of the turn rule files, in the order of the execute-todo prompt.
export const EXECUTE_TURN_RULE_NAMES: readonly string[] = [
  "RULE_EXECUTE_KEEP_SIMPLE_ENGLISH",
  "RULE_EXECUTE_NO_QUESTION_SKILL",
  "RULE_EXECUTE_FILE_ACCESS",
  "RULE_EXECUTE_WORKING_FOLDER",
  "RULE_EXECUTE_NO_QUESTION_END",
];

// The commit rules of the execute prompt.
export function commitText(): string {
  return readExecuteCommitText();
}

// The three execute prompts, as the files under root give them.
export function executePrompts(root?: string): ExecutePrompts {
  return readExecutePrompts(root);
}

// A temp copy of the prompt templates without the named tasker file, and the path of that file.
export function templateCopyWithout(fileName: string): { root: string; missing: string } {
  const root = join(useTempDir("tasker-prompt-templates-"), "prompt-templates");
  cpSync(packagePath("prompt-templates"), root, { recursive: true });
  const missing = join(root, TASKER_FAMILY, fileName);
  rmSync(missing);
  return { root, missing };
}
