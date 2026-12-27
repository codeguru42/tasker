import { describe, expect, it } from "vitest";
import { flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const planner = readDoc("docs/dev/planner.md");

/** Give the paragraph or the list item that starts with the words, on one line. */
const blockOf = (page: string, start: string) =>
  flat(page.split(/\n\n|\n(?=- )/).find((block) => flat(block).startsWith(start)));

describe("the rules of a ticket planner with no milestone", () => {
  const subsection = markdownSubsection(planner, "The ticket planner with no milestone");
  const section = flat(subsection);

  it.each([
    "#### The rules that hold",
    "#### The request",
    "#### The number of the tickets",
    "#### The yes and the posts",
    "#### The end of the work",
    "#### The abort of the work",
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
    "Each new issue of the list gets no milestone.",
    "The session passes no milestone title to the planner subagent.",
    "The steps of [The end of the ticket planner](#the-end-of-the-ticket-planner) hold, with one change in step 3.",
    "They start only after the posts of the tickets of the list.",
    "If no ticket is posted, they do not start.",
    "`--issues` gets the key of each posted ticket.",
    "`<name>` stands before `--issues`, because `--issues` takes each word after it up to the next option.",
    "`<name>` is the name that the session gave to `tasker ticket-planner name`, as one quoted shell argument.",
    "The yes to the list is also the word of the user for this set of issues.",
    'tasker orchestrator start "Fix Login" --issues codeguru42/tasker#2001 codeguru42/tasker#2002',
    "If the user aborts the work and no ticket is posted, the session starts no orchestrator.",
    "The user can also run this command from another terminal.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it.each([
    'tasker orchestrator start <name> --issues <key> <key> --repo <repo key> --report-to "$HERDR_PANE_ID"',
    "tasker ticket-planner end <name> --repo <repo key>",
    "tasker ticket-planner end <name> --repo <repo key> --force",
  ])("has the command on its own line: %s", (command) => {
    expect(subsection.split("\n")).toContain(command);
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

  it("says which requirements of a request are no guess", () => {
    expect(flat(markdownSubsection(planner, "The ticket list"))).toContain(
      "A requirement that the request file or a decision of the user gives is no guess.",
    );
  });

  it("has one row for the request file in the table of the data root", () => {
    const rows = readDoc("docs/dev/code/data-root.md")
      .split("\n")
      .filter((line) => line.startsWith("|") && line.includes("ticket-planner/<n>/request.md`"));
    expect(rows).toHaveLength(1);
  });

  it("names the request file in the own-worktree rule", () => {
    const section = markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The own-worktree rule");
    expect(flat(section)).toContain("request.md");
  });
});

describe("the milestone of a ticket with no milestone", () => {
  const anchor = "#the-milestone-of-a-ticket-with-no-milestone";

  it.each([
    "`ticket with no milestone`",
    "This rule wins over each rule that gives such an issue a milestone.",
    '"Docs"',
    "The item is a ticket with no milestone, so its issue gets the milestone `none`.",
  ])("has a section that contains: %s", (words) => {
    const page = readDoc("docs/dev/planner-subagent/planner-subagent.md");
    expect(flat(markdownSection(page, "The milestone of a ticket with no milestone"))).toContain(words);
  });

  it.each([
    ["docs/dev/planner.md", `(planner-subagent/planner-subagent.md${anchor})`],
    ["docs/dev/issue-subagents.md", `(planner-subagent/planner-subagent.md${anchor})`],
    ["docs/dev/issue-review.md", `(planner-subagent/planner-subagent.md${anchor})`],
    ["docs/dev/issue-post.md", `(planner-subagent/planner-subagent.md${anchor})`],
    ["docs/dev/shared/issues.md", `(../planner-subagent/planner-subagent.md${anchor})`],
  ])("has a link in %s", (path, link) => {
    expect(readDoc(path)).toContain(link);
  });
});

describe("the end of a ticket planner with no milestone in the other pages", () => {
  const name = "ticket planner with no milestone";

  it.each([
    "docs/orchestrator.md",
    "docs/dev/shared/session-review-rounds.md",
    ".claude/skills/session-review/SKILL.md",
  ])("names the session in %s", (path) => {
    expect(flat(readDoc(path))).toContain(name);
  });

  it("gives its start of the orchestrator before the other starts of the user", () => {
    const section = flat(markdownSubsection(readDoc("docs/orchestrator.md"), "The steps of the user"));
    const [before, after] = section.split("For each other start outside a handoff, the user runs the command.");
    expect(after).toBeDefined();
    expect(before).toContain(name);
  });

  it.each([name, "`tasker ticket-planner end <name> --force`"])("has in the planner closure: %s", (words) => {
    const page = readDoc("docs/dev/orchestrator/milestone-close.md");
    expect(flat(markdownSection(page, "Planner closure"))).toContain(words);
  });

  it("names the session in the glossary entry of the scope", () => {
    const entry = readDoc("docs/dev/shared/GLOSSARY.md")
      .split("\n\n")
      .find((paragraph) => paragraph.startsWith("**Scope**"));
    expect(flat(entry)).toContain(name);
  });
});

describe("the ticket planner with no milestone in the pane rules", () => {
  const name = "ticket planner with no milestone";
  const questionPane = readDoc("docs/dev/question-pane/question-pane.md");
  const paneProposals = readDoc("docs/dev/shared/pane-proposals.md");
  const userRules = readDoc("docs/dev/shared/working-with-the-user.md");
  const items = readDoc("docs/dev/shared/items.md");

  it.each([
    { page: "question-pane.md", text: questionPane },
    { page: "pane-proposals.md", text: paneProposals },
  ])("has a link to the rules that hold in $page", ({ text }) => {
    expect(text).toContain("(../planner.md#the-rules-that-hold)");
  });

  it.each([
    {
      place: "the input files in writer/",
      text: () => blockOf(questionPane, "An input file for a spec planner is in `writer/`"),
    },
    {
      place: "the decision artifacts",
      text: () => blockOf(questionPane, "The spec planner and the M32 ticket planning session save each exact decision"),
    },
    { place: "the ticket planning session", text: () => markdownSubsection(paneProposals, "The ticket planning session") },
    { place: "the wait for the list", text: () => markdownSubsection(paneProposals, "The wait for the ticket list") },
    {
      place: "the end of the work",
      text: () => markdownSection(paneProposals, "The end of the work of the ticket planner"),
    },
    {
      place: "the questions and the reports",
      text: () => markdownSubsection(userRules, "M32 ticket planner questions and reports"),
    },
    { place: "the path of a draft", text: () => blockOf(items, "- A message about a draft gives a summary") },
  ])("names the session in $place", ({ text }) => {
    expect(flat(text())).toContain(name);
  });

  it("gives the draft path in the run folder of the session", () => {
    expect(blockOf(items, "- A message about a draft gives a summary")).toContain("`drafts/<file>.md` in its run folder");
  });

  it("gives the order of the questions", () => {
    const section = flat(markdownSubsection(questionPane, "Start"));
    expect(section).toContain("A ticket planner with no milestone picks its next question in queue order.");
  });
});

describe("the ticket planner with no milestone in the subagent rules", () => {
  const name = "ticket planner with no milestone";
  const plannerSubagent = readDoc("docs/dev/planner-subagent/planner-subagent.md");

  /** Give the first table row that starts with the cell. */
  const rowOf = (page: string, cell: string) => page.split("\n").find((line) => line.startsWith(`| ${cell} `));

  it("links to the rules that hold in planner-subagent.md", () => {
    expect(plannerSubagent).toContain("(../planner.md#the-rules-that-hold)");
  });

  it("is a counted starter", () => {
    const section = flat(markdownSubsection(plannerSubagent, "The count of planner subagents"));
    expect(section).toContain("A ticket planner with no milestone is also a counted starter.");
  });

  it("has a row in the owner table of the proposal state file", () => {
    const rows = markdownSubsection(plannerSubagent, "The proposal state file")
      .split("\n")
      .filter((line) => line.startsWith("|") && line.includes(name));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("`proposal-states.md`");
    expect(rows[0]).toContain("`proposals/`");
  });

  it.each([
    { path: "docs/dev/planner-subagent/planner-subagent.md", start: "A proposal file holds one item of planning work." },
    { path: "docs/dev/planner-subagent/planner-subagent.md", start: "- `draft_folder` gives the absolute draft folder." },
    {
      path: "docs/dev/planner-subagent/planner-subagent.md",
      start: "A planner subagent and a planner session that works on an issue start a subagent of the three kinds.",
    },
    { path: "docs/dev/issue-subagents.md", start: "- Start no subagent." },
    { path: "docs/dev/issue-post.md", start: "A comment post is the post of one approved comment on an issue." },
    { path: "docs/dev/issue-review.md", start: "- Each starter that fills the bans of this page into a prompt" },
    { path: "docs/config.md", start: "A subagent is a helper that runs inside the session that starts it." },
    { path: "docs/config.md", start: "The M32 ticket planning session starts two kinds of subagents for its ticket list" },
    {
      path: "docs/dev/orchestrator/allowed-commands.md",
      start: "The reader of this page is each pane owner when it needs an actor list",
    },
    {
      path: "docs/dev/orchestrator/allowed-commands.md",
      start: "The M32 ticket planning session passes the planner subagent list only to its planner subagents.",
    },
    { path: "docs/dev/orchestrator/permissions.md", start: "Each actor reports a denial to its starter." },
    { path: "docs/dev/shared/doc-reads.md", start: "- A planner subagent started by an orchestrator" },
    { path: "docs/dev/shared/doc-reads.md", start: "- A ticket list subagent and a ticket list review subagent" },
    { path: "docs/dev/shared/tasker-commands.md", start: "- The ticket planning session offers the existing choices" },
    { path: "docs/dev/shared/GLOSSARY.md", start: "**Issue planner**" },
    { path: "docs/dev/shared/GLOSSARY.md", start: "**Issue-post subagent**" },
    { path: "docs/dev/shared/GLOSSARY.md", start: "**Issue-review subagent**" },
    { path: "docs/dev/shared/GLOSSARY.md", start: "**Item of planning work**" },
    { path: "docs/dev/shared/GLOSSARY.md", start: "**Planner subagent**" },
  ])("names the session in $path: $start", ({ path, start }) => {
    const block = blockOf(readDoc(path), start);
    expect(block).not.toBe("");
    expect(block).toContain(name);
  });

  it.each([
    { path: "docs/config.md", cell: "`planner`" },
    { path: "docs/dev/orchestrator/permissions.md", cell: "The planner subagent" },
  ])("names the session in the table row of $path: $cell", ({ path, cell }) => {
    const row = rowOf(readDoc(path), cell);
    expect(row).toBeDefined();
    expect(row).toContain(name);
  });
});
