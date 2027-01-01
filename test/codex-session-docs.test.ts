import { describe, expect, it } from "vitest";
import { expectOrder, flat, markdownSection, readDoc } from "./helpers/doc-text.js";

const NAME_STEP = "The name step of a Codex session";

// The section of the doc on one line. It fails the test when the section is missing.
function sectionOf(path: string, heading: string): string {
  const section = markdownSection(readDoc(path), heading);
  expect(section, `${path} has no section "${heading}"`).toBeDefined();
  return flat(section);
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

  it("does not stop the session for a failed store after the proof", () => {
    expect(sectionOf(PAGE, NAME_STEP)).toContain(
      "If stderr says that the name is set and proved but the Codex ID is not stored, the session tells the user the " +
        "error and goes on with its start.",
    );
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
