import { describe, expect, it } from "vitest";
import { expectOrder, filesUnder, flat, markdownSection, markdownSubsection, readDoc } from "./helpers/doc-text.js";

const NAME_STEP = "The name step of a Codex session";

// The section of the doc on one line. It fails the test when the section is missing.
function sectionOf(path: string, heading: string): string {
  const section = markdownSection(readDoc(path), heading);
  expect(section, `${path} has no section "${heading}"`).toBeDefined();
  return flat(section);
}

// The row of a table whose first cell is the key, with one space between its words.
function tableRow(text: string, key: string): string {
  const rows = text.split("\n").filter((line) => line.startsWith(`| \`${key}\` `));
  expect(rows, `the rows of the key ${key}`).toHaveLength(1);
  return flat(rows[0]);
}

describe("the name step in docs/sessions.md", () => {
  const PAGE = "docs/sessions.md";

  it("is in the list of sections at the top of the page", () => {
    expect(sectionOf(PAGE, NAME_STEP)).not.toBe("");
    const [intro] = readDoc(PAGE).split("\n## ");

    expect(flat(intro)).toContain(`"${NAME_STEP}"`);
  });

  it("names the command, its option, the field of the prompt and the source of the Codex ID", () => {
    const section = sectionOf(PAGE, NAME_STEP);

    for (const name of ["`tasker name-codex-session", "`--session-id`", "`name_command`", "`CODEX_THREAD_ID`"]) {
      expect(section).toContain(name);
    }
  });

  it("gives the order of the start", () => {
    expectOrder(sectionOf(PAGE, NAME_STEP), [
      "in this order",
      "1. The session does its start reads.",
      "2. The session does the name step.",
      "3. The session sends its ack",
      "4. The session starts its role work.",
    ]);
  });

  it("counts the check of the handoff folder as a start read", () => {
    expectOrder(sectionOf(PAGE, NAME_STEP), [
      "Before the name step, the session does only its start reads.",
      "The start reads are the reads of docs and files before the role work.",
      "[The check of the handoff folder](dev/shared/handoff.md#the-check-of-the-handoff-folder) counts as a start read " +
        "if its place is before the name step.",
      "Its message to the user about a newer file is a part of this check.",
    ]);
  });

  it("lets a question session show its start line before the name step", () => {
    expect(sectionOf(PAGE, NAME_STEP)).toContain(
      "A question session also shows its start line, as " +
        "[The question session](dev/question-pane/question-pane.md#the-question-session) says.",
    );
  });

  it("says what the session does after a failure", () => {
    const section = sectionOf(PAGE, NAME_STEP);

    expect(section).toContain("the session does no role work and sends no ack");
    expect(section).toContain("It tells the user the command and the error in its own tab. The tab stays open.");
    expect(section).toContain("No session starts another session in its place.");
  });

  it("counts only a failure after the automatic review", () => {
    const section = sectionOf(PAGE, NAME_STEP);

    expect(section).toContain("the session runs it again through the automatic review of Codex");
    expect(section).toContain("Only a failure after this review counts.");
  });

  it("lets the rule for the sandbox hold for the name of a ticket set planner until the name is stored", () => {
    expect(sectionOf(PAGE, NAME_STEP)).toContain(
      "The same rule holds for `tasker ticket-planner name` until the name is stored.",
    );
  });

  it("gives the retry of a ticket set planner after a failed rename in Codex", () => {
    expectOrder(sectionOf(PAGE, NAME_STEP), [
      "After the name is stored, a ticket set planner does not run `tasker ticket-planner name` again.",
      "If stderr has a line that starts with `name the Codex session:`, the session runs " +
        "`tasker name-codex-session <final name>` one time.",
      "The rule for the sandbox and the automatic review also holds for this run.",
      "After exit code 0 of this run, the name has its proof, and the session starts the work on the request.",
      "If this run fails, the session does no work on the request.",
      "The user can ask for the same command again.",
    ]);
  });

  it("runs the command again only for a store that the sandbox blocked, and never stops for a failed store", () => {
    expectOrder(sectionOf(PAGE, NAME_STEP), [
      "One failure does not stop the session: a failed store of the Codex ID after the proof of the name.",
      "This failure is no failed name step.",
      "If the sandbox of Codex blocked the store, the session runs the same command again through the automatic review.",
      "After a failure with another reason, or a failure after this review, the session tells the user the error.",
      "Then it goes on with its start.",
      "This also holds for each other error of the second run, because the first run proved the name.",
    ]);
  });

  it("gives the check after a known start error of codex", () => {
    expectOrder(sectionOf(PAGE, "The start of a herdr session"), [
      "`agent_name_not_found`",
      "With the provider `codex`, the starting session runs `herdr agent get <pane id>` after one of these errors.",
      "Exit code 0 means that the start worked.",
    ]);
  });

  it("gives the value of name_command for a new session after a crash", () => {
    const section = sectionOf(PAGE, "The start of a herdr session");

    expect(section).toContain("with `null` in `subagent_overrides`");
    expect(section).toContain(
      "For `codex`, the field `name_command` holds `tasker name-codex-session` with the quoted own name and no " +
        "`--session-id`. For each other provider, it holds `null`.",
    );
  });

  it("gives the rename of a ticket set planner for codex", () => {
    expect(sectionOf(PAGE, "The read of the own name")).toContain(
      "With the provider `codex`, `tasker ticket-planner name` names the session in Codex and proves the name.",
    );
  });

  it("does not cover codex with the start gate", () => {
    expect(sectionOf(PAGE, "The start gate of a pi session")).toContain("This gate does not cover `codex`.");
  });

  it.each(["for both providers", "for Claude and Pi"])("no longer says %s", (words) => {
    expect(flat(readDoc(PAGE))).not.toContain(words);
  });

  it.each(["AGENTS.md", "docs/orchestrator.md", "docs/planner.md"])("is in the text of %s about the page", (path) => {
    // The text from the link of the page up to the link of the next page.
    const [, ...afterLinks] = flat(readDoc(path)).split(/\]\((?:docs\/)?sessions\.md\)/);
    const texts = afterLinks.map((text) => text.split("](")[0]);

    expect(texts.filter((text) => text.includes("the name step of a Codex session"))).toHaveLength(1);
  });
});

