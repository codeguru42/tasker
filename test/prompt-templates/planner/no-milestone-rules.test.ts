import { describe, expect, it } from "vitest";
import { flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const planner = readDoc("docs/dev/planner.md");

// The name for a rule of both kinds, and the name for a rule of the kind with no milestone.
const ROLE = "ticket planner";
const TICKET_SET = "ticket set planner";

/** Give the paragraph or the list item that starts with the words, on one line. */
const blockOf = (page: string, start: string) =>
  flat(page.split(/\n\n|\n(?=- )/).find((block) => flat(block).startsWith(start)));

describe("the rules of a ticket set planner", () => {
  const subsection = markdownSubsection(planner, "The ticket set planner");
  const section = flat(subsection);

  it.each([
    "#### The request",
    "#### The number of the tickets",
    "#### The yes and the posts",
    "#### The end of the work",
    "#### The abort of the work",
  ])("has the part: %s", (heading) => {
    expect(subsection.split("\n")).toContain(heading);
  });

  it("leaves the rules of both kinds to the section of the ticket planner", () => {
    expect(planner.split("\n")).not.toContain("#### The rules that hold");
  });

  it.each([
    "The session works out the request with the user in its question pane.",
    "The session writes the worked-out request to `request.md` in its run folder.",
    "If the list has 1 to 3 tickets, the session goes on.",
    "If the list has 4 tickets, the session asks the user in its question pane whether to go on or to start a spec planner.",
    "If the user wants a spec planner, the session stops.",
    "If the list has 5 or more tickets, the session stops.",
    "If the list changes before the yes, the new number of tickets decides.",
    "At the stop, the session posts nothing.",
    "It tells the user to start a spec planner with another name.",
    "The row of the session keeps the old name, so a milestone planner cannot start with that name.",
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
    "#the-ticket-planner",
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

describe("the other rules for a ticket set planner", () => {
  it.each(["The ticket list", "A gap in the approved spec"])("names the session in the section: %s", (heading) => {
    expect(flat(markdownSubsection(planner, heading))).toContain(TICKET_SET);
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

describe("the end of a ticket planner in the other pages", () => {
  it.each([
    { path: "docs/orchestrator.md", name: TICKET_SET },
    { path: "docs/dev/shared/session-review-rounds.md", name: ROLE },
    { path: ".claude/skills/session-review/SKILL.md", name: ROLE },
  ])("names the $name in $path", ({ path, name }) => {
    expect(flat(readDoc(path))).toContain(name);
  });

  it("gives the start of the orchestrator by a ticket set planner before the other starts of the user", () => {
    const section = flat(markdownSubsection(readDoc("docs/orchestrator.md"), "The steps of the user"));
    const [before, after] = section.split("For each other start outside a handoff, the user runs the command.");
    expect(after).toBeDefined();
    expect(before).toContain(TICKET_SET);
  });

  it.each([TICKET_SET, "`tasker ticket-planner end <name> --force`"])("has in the planner closure: %s", (words) => {
    const page = readDoc("docs/dev/orchestrator/milestone-close.md");
    expect(flat(markdownSection(page, "Planner closure"))).toContain(words);
  });

  it("names the ticket set planner in the glossary entry of the scope", () => {
    const entry = readDoc("docs/dev/shared/GLOSSARY.md")
      .split("\n\n")
      .find((paragraph) => paragraph.startsWith("**Scope**"));
    expect(flat(entry)).toContain(TICKET_SET);
  });
});

describe("the ticket planner in the pane rules", () => {
  const questionPane = readDoc("docs/dev/question-pane/question-pane.md");
  const paneProposals = readDoc("docs/dev/shared/pane-proposals.md");
  const userRules = readDoc("docs/dev/shared/working-with-the-user.md");
  const items = readDoc("docs/dev/shared/items.md");

  it.each([
    { page: "question-pane.md", text: questionPane },
    { page: "pane-proposals.md", text: paneProposals },
  ])("has a link to the section of the role in $page", ({ text }) => {
    expect(text).toContain("(../planner.md#the-ticket-planner)");
  });

  it.each([
    {
      place: "the input files in writer/",
      name: TICKET_SET,
      text: () => blockOf(questionPane, "An input file for a spec planner is in `writer/`"),
    },
    {
      place: "the decision artifacts",
      name: TICKET_SET,
      text: () => blockOf(questionPane, "The spec planner and the ticket planner save each exact decision"),
    },
    {
      place: "the start of a planner subagent for a pane proposal file",
      name: "The ticket planner starts one new planner subagent for each pane proposal file.",
      text: () => markdownSubsection(paneProposals, "The ticket planner"),
    },
    {
      place: "the wait for the list",
      name: TICKET_SET,
      text: () => markdownSubsection(paneProposals, "The wait for the ticket list"),
    },
    {
      place: "the end of the work",
      name: TICKET_SET,
      text: () => markdownSection(paneProposals, "The end of the work of the ticket planner"),
    },
    {
      place: "the questions and the reports",
      name: "The ticket planner asks each question in its own pane.",
      text: () => markdownSubsection(userRules, "Ticket planner questions and reports"),
    },
    {
      place: "the path of a draft",
      name: TICKET_SET,
      text: () => blockOf(items, "- A message about a draft gives a summary"),
    },
  ])("names the session in $place", ({ name, text }) => {
    expect(flat(text())).toContain(name);
  });

  it("gives the draft path in the run folder of the session", () => {
    expect(blockOf(items, "- A message about a draft gives a summary")).toContain("`drafts/<file>.md` in its run folder");
  });

  it("gives the order of the questions", () => {
    const section = flat(markdownSubsection(questionPane, "Start"));
    expect(section).toContain("A ticket set planner picks its next question in queue order.");
  });
});

describe("the ticket planner in the subagent rules", () => {
  const plannerSubagent = readDoc("docs/dev/planner-subagent/planner-subagent.md");

  /** Give the first table row that starts with the cell. */
  const rowOf = (page: string, cell: string) => page.split("\n").find((line) => line.startsWith(`| ${cell} `));

  it("has a link to the section of the role in planner-subagent.md", () => {
    expect(plannerSubagent).toContain("(../planner.md#the-ticket-planner)");
  });

  it("is a counted starter", () => {
    const section = flat(markdownSubsection(plannerSubagent, "The count of planner subagents"));
    expect(section).toContain("A counted starter is an orchestrator or a ticket planner.");
  });

  it.each(["The milestone planner", "The ticket set planner"])(
    "has one row for the kind in the owner table of the proposal state file: %s",
    (cell) => {
      const rows = markdownSubsection(plannerSubagent, "The proposal state file")
        .split("\n")
        .filter((line) => line.startsWith(`| ${cell} `));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toContain("proposal-states.md`");
      expect(rows[0]).toContain("`proposals/`");
    },
  );

  it.each([
    {
      path: "docs/dev/planner-subagent/planner-subagent.md",
      start: "A proposal file holds one item of planning work.",
      name: TICKET_SET,
    },
    {
      path: "docs/dev/planner-subagent/planner-subagent.md",
      start: "- `draft_folder` gives the absolute draft folder.",
      name: TICKET_SET,
    },
    {
      path: "docs/dev/planner-subagent/planner-subagent.md",
      start: "A planner subagent and a planner session that works on an issue start a subagent of the three kinds.",
      name: ROLE,
    },
    { path: "docs/dev/issue-subagents.md", start: "- Start no subagent.", name: ROLE },
    {
      path: "docs/dev/issue-post.md",
      start: "A comment post is the post of one approved comment on an issue.",
      name: ROLE,
    },
    {
      path: "docs/dev/issue-review.md",
      start: "- Each starter that fills the bans of this page into a prompt",
      name: ROLE,
    },
    { path: "docs/config.md", start: "A subagent is a helper that runs inside the session that starts it.", name: ROLE },
    { path: "docs/config.md", start: "The ticket planner starts two kinds of subagents for its ticket list", name: ROLE },
    {
      path: "docs/dev/orchestrator/allowed-commands.md",
      start: "The reader of this page is each pane owner when it needs an actor list",
      name: ROLE,
    },
    {
      path: "docs/dev/orchestrator/allowed-commands.md",
      start: "The ticket planner passes the planner subagent list only to its planner subagents.",
      name: ROLE,
    },
    {
      path: "docs/dev/orchestrator/permissions.md",
      start: "Each actor reports a denial to its starter.",
      name: ROLE,
    },
    { path: "docs/dev/shared/doc-reads.md", start: "- A planner subagent started by an orchestrator", name: ROLE },
    {
      path: "docs/dev/shared/doc-reads.md",
      start: "- A ticket list subagent and a ticket list review subagent",
      name: ROLE,
    },
    {
      path: "docs/dev/shared/tasker-commands.md",
      start: "- The ticket planner offers the existing choices",
      name: ROLE,
    },
    { path: "docs/dev/shared/GLOSSARY.md", start: "**Issue planner**", name: ROLE },
    { path: "docs/dev/shared/GLOSSARY.md", start: "**Issue-post subagent**", name: ROLE },
    { path: "docs/dev/shared/GLOSSARY.md", start: "**Issue-review subagent**", name: ROLE },
    { path: "docs/dev/shared/GLOSSARY.md", start: "**Item of planning work**", name: ROLE },
    { path: "docs/dev/shared/GLOSSARY.md", start: "**Planner subagent**", name: ROLE },
  ])("names the $name in $path: $start", ({ path, start, name }) => {
    const block = blockOf(readDoc(path), start);
    expect(block).not.toBe("");
    expect(block).toContain(name);
  });

  it.each([
    { path: "docs/config.md", cell: "`planner`" },
    { path: "docs/dev/orchestrator/permissions.md", cell: "The planner subagent" },
  ])("names the role in the table row of $path: $cell", ({ path, cell }) => {
    const row = rowOf(readDoc(path), cell);
    expect(row).toBeDefined();
    expect(row).toContain(ROLE);
  });
});
