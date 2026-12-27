import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { outsideSpecLinkLayout } from "../../../src/store/layout.js";
import { markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";
import { familyTemplateBody } from "../../helpers/prompt-templates.js";
import { useTempDir } from "../../helpers/temp.js";

const ruleDoc = "docs/dev/shared/pane-proposals.md";

/** Give the subsection of the doc at the path, with one space in place of each run of white space. */
const subsection = (path: string, heading: string) => markdownSubsection(readDoc(path), heading).replace(/\s+/g, " ");

describe("the outside folder and the outside link", () => {
  const text = () => subsection(ruleDoc, "The outside folder and the outside link");

  it.each(["proposals/outside-spec/", "no list file and no state file", "before it writes its handoff note"])(
    "gives the rule: %s",
    (words) => {
      expect(text()).toContain(words);
    },
  );

  it.each([
    "The spec planner makes the outside link after each approval of its spec and before it writes its handoff note.",
    "A forced end makes no outside link.",
    "Until the outside link exists, it writes no handoff note and does not run `tasker spec-planner end`.",
  ])("makes the outside link after each approval and not at a forced end: %s", (words) => {
    expect(text()).toContain(words);
  });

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

  it("counts a finding with a change in the spec as handled", () => {
    expect(readDoc("docs/dev/shared/session-review-rounds.md").replace(/\s+/g, " ")).toContain(
      "a finding is also handled when its change is in the spec. It is also handled when its file is in the outside folder.",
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

  it("lets a hold win over a correct outside link", () => {
    const text = section("The end of the work of the spec planner");
    const hold = text.indexOf("keeps a pane proposal with no file");
    expect(hold).toBeGreaterThan(-1);
    expect(text.indexOf("link leads to the outside folder")).toBeGreaterThan(hold);
    expect(text).toContain("This case wins over the case of a correct link.");
    expect(text).toContain("No hold keeps such a pane proposal, and the link leads to the outside folder.");
  });

  it.each([
    "The link is missing. If no write of it failed, the spec planner makes it with the steps of",
    "Then it runs `readlink` again.",
    "If a write of the link fails, the spec planner does not run the command.",
  ])("makes a missing outside link before the end command: %s", (words) => {
    expect(section("The end of the work of the spec planner")).toContain(words);
  });
});

describe("the end of the work of the ticket planner", () => {
  const heading = "The end of the work of the ticket planner";
  const text = () => (markdownSection(readDoc(ruleDoc), heading) ?? "").replace(/\s+/g, " ");

  it.each([
    "A waiting file in the folder `proposals/` of the ticket planner blocks `tasker ticket-planner end`.",
    "A waiting file behind an outside link also blocks the command.",
    "a spec planner that the user gave up",
    "(../../../skills/tasker/references/ticket-planner.md#the-checks-of-the-end)",
  ])("says which files block the end command: %s", (words) => {
    expect(text()).toContain(words);
  });

  it("asks the user for the drop before it records the state", () => {
    const question = text().indexOf("asks the user for the drop");
    expect(question).toBeGreaterThan(-1);
    expect(text().indexOf("records the state `dropped`")).toBeGreaterThan(question);
  });

  it("drops the files of a forced end with no question and asks in each other case", () => {
    const forced = text().indexOf(
      "After a forced end of that spec planner, the steps of [The states of the outside proposals](#the-states-of-the-outside-proposals) record the state `dropped` for each file with no question.",
    );
    expect(forced).toBeGreaterThan(-1);
    expect(text().indexOf("In each other case, the ticket planner asks the user for the drop")).toBeGreaterThan(forced);
  });

  it("names no flag of the end command", () => {
    expect(text()).not.toBe("");
    expect(text()).not.toMatch(/--[a-z]/);
  });

  it("comes right after the end of the work of the spec planner", () => {
    const headings = readDoc(ruleDoc)
      .split("\n")
      .filter((line) => line.startsWith("## "));
    const before = headings.indexOf("## The end of the work of the spec planner");
    expect(headings[before + 1]).toBe(`## ${heading}`);
  });
});

describe("the states of the outside proposals", () => {
  it.each([
    "../outside-spec/2/4.md",
    "is a new file",
    "each outside link that exists",
    "`waiting`",
    "`posted`",
    "`dropped`",
    "`duplicate`",
    "`in spec`",
    "keep `waiting` for that file",
    "the row of the newest run wins",
    "writes no row",
    "missing or empty",
    "need no word of the user",
    "drops the question as moot",
    "After a forced end, it leaves the draft with no post.",
    "A forced end of a spec planner counts as the word of the user for its open outside proposals.",
    "An open outside proposal has no row, or it has the state `waiting`.",
  ])("gives the rule: %s", (words) => {
    expect(subsection(ruleDoc, "The states of the outside proposals")).toContain(words);
  });

  it("drop the files of a forced end before the compare of the waiting files", () => {
    const text = subsection(ruleDoc, "The states of the outside proposals");
    const drop = text.indexOf("Record `dropped` for each waiting file of a spec planner with a forced end.");
    expect(drop).toBeGreaterThan(text.indexOf("Add a row with the state `waiting` for each new file."));
    expect(text.indexOf("Compare the waiting files of all spec planners.")).toBeGreaterThan(drop);
  });

  it.each(["`posted`", "`dropped`", "`duplicate`", "`in spec`", "#the-states-of-the-outside-proposals"])(
    "stand in the rules of the proposal state file: %s",
    (words) => {
      expect(
        subsection("docs/dev/planner-subagent/planner-subagent.md", "The proposal state file"),
      ).toContain(words);
    },
  );

  it("let a later run read the state file of each earlier run", () => {
    expect(subsection("docs/dev/shared/limits.md", "The own-worktree rule")).toContain(
      "the state file of each earlier run",
    );
  });

  it("change and delete no outside proposal file", () => {
    expect(subsection(ruleDoc, "The end of a file")).toContain(
      "No session changes or deletes an outside proposal file",
    );
  });

  it.each([
    "right before the `/session-review` rounds at the end of its work",
    "does [the work on that outside proposal](#the-work-on-an-outside-proposal) before the rounds",
    "right before it writes its handoff file",
    "after the session did these steps for the last time",
  ])("gives the later times of the steps and their limit: %s", (words) => {
    expect(subsection(ruleDoc, "The states of the outside proposals")).toContain(words);
  });

  it("are found again before the item of a handoff", () => {
    const section = markdownSection(readDoc(ruleDoc), "The wait and the item before a handoff") ?? "";
    const text = section.replace(/\s+/g, " ");
    expect(text).toContain("](#the-states-of-the-outside-proposals)");
    expect(text).toContain("starts no planner subagent for a new row");
  });

  it("are found again before the rounds of the ticket planning session", () => {
    expect(readDoc("docs/dev/shared/session-review-rounds.md").replace(/\s+/g, " ")).toContain(
      "Right before its rounds, an M32 ticket planning session does the steps of [The states of the outside proposals](pane-proposals.md#the-states-of-the-outside-proposals)",
    );
  });

  it.each([
    "right before the `/session-review` rounds at the end of your work",
    "right before you write your handoff file",
    "(docs/dev/shared/pane-proposals.md#the-states-of-the-outside-proposals) gives the rules",
  ])("have the later times in the start template: %s", (words) => {
    expect(familyTemplateBody("start", "ticket-planner").replace(/\s+/g, " ")).toContain(words);
  });
});

describe("the work on an outside proposal", () => {
  it.each([
    "writes nothing through the outside link",
    "The first text line after the field `File kind` names the outside proposal with its id.",
    "starts no second planner subagent",
    "while a question about it is open",
    "only with that draft",
    "records `posted`",
    "only after the user agrees to the drop",
    "agrees to the drop, or after a forced end of the spec planner.",
    "outside proposal of spec planner <n>",
    "holds the picked milestone, or `none`, for each draft of a new issue",
    "never writes `none` in place of an absent value",
    "This `scope` holds no milestone title.",
    "the draft path, the milestone of the draft, each question and each answer",
    "An answer of the user can give a milestone for a draft of a new issue",
    "This value replaces the picked value.",
    "The session writes it before the next planner subagent starts.",
    "If a later result names the full title, the session replaces the value of the user with this title.",
  ])("gives the rule: %s", (words) => {
    expect(subsection(ruleDoc, "The work on an outside proposal")).toContain(words);
  });

  it("skips its work record at a restart with no handoff file", () => {
    const section = markdownSection(readDoc(ruleDoc), "A restart with no handoff file") ?? "";
    expect(section.replace(/\s+/g, " ")).toContain("The session skips such a work record");
  });

  it("keeps the draft paths out of the outside proposal file", () => {
    expect(
      subsection("docs/dev/planner-subagent/planner-subagent.md", "The wait for a busy path"),
    ).toContain("never writes them into the outside proposal file");
  });

  it("belongs to the M32 ticket planner and has its own scope", () => {
    const section = subsection("docs/dev/planner.md", "The M32 ticket planner");
    expect(section).toContain("shared/pane-proposals.md#the-outside-proposals");
    expect(section).toContain("does not hold for an outside proposal");
  });

  it("keeps its work record open after a result with a question", () => {
    expect(subsection(ruleDoc, "The work on an outside proposal")).toContain(
      "wins over the rule that a work record ends at the result of its planner subagent",
    );
  });

  it.each([
    ["docs/dev/planner.md", "The M32 ticket planner", "shared/pane-proposals.md"],
    ["docs/dev/planner-subagent/planner-subagent.md", "The proposal state file", "../shared/pane-proposals.md"],
  ])("is an exception to the end of a work record in %s", (path, heading, target) => {
    expect(subsection(path, heading)).toContain(
      `The work record of an outside proposal is an exception. [The work on an outside proposal](${target}#the-work-on-an-outside-proposal) says when it ends, and that rule wins.`,
    );
  });
});
