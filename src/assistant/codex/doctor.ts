import type { Check } from "../../doctor/check.js";
import { programLoginCheck, programVersionCheck } from "../program-check.js";

export const CODEX_NOT_INSTALLED = "codex is not installed or not on PATH";
const CODEX_INSTALL_FIX = "Install Codex and put codex on PATH.";

// The exit code and the stderr text of `codex login status` with no login.
const LOGGED_OUT_EXIT_CODE = 1;
const LOGGED_OUT_TEXT = "Not logged in";

export function codexVersionCheck(timeoutMs = 5000): Check {
  return programVersionCheck({
    program: "codex",
    notInstalled: CODEX_NOT_INSTALLED,
    remediation: CODEX_INSTALL_FIX,
    timeoutMs,
  });
}

export function codexLoginCheck(timeoutMs = 5000): Check {
  return programLoginCheck({
    program: "codex",
    args: ["login", "status"],
    notInstalled: CODEX_NOT_INSTALLED,
    remediation: CODEX_INSTALL_FIX,
    isLoggedOut: (child) => child.code === LOGGED_OUT_EXIT_CODE && child.stderr.includes(LOGGED_OUT_TEXT),
    loginCommand: "codex login",
    timeoutMs,
  });
}
