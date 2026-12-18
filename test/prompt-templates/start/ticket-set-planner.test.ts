import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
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
  "AD_HOC_FOLDER",
  "ITEM_TEXT",
];

const values = {
  NAME: 'ticket-set-\'single\'-"quoted"-\\name',
  REPO_KEY: 'owner/"repo"\\path',
  LOCAL_CLONE: "/tmp/clone\\repo",
  REPORT_PANE_ID: "w1:p2",
  PANE_ITEM_ID: "spec-planner-m32-1-p1-m1-1",
  ITEM_KIND: "request",
  SOURCE_PATH: "/tmp/source\\item.md",
  TARGET_ISSUE_KEY: null,
  AD_HOC_FOLDER: "/data/codeguru42-tasker/M32-Initial-Planner/ticket-set-abc123def456",
  ITEM_TEXT: "First line\\\\literal\\nSecond line",
};

const expected = {
  name: values.NAME,
  repo_key: values.REPO_KEY,
  local_clone: values.LOCAL_CLONE,
  report_pane_id: "w1:p2",
  pane_item_id: values.PANE_ITEM_ID,
  item_kind: values.ITEM_KIND,
  source_path: values.SOURCE_PATH,
  target_issue_key: null,
  ad_hoc_folder: values.AD_HOC_FOLDER,
};

