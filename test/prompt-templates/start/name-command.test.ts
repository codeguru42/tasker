import { describe, expect, it } from "vitest";
import { readPromptTemplate } from "../../../src/prompts/template-file.js";
import { words } from "../../helpers/doc-text.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

describe.each([
  ["start", "orchestrator-milestone"],
  ["start", "orchestrator-set"],
  ["start", "spec-planner"],
  ["start", "ticket-planner"],
  ["start", "ticket-planner-handoff"],
  ["start", "ticket-planner-no-milestone"],
  ["handoff", "orchestrator"],
])("the name command of prompt-templates/%s/%s.md", (family, name) => {
  it("has a placeholder with its meaning", () => {
    expect(readPromptTemplate(familyTemplatePath(family, name)).placeholders).toMatchObject({
      NAME_COMMAND: "The command that gives a Codex session its own name, or null.",
    });
  });

  it.each([[null], [`tasker name-codex-session 'Say "hi" \\ it'\\''s' --session-id '7'`]])(
    "keeps the value %j, also on one line",
    (value) => {
      const others = Object.keys(readPromptTemplate(familyTemplatePath(family, name)).placeholders);
      const filled = fillFamilyTemplate(family, name, {
        ...Object.fromEntries(others.map((placeholder) => [placeholder, "x"])),
        NAME_COMMAND: value,
      });

      expect(readPromptFields(filled)).toMatchObject({ name_command: value });
      expect(readPromptFields(filled.split("\n").join(" "))).toMatchObject({ name_command: value });
    },
  );

  it("runs before the ack and the role work, as docs/sessions.md says", () => {
    const text = words(familyTemplateBody(family, name)).join(" ").replaceAll("`", "");

    expect(text).toContain(
      "If name_command is not null, run it after your start reads, and before your ack and your role work",
    );
    expect(text).toMatch(/The name step of a Codex session("? of |\]\()docs\/sessions\.md/);
  });
});
