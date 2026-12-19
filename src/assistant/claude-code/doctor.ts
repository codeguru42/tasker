import type { Check } from "../../doctor/check.js";
import { isObject } from "../../object.js";
import { assistantModelCheck } from "../model-check.js";
import { programCheck, programVersionCheck } from "../program-check.js";

// The detail when claude cannot start because it is missing or not on PATH.
export const CLAUDE_NOT_INSTALLED = "claude is not installed or not on PATH";
const CLAUDE_INSTALL_FIX = "Install Claude Code and put claude on PATH.";

// Only a missing claude gets the fix, because only an install fixes that cause.
export function claudeVersionCheck(timeoutMs = 5000): Check {
  return programVersionCheck({
    program: "claude",
    notInstalled: CLAUDE_NOT_INSTALLED,
    remediation: CLAUDE_INSTALL_FIX,
    timeoutMs,
  });
}

// True when stdout is a JSON object whose loggedIn is false. A parse error counts as false.
function saysLoggedOut(stdout: string): boolean {
  try {
    const value: unknown = JSON.parse(stdout);
    return isObject(value) && value.loggedIn === false;
  } catch {
    return false;
  }
}

// Only a missing claude and a missing login get a fix. No detail holds a value of stdout, because
// stdout holds the email address of the user.
export function claudeLoginCheck(timeoutMs = 5000): Check {
  return programCheck({
    name: "claude login",
    program: "claude",
    args: ["auth", "status", "--json"],
    notInstalled: CLAUDE_NOT_INSTALLED,
    remediation: CLAUDE_INSTALL_FIX,
    timeoutMs,
    readChild: (child, exitDetail) => {
      if (child.code === 0) {
        return { status: "ok", detail: "claude is logged in" };
      }
      if (child.code === 1 && saysLoggedOut(child.stdout)) {
        return { status: "error", detail: "claude is not logged in", remediation: "Run claude auth login." };
      }
      return { status: "error", detail: exitDetail };
    },
  });
}

// The model forms have one home, modelIssue().
export function claudeModelCheck(model: string): Check {
  return assistantModelCheck("claude-code", `claude model: ${model}`, model);
}
