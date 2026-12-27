import { describe, expect, it } from "vitest";
import { flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const planner = readDoc("docs/dev/planner.md");
const plannerSubagent = readDoc("docs/dev/planner-subagent/planner-subagent.md");

const POINTS_FILE = "ticket-planner/1/points-<number>.md";

/** Give the flat text of the section of the doc with two, three or four `#` marks. */
function sectionOf(path: string, heading: string): string {
  const doc = readDoc(path);
  return flat(markdownSection(doc, heading) ?? markdownSubsection(doc.replace(/^#### /gm, "### "), heading));
}

describe("the hold of the planned tickets", () => {
  const section = flat(markdownSubsection(planner, "The hold of the planned tickets"));

  it.each([
    "Each planned ticket holds, not only the affected ticket.",
    "The hold covers no outside proposal and no own pane proposal.",
    "HOLD: a follow up spec planner runs. Finish your draft and its reviews. Post nothing, also not after the hold ended. Return the reviewed draft in your result.",
    "says that the reviewed draft fits the approved spec",
    POINTS_FILE,
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("limits the handoff of the ticket planner", () => {
    const handoff = flat(markdownSubsection(planner, "The handoff of the ticket planner"));
    expect(handoff).toContain("only while no spec planner of its milestone is open and no");
    expect(handoff).toContain("(#the-hold-of-the-planned-tickets)");
  });

  it("keeps the approval of a returned draft", () => {
    expect(flat(markdownSubsection(plannerSubagent, "The count of reviews"))).toContain(
      "The approval of a draft that a hold returned stays, so its later post needs no new review.",
    );
  });

  it("names the points file in the own-worktree rule", () => {
    const rule = markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The own-worktree rule");
    expect(flat(rule)).toContain(POINTS_FILE);
  });

  it("names the points file in the page of the data root", () => {
    expect(readDoc("docs/dev/code/data-root.md")).toContain(POINTS_FILE);
  });
});

describe("the final report of a follow up spec planner", () => {
  const section = flat(markdownSubsection(planner, "The final report of a follow up spec planner"));

  it("sends the ack before the read of the spec", () => {
    const ack = section.indexOf("Send the ack of the final report to the pane of that spec planner.");
    expect(ack).toBeGreaterThan(-1);
    expect(section.indexOf("spec.md")).toBeGreaterThan(ack);
  });

  it.each([
    "The ack does not wait for the reconcile.",
    "go on with the next step",
    "If one read fails, do no reconcile.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });
});

describe("the close of a dropped ticket", () => {
  const CLOSE = "gh issue close <number> -R <repo> --reason 'not planned'";
  const steps = sectionOf("docs/dev/issue-post.md", "The close of a dropped ticket");

  it.each([
    "Superseded by #N.",
    "The updated spec no longer has this work.",
    "The approval of the new spec by the user covers the comment and the close.",
    "starts the close item only after that ticket has an issue number",
  ])("contains in the planner rules: %s", (words) => {
    expect(sectionOf("docs/dev/planner.md", "The close of a dropped ticket")).toContain(words);
  });

  it("gives the reads before the comment and again before the close", () => {
    let from = 0;
    for (const command of [
      "--json comments",
      "tasker task status",
      "gh issue comment <number> -R <repo> --body",
      "tasker task status",
      CLOSE,
    ]) {
      const place = steps.indexOf(command, from);
      expect(place, command).toBeGreaterThan(-1);
      from = place + command.length;
    }
  });

  it.each(["If the comment fails, the close does not run.", "the next write does not run"])(
    "contains in the issue-post rules: %s",
    (words) => {
      expect(steps).toContain(words);
    },
  );

  it("permits the close only to the issue-post subagent", () => {
    const page = "docs/dev/orchestrator/allowed-commands.md";
    const section = sectionOf(page, "The issue-post subagent");
    expect(section).toContain(CLOSE);
    const count = (text: string) => text.split("gh issue close").length;
    expect(count(flat(readDoc(page)))).toBe(count(section));
  });

  it.each([
    ["docs/dev/planner.md", "The yes to the list"],
    ["docs/dev/planner.md", "The rules for the user alone"],
    ["docs/dev/planner.md", "The review loop of a draft"],
    ["docs/dev/planner-subagent/planner-subagent.md", "A settled question"],
    ["docs/dev/planner-subagent/planner-subagent.md", "A draft that needs the user"],
    ["docs/dev/planner-subagent/planner-subagent.md", "The changed rules"],
    ["docs/dev/planner-subagent/planner-subagent.md", "The count of reviews"],
    ["docs/dev/planner-subagent/planner-subagent.md", "The order of the work on a draft"],
    ["docs/dev/planner-subagent/planner-subagent.md", "No metadata"],
    ["docs/dev/planner-subagent/planner-subagent.md", "The starter of an issue subagent"],
    ["docs/dev/shared/issues.md", "Before a post"],
    ["docs/dev/shared/issues.md", "The reads before the write"],
    ["docs/dev/issue-post.md", "A comment post"],
    ["docs/dev/issue-post.md", "The bullets of Before a post"],
    ["docs/dev/issue-post.md", "The writes of an issue-post subagent"],
  ])("has a link in %s, section %s", (path, heading) => {
    const section = sectionOf(path, heading);
    expect(section).not.toBe("");
    expect(section).toContain("#the-close-of-a-dropped-ticket)");
  });
});
