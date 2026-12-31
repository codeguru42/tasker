import { describe, expect, it } from "vitest";
import { flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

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
    "`tasker ticket-planner start` makes the folder",
    "If `report_pane_id` of the start prompt is not `null`, send the acknowledgment.",
    "only the entry of the key of the kind",
    "no fact about the three issue keys",
    "names no change",
    "A drop of a ticket is a change of the list",
    "This page gives no rule for the ticket list at these times.",
    "[The hold of the planned tickets](#the-hold-of-the-planned-tickets) gives the rule for the start of the planner subagents at these times.",
    "A remaining finding is each finding of the last review, also a finding that an earlier review gave.",
    "[The issue subagents](planner-subagent/planner-subagent.md#the-issue-subagents) defines the remaining findings.",
    "Review 3 ends the reviews. The user gets the remaining findings with the list.",
    "A dismissed finding that the last review gives again is also a remaining finding, and the question gives it with the reason of the dismissal.",
    "If no review follows a change of the user, each remaining finding stays in the question, unless the session judges that the change solves it.",
    "After review 1 or 2 with a new finding, the session starts a new ticket list subagent with all findings of that review.",
    "If an earlier subagent dismissed one of these findings, the session gives it with the reason of the dismissal. The new subagent changes the list, or it dismisses the finding again with a reason.",
    "If fewer than three reviews ran, that subagent also gets each remaining finding, and the next review follows.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("does not limit the remaining findings to the new findings of review 3", () => {
    expect(section).not.toContain("Its new findings are the remaining findings");
  });

  it("does not give only the new findings to the ticket list subagent", () => {
    expect(section).not.toContain("with the new findings");
  });

  it("does not make the folder of the ticket planner", () => {
    expect(section).not.toContain("mkdir");
  });

  it("does not wait for the milestone title", () => {
    expect(section).not.toMatch(/milestone title|wait for the title/);
  });

  it("defines no term for a later spec", () => {
    expect(section).not.toContain("later spec");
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
    "The stop of this section ends at that start.",
    "writes the words of the user with the question id into the work record of that ticket",
    "before the planner subagent of that record starts",
    "If no planner subagent of its work record started, the session records the state `ended` for that record.",
    "planner-subagent/planner-subagent.md#the-proposal-state-file",
    "The session, the user or a result of a subagent of the session can name a gap.",
    "If one message of the user names the gap and gives the decision, that message is the answer of step 3.",
    "that message is the answer of step 3. The date of the message then takes the place of the question id.",
    "If that planner subagent still runs, it goes on, and it can still post the ticket.",
    "At its result, or at a drop after its result, the session tells the user about the drop with the link of each posted issue.",
    "If that planner subagent already started, the answer is its own item with its own work record in `proposals/`.",
    "The record names the ticket and gives the words of the user with the question id.",
    "Its work record also names each earlier work record of the ticket as a match.",
    "planner-subagent/planner-subagent.md#the-wait-for-a-busy-path",
    "The drop of a ticket makes no new item.",
    "If the ticket has more than one work record, these rules hold for each of them.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("does not name only the session and its subagent as the finder of a gap", () => {
    expect(section).not.toContain("The session can find a gap itself");
  });

  it("does not leave an answer after the yes only to the next planner subagent", () => {
    expect(section).not.toContain("After the yes, the next planner subagent of the ticket");
  });

  it("does not leave an answer to a planner subagent that no rule starts", () => {
    expect(section).not.toContain("the next planner subagent of the ticket gets them");
  });
});

