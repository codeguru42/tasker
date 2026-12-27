import { describe, expect, it } from "vitest";
import { flat, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const planner = readDoc("docs/dev/planner.md");

describe("the rules of a ticket planner with no milestone", () => {
  const subsection = markdownSubsection(planner, "The ticket planner with no milestone");
  const section = flat(subsection);

  it.each([
    "#### The rules that hold",
    "#### The request",
    "#### The number of the tickets",
    "#### The yes and the posts",
  ])("has the part: %s", (heading) => {
    expect(subsection.split("\n")).toContain(heading);
  });

  it.each([
    "For its planner subagents, its question pane and its reports, the session follows the rules of the ticket planner of a milestone.",
    "A rule that needs a spec, a spec planner or a milestone does not hold for it.",
    "The rules for a pane proposal file stay as they are.",
    "The session works out the request with the user in its question pane.",
    "The session writes the worked-out request to `request.md` in its run folder.",
    "If the list has 1 to 3 tickets, the session goes on.",
    "If the list has 4 tickets, the session asks the user in its question pane whether to go on or to start a spec planner.",
    "If the user wants a spec planner, the session stops.",
    "If the list has 5 or more tickets, the session stops.",
    "If the list changes before the yes, the new number of tickets decides.",
    "At the stop, the session posts nothing.",
    "It tells the user to start a spec planner with another name.",
    "The row of the session keeps the old name, so a ticket planner of a milestone cannot start with that name.",
    "The session starts a planner subagent for a ticket of the list only after the yes of the user to the list.",
    "The yes to the list also answers the question about the kinds of GitHub objects.",
    "The yes changes no other rule for a post.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it.each([
    "#the-m32-ticket-planner",
    "#the-ticket-list",
    "#the-yes-to-the-list",
    "#the-escape-hatch",
    "#the-rules-for-the-user-alone",
  ])("links to %s", (anchor) => {
    expect(section).toContain(`](${anchor})`);
  });

  it("does not say that the later work has no rule", () => {
    expect(section).not.toContain("This page gives no rule for the later work on the request");
  });
});

describe("the other rules for a ticket planner with no milestone", () => {
  it.each(["The ticket list", "A gap in the approved spec"])("names the session in the section: %s", (heading) => {
    expect(flat(markdownSubsection(planner, heading))).toContain("ticket planner with no milestone");
  });

  it("has one row for the request file in the table of the data root", () => {
    const rows = readDoc("docs/dev/code/data-root.md")
      .split("\n")
      .filter((line) => line.startsWith("|") && line.includes("ticket-planner/1/request.md`"));
    expect(rows).toHaveLength(1);
  });

  it("names the request file in the own-worktree rule", () => {
    const section = markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The own-worktree rule");
    expect(flat(section)).toContain("request.md");
  });
});
