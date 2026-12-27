/** Tests of the doc rules for a new run of a ticket planner after a forced end. */
import { describe, expect, it } from "vitest";
import { flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const paneProposals = readDoc("docs/dev/shared/pane-proposals.md");

describe("the proposals of an older run", () => {
  const section = flat(markdownSection(paneProposals, "The proposals of an older run"));

  it.each([
    "For each own proposal that waits, the session writes one new file in `proposals/` of its own run folder.",
    "Older item: run 1, proposals/4.md",
    "the new file keeps them",
    "The state of the newest file is the state of the item.",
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
    "The session does not ask such a question again as an open question.",
    "the new question for the yes takes its place",
    "the old question needs no new question",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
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
