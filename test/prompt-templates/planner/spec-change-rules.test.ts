import { describe, expect, it } from "vitest";
import { flat, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const planner = readDoc("docs/dev/planner.md");
const plannerSubagent = readDoc("docs/dev/planner-subagent/planner-subagent.md");

const POINTS_FILE = "ticket-planner/1/points-<number>.md";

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
