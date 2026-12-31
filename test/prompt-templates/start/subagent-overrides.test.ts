import { describe, expect, it } from "vitest";
import { readPromptTemplate } from "../../../src/prompts/template-file.js";
import { words } from "../../helpers/doc-text.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

describe.each([
  "orchestrator-milestone",
  "orchestrator-set",
  "spec-planner",
  "ticket-planner",
  "ticket-planner-no-milestone",
  "ticket-planner-no-milestone-handoff",
])("the subagent overrides of prompt-templates/start/%s.md", (name) => {
  it.each([[null], ["{}"], ['{"task":{"model":"opus"}}']])("keep the value %j, also on one line", (value) => {
    const others = Object.keys(readPromptTemplate(familyTemplatePath("start", name)).placeholders);
    const filled = fillFamilyTemplate("start", name, {
      ...Object.fromEntries(others.map((placeholder) => [placeholder, "x"])),
      SUBAGENT_OVERRIDES: value,
    });

    expect(readPromptFields(filled)).toMatchObject({ subagent_overrides: value });
    expect(readPromptFields(filled.split("\n").join(" "))).toMatchObject({ subagent_overrides: value });
  });

  it("win over the configuration output, as docs/sessions.md says", () => {
    const text = words(familyTemplateBody("start", name)).join(" ").replaceAll("`", "");

    expect(text).toContain("subagent_overrides");
    expect(text).toContain("At each subagent start, these values win over the configuration output for sessions");
    expect(text).toMatch(/The overrides of a start("? of |\]\()docs\/sessions\.md/);
  });
});
