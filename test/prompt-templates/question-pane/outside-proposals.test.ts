import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { outsideSpecLinkLayout } from "../../../src/store/layout.js";
import { markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";
import { useTempDir } from "../../helpers/temp.js";

const ruleDoc = "docs/dev/shared/pane-proposals.md";

describe("the outside folder and the outside link", () => {
  const text = () =>
    markdownSubsection(readDoc(ruleDoc), "The outside folder and the outside link").replace(/\s+/g, " ");

  it.each(["proposals/outside-spec/", "no list file and no state file", "before it writes its handoff note"])(
    "gives the rule: %s",
    (words) => {
      expect(text()).toContain(words);
    },
  );

  it("gives the link command the target of the layout code", () => {
    const { relativeTarget } = outsideSpecLinkLayout("/data", "codeguru42-tasker", "m32-initial-planner", 2);
    expect(text()).toContain(`ln -sn ${relativeTarget.replace("/2/", "/<n>/")}`);
  });

  it("makes no link inside the outside folder when the link command runs again", () => {
    const cwd = useTempDir("tasker-outside-link-");
    const outsideFolder = join(cwd, "m/spec-planners/2/proposals/outside-spec");
    const link = "m/ticket-planner/outside-spec/2";
    mkdirSync(outsideFolder, { recursive: true });
    mkdirSync(join(cwd, "m/ticket-planner/outside-spec"), { recursive: true });
    const run = () => spawnSync("ln", ["-sn", "../../spec-planners/2/proposals/outside-spec", link], { cwd });

    expect(run().status).toBe(0);
    expect(readdirSync(join(cwd, link))).toEqual([]);
    expect(run().status).not.toBe(0);
    expect(readdirSync(outsideFolder)).toEqual([]);
  });
});

describe("the spec planner and its outside proposals", () => {
  const section = (heading: string) => (markdownSection(readDoc(ruleDoc), heading) ?? "").replace(/\s+/g, " ");

  it.each(["belongs to its current spec", "gets no file", "a change of the approved spec"])(
    "decides whether a pane proposal belongs to the spec: %s",
    (words) => {
      expect(section("The rule")).toContain(words);
    },
  );

  it.each(["counts as not waiting", "does not run the command", "the command and the error"])(
    "ends its work only with an outside link: %s",
    (words) => {
      expect(section("The end of the work of the spec planner")).toContain(words);
    },
  );

  it("makes the outside link after the approval and before the handoff note", () => {
    const text = (
      markdownSection(readDoc("docs/dev/spec-planner/spec-planner.md"), "Approval and handoff") ?? ""
    ).replace(/\s+/g, " ");
    const link = text.indexOf("make the outside link");
    expect(link).toBeGreaterThan(text.indexOf("tasker spec-planner approve"));
    expect(link).toBeLessThan(text.lastIndexOf("write `final/handoff.md`"));
  });

  it("counts a finding with a file in the outside folder as handled", () => {
    expect(readDoc("docs/dev/shared/session-review-rounds.md").replace(/\s+/g, " ")).toContain(
      "its file is in the outside folder",
    );
  });

  it("keeps no proposal state file", () => {
    expect(readDoc("docs/dev/planner-subagent/planner-subagent.md").replace(/\s+/g, " ")).toContain(
      "The spec planner keeps no proposal state file.",
    );
  });

  it("has an exception for the outside folder in the own-worktree rule", () => {
    const rule = markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The own-worktree rule");
    expect(rule).toContain("proposals/outside-spec/");
  });
});