describe("a failed store of the Codex ID in the other docs", () => {
  const REFERENCE = "skills/tasker/references/name-codex-session.md";
  const failedStore = () => markdownSubsection(readDoc(REFERENCE), "A failed store");

  it("gives the line of stderr in the reference", () => {
    expect(failedStore().split("\n")).toContain(
      "The name is set and proved. The Codex ID is not stored. If the sandbox of Codex blocked the store, run this " +
        "command again through the automatic review. If not, or if it fails again, tell the user this error and go on " +
        "with the start.",
    );
  });

  it("gives the same rule in the reference", () => {
    expectOrder(flat(failedStore()), [
      "This error does not stop the session.",
      "If the sandbox of Codex blocked the store, the session runs the same command again through the automatic review.",
      "After a failure with another reason, or a failure after this review, the session tells the user the error.",
      "Then it goes on with its start.",
      "](../../../docs/sessions.md#the-name-step-of-a-codex-session)",
    ]);
  });

  it("leaves the next step of the session to the name step in docs/dev/code/data-root.md", () => {
    expect(flat(readDoc("docs/dev/code/data-root.md"))).toContain(
      "If the command cannot get or store the ID, the column stays NULL. The name step says what the session then does.",
    );
  });
});

describe("the retry of a failed Codex rename in the docs of the ticket planner", () => {
  const part = (path: string, heading: string) => flat(markdownSubsection(readDoc(path), heading));

  it("comes before the wait for the user in docs/dev/planner.md", () => {
    expectOrder(part("docs/dev/planner.md", "The ticket set planner"), [
      "If this rename fails, the session runs `tasker name-codex-session <final name>` one time.",
      "](../sessions.md#the-name-step-of-a-codex-session) gives the rules for this run",
      "After exit code 0, the session starts the work on the request.",
      "If the run fails, the session does no work on the request.",
    ]);
  });

  it("comes before the part of the user in the reference", () => {
    expectOrder(part("skills/tasker/references/ticket-planner.md", "A failed rename"), [
      "`name the Codex session:`",
      "with the final name one time",
      "](../../../docs/sessions.md#the-name-step-of-a-codex-session)",
      "If this run fails, the session does no work on the request.",
      "Then ask the session to run the same command again.",
    ]);
  });
});

