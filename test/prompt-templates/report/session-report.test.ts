import { describe, expect, it } from "vitest";
import { checkPromptTemplate } from "../../../src/prompts/template-file.js";
import { familyTemplateBody, familyTemplatePath } from "../../helpers/prompt-templates.js";

const BODY = `Report: {{TOPIC}} ({{REPORT_ID}})

{{ACTIONS}}

{{FACTS}}

Open questions:
{{QUESTION_IDS}}

Handoff recommendation: {{HANDOFF}}. {{REASON}}
`;

describe("the template report/session-report", () => {
  it("is a valid template file", () => {
    expect(checkPromptTemplate(familyTemplatePath("report", "session-report"))).toEqual([]);
  });

  it("gives the parts of a report in their order", () => {
    expect(familyTemplateBody("report", "session-report")).toBe(BODY);
  });
});
