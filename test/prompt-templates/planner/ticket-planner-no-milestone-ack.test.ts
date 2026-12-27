import { describe, expect, it } from "vitest";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

const NAME = "ticket-planner-no-milestone-ack";
const FIRST_LINE = "TICKET-PLANNER: ACK. The ticket planner started.";
const path = familyTemplatePath("planner", NAME);
const placeholders = ["OWN_NAME", "SENDER_PANE_ID"];
const values = { OWN_NAME: "ticket-planner-set-a1b2c3", SENDER_PANE_ID: "w11:p20" };
const expected = { own_name: "ticket-planner-set-a1b2c3", sender_pane_id: "w11:p20" };

describe("prompt-templates/planner/ticket-planner-no-milestone-ack.md", () => {
  it("has valid front matter and declares each placeholder", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual(placeholders);
  });

  it("says when to load it", () => {
    expect(readPromptTemplate(path).description).toBe(
      "Load this template when a ticket planner with no milestone acknowledges its start to the report pane.",
    );
  });

  it("uses the fixed first line and exact JSON fields", () => {
    const body = familyTemplateBody("planner", NAME);
    expect(body.split("\n")[0]).toBe(FIRST_LINE);
    expect([...body.matchAll(/```json\n[\s\S]*?\n```/g)]).toHaveLength(1);
    expect(readPromptFields(fillFamilyTemplate("planner", NAME, values))).toEqual(expected);
  });

  it("restores joined line breaks without changing the acknowledgment", () => {
    const filled = fillFamilyTemplate("planner", NAME, values);
    const message = filled.replace(/\n/g, " LINE-BREAK ");
    const restored = message.replace(/ LINE-BREAK /g, "\n");
    expect(restored.split("\n")[0]).toBe(FIRST_LINE);
    expect(readPromptFields(restored)).toEqual(expected);
  });
});
