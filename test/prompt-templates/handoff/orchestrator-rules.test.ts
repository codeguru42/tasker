/** Tests of the doc rules for the handoff of an orchestrator. */
import { describe, expect, it } from "vitest";
import { filesUnder, flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";
import { handoffPromptRead } from "../../helpers/orchestrator-prompts.js";

const handoff = readDoc("docs/dev/shared/handoff.md");
const handoffPage = readDoc("docs/dev/orchestrator/handoff-orchestrator.md");
const limits = readDoc("docs/dev/shared/limits.md");
const orchestratorFolder = flat(markdownSubsection(limits, "The orchestrator folder"));

/** Assert that the text holds each of the words, each one after the one before it. */
function expectOrder(text: string, steps: string[]): void {
  let from = 0;
  for (const step of steps) {
    const place = text.indexOf(step, from);
    expect(place, `"${step}" is missing or has the wrong place`).toBeGreaterThanOrEqual(0);
    from = place + step.length;
  }
}

describe("tasker orchestrator handoff in the docs of the commands", () => {
  const config = flat(markdownSection(readDoc("docs/config.md"), "`sessions`"));
  const dataRootDoc = readDoc("docs/dev/code/data-root.md");
  const roleDatabase = flat(markdownSection(dataRootDoc, "The role database"));
  const trackers = readDoc("docs/dev/code/issue-trackers.md");
  const specPlanner = readDoc("skills/tasker/references/spec-planner.md");

  it.each(["The change from `planner.db`", "The layout migration"])(
    "is in the list of the commands that open the role database: %s",
    (heading) => {
      expect(flat(markdownSection(specPlanner, heading))).toContain(
        "`tasker ticket-planner name`, `tasker orchestrator start` and `tasker orchestrator handoff` also",
      );
    },
  );

  it.each([
    "In a handoff, `tasker orchestrator handoff` starts the new orchestrator.",
    "A handoff of a ticket planner or of an orchestrator uses the stored start values of the old session in place of the values of the entry.",
    "The user starts the new session of a topic handoff by hand with the prompt of its handoff file, except a ticket planner.",
  ])("has its start values in docs/config.md: %s", (words) => {
    expect(config).toContain(words);
  });

  it.each([
    "The user still starts an orchestrator with the prompt of a handoff file by hand.",
    "In a handoff, the old orchestrator starts the new orchestrator.",
  ])("takes the place of the old text in docs/config.md: %s", (old) => {
    expect(config).not.toContain(old);
  });

  it("is in the row of roles.db", () => {
    const row = dataRootDoc.split("\n").find((line) => line.startsWith("| `<dataRoot>/roles.db` "));
    expect(row).toContain("`tasker orchestrator start` and `tasker orchestrator handoff` make it and its parent folders.");
  });

  it.each([
    // The row of a handoff
    "A handoff of an orchestrator keeps the row in `roles` and adds one row to `role_sessions`.",
    "After the code `agent_name_taken`, `tasker orchestrator handoff` removes only the new row.",
    "`tasker orchestrator handoff` needs an open row. If it finds none, it stops.",
    "The command makes no folder.",
    // The own name
    "The column `orchestrator_own_name` holds the own name of the session of an orchestrator.",
    "It is NULL for each other role and for a row that an older schema version stored.",
    "Schema version 7 adds the column `orchestrator_own_name` to `role_sessions`.",
  ])("has its rows in docs/dev/code/data-root.md: %s", (words) => {
    expect(roleDatabase).toContain(words);
  });

  it.each(["A handoff adds no row", "starts the new one without the command"])(
    "takes the place of the old text in docs/dev/code/data-root.md: %s",
    (old) => {
      expect(roleDatabase).not.toContain(old);
    },
  );

  it("stores its row in one transaction", () => {
    expect(flat(markdownSection(dataRootDoc, "Writes from more than one process"))).toContain(
      "`tasker ticket-planner handoff` and `tasker orchestrator handoff` each store their one row in the same way.",
    );
  });

  it("searches the milestones only for a row with no own name", () => {
    const search = flat(markdownSubsection(trackers, "The search for a milestone"));
    expect(search).toContain(
      "`tasker orchestrator handoff` searches the milestones only if the newest row of the orchestrator has no own name.",
    );
    expect(search).toContain("This search also accepts a closed milestone.");
  });

  it("makes no milestone", () => {
    expect(flat(markdownSubsection(trackers, "The make of a milestone"))).toContain(
      "`tasker ticket-planner handoff` and `tasker orchestrator handoff` make none.",
    );
  });
});

describe("the handoff files of an orchestrator", () => {
  const file = flat(markdownSection(handoff, "The handoff file"));
  const items = flat(markdownSection(handoff, "The items of a handoff file"));
  const check = flat(markdownSection(handoff, "The check of the handoff folder"));
  const topic = flat(markdownSection(handoff, "A topic handoff"));
  const parts = flat(markdownSection(handoffPage, "The handoff file of the orchestrator"));

  it.each([
    "A ticket planner of each kind and an orchestrator write the handoff file `<number>.md` in their own handoff folder.",
    "The own handoff folder of an orchestrator is `handoffs/` of its [orchestrator folder](limits.md#the-orchestrator-folder).",
    "The number is one more than the highest number in the folder. If the folder holds no such file, the number is 1.",
    // The files from before the numbers
    "The folder of an orchestrator can also hold older files with a dated name, for example `2026-11-22-1505-m31-orchestrator.md`.",
    "These files keep their name and their place.",
    "A dated file does not count for the number, so the first number next to dated files is 1.",
    "Each numbered file is newer than each dated file.",
    "The file with the highest number is the newest file.",
    // A failed list
    "If the list fails, the old session writes no file and does not run the handoff command of its role.",
    "[The failure rule](limits.md#the-failure-rule) also holds for the old session of each of these two roles.",
  ])("have this rule for the folder and the name: %s", (words) => {
    expect(file).toContain(words);
  });

  it.each([
    "Its name is `pane-handoff-<question id>-<date>-<time>.md`",
    "It never counts as the newest file of a role.",
    "It also never counts for the number of a handoff file.",
  ])("do not include a pane handoff file: %s", (words) => {
    expect(check).toContain(words);
  });

  it.each([
    "Only the handoff file of a [topic handoff](#a-topic-handoff) holds a prompt.",
    "The handoff file of an orchestrator also holds no prompt",
    "- For an orchestrator, one item for the scope, one item for the first free item id and one item for the extra docs.",
  ])("have this rule for the items: %s", (words) => {
    expect(items).toContain(words);
  });

  it.each([
    "- The scope. For a milestone scope, the item gives the exact milestone title.",
    "For a set scope, the item gives each open issue of the set as it stands at the handoff.",
    "- The first free item id, as [The last item id](../shared/handoff.md#the-last-item-id) gives it.",
    "- The extra docs.",
    "An extra doc is a doc that the fixed list of [the re-read rule](../shared/doc-reads.md#the-re-read-rule) does not hold.",
    "The old orchestrator takes the extra docs from its start prompt and from the handoff file that it started from.",
  ])("have this part on the handoff page: %s", (words) => {
    expect(parts).toContain(words);
  });

  it.each(["- The prompt names the scope", "The prompt in the file gives the path"])(
    "hold no prompt on the handoff page: %s",
    (old) => {
      expect(parts).not.toContain(old);
    },
  );

  it.each(["{{SCOPE}}", "{{EXTRA_DOCS}}", "{{OPEN_ISSUES}}"])("fill no placeholder %s", (placeholder) => {
    expect(handoff).not.toContain(placeholder);
    expect(handoffPage).not.toContain(placeholder);
  });

  it.each([
    "The file goes in the shared handoff folder of [The handoff file](#the-handoff-file)",
    "This also holds for a topic handoff of an orchestrator.",
    "`2026-10-25-1430-npm-ticket-planner.md`",
    "- The prompt of the new session, as [The items of a handoff file](#the-items-of-a-handoff-file) gives it",
  ])("do not change the file of a topic handoff: %s", (words) => {
    expect(topic).toContain(words);
  });

  it("leave the prompt read for the prompt of a topic handoff", () => {
    expect(items).toContain(handoffPromptRead("<role index>"));
  });

  it.each([
    "After a handoff, the handoff file gives the title.",
    "Before the write of its handoff file, the old orchestrator lists `handoffs/`, as [The handoff file](handoff.md#the-handoff-file) says.",
    "The field `session_handoff_path` gives the path of the handoff file.",
    "The exception also covers a Read call on the handoff file of the field `session_handoff_path`",
  ])("have this rule in the orchestrator folder: %s", (words) => {
    expect(orchestratorFolder).toContain(words);
  });

  it.each(["after the prompt of a handoff file", "the handoff file that the first prompt names"])(
    "take the place of the old text in the orchestrator folder: %s",
    (old) => {
      expect(orchestratorFolder).not.toContain(old);
    },
  );

  it("give the first free item id after a handoff", () => {
    const terms = flat(markdownSubsection(readDoc("docs/dev/question-pane/question-pane.md"), "Terms"));
    expect(terms).toContain("After a handoff, the first free item id comes from the handoff file.");
  });

  it("have a failed list in the failures of the handoff page", () => {
    expect(flat(markdownSubsection(handoffPage, "The failures"))).toContain(
      "- The list of `handoffs/` fails. [The handoff file](../shared/handoff.md#the-handoff-file) gives the steps.",
    );
  });

  it("leave only the prompt of a topic handoff for the pane owner", () => {
    expect(flat(readDoc("docs/pane-owner.md"))).toContain(
      "[The items of a handoff file](dev/shared/handoff.md#the-items-of-a-handoff-file) gives the rule for the role index in the prompt of a topic handoff.",
    );
  });

  it.each(["docs/orchestrator.md", "docs/planner.md"])("have each heading of their doc in the pages of %s", (index) => {
    const entry = flat(
      readDoc(index)
        .split(/\n(?=- |\n)/)
        .find((item) => item.trim().startsWith("- [docs/dev/shared/handoff.md]")),
    );
    const headings = handoff.split("\n").filter((line) => line.startsWith("## "));
    expect(headings.length).toBeGreaterThan(0);
    for (const heading of headings) expect(entry).toContain(`"${heading.slice("## ".length)}"`);
  });

  it.each(["docs/dev/orchestrator/handoff-orchestrator.md", "docs/dev/shared/limits.md", "docs/dev/code/data-root.md"])(
    "have no second version of the numbering in %s",
    (doc) => {
      expect(flat(readDoc(doc))).not.toContain("one more than the highest number");
    },
  );
});

describe("the old orchestrator in a handoff", () => {
  const home = flat(markdownSection(handoffPage, "The start of the new orchestrator"));
  const command =
    'tasker orchestrator handoff "<initial name>" <file> --repo <repo key> --report-to "$HERDR_PANE_ID"';
  const homeLink = "(../orchestrator/handoff-orchestrator.md#the-start-of-the-new-orchestrator)";

  it("writes the file, runs the command, waits for the ack and closes its tab in this order", () => {
    expectOrder(flat(markdownSection(handoffPage, "The steps of the old orchestrator")), [
      "Then write the handoff file",
      "5. After step 4 wrote the file, run `tasker orchestrator handoff`.",
      "Then wait for the ack of the new orchestrator.",
      "6. After the accepted ack, close your own tab.",
    ]);
  });

  it("gives the command, the wait and the close in this order in the home", () => {
    expectOrder(home, [
      command,
      "The wait for the ack has no time limit.",
      'herdr tab get "$HERDR_TAB_ID"',
      'herdr tab close "$HERDR_TAB_ID"',
    ]);
  });

  it.each([
    // The options
    "Give the command an override option only if the user asked for this override.",
    "(../../../skills/tasker/references/ticket-planner.md#the-override-options)",
    // The initial name
    "Take the initial name from the field `initial_name` of your start prompt.",
    "If the prompt has no such field, the initial name of a milestone scope is the milestone title of the prompt.",
    "For a set scope with no such field, the initial name is the slug of the own name.",
    // The repo key
    "Take the repo key from the field `repo_key` of your start prompt.",
    "If the prompt has no such field, the repo key is the key of the repo of the local clone.",
    // The ack
    "The old orchestrator accepts only an ack with its own name and with the pane ID that the command printed.",
    "It reads no pane of the new orchestrator.",
    "It does not run [the start gate of a pi session](../../sessions.md#the-start-gate-of-a-pi-session).",
  ])("has this rule for the command and the ack: %s", (words) => {
    expect(home).toContain(words);
  });

  it.each([
    "After each error of the command, the old orchestrator keeps its tab open and tells the user the command and the error.",
    "The line `The session can still run in pane <pane id>.` marks a start error.",
    "After the start error `agent_name_taken`, no new session runs, and the old orchestrator waits for no ack.",
    "After each other start error, the old orchestrator waits for the ack and does not run the command again.",
    "After an error without this line, no new session runs, and the old orchestrator waits for no ack.",
  ])("has this rule for an error: %s", (words) => {
    expect(home).toContain(words);
  });

  it.each(["herdr tab create", "herdr agent start", "herdr pane read", "`orchestrator-<slug>-<time>`"])(
    "does no step of a start by hand: %s",
    (old) => {
      expect(home).not.toContain(old);
    },
  );

  it("has an error of the command in the failures, with the cases only in the home", () => {
    const failures = flat(markdownSubsection(handoffPage, "The failures"));
    expect(failures).toContain(
      "- `tasker orchestrator handoff` gives an error. [The start of the new orchestrator](#the-start-of-the-new-orchestrator) gives the steps.",
    );
    expect(failures).not.toContain("agent_name_taken");
  });

  it.each(["The end of a handoff", "The stop and the start"])("links to the home in the shared page: %s", (heading) => {
    const section = flat(markdownSection(handoff, heading));
    expect(section).toContain(homeLink);
    for (const second of ["agent_name_taken", "can still run in pane", "accepts only", "pane ID", "time limit"]) {
      expect(section).not.toContain(second);
    }
  });

  it("gives the filled start prompt as the first message in the shared page", () => {
    const section = flat(markdownSection(handoff, "The stop and the start"));
    expect(section).toContain("the old orchestrator starts the new orchestrator with `tasker orchestrator handoff`");
    expect(section).not.toContain("is the prompt of the handoff file");
  });

  it("runs the command itself as an exception, only in its own handoff", () => {
    const rule = flat(markdownSection(readDoc("docs/dev/shared/tasker-commands.md"), "The orchestrator-command rule"));
    expect(rule).toContain("The rule has three exceptions:");
    expect(rule).toContain("- The old orchestrator runs `tasker orchestrator handoff` itself, only in its own handoff.");
    expect(rule).toContain("The command changes the role database and no task.");
    const start = rule.indexOf("These commands are read-only:");
    const end = rule.indexOf("These commands are task changes:");
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(rule.slice(start, end)).not.toContain("orchestrator handoff");
  });

  it("has the command and no start of a tab in its allowed commands", () => {
    const list = flat(markdownSection(readDoc("docs/dev/orchestrator/allowed-commands.md"), "The orchestrator"));
    expect(list.slice(list.indexOf("- Named other commands:"))).toContain("`tasker orchestrator handoff`");
    expect(list).not.toContain("herdr tab create");
  });

  it("has one rule with the ticket planner for the herdr agent name", () => {
    const sessions = flat(readDoc("docs/sessions.md"));
    expect(flat(markdownSection(readDoc("docs/sessions.md"), "The herdr agent name in a handoff"))).toContain(
      "`tasker ticket-planner handoff` and `tasker orchestrator handoff` make the name `<own name>-<number>`.",
    );
    expect(sessions).toContain("`orchestrator-m31-2`");
    expect(sessions.split("the name `<own name>-<number>`")).toHaveLength(2);
    expect(sessions).not.toContain("<own name>-<time>");
  });
});

describe("the new orchestrator after a handoff", () => {
  const home = flat(markdownSection(handoffPage, "The start of the new orchestrator"));
  const roleIndex = readDoc("docs/orchestrator.md");
  const part = (heading: string) => flat(markdownSubsection(roleIndex, heading));
  const checks = part("The start checks");

  it("does its start in this order", () => {
    expectOrder(home, [
      "The new orchestrator does its start in this order:",
      "1. Run the git steps of the start prompt.",
      "Then read `docs/dev/shared/doc-reads.md`, `AGENTS.md` and `docs/orchestrator.md`.",
      "2. Read the handoff file of the field `session_handoff_path`.",
      "3. Do the other start reads",
      "each extra doc",
      "4. Do [the start checks](../../orchestrator.md#the-start-checks).",
      "5. Send [the ack of the start](../../orchestrator.md#the-ack-of-the-start).",
      "6. Do [The check of the handoff folder](../shared/handoff.md#the-check-of-the-handoff-folder).",
      "7. Do the steps of this section that follow",
    ]);
  });

  it("has two more start docs, only after a handoff", () => {
    const text = flat(roleIndex);
    expect(text).toContain(
      "After a handoff, [docs/dev/orchestrator/handoff-orchestrator.md](dev/orchestrator/handoff-orchestrator.md) and [docs/dev/shared/handoff.md](dev/shared/handoff.md) are also start docs.",
    );
    expect(text).toContain("At each other start, these two docs are not start docs.");
  });

  it.each([
    // The sources of the checks
    "After a handoff, your own name is the field `own_name` of the start prompt, for each provider.",
    "After a handoff, the checks use the slug of `own_name` and the scope of the handoff file.",
    "A failed read of the handoff file is a failed start check.",
    // The message
    "- The path of the handoff file",
    '- The command `tasker orchestrator handoff "<initial name>" <file> --repo <repo key>`',
    "The user runs the command in a herdr pane, in the top folder of the local clone.",
    // A topic handoff
    "For a topic handoff of the role orchestrator, the way on stays a new start by hand with the prompt of its file.",
  ])("has this rule in the start checks: %s", (words) => {
    expect(checks).toContain(words);
  });

  it("has a way on with four steps in this order", () => {
    expectOrder(checks, [
      "1. Close the failed session.",
      "2. Fix the cause of the failure.",
      "3. Run the command with the same handoff file and with no `--report-to`.",
      "4. When the new orchestrator works, close the tab of the old orchestrator.",
    ]);
  });

  it("sends the ack to the pane of its start prompt, and none after a failed start check", () => {
    const ack = part("The ack of the start");
    expect(ack).toContain("If `report_pane_id` is not `null`, the orchestrator sends one ack.");
    expect(ack).toContain("If `report_pane_id` is `null`, it also sends no ack.");
    expect(ack).toContain("This also holds for a new orchestrator after a handoff.");
    expect(ack).toContain("After a failed start check, it sends no ack.");
    expect(flat(roleIndex)).not.toContain("a new orchestrator after a handoff sends no ack");
  });

  it("takes its own name from the start prompt and leaves a failed read to the start checks", () => {
    const name = flat(markdownSection(readDoc("docs/sessions.md"), "The read of the own name"));
    expect(name).toContain(
      "A new orchestrator after a handoff takes its own name from the field `own_name` of its start prompt, for each provider.",
    );
    expect(name).toContain(
      "If this read fails, [The start checks](orchestrator.md#the-start-checks) gives the message and the way on.",
    );
    expect(name).not.toContain("Then the message also gives the path of the handoff file and the way on");
  });

  it("has its failures on the handoff page, with the way on only in the start checks", () => {
    expect(flat(markdownSubsection(handoffPage, "The failures"))).toContain(
      "- A start check of the new orchestrator fails, or its read of the handoff file fails.",
    );
    expect(flat(markdownSubsection(handoffPage, "The failures"))).toContain(
      "[The start checks](../../orchestrator.md#the-start-checks) gives the way on.",
    );
  });

  it("finds its start duties through the role index", () => {
    const duties = part("The start duties");
    expect(duties).toContain(
      "The role index names `docs/dev/orchestrator/handoff-orchestrator.md` as a start doc of a start after a handoff.",
    );
    expect(duties).not.toContain("handoff prompt");
  });

  it("needs no new rounds before the user closes the old tab", () => {
    const steps = part("The steps of the user");
    expect(steps).toContain(
      "The user asks for no new rounds before this close, because the old orchestrator ran its rounds before the handoff.",
    );
    expect(steps).not.toContain("- An orchestrator with the prompt of a handoff file");
  });

  it("gives a new task subagent a suffix with the number of the handoff file", () => {
    expect(home).toContain("Then add the suffix `-h<number>`.");
    expect(home).toContain("`<number>` is the number in the name of the handoff file.");
    expect(home).toContain("`codeguru42-tasker-108-h2`");
    const docs = filesUnder("docs").filter((path) => path.endsWith(".md"));
    expect(docs.length).toBeGreaterThan(0);
    expect(docs.filter((path) => readDoc(path).includes("-h<date><time>"))).toEqual([]);
  });

  it("has its start prompt and its extra docs in the rules for the doc reads", () => {
    const docReads = readDoc("docs/dev/shared/doc-reads.md");
    expect(flat(markdownSubsection(docReads, "The start prompts"))).toContain(
      "[`prompt-templates/handoff/orchestrator.md`](../../../prompt-templates/handoff/orchestrator.md)",
    );
    expect(flat(markdownSection(docReads, "The re-read rule"))).toContain(
      "- After a handoff, each extra doc that the handoff file names.",
    );
  });
});

describe("the stored subagent entries of an orchestrator after a handoff", () => {
  it.each([
    {
      path: "docs/dev/orchestrator/pick-the-tickets.md",
      heading: "### The start of a task subagent",
      words: "the stored entry `task` wins",
    },
    {
      path: "docs/dev/question-pane/question-pane.md",
      heading: "#### The model of an opener subagent or a reuse subagent",
      words: "the stored entries `opener` and `reuse` win",
    },
  ])("win over the configuration in $path, $heading", ({ path, heading, words }) => {
    const [, ...after] = readDoc(path).split(`\n${heading}\n`);
    expect(after).toHaveLength(1);
    // The part ends at the next heading of any level.
    const part = flat(after[0]?.split(/\n#{1,6} /)[0]);
    expect(part).toContain(
      `After a handoff, ${words} over the configuration, as [The overrides of a start](../../sessions.md#the-overrides-of-a-start) says.`,
    );
  });
});
