/** Tests of the doc rules for the start of the new session of a ticket planner after a handoff. */
import { describe, expect, it } from "vitest";
import { filesUnder, flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";
import { familyTemplateBody } from "../../helpers/prompt-templates.js";
import { rulesOf } from "../../helpers/prompts.js";

const planner = readDoc("docs/dev/planner.md");
const handoff = readDoc("docs/dev/shared/handoff.md");
// Prettier removes the spaces inside a code span of a doc, so the docs name them in words.
const LINE_BREAK = "the word `LINE-BREAK` with one space on each side";

describe("the start after a handoff", () => {
  const text = markdownSubsection(planner, "The start after a handoff");
  const section = flat(text);

  it("stands right after the handoff of the ticket planner", () => {
    const headings = planner.split("\n").filter((line) => line.startsWith("### "));
    expect(headings[headings.indexOf("### The handoff of the ticket planner") + 1]).toBe("### The start after a handoff");
  });

  it("gives the start steps in their order", () => {
    const steps = [
      "1. Do the start reads.",
      "Then do [The check of the handoff folder](shared/handoff.md#the-check-of-the-handoff-folder).",
      "2. Take the own name from the field `own_name`.",
      "Then send the ack.",
      "3. List the pane proposal files of `proposals/` in the run folder.",
      "Right after the list, read the handoff file.",
      "Then do the other steps of [The list at each start](shared/pane-proposals.md#the-list-at-each-start) and [A start after a handoff](shared/pane-proposals.md#a-start-after-a-handoff).",
      "Start no planner subagent yet.",
      "4. If `decisions/` or `questions/question-states.md` is missing in the run folder, report the missing path in the tab.",
      "Do not make it.",
      "5. For a milestone planner, do [The reads of a new run](#the-reads-of-a-new-run).",
      "Then read the approved spec and its handoff note.",
      "After both reads succeed, do the steps of [The states of the outside proposals](shared/pane-proposals.md#the-states-of-the-outside-proposals).",
      "6. Sort the kept findings, as [The kept findings](#the-kept-findings) says.",
      "7. Go on with the work.",
      "Only now can the session start a planner subagent, a ticket list subagent or a ticket list review subagent.",
      "This limit also holds for the planner subagent of a waiting pane proposal file.",
      "The limit does not hold for the subagents of a question pane: the opener subagent, the reuse subagent and the write subagent.",
      "[Terms](question-pane/question-pane.md#terms) defines them.",
    ];
    const places = steps.map((step) => section.indexOf(step));
    expect(steps.filter((_step, index) => places[index] === -1)).toEqual([]);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it.each([
    // The fields and the handoff file
    "If `milestone_slug` is `null`, the session is a ticket set planner.",
    "If `milestone_slug` has a value, the session is a milestone planner.",
    "The handoff file gives the work.",
    "The session does no step again that the file gives as done.",
    "The session quotes the initial name as one shell argument, also with a single quote in it.",
    "The configuration gives `remote`, the limits and `question`.",
    "The start values give the subagents.",
    // The ack
    "prompt-templates/planner/ticket-planner-ack.md",
    "prompt-templates/planner/ticket-planner-no-milestone-ack.md",
    "`<scripts_dir>/send-pane-message.js`",
    `The session replaces each newline of the ack with ${LINE_BREAK}.`,
    "If `report_pane_id` is `null`, the session sends no ack and goes on with the next step.",
    "If `HERDR_PANE_ID` is empty, the session reports this in its tab, sends no ack and goes on with the next step.",
    "If the send fails, the session reports the command and the error in its tab.",
    // The reads of a milestone planner
    'tasker spec-planner show-spec <initial name> --repo <repo key>',
    'tasker spec-planner show-handoff <initial name> --repo <repo key>',
    "An exit code other than 0 is a failed read.",
    "If a tool call cuts an output, the session reads the rest in parts.",
    "The session reports a failed read with its command and its error.",
    "A failed read blocks the ticket work.",
    "The session does not read `spec.md` or `handoff.md` in the folder of `final_path`.",
    "For the field `older_run_folders`, [A new run after a forced end](#a-new-run-after-a-forced-end) gives the rules.",
    // The place to go on of a milestone planner
    "[The ticket list](#the-ticket-list)",
    "[The yes in a new run](#the-yes-in-a-new-run)",
    "A milestone planner goes on at the first step that is not done.",
    "The handoff file names the done steps.",
    // The work of a ticket set planner
    "The name is stored, so the session does not run `tasker ticket-planner name`.",
    "The old session has the request, so the session does not wait for a request of the user.",
    "If `request.md` is in the run folder, it holds the worked-out request, as [The request](#the-request) says.",
    "A ticket set planner goes on at the first of these steps that is not done.",
    "If the user aborts the work, follow [The abort of the work](#the-abort-of-the-work).",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("gives the work steps of the first start prompt of a ticket set planner", () => {
    const steps = rulesOf(familyTemplateBody("start", "ticket-planner-no-milestone")).map((step) =>
      step.replaceAll("(docs/dev/planner.md#", "(#"),
    );
    expect(steps).toHaveLength(7);
    expect(rulesOf(text).slice(-7)).toEqual(steps);
  });

  it("links to a section that gives the order of the older runs and the meaning of null", () => {
    expect(section).toContain("(#a-new-run-after-a-forced-end)");
    const olderRuns = flat(markdownSubsection(planner, "A new run after a forced end"));
    expect(olderRuns).toContain("gives the folder of each older run, one on each line and the newest first.");
    expect(olderRuns).toContain("If the field is `null`, no older run exists");
  });
});

describe("the follow up spec planner at a gap in the approved spec", () => {
  const text = markdownSubsection(planner, "A gap in the approved spec");
  const section = flat(text);

  it("gives the full command", () => {
    expect(text).toContain(
      'tasker spec-planner start <initial name> --repo <repo key> --points <points file> --new-tab --report-to "$HERDR_PANE_ID"',
    );
  });

  it.each([
    "If `HERDR_PANE_ID` is empty, the milestone planner reports this in its tab and does not run the command.",
    "After a start error, do not run the command again at once.",
    "First do the check before a retry that [Start in a new tab](../../skills/tasker/references/spec-planner.md#start-in-a-new-tab) gives.",
    "The ack of the follow up spec planner starts with `SPEC-PLANNER: ACK.` and gives its own name and its pane ID.",
    "The ack proves the start, also after a start error of the command.",
    "The ack is not the final report.",
    "The milestone planner keeps its own session open.",
    `In the final report, the milestone planner restores each newline from ${LINE_BREAK}.`,
    "[The final report of a follow up spec planner](#the-final-report-of-a-follow-up-spec-planner)",
    "If the read of the spec or of the handoff note fails after that report, the ticket work waits from that read.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });
});

describe("the rules at a gap for a ticket set planner", () => {
  const section = flat(markdownSubsection(planner, "A gap in the approved spec"));

  it.each([
    // The rules that do not hold
    "For a ticket set planner, the rule above does not hold.",
    "The stop of the planning, the three steps at a gap and the follow up spec planner also do not hold.",
    "[The request](#the-request) gives its steps for a missing point.",
    // The rules that hold
    "After a valid yes, these rules of this section hold for a ticket set planner:",
    "- For an approved [kept finding](#the-kept-findings) that changes a ticket, the rules for an answer after the yes. They give the work record for the words of the user.",
    "- For the item of such an answer, the rules for its start, its matches and its state.",
    "- For a ticket that the user drops, the rules for the drop.",
    "- For a change of the list from such an answer or drop, the rule that it needs no new review and no new yes.",
  ])("contain: %s", (words) => {
    expect(section).toContain(words);
  });
});

describe("the role index of the ticket planner", () => {
  const index = readDoc("docs/planner.md");
  const startDocs = flat(index.split("\n\n").find((part) => part.startsWith("The start docs of the planner are")));

  it.each([
    "[docs/dev/question-pane/question-pane.md](dev/question-pane/question-pane.md)",
    "[docs/dev/planner-subagent/planner-subagent.md](dev/planner-subagent/planner-subagent.md)",
  ])("names the start doc %s", (link) => {
    expect(startDocs).toContain(link);
  });

  it("links to the start steps after a handoff", () => {
    expect(flat(index)).toContain("[The start after a handoff](dev/planner.md#the-start-after-a-handoff)");
  });
});

describe("the handoff doc for a ticket planner", () => {
  const LINK = "[The start after a handoff](../planner.md#the-start-after-a-handoff)";
  const check = flat(markdownSection(handoff, "The check of the handoff folder"));
  const items = flat(markdownSection(handoff, "The items of a handoff file"));

  it("gives the time of the folder check", () => {
    expect(check).toContain(
      `A new ticket planner does this check right after its start reads and before the ack, as ${LINK} says.`,
    );
  });

  it("gives the file of the first message", () => {
    expect(check).toContain(
      "For a new ticket planner, the field `session_handoff_path` of the start prompt gives the file of the first message.",
    );
  });

  it("takes the numbered steps of a ticket set planner from the start after a handoff", () => {
    expect(items).toContain(`The numbered steps of ${LINK} give these steps.`);
    expect(items).not.toContain("The numbered steps of its start prompt");
  });

  it("has an item for the done steps of a milestone planner", () => {
    expect(items).toContain(
      "- For a milestone planner, the done steps of [The ticket list](../planner.md#the-ticket-list) or of [The yes in a new run](../planner.md#the-yes-in-a-new-run).",
    );
  });
});

describe("the handoff files of a ticket planner", () => {
  const file = flat(markdownSection(handoff, "The handoff file"));
  const items = flat(markdownSection(handoff, "The items of a handoff file"));
  const check = flat(markdownSection(handoff, "The check of the handoff folder"));

  it.each([
    "A ticket planner of each kind and an orchestrator write the handoff file `<number>.md` in their own handoff folder.",
    "The own handoff folder of a ticket planner is `handoffs/` of its run folder.",
    "Before the write, the old session makes this folder with `mkdir -p` and lists it with `ls`.",
    "The number is one more than the highest number in the folder. If the folder holds no such file, the number is 1.",
    "The older files stay in the folder.",
    // The compare of the numbers
    "The file with the highest number is the newest file. For example, `10.md` is newer than `9.md`.",
    "The session compares the numbers and does not take the last line of the list.",
    "This rule holds for the next number and for the check of the new session.",
    // A failed list
    "If the list fails, the old session writes no file and does not run the handoff command of its role.",
  ])("have this rule for the folder and the name: %s", (words) => {
    expect(file).toContain(words);
  });

  it("follow the failure rule after a failed list", () => {
    expect(file).toContain("(limits.md#the-failure-rule)");
  });

  it.each([
    "A new ticket planner lists the folder `handoffs/` of its run folder.",
    "It compares the numbers, as [The handoff file](#the-handoff-file) says.",
    "If the folder holds a newer file than the file of the first message, the new ticket planner tells the user.",
  ])("have this rule for the check of the new session: %s", (words) => {
    expect(check).toContain(words);
  });

  it.each([
    "- For the ticket planner, one item for the kept findings.",
    "The item gives each kept finding in full.",
    "A proposal gives the file, the change and each open issue that overlaps with it.",
    "A waiting decision gives the question with its choices.",
    "An approved finding with no pane proposal file yet can still wait, as [The kept findings](../planner.md#the-kept-findings) says.",
    "For such a finding, the item also gives the answer of the user with the question id.",
    "It also says whether the change is made.",
    "A kept finding stands only in this item, and not in the item for the questions with no answer.",
    "A kept finding that is still open at the next handoff goes in the next handoff file.",
  ])("have this rule for the kept findings: %s", (words) => {
    expect(items).toContain(words);
  });

  it("have no date in the name and do not lie in the shared handoff folder", () => {
    expect(handoff).not.toContain("<slug>-ticket-planner");
    expect(handoff).not.toContain("-m36-ticket-planner-ticket-planner.md");
  });

  it("are not named as files that only an orchestrator has", () => {
    expect(flat(handoff)).not.toContain("only an orchestrator has its own handoff folder");
  });

  it.each([
    "The name of the file of a [topic handoff](#a-topic-handoff) has the date and the time.",
    "The command `date +%Y-%m-%d-%H%M` prints the date and the time.",
  ])("do not change the date and the time in the file name of a topic handoff: %s", (words) => {
    expect(file).toContain(words);
  });

  it("have their folder and its maker in the own-worktree rule", () => {
    const rule = flat(markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The own-worktree rule"));
    expect(rule).toContain(
      "The old session of a ticket planner makes the folder `ticket-planner/<n>/handoffs/` and writes its handoff file there.",
    );
  });

  it("have one row with the maker of the folder in the table of the data root", () => {
    const rows = readDoc("docs/dev/code/data-root.md")
      .split("\n")
      .filter((line) => line.startsWith("|") && line.includes("ticket-planner/<n>/handoffs/`"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("The old session of a handoff makes the folder.");
    expect(rows[0]).toContain("(../shared/handoff.md#the-handoff-file)");
  });
});

describe("the review rounds before a handoff of the ticket planner", () => {
  const roundsDoc = readDoc("docs/dev/shared/session-review-rounds.md");
  const section = flat(markdownSection(roundsDoc, "The rounds before a handoff"));
  const skill = readDoc(".claude/skills/session-review/SKILL.md");

  it.each([
    "The ticket planner runs these rounds before each handoff, without a separate request.",
    "The rounds end when a round finds nothing new.",
    "In these rounds, the session settles no finding and asks the user no question.",
    "A waiting decision does not hold the next round.",
    "The summary of each round goes in the tab as a report, also with a waiting decision or a new open question.",
    "An approved finding that waits does not hold the end of these rounds.",
    "The session writes no pane proposal file for a finding of these rounds and starts no planner subagent for it.",
    "Each finding that is not settled goes in the handoff file, as [The items of a handoff file](handoff.md#the-items-of-a-handoff-file) says.",
    "The steps of [The states of the outside proposals](pane-proposals.md#the-states-of-the-outside-proposals) come after these rounds and right before the write of the handoff file.",
    "For these rounds, this section wins over the other rules of this page.",
    "The rounds at the end of the work keep the other rules.",
  ])("have the rule: %s", (words) => {
    expect(section).toContain(words);
  });

  it.each([
    "Before the next round, settle with the user each waiting decision of the round whose wait did not end.",
    "For the ticket planner, a summary with a waiting decision or new open question goes to its question pane.",
    "Keep the final rounds report and session end pending while any approved finding remains pending.",
    "Right before its rounds, a milestone planner does the steps of [The states of the outside proposals]",
  ])("do not change this rule of the rounds at the end of the work: %s", (words) => {
    expect(flat(roundsDoc)).toContain(words);
  });

  it("are in the description of the skill", () => {
    const description = skill.split("\n").find((line) => line.startsWith("description: "));
    expect(description).toContain(
      "for rounds of a ticket planner before a handoff or before session ends without a separate request",
    );
  });

  it.each([
    "A ticket planner runs its rounds before a handoff and before it ends, without another request.",
    "[The rounds before a handoff](../../../docs/dev/shared/session-review-rounds.md#the-rounds-before-a-handoff)",
    "In the rounds before a handoff, the handoff file is the target of each finding.",
    "Delete the lines of a memory note only after the write of the handoff file works.",
  ])("have this part in the skill: %s", (words) => {
    expect(flat(skill)).toContain(words);
  });

  it.each([
    ["docs/dev/planner.md", "shared/session-review-rounds.md"],
    ["docs/dev/shared/working-with-the-user.md", "session-review-rounds.md"],
  ])("have the place of their summaries in %s", (path, page) => {
    expect(flat(readDoc(path))).toContain(
      `In the rounds before a handoff, each summary goes in the tab, as [The rounds before a handoff](${page}#the-rounds-before-a-handoff) says.`,
    );
  });

  it("come after the wait for the planner subagents", () => {
    const wait = markdownSection(readDoc("docs/dev/shared/pane-proposals.md"), "The wait and the item before a handoff");
    expect(flat(wait)).toContain(
      "The session does this wait before the rounds of [The rounds before a handoff](session-review-rounds.md#the-rounds-before-a-handoff).",
    );
  });
});

describe("the kept findings of a ticket planner handoff", () => {
  const section = flat(markdownSubsection(planner, "The kept findings"));
  // The part of the section of a ticket set planner with this heading, on one line.
  const ticketSetPart = (heading: string) =>
    flat(markdownSubsection(planner, "The ticket set planner"))
      .split(" #### ")
      .find((part) => part.startsWith(`${heading} `)) ?? "";

  it.each([
    "This section holds for both kinds of ticket planner.",
    "A kept finding is a finding of the rounds before a handoff that the old session did not settle.",
    // The sort
    "The new session sorts the kept findings into two groups.",
    "The first group holds each finding that can change a planned ticket. The second group holds the other findings.",
    "This judgment is open on purpose.",
    "The session asks the user no question at the sort.",
    "[The start after a handoff](#the-start-after-a-handoff) gives the place of the sort and the subagents that wait for it.",
    // The first group
    "The session settles the first group before it gives the ticket list to the user for the yes.",
    "If the list already has a valid yes, the session settles the first group right after the sort.",
    // The second group
    "The second group waits until the end of the work, as [The end of the ticket planner](#the-end-of-the-ticket-planner) says.",
    // The settle
    "To settle a kept finding, the session asks the user in its own question pane.",
    "For an approved finding, it writes a pane proposal file, as [Pane proposal files](shared/pane-proposals.md) says.",
    "The text after the list gives the time of this write.",
  ])("have the rule: %s", (words) => {
    expect(section).toContain(words);
  });

  it.each(["The list at each start", "A start after a handoff"])(
    "leave the limit for the start of a planner subagent to its home in: %s",
    (heading) => {
      const part = flat(markdownSection(readDoc("docs/dev/shared/pane-proposals.md"), heading));
      expect(part).toContain(
        "[The start after a handoff](../planner.md#the-start-after-a-handoff) gives the step at which these planner subagents can start.",
      );
      expect(part).not.toContain("#the-kept-findings");
    },
  );

  it("are no pane proposals before the user approves them", () => {
    const rule = flat(markdownSection(readDoc("docs/dev/shared/pane-proposals.md"), "The rule"));
    expect(rule).toContain("A kept finding of a handoff is no pane proposal before the user approves it.");
  });

  it("are settled before the end steps and their own rounds", () => {
    const end = flat(markdownSubsection(planner, "The end of the ticket planner"));
    const parts = [
      "The end steps of each kind of ticket planner need these four conditions:",
      "- No question is open.",
      "- No kept finding waits.",
      "When only the last condition is not true, the ticket planner settles the second group of [the kept findings](#the-kept-findings).",
      "Then the end steps start with their own rounds.",
      "When the ticket planner meets the four conditions, it starts its end steps at once.",
      "2. Run the rounds of `/session-review`",
    ];
    const places = parts.map((part) => end.indexOf(part));
    expect(parts.filter((_part, index) => places[index] === -1)).toEqual([]);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it("are a topic of the planner rules in the role index", () => {
    const entry = readDoc("docs/planner.md")
      .split(/\n(?=- )/)
      .find((item) => item.startsWith("- [docs/dev/planner.md]"));
    expect(flat(entry)).toContain("the kept findings");
  });

  it.each([
    // The bullet of the second group
    "A stop or an abort of a ticket set planner with no posted ticket is an exception, as the text below says.",
    // The text at the end of the section
    "A ticket set planner can stop at [The number of the tickets](#the-number-of-the-tickets), and the user can abort its work, as [The abort of the work](#the-abort-of-the-work) says.",
    "If no ticket is posted at such a stop or abort, these rules hold for each kept finding that still waits, of either group:",
    "- The session does not settle the finding and asks the user no question about it.",
    "- The session tells the user in its own tab which kept findings still wait.",
    "It gives the path of the handoff file that holds them.",
    "- At an abort, this report comes before the forced end, because the forced end is the last call.",
    "The reason: no planner subagent works on an approved finding before the yes to the ticket list.",
    "That yes does not come after the stop or the abort.",
  ])("have the rule for a stop or an abort with no posted ticket: %s", (words) => {
    expect(section).toContain(words);
  });

  it.each(["The number of the tickets", "The abort of the work"])("have a link to this rule in: %s", (heading) => {
    const part = ticketSetPart(heading);
    expect(part).toContain("If kept findings still wait, [The kept findings](#the-kept-findings) gives the report");
    expect(part).not.toContain("of either group");
  });

  it("are reported before the last call of an abort", () => {
    const part = ticketSetPart("The abort of the work");
    const link = part.indexOf("(#the-kept-findings)");
    expect(link).toBeGreaterThan(-1);
    expect(link).toBeLessThan(part.indexOf("tasker ticket-planner end <name>"));
  });

  it.each([
    // The first group
    "For an approved finding of the first group, the session does these steps in this order:",
    "1. Make the change. Before the yes, a new ticket list subagent puts the change in the ticket list.",
    "[The yes to the list](#the-yes-to-the-list) gives the steps for a change that the user asks for.",
    "For a ticket set planner, [The request](#the-request) says what goes in `request.md` first.",
    "After a valid yes, do the steps of [A gap in the approved spec](#a-gap-in-the-approved-spec) for the answer.",
    "These steps write a work record, or they drop a ticket.",
    "That section also says which steps hold for a ticket set planner.",
    "2. Right after the change, write the pane proposal file and record the state `ended` for it at once.",
    "No planner subagent starts for this file.",
    // A handoff before the write of the file
    "Before the session writes the file, the finding still waits as a kept finding.",
    "If a handoff comes first, the next handoff file gives the finding with the answer of the user.",
    "The new session then does not ask again.",
    "It goes on at the first step that is not done.",
    // The second group
    "For an approved finding of the second group, the session writes the file right after the answer.",
    "The file waits for a planner subagent.",
  ])("have the rule for the write of a pane proposal file: %s", (words) => {
    expect(section).toContain(words);
  });

  it("do not need a work record for the end of a pane proposal file", () => {
    expect(section).not.toContain("After the write of this work record");
  });

  it("are in the points of the state ended", () => {
    const states = flat(
      markdownSubsection(readDoc("docs/dev/planner-subagent/planner-subagent.md"), "The proposal state file"),
    );
    expect(states).toContain(
      "- The write of the pane proposal file of an approved kept finding that changes or drops a planned ticket. [The kept findings](../planner.md#the-kept-findings) gives the rule.",
    );
  });

  const paneProposals = readDoc("docs/dev/shared/pane-proposals.md");
  const listWait = markdownSubsection(paneProposals, "The wait for the ticket list");

  it.each([
    {
      place: "The rule",
      text: markdownSection(paneProposals, "The rule"),
      words:
        "It also says which approved kept finding gets no planner for its file. For this file, that section wins over the rule above.",
    },
    {
      place: "The queue and the planner",
      text: markdownSection(paneProposals, "The queue and the planner"),
      words: "Some files of a ticket planner get no planner, as [The kept findings](../planner.md#the-kept-findings) says.",
    },
    {
      place: "The ticket planner",
      text: markdownSubsection(paneProposals, "The ticket planner"),
      words: "A file that gets no planner is an exception, as [The kept findings](../planner.md#the-kept-findings) says.",
    },
    {
      place: "The wait for the ticket list",
      text: listWait,
      words:
        "Each file that waits for a planner keeps the state `waiting`. A file that gets no planner can end before the yes, as [The kept findings](../planner.md#the-kept-findings) says.",
    },
    {
      place: "Pane proposal file",
      text: readDoc("docs/dev/shared/GLOSSARY.md")
        .split("\n\n")
        .find((paragraph) => paragraph.startsWith("**Pane proposal file**")),
      words: "A planner takes the file. [The kept findings](../planner.md#the-kept-findings) gives the exception.",
    },
  ])("are an exception to the planner of a file in: $place", ({ text, words }) => {
    expect(flat(text)).toContain(words);
  });

  it("come before the write of their file in the pane proposal rules", () => {
    expect(flat(markdownSection(paneProposals, "The write"))).toContain(
      "For an approved [kept finding](../planner.md#the-kept-findings) that can change a planned ticket, step 3 comes after the change of the ticket. That section gives the order, and it wins over this one.",
    );
  });

  it("do not keep the state waiting until the yes in each case", () => {
    expect(listWait).not.toBe("");
    expect(flat(listWait)).not.toContain("Each file keeps the state `waiting`.");
  });
});

describe("the command of the old session", () => {
  it("gets only the overrides that the user asked for", () => {
    const steps = flat(markdownSubsection(planner, "The handoff of the ticket planner"));
    expect(steps).toContain("Give the command an override option only if the user asked for this override.");
    expect(steps).toContain("(../../skills/tasker/references/ticket-planner.md#the-override-options)");
  });
});

describe("the stored subagent entries after a handoff", () => {
  const LINK = "sessions.md#the-overrides-of-a-start";

  it.each([
    "After a handoff of a ticket planner or of an orchestrator, the field `subagent_overrides` holds all entries of the start values.",
    "It holds the entries of both levels, also when no start had an override.",
    "A later change of the configuration does not change these entries.",
    "A question session of the new session still uses the configured entry `question`.",
    "A later handoff keeps an override, as [The override options](../skills/tasker/references/ticket-planner.md#the-override-options) says.",
  ])("have their rule in the overrides of a start: %s", (words) => {
    expect(flat(markdownSection(readDoc("docs/sessions.md"), "The overrides of a start"))).toContain(words);
  });

  it.each([
    { path: "docs/dev/planner.md", heading: "#### The subagents of the list", root: "../", start: "After a handoff of a ticket planner" },
    { path: "docs/dev/planner-subagent/planner-subagent.md", heading: "## The start", root: "../../", start: "After a handoff of a ticket planner or of an orchestrator" },
    { path: "docs/dev/question-pane/question-pane.md", heading: "#### The actor of each write action", root: "../../", start: "After a handoff of a ticket planner or of an orchestrator" },
  ])("win over the configuration in $path, $heading", ({ path, heading, root, start }) => {
    const [, ...after] = readDoc(path).split(`\n${heading}\n`);
    expect(after).toHaveLength(1);
    // The part ends at the next heading of any level.
    const part = flat(after[0]?.split(/\n#{1,6} /)[0]);
    expect(part).toContain(
      `${start}, the stored entries win over the configuration, as [The overrides of a start](${root}${LINK}) says.`,
    );
  });

  it("are in the three model fields of the prompt of a planner subagent", () => {
    expect(flat(familyTemplateBody("planner", "planner-subagent"))).toContain(
      "If your starter is a ticket planner or an orchestrator after a handoff, the three model fields hold the stored entries.",
    );
  });
});

describe("the other docs", () => {
  it("say that the start prompts of a ticket planner give no git step", () => {
    expect(flat(markdownSubsection(readDoc("docs/dev/shared/doc-reads.md"), "The start prompts"))).toContain(
      "The start prompts of a ticket planner give no git step.",
    );
  });

  it("do not name the old start prompt of a handoff", () => {
    const named = filesUnder("docs").filter((path) => readDoc(path).includes("ticket-planner-no-milestone-handoff"));
    expect(named).toEqual([]);
  });
});
