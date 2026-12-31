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
      "Go on with the work.",
      "Only now can the session start a subagent, also for a waiting pane proposal file.",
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
    "A ticket planner of each kind writes its handoff file `<number>.md` in the folder `handoffs/` of its run folder.",
    "Before the write, the old session makes this folder with `mkdir -p` and lists it with `ls`.",
    "The number is one more than the highest number in the folder. If the folder holds no such file, the number is 1.",
    "The older files stay in the folder.",
    // The compare of the numbers
    "The file with the highest number is the newest file. For example, `10.md` is newer than `9.md`.",
    "The session compares the numbers and does not take the last line of the list.",
    "This rule holds for the next number and for the check of the new session.",
    // A failed list
    "If the list fails, the old session writes no file and does not run `tasker ticket-planner handoff`.",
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

  it.each(["`2026-11-22-1505-m31-orchestrator.md`", "`date +%Y-%m-%d-%H%M`"])(
    "do not change the date and the time in the file name of an orchestrator: %s",
    (words) => {
      expect(file).toContain(words);
    },
  );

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
