import { describe, expect, it } from "vitest";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

const path = familyTemplatePath("start", "ticket-set-planner");
const placeholders = [
  "NAME",
  "REPO_KEY",
  "LOCAL_CLONE",
  "REPORT_PANE_ID",
  "PANE_ITEM_ID",
  "ITEM_KIND",
  "SOURCE_PATH",
  "TARGET_ISSUE_KEY",
  "ITEM_TEXT",
];

const values = {
  NAME: 'ticket-set-"quoted"-\\name',
  REPO_KEY: 'owner/"repo"\\path',
  LOCAL_CLONE: "/tmp/clone\\repo",
  REPORT_PANE_ID: null,
  PANE_ITEM_ID: "spec-planner-m32-1-1",
  ITEM_KIND: "request",
  SOURCE_PATH: "/tmp/source\\item.md",
  TARGET_ISSUE_KEY: null,
  ITEM_TEXT: "First line\\literal\\nSecond line",
};

const expected = {
  name: values.NAME,
  repo_key: values.REPO_KEY,
  local_clone: values.LOCAL_CLONE,
  report_pane_id: null,
  pane_item_id: values.PANE_ITEM_ID,
  item_kind: values.ITEM_KIND,
  source_path: values.SOURCE_PATH,
  target_issue_key: null,
};

describe("prompt-templates/start/ticket-set-planner.md", () => {
  it("has valid front matter and declares each placeholder", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual(placeholders);
  });

  it("uses one JSON field block for the structured start data", () => {
    const body = familyTemplateBody("start", "ticket-set-planner");
    const json = /```json\n([\s\S]*?)\n```/.exec(body)?.[1];
    expect(json).toBeDefined();
    for (const key of Object.keys(expected)) {
      expect(json).toContain(`"${key}": {{${key.toUpperCase()}}}`);
      expect(body.replace(json!, "")).not.toContain(`{{${key.toUpperCase()}}}`);
    }
    expect(body.replace(/```json\n[\s\S]*?\n```/, "")).toContain("ITEM_TEXT");
  });

  it("fills and parses the start fields after the prompt lines join", () => {
    const filled = fillFamilyTemplate("start", "ticket-set-planner", values);
    expect(readPromptFields(filled)).toEqual(expected);
    expect(readPromptFields(filled.split("\n").join(" "))).toEqual(expected);
    expect(filled).toContain("First line\\literal\\nSecond line");
  });
});