describe("the provider codex in docs/config.md", () => {
  const PAGE = "docs/config.md";
  const seam = () => markdownSubsection(readDoc(PAGE), "The seam of a provider");

  it("is a value of the key provider of a session role", () => {
    const row = tableRow(markdownSection(readDoc(PAGE), "`sessions`") ?? "", "provider");

    for (const provider of ['`"claude"`', '`"pi"`', '`"codex"`']) expect(row).toContain(provider);
  });

  it("is not a value that sessions refuses", () => {
    expect(flat(readDoc(PAGE))).not.toContain("`sessions.<role>.provider` does not accept `codex`");
  });

  it("has a row in the table of the seam", () => {
    const row = tableRow(seam(), "codex");

    for (const text of [
      "](sessions.md#the-name-step-of-a-codex-session)",
      "`--model <model>`",
      "`-c model_reasoning_effort=<effort>`",
      "`codex queue --thread <Codex ID> --message <text>`",
    ]) {
      expect(row).toContain(text);
    }
  });

  it("starts each session of a role with --approve-for-me", () => {
    const paragraphs = seam()
      .split("\n\n")
      .filter((paragraph) => paragraph.includes("--approve-for-me"));

    expect(paragraphs).toHaveLength(1);
    const text = flat(paragraphs[0]);
    expect(text).toContain("`codex --approve-for-me --model <model> -c model_reasoning_effort=<effort>");
    expect(text).toMatch(/Each Codex start of a session role has [^.]*flag, also a start by hand/);
    expect(text).toContain("no other sandbox or approval argument");
    expect(text).toContain("no fallback");
  });

  it("gives the command with --approve-for-me only on this page", () => {
    const pages = ["docs", "skills"].flatMap(filesUnder).filter((path) => path.endsWith(".md"));

    expect(pages.filter((path) => flat(readDoc(path)).includes("codex --approve-for-me"))).toEqual([PAGE]);
  });

  it("does not claim support for the work after the start", () => {
    expect(flat(seam())).toContain(
      "A start with `codex` does not show support for messages, scheduled jobs or subagents.",
    );
  });
});

describe("a Codex question session in docs/dev/question-pane/question-pane.md", () => {
  const PAGE = "docs/dev/question-pane/question-pane.md";
  const part = (heading: string) => flat(markdownSubsection(readDoc(PAGE), heading));

  it("gives the check after a known start error", () => {
    const text = part("Start");

    expectOrder(text, ["With the provider `codex`", "`herdr agent get <new pane id>`"]);
    for (const error of ["`timeout`", "`agent_name_not_found`"]) expect(text).toContain(error);
  });

  it("reads no pane after a failure", () => {
    expect(part("Start")).toMatch(/After a failure[^.]*, the opener subagent [^.]*reads no pane/);
  });

  it("links the name step", () => {
    expect(part("The question session")).toContain("](../../sessions.md#the-name-step-of-a-codex-session)");
  });

  it("does not number the start line shown again as a start step", () => {
    const text = part("The question session");

    expect(text).toContain("The start line shown again is not the first reply");
    expect(text).not.toContain("is not a fourth start step");
  });
});

describe("the name step in the lists of the allowed commands", () => {
  const RULES = "docs/dev/shared/tasker-commands.md";
  const LISTS = "docs/dev/orchestrator/allowed-commands.md";
  const COMMAND = "`tasker name-codex-session";

  it("is an exception of the orchestrator-command rule for the provider codex", () => {
    const [list, exceptions] = sectionOf(RULES, "The orchestrator-command rule").split(
      "The rule has these exceptions:",
    );

    expect(exceptions, "the list of the exceptions").toBeDefined();
    const items = exceptions.split(" - ").filter((item) => item.includes(COMMAND));
    expect(items).toHaveLength(1);
    expect(items[0]).toContain("the provider `codex`");
    expect(list).not.toContain(COMMAND);
  });

  it("lets the opener subagent run the check of a start", () => {
    expect(sectionOf(LISTS, "The opener subagent")).toMatch(/- K8: [^.]*`herdr agent get`/);
  });

  it("is a command of a question session", () => {
    expect(sectionOf(LISTS, "A question session")).toContain(COMMAND);
  });

  it("is a command of a Codex orchestrator, after the forms for claude", () => {
    expectOrder(sectionOf(LISTS, "The orchestrator"), [
      "This list gives the forms for an orchestrator with the provider `claude`.",
      COMMAND,
    ]);
  });
});