describe("prompt-templates/start/ticket-set-planner.md", () => {
  it("has valid front matter and declares each placeholder", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual(placeholders);
  });

  it("passes the ad hoc folder and points to the pane proposal file rule", () => {
    const body = familyTemplateBody("start", "ticket-set-planner");
    expect(body).toContain("docs/dev/shared/pane-proposals.md");
    const readList = body.slice(
      body.indexOf("Start by reading your own name and these docs"),
      body.indexOf("Follow the doc-read rule"),
    );
    expect(readList).not.toContain("docs/dev/shared/pane-proposals.md");
  });

  it("uses one JSON field block for the structured start data", () => {
    const body = familyTemplateBody("start", "ticket-set-planner");
    const blocks = [...body.matchAll(/```json\n([\s\S]*?)\n```/g)];
    expect(blocks).toHaveLength(1);
    const json = blocks[0][1];
    expect(json).toBeDefined();
    for (const key of Object.keys(expected)) {
      expect(json).toContain(`"${key}": {{${key.toUpperCase()}}}`);
      expect(body.replace(json, "")).not.toContain(`{{${key.toUpperCase()}}}`);
    }
    expect(body.replace(/```json\n[\s\S]*?\n```/, "")).toContain("ITEM_TEXT");
    expect(readPromptTemplate(path).placeholders.ITEM_KIND).toBe("request or pane-proposal.");
  });

  it.each(["request", "pane-proposal"])("carries a %s to the new session", (itemKind) => {
    const filled = fillFamilyTemplate("start", "ticket-set-planner", { ...values, ITEM_KIND: itemKind });
    expect(readPromptFields(filled).item_kind).toBe(itemKind);
    const body = familyTemplateBody("start", "ticket-set-planner");
    expect(body).toContain("Start one fresh planner subagent for each pane item.");
    expect(body).toContain("Do not start issue-draft,");
    expect(body).toContain("issue-review or issue-post subagents for a pane item.");
    const prose = body.replace(/\s+/g, " ");
    expect(prose).toContain("Save the result before sending it.");
    expect(prose).toContain("send the saved result without starting the draft again.");
  });

  it("fills and parses the start fields after the prompt lines join", () => {
    const filled = fillFamilyTemplate("start", "ticket-set-planner", values);
    expect(readPromptFields(filled)).toEqual(expected);
    expect(readPromptFields(filled.split("\n").join(" "))).toEqual(expected);
    const joined = filled.split("\n").join(" ");
    const itemTail = joined.slice(joined.indexOf("ITEM-TEXT ") + "ITEM-TEXT ".length);
    const encodedTail = itemTail.endsWith(" ") ? itemTail.slice(0, -1) : itemTail;
    expect(JSON.parse(`"${encodedTail}"`)).toBe("First line\\literal\nSecond line");
  });

  it("requires a nonempty return pane before delegation", () => {
    const body = familyTemplateBody("start", "ticket-set-planner").replace(/\s+/g, " ");
    expect(body).toMatch(/report_pane_id.{0,100}required.{0,80}nonempty|nonempty.{0,80}report_pane_id/);
    expect(body).toMatch(/before.{0,100}(?:start|delegate).{0,100}(?:missing|empty|nonempty)/i);
    expect(body).toMatch(/report_pane_id.{0,80}paneId|paneId.{0,80}report_pane_id/);
    const stopAt = body.indexOf("stop before you start a planner subagent");
    const startAt = body.indexOf("Start one fresh planner subagent");
    const sendAt = body.indexOf("send-pane-message.js");
    expect(stopAt).toBeGreaterThan(-1);
    expect(startAt).toBeGreaterThan(stopAt);
    expect(sendAt).toBeGreaterThan(startAt);
    for (const missingId of [null, ""]) {
      const fields = readPromptFields(fillFamilyTemplate("start", "ticket-set-planner", { ...values, REPORT_PANE_ID: missingId }));
      expect(fields.report_pane_id).toBe(missingId);
      expect(body).toContain("If it is missing or empty, report");
    }
    expect(readPromptFields(fillFamilyTemplate("start", "ticket-set-planner", values))).toMatchObject({
      report_pane_id: "w1:p2",
      target_issue_key: null,
    });
  });

  it("points fresh starts to the planner recovery procedure", () => {
    const body = familyTemplateBody("start", "ticket-set-planner").replace(/\s+/g, " ");
    expect(body).toMatch(/fresh-start and recovery rules|recovery rules/i);
    expect(body).toMatch(/planner-subagent\.md#the-life-of-a-planner-subagent/);
  });

  it("sends a matchable result to the recorded ticket set planner", () => {
    const rawBody = familyTemplateBody("start", "ticket-set-planner");
    const body = rawBody.replace(/\s+/g, " ");
    const resultSendStart = rawBody.indexOf("Use `report_pane_id` as `paneId`");
    const resultSendEnd = rawBody.indexOf("\n\n", resultSendStart);
    const resultSend = rawBody.slice(resultSendStart, resultSendEnd).replace(/\s+/g, " ");
    const planner = readFileSync("docs/dev/planner.md", "utf8").replace(/\s+/g, " ");
    const specPlanner = readFileSync("docs/dev/spec-planner/spec-planner.md", "utf8").replace(/\s+/g, " ");
    expect.soft(body).toMatch(/TICKET-SET-RESULT.{0,100}ticket set planner name.{0,100}pane item id/i);
    expect.soft(body).toMatch(/start data.{0,140}original item|original item.{0,140}start data/i);
    expect.soft(body).toMatch(/completed item.{0,120}id.{0,180}TICKET-SET-RESULT/i);
    expect.soft(body).toMatch(/full message on one line.{0,100}LINE-BREAK/i);
    expect.soft(body).toMatch(/report_pane_id.{0,100}paneId.{0,100}send-pane-message\.js/i);
    expect.soft(resultSend.match(/report_pane_id.{0,30}paneId|paneId.{0,30}report_pane_id/gi) ?? []).toHaveLength(1);
    expect.soft(planner).toMatch(/spec planner.{0,180}recorded id.{0,180}planner name/i);
    expect.soft(planner).toMatch(/own pane.{0,180}question id namespace|question id namespace.{0,180}own pane/i);
    expect.soft(planner).toMatch(/outcome separately under the received id|received id.{0,180}outcome separately/i);
    expect.soft(planner).toMatch(/even if.{0,120}before.{0,120}original item.{0,120}outcome/i);
    expect.soft(planner).toMatch(/repeated result.{0,100}keeps the recorded outcome/i);
    expect.soft(specPlanner).toMatch(/ticket set result.{0,120}receive rule/i);
  });
});
