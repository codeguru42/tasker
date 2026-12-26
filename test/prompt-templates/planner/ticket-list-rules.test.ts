import { describe, expect, it } from "vitest";
import { markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const planner = readDoc("docs/dev/planner.md");

describe("the rules of the ticket list", () => {
  const section = markdownSubsection(planner, "The ticket list").replace(/\s+/g, " ");

  it.each([
    "ticket-list.md",
    "ticket-list-review.md",
    "issue-subagents.md#the-blocked-by-links",
    "out of the milestone",
    "at most three reviews",
    "no fourth review starts",
    "only after the yes of the user to the list",
    "changes no rule for a post",
    "is no review, and it does not count",
    "These cases are a failed start",
    "mkdir -p",
    "only the entry of the key of the kind",
    "no fact about the three issue keys",
    "names no change",
    "A drop of a ticket is a change of the list",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("gives the list, the reviews, the yes and the planner subagents in this order", () => {
    const places = [
      "Start a ticket list subagent",
      "Run the reviews",
      "Show the list to the user",
      "Start the planner subagents",
    ].map((words) => section.indexOf(words));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });
});

describe("the rules of a gap in the approved spec", () => {
  const section = markdownSubsection(planner, "A gap in the approved spec").replace(/\s+/g, " ");

  it.each([
    "never edits the spec",
    "Stop the planning",
    "own question pane",
    "follow up spec planner",
    "the stop ends at the answer that decides the point",
    "The stop goes on",
    "question id",
    "out of the milestone",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });
});

describe("the links to the ticket list", () => {
  it("gives one table and the denial rule in the M32 ticket planner section", () => {
    const section = markdownSubsection(planner, "The M32 ticket planner").replace(/\s+/g, " ");
    expect(section).toContain("(#the-ticket-list)");
    expect(section).toContain("makes no second table");
    expect(section).toContain("A subagent of the ticket list reports its denial to the ticket planning session.");
    expect(section).not.toContain("it makes a needs and likely-files table");
  });

  it("defines the follow up spec planner exactly once in the glossary", () => {
    expect(readDoc("docs/dev/shared/GLOSSARY.md").split("**Follow up spec planner**")).toHaveLength(2);
  });

  it("names the ticket list in the planner index", () => {
    const entry = readDoc("docs/planner.md")
      .split("\n- ")
      .find((item) => item.startsWith("[docs/dev/planner.md]"));
    expect(entry?.replace(/\s+/g, " ")).toContain("ticket list");
  });

  it("links the ticket list from the rules of the blocked-by links", () => {
    const section = markdownSection(readDoc("docs/dev/issue-subagents.md"), "The blocked-by links");
    expect(section?.replace(/\s+/g, " ")).toContain("planner.md#the-ticket-list");
  });
});