describe("the links to the ticket list", () => {
  it("gives one table and the denial rule in the ticket planner section", () => {
    const section = markdownSubsection(planner, "The ticket planner").replace(/\s+/g, " ");
    expect(section).toContain("(#the-ticket-list)");
    expect(section).toContain("makes no second table");
    expect(section).toContain("A subagent of the ticket list reports its denial to the ticket planner.");
    expect(section).not.toContain("it makes a needs and likely-files table");
  });

  it.each(["Then the session records the state `ended` at the drop", "(#a-gap-in-the-approved-spec)"])(
    "gives the end of a work record at a drop in the ticket planner section: %s",
    (words) => {
      const section = markdownSubsection(planner, "The ticket planner").replace(/\s+/g, " ");
      expect(section).toContain(words);
    },
  );

  it.each([
    "The drop of a ticket by the user after the yes to the ticket list",
    "a work record with no started planner subagent",
    "../planner.md#a-gap-in-the-approved-spec",
  ])("gives the end of a work record at a drop in the proposal state file section: %s", (words) => {
    const section = markdownSubsection(
      readDoc("docs/dev/planner-subagent/planner-subagent.md"),
      "The proposal state file",
    );
    expect(section.replace(/\s+/g, " ")).toContain(words);
  });

  it("defines the follow up spec planner exactly once in the glossary", () => {
    expect(readDoc("docs/dev/shared/GLOSSARY.md").split("**Follow up spec planner**")).toHaveLength(2);
  });

  it("holds each item until the yes and links the times without this order", () => {
    const section = markdownSubsection(
      readDoc("docs/dev/planner-subagent/planner-subagent.md"),
      "The count of planner subagents",
    );
    expect(section.replace(/\s+/g, " ")).toContain(
      "no item starts before the yes of the user to [the ticket list](../planner.md#the-ticket-list). That section also gives the times at which this order does not hold.",
    );
  });

  it("tries the waiting items at the yes and at the end of the stop for a gap", () => {
    const section = markdownSubsection(
      readDoc("docs/dev/planner-subagent/planner-subagent.md"),
      "The wait for a busy path",
    );
    expect(section.replace(/\s+/g, " ")).toContain(
      "It also tries them at the yes of the user to [the ticket list](../planner.md#the-ticket-list). If the spec stays, it also tries them at the end of the stop of [A gap in the approved spec](../planner.md#a-gap-in-the-approved-spec).",
    );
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

describe("the file, the models and the reads of the ticket list", () => {
  it.each(["ticket-planner/<n>/ticket-list.md", "ticket list subagent"])("names the writer of the file: %s", (words) => {
    const section = markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The own-worktree rule");
    expect(section.replace(/\s+/g, " ")).toContain(words);
  });

  it("lets the subagents of the list read the spec with the commands of the ticket planner", () => {
    const section = markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The own-worktree rule");
    expect(section.replace(/\s+/g, " ")).toContain(
      "Both kinds of ticket list subagents read the approved spec and the handoff note with the commands of the milestone planner.",
    );
  });

  it("gives the initial name and no path of the spec in the prompt of a subagent of the list", () => {
    expect(planner.replace(/\s+/g, " ")).toContain(
      "The prompt gives the initial name and no path of the spec or of the handoff note.",
    );
  });

  it("has one row for the file in the table of the data root", () => {
    const rows = readDoc("docs/dev/code/data-root.md")
      .split("\n")
      .filter((line) => line.startsWith("|") && line.includes("ticket-planner/<n>/ticket-list.md`"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("planner.md#the-ticket-list");
  });

  it.each([
    ["ticket-list", "ticket list subagent"],
    ["ticket-list-review", "ticket list review subagent"],
  ])("names the ticket list in the row of the key %s", (key, words) => {
    const row = readDoc("docs/config.md")
      .split("\n")
      .find((line) => line.startsWith(`| \`${key}\` `));
    expect(row).toContain(words);
  });

  it("does not name the ticket list in the row of the key issue-review", () => {
    const rows = readDoc("docs/config.md")
      .split("\n")
      .filter((line) => line.startsWith("| `issue-review` "));
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toContain("ticket list");
  });

  it.each([
    "A ticket list subagent uses the key `ticket-list`.",
    "A ticket list review subagent uses the key `ticket-list-review`.",
  ])("says in the configuration page: %s", (words) => {
    expect(readDoc("docs/config.md").replace(/\s+/g, " ")).toContain(words);
  });

  it("does not give the key issue-review to a ticket list review subagent in the configuration page", () => {
    expect(readDoc("docs/config.md").replace(/\s+/g, " ")).not.toContain(
      "also sets them for a ticket list review subagent",
    );
  });

  it("passes the planner subagent list of the ticket planner only to its planner subagents", () => {
    const text = readDoc("docs/dev/orchestrator/allowed-commands.md").replace(/\s+/g, " ");
    expect(text).toContain("only to its planner subagents");
    expect(text).toContain("ticket list review subagent");
  });

  it("names the subagents of the list in the covered sessions", () => {
    const section = markdownSubsection(readDoc("docs/dev/shared/doc-reads.md"), "The covered sessions");
    expect(section.replace(/\s+/g, " ")).toContain("ticket list subagent");
  });
});

describe("the reviews of the ticket list in a handoff", () => {
  const section = flat(markdownSection(readDoc("docs/dev/shared/handoff.md"), "The items of a handoff file"));

  it.each([
    "If the ticket list of a ticket planner of either kind has no [valid yes](../planner.md#the-record-of-the-yes), one item for [the reviews of the list](../planner.md#the-reviews-of-the-list).",
    "The item gives the review count (0 for none) and the findings of each review, with the reason of each dismissal.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });
});
