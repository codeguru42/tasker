import { describe, expect, it } from "vitest";
import { flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const planner = readDoc("docs/dev/planner.md");
const plannerSubagent = readDoc("docs/dev/planner-subagent/planner-subagent.md");

const POINTS_FILE = "ticket-planner/<n>/points-<number>.md";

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
    "(planner-subagent/planner-subagent.md#the-result)",
    "(planner-subagent/planner-subagent.md#a-draft-that-needs-the-user). If the new spec changes the ticket, the item with the answer also gives this change.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("gives the facts for the later post of a returned draft", () => {
    const result = sectionOf("docs/dev/planner-subagent/planner-subagent.md", "The result");
    for (const fact of [
      "The path of the draft file.",
      "The path of the last report of its issue-draft subagent.",
      "For a change of an open issue, the issue key and the start hash.",
      "Each blocked-by link of the draft, with its reason.",
    ]) {
      expect.soft(result).toContain(fact);
    }
  });

  it("limits the handoff of the ticket planner", () => {
    const handoff = flat(markdownSubsection(planner, "The handoff of the ticket planner"));
    expect(handoff).toContain("only while no spec planner of its milestone is open and no");
    expect(handoff).toContain("(#the-hold-of-the-planned-tickets)");
  });

  it("keeps the ticket planner from its end steps", () => {
    const end = sectionOf("docs/dev/planner.md", "The end of the ticket planner");
    const lastCondition = end.indexOf("No question is open.");
    expect(lastCondition).toBeGreaterThan(-1);
    const limit = end.indexOf(
      "During [the hold of the planned tickets](#the-hold-of-the-planned-tickets), the planned tickets wait, so the second condition is not true.",
    );
    expect(limit).toBeGreaterThan(lastCondition);
    expect(limit).toBeLessThan(end.indexOf("When the ticket planner meets the three conditions"));
  });

  it("gives the reviewed draft to the planner subagent of a change", () => {
    const step = /If the draft does not fit.*?New reviews follow\./.exec(section)?.[0];
    expect(step).toContain("(planner-subagent/planner-subagent.md#the-result)");
    expect(step).toContain("The planner subagent then changes the reviewed draft.");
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
    expect(section.indexOf("tasker spec-planner show-spec")).toBeGreaterThan(ack);
  });

  it("links the rules of the ack before the read of the spec", () => {
    const link = section.indexOf("(#the-ack-of-a-final-report)");
    expect(link).toBeGreaterThan(-1);
    expect(section.indexOf("tasker spec-planner show-spec")).toBeGreaterThan(link);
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
    "only after that ticket has an issue number. Each other open planned ticket with a blocked-by link to the dropped ticket must then also have a blocked-by link to `#N`.",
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

describe("the reconcile", () => {
  const section = sectionOf("docs/dev/planner.md", "The reconcile");
  const FREE_FILE = "no draft, no issue and no running planner subagent";

  it.each([
    "The approval of the new spec by the user covers each add, change and close of a planned ticket.",
    FREE_FILE,
    "a blocked-by link to it",
    "makes the follow-on ticket with no question",
    "needs no go of the user",
    "sessions.ticket-planner.maxPlannerSubagents",
    "(#the-order-of-the-work)",
    "It then decides what action to take. This judgment is open on purpose.",
    "If the read of a proposal file fails, no planner subagent starts for it.",
    "The new spec can change a ticket with a returned draft. The steps for a returned draft in [The hold of the planned tickets](#the-hold-of-the-planned-tickets) then give its one start.",
    "starts no second planner subagent, also for a draft that arrives after the hold",
    "Compare each planned ticket and its blocked-by links with the new spec. A new or changed link is a change of the ticket, also with the same text.",
    "never changes the title or the body of such an issue, and it never closes the issue.",
    "Such an issue can still get a new blocked-by link itself, as [The reads before the write](shared/issues.md#the-reads-before-the-write) says.",
    "| An open issue with a task | The issue stays. A follow-on ticket gets a change of the title or the body. A new blocked-by link goes on the issue itself. |",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("writes the state of the covered files before it starts the planner subagents", () => {
    const state = section.indexOf("`in spec`");
    expect(state).toBeGreaterThan(-1);
    expect(section.indexOf("sessions.ticket-planner.maxPlannerSubagents")).toBeGreaterThan(state);
  });

  it("limits the covered outside proposals to files with no started work", () => {
    expect(sectionOf("docs/dev/shared/pane-proposals.md", "The states of the outside proposals")).toContain(FREE_FILE);
  });

  it.each(["No drop with no word of the user", "The list at each start", "A start after a handoff"])(
    "names the state of a covered pane proposal in the section %s",
    (heading) => {
      expect(sectionOf("docs/dev/shared/pane-proposals.md", heading)).toContain("`in spec`");
    },
  );

  it("gives the state of a covered own pane proposal in the page of the planner subagent", () => {
    const states = sectionOf("docs/dev/planner-subagent/planner-subagent.md", "The proposal state file");
    expect(states).toMatch(/own pane proposal[^.]{0,120}`in spec`|`in spec`[^.]{0,120}own pane proposal/);
    expect(states).toContain("#the-reconcile)");
  });

  it.each([
    ["docs/dev/planner.md", "The ticket planner"],
    ["docs/dev/planner.md", "Wrong text of an open issue"],
    ["docs/dev/planner.md", "The wait for a report"],
    ["docs/dev/planner.md", "The post of a draft"],
    ["docs/dev/planner.md", "The escape hatch"],
    ["docs/dev/planner.md", "The rules for the user alone"],
    ["docs/dev/planner-subagent/planner-subagent.md", "A draft that needs the user"],
    ["docs/dev/planner-subagent/planner-subagent.md", "A settled question"],
  ])("has a link in %s, section %s", (path, heading) => {
    const text = sectionOf(path, heading);
    expect(text).not.toBe("");
    expect(text).toContain("#the-reconcile)");
  });

  it("has a link in the bullet about the choices that the session decides", () => {
    const doc = readDoc("docs/dev/shared/working-with-the-user.md");
    // The bullet ends at the next bullet or heading at the start of a line.
    const bullet = /^- The user can let the session decide[\s\S]*?(?=\n- |\n#|$(?![\s\S]))/m.exec(doc)?.[0];
    expect(bullet).toContain("The mode holds for the session that got it");
    expect(bullet).toContain("#the-reconcile)");
  });
});

// Acceptance case 13
describe("the forced end of a follow up spec planner", () => {
  const section = sectionOf("docs/dev/planner.md", "The hold of the planned tickets");

  it.each([
    "tasker spec-planner end --force",
    "The hold ends, and no reconcile runs.",
    "No final report arrives.",
    "The next question is then about a planned ticket",
    "This is a forced end",
    "(#the-ticket-planner)",
    "The ticket planner learns of the forced end from the user.",
    "The gap is still open, so the ticket planner asks the user how to settle the gap.",
    "Each planned ticket that the gap affects waits for the answer",
    "(#a-gap-in-the-approved-spec)",
    "A returned draft of such a ticket also waits.",
    "Each other planned ticket starts again with its present text.",
    "posts as step 2 says, with no compare.",
    "with no compare. The other start rules hold, for example the wait for [the yes to the list](#the-yes-to-the-list).",
    "the follow up spec planner got a forced end before the approval of its spec.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("uses the term of the forced end", () => {
    expect(section).not.toContain("forced stop");
  });
});

describe("the two groups of the questions of the ticket planner", () => {
  const PAGE = "docs/dev/question-pane/question-pane.md";
  const start = sectionOf(PAGE, "Start");

  it.each([
    "If no hold runs, group 1 comes first.",
    "During the hold, group 2 comes first.",
    "Inside a group, the queue order and the skip rules stay.",
    "The milestone planner judges the group of each question. This judgment is open on purpose.",
    "from the text of the question file",
  ])("contains: %s", (words) => {
    expect(start).toContain(words);
  });

  // Acceptance case 11
  it("gives an example in which the hold changes the next question", () => {
    const during = start.indexOf("question 5 comes next");
    expect(during).toBeGreaterThan(-1);
    expect(start.indexOf("question 4 comes next")).toBeGreaterThan(during);
  });

  it.each(["The question file", "Close and continue"])("names the groups in the section %s", (heading) => {
    const section = sectionOf(PAGE, heading);
    expect(section).toContain("two groups");
    expect(section).toContain("(#start)");
  });

  it("names the groups in the row of the state table for an automatic start", () => {
    const row = readDoc(PAGE)
      .split("\n")
      .find((line) => line.startsWith("|") && line.includes("The conditions of an automatic start hold"));
    expect(row).toContain("two groups");
    expect(row).toContain("(#start)");
  });

  it("links the order of the questions in the section of the ticket planner", () => {
    expect(sectionOf("docs/dev/planner.md", "The ticket planner")).toContain("(question-pane/question-pane.md#start)");
  });
});
