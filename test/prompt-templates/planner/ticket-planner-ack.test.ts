import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

const path = familyTemplatePath("planner", "ticket-planner-ack");
const placeholders = ["MILESTONE_SLUG", "OWN_NAME", "SENDER_PANE_ID"];
const values = { MILESTONE_SLUG: "say-hi-its", OWN_NAME: "ticket-planner-say-hi-its", SENDER_PANE_ID: "w11:p20" };
const expected = { milestone_slug: "say-hi-its", own_name: "ticket-planner-say-hi-its", sender_pane_id: "w11:p20" };

describe("prompt-templates/planner/ticket-planner-ack.md", () => {
  it("has valid front matter and declares each placeholder", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual(placeholders);
  });

  it("goes to the pane of --report-to, which is the pane of the old ticket planner in a handoff", () => {
    expect(readPromptTemplate(path).description).toBe(
      "Load this template when the M32 ticket planner acknowledges its start to the pane of --report-to. In a handoff, this is the pane of the old ticket planner.",
    );
  });

  // Case 10
  it("names the milestone slug in the front matter and in the JSON field", () => {
    const text = readFileSync(path, "utf8");
    expect(text).toContain("\n  MILESTONE_SLUG: The milestone slug.\n");
    expect(text).not.toContain("PLANNER_SLUG");
    const filled = fillFamilyTemplate("planner", "ticket-planner-ack", values);
    expect(readPromptFields(filled)).toMatchObject({ milestone_slug: "say-hi-its" });
    expect(filled).not.toContain("planner_slug");
  });

  it("uses the fixed first line and exact JSON fields", () => {
    const body = familyTemplateBody("planner", "ticket-planner-ack");
    expect(body.split("\n")[0]).toBe("TICKET-PLANNER: ACK. The start prompt arrived.");
    expect([...body.matchAll(/```json\n[\s\S]*?\n```/g)]).toHaveLength(1);
    const filled = fillFamilyTemplate("planner", "ticket-planner-ack", values);
    expect(readPromptFields(filled)).toEqual(expected);
  });

  it("restores joined line breaks without changing the acknowledgment", () => {
    const filled = fillFamilyTemplate("planner", "ticket-planner-ack", values);
    const message = filled.replace(/\n/g, " LINE-BREAK ");
    const restored = message.replace(/ LINE-BREAK /g, "\n");
    expect(restored.split("\n")[0]).toBe("TICKET-PLANNER: ACK. The start prompt arrived.");
    expect(readPromptFields(restored)).toEqual(expected);
    expect(Object.keys(readPromptFields(restored))).toEqual(placeholders.map((key) => key.toLowerCase()));
  });
});
