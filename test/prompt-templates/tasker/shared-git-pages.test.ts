import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { repoRoot } from "../../helpers/processes.js";
import { fragmentProblems } from "../../helpers/prompt-templates.js";

const path = join(fileURLToPath(repoRoot), "prompt-templates", "tasker", "shared-git-pages.md");

const TEXT = [
  "The captured IDs select the commits for these reads. Use this Bash recipe when an allowed Git read is too large. `N` is a one-based byte position. `M` is a positive byte count below the shell tool's output limit.",
  "",
  "   ```bash",
  "   set -o pipefail",
  "   <one Git read from rule 5> | tail -c +N | (",
  "     head -c M",
  "     result=$?",
  "     cat >/dev/null || exit $?",
  '     exit "$result"',
  "   )",
  "   ```",
  "",
  "   Start at byte 1 and use the same Git read for every page. Advance by the requested count after a full successful page. A short or empty successful page marks the end. If the display splits a UTF-8 character, read that boundary again with a small overlap.",
].join("\n");

describe("shared-git-pages", () => {
  it("is a fragment file with the exact text of the pages", () => {
    expect(fragmentProblems(path, TEXT)).toEqual([]);
  });
});
