/** Tests of the doc rules for a new run of a ticket planner after a forced end. */
import { describe, expect, it } from "vitest";
import { flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";
import { familyTemplateBody } from "../../helpers/prompt-templates.js";

const planner = readDoc("docs/dev/planner.md");
const paneProposals = readDoc("docs/dev/shared/pane-proposals.md");

describe("a new run after a forced end", () => {
  const section = flat(markdownSubsection(planner, "A new run after a forced end"));

  it.each([
    // The older runs and the reads
    "A run with no milestone is no older run.",
    "before it starts a planner subagent",
    "Then it reads the same files of each other older run, down to the oldest one.",
    "If several runs give the state of one item, the newest run wins.",
    "A missing file is no failed read.",
    "It starts no work that needs this read.",
    "The answers of the user from the older runs stay valid.",
    "change nothing in the folder of an older run",
    "After a restart in the same run, the session does the steps of this section again.",
    "It makes no second copy of an item.",
    // The ticket list
    "from the newest older run that has this file",
    "only from the same run folder",
    "If the own run folder and each older run have no ticket list, the session makes a new list and asks for the yes.",
    // The yes
    "In these rules, the list is the file `ticket-list.md` in the own run folder.",
    "These rules hold until the first planner subagent of the new run starts",
    "If the list has a valid yes, the session asks for no yes.",
    "If the list has a valid yes, the session writes a work record for each ticket that has none in any run.",
    "The session writes no second work record for that ticket.",
    "If the list has no valid yes, the session goes on from the reviews.",
    "If the new run changes the content of the list, the session asks the user for the yes again.",
    "the approval of the new spec counts as the yes",
    "The first planner subagent starts only after each yes that these rules ask for.",
    // The open question for the yes
    "The session does not ask such a question again as an open question.",
    "the new question for the yes takes its place",
    "the old question needs no new question",
    // The rules for the other items
    "(question-pane/question-pane.md#a-question-of-an-older-run)",
    "(shared/pane-proposals.md#the-proposals-of-an-older-run)",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("is a topic of the entry in the planner index", () => {
    const entry = /^- \[docs\/dev\/planner\.md\][\s\S]*?(?=\n- |\n\n)/m.exec(readDoc("docs/planner.md"))?.[0];
    expect(flat(entry)).toContain("a new run after a forced end");
  });

  it("limits the rule for a gap in the approved spec", () => {
    expect(flat(markdownSubsection(planner, "A gap in the approved spec"))).toContain(
      "In a new run after a forced end, this rule holds only after the first planner subagent of the run started.",
    );
  });

  it("has the link to the end with no check in the rules for a session with no milestone", () => {
    expect(flat(markdownSubsection(planner, "The ticket planner with no milestone"))).toContain(
      "ticket-planner.md#the-end-with-no-check",
    );
  });
});

describe("the record of the yes to the ticket list", () => {
  const section = flat(markdownSubsection(planner, "The ticket list"));

  it.each([
    "List hash: <sha256>",
    "Yes: run 2, tp-2.1",
    "Yes: the approval of spec planner 2",
    "If the file is missing or gives another hash, the list has no valid yes.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("leaves no gap for a list of an older run", () => {
    expect(section).not.toBe("");
    expect(section).not.toContain(
      "It also gives no rule for a list that an earlier session left after a forced end.",
    );
  });

  it("has one row in the table of the data root", () => {
    const rows = readDoc("docs/dev/code/data-root.md")
      .split("\n")
      .filter((line) => line.startsWith("|") && line.includes("ticket-planner/<n>/list-yes.md"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("planner.md#the-record-of-the-yes");
  });
});

describe("the older runs in prompt-templates/start/ticket-planner.md", () => {
  const body = flat(familyTemplateBody("start", "ticket-planner"));

  it("gives the reads and the yes of a new run before the ticket list", () => {
    const places = [
      "The `older_run_folders` field gives the absolute paths",
      "docs/dev/planner.md#the-reads-of-a-new-run",
      "docs/dev/planner.md#the-yes-in-a-new-run",
      "write a work record for each ticket that has none in any run",
      "go on with step 5",
      "Start a ticket list subagent",
    ].map((words) => body.indexOf(words));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it("says that null means no run before", () => {
    expect(body).toContain("If it is `null`, no run before exists.");
  });

  it.each([
    "Your run folder has a ticket list with a valid yes: write a work record for each ticket that has none in any run. Then go on with step 5.",
    "Your run folder has a ticket list with no valid yes: go on with step 2.",
    "Your run folder has no ticket list: start with step 1.",
  ])("has this start case: %s", (words) => {
    expect(body).toContain(words);
  });

  it("says right before the start cases that they hold after the reads of a new run", () => {
    expect(body).toContain(
      "They hold after the steps of [The reads of a new run](docs/dev/planner.md#the-reads-of-a-new-run). [The yes in a new run](docs/dev/planner.md#the-yes-in-a-new-run) gives the rules for these cases: - Your run folder has a ticket list with a valid yes",
    );
  });

  it("chooses no start step from the list of an older run", () => {
    expect(body).not.toMatch(/The list of an older run has|No older run has a ticket list/);
  });
});

describe("the proposals of an older run", () => {
  const section = flat(markdownSection(paneProposals, "The proposals of an older run"));

  it.each([
    "For each own proposal that waits, the session writes one new file in `proposals/` of its own run folder.",
    "Older item: run 1, proposals/4.md",
    "the new file keeps them",
    "The state of the newest file is the state of the item.",
    "A file of the own run folder can already name the old file. Then the session writes no second file for it.",
    "A line that the file kept from an older file also counts.",
    "each older item gets at most one new file in a run",
    "gives nothing to do",
    "It asks for no new word of the user about them.",
    "This also holds for the work record of an outside proposal.",
    "first copies the draft into `drafts/` of its own run folder",
    "change nothing in the folder of an older run",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("are not in the list at each start", () => {
    expect(flat(markdownSection(paneProposals, "The list at each start"))).toContain(
      "The files of an older run are in another folder.",
    );
  });

  it("wait for the yes of a new run", () => {
    expect(flat(markdownSubsection(paneProposals, "The wait for the ticket list"))).toContain(
      "(../planner.md#the-yes-in-a-new-run)",
    );
  });
});

describe("a question of an older run", () => {
  const section = flat(
    markdownSubsection(readDoc("docs/dev/question-pane/question-pane.md"), "A question of an older run"),
  );

  it.each([
    "asks each open question of an older run again",
    "with the next question id of its own run",
    "Older question: run 1, tp-1.4",
    "the new file keeps them",
    "If the newest question has another state than `open`, no later run asks it again.",
    "A question file of the own run folder can already name the old question. Then the session writes no second file for it.",
    "A line that the file kept from an older file also counts.",
    "each older question gets at most one new file in a run",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("leaves the rule for the yes to the ticket list to the planner doc", () => {
    expect(section).toContain(
      "An open question that asks for the yes to the ticket list is an exception, as [The yes in a new run](../planner.md#the-yes-in-a-new-run) says.",
    );
    expect(section).not.toContain("takes its place");
  });
});

describe("the older runs in the own-worktree rule", () => {
  const section = flat(markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The own-worktree rule"));

  it.each([
    "It also reads the other files of these runs",
    "It changes none of them.",
    "can copy the list from an older run",
    "ticket-planner/<n>/list-yes.md",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });
});
