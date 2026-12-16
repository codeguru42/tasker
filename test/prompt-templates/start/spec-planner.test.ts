import { describe, expect, it } from "vitest";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

const path = familyTemplatePath("start", "spec-planner");
const placeholders = [
  "REPO_KEY",
  "INITIAL_NAME",
  "PLANNER_SLUG",
  "SPEC_PLANNER_NUMBER",
  "SPEC_PLANNER_FOLDER",
  "TAB",
  "REPORT_PANE_ID",
];

function values(initialName: string, tab: string | null, reportPaneId: string | null) {
  return {
    REPO_KEY: "codeguru42/tasker",
    INITIAL_NAME: initialName,
    PLANNER_SLUG: "M32-Initial-Planner",
    SPEC_PLANNER_NUMBER: 1,
    SPEC_PLANNER_FOLDER: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/1/",
    TAB: tab,
    REPORT_PANE_ID: reportPaneId,
  };
}

function expected(initialName: string, tab: string | null, reportPaneId: string | null) {
  return {
    repo_key: "codeguru42/tasker",
    initial_name: initialName,
    planner_slug: "M32-Initial-Planner",
    spec_planner_number: 1,
    spec_planner_folder: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/1/",
    tab,
    report_pane_id: reportPaneId,
  };
}

describe("prompt-templates/start/spec-planner.md", () => {
  it("has valid front matter and declares each placeholder", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual(placeholders);
  });

  it("uses each placeholder as the whole value of one JSON field", () => {
    const body = familyTemplateBody("start", "spec-planner");
    const json = /```json\n([\s\S]*?)\n```/.exec(body)?.[1];
    expect(json).toBeDefined();
    for (const placeholder of placeholders) {
      expect(json).toContain(`{{${placeholder}}}`);
      expect(json).toMatch(new RegExp(`:\\s*\\{\\{${placeholder}\\}\\}`));
      expect(body.replace(json!, "")).not.toContain(`{{${placeholder}}}`);
    }
  });

  it("fills the JSON fields and keeps the joined prompt parseable", () => {
    const data = values("M32 — Initial Planner", null, null);
    const filled = fillFamilyTemplate("start", "spec-planner", data);
    expect(readPromptFields(filled)).toEqual(expected("M32 — Initial Planner", null, null));
    expect(typeof readPromptFields(filled).spec_planner_number).toBe("number");

    const withDestinations = fillFamilyTemplate("start", "spec-planner", values("M32 — Initial Planner", "w11:t4", "w11:pG"));
    expect(readPromptFields(withDestinations)).toEqual(expected("M32 — Initial Planner", "w11:t4", "w11:pG"));
    expect(readPromptFields(withDestinations.split("\n").join(" "))).toEqual(
      expected("M32 — Initial Planner", "w11:t4", "w11:pG"),
    );

    const unusualName = 'Planner "quoted" \\ path\nnext line';
    const escaped = fillFamilyTemplate("start", "spec-planner", values(unusualName, "w11:t4", "w11:pG"));
    expect(readPromptFields(escaped)).toEqual(expected(unusualName, "w11:t4", "w11:pG"));
    expect(readPromptFields(escaped.split("\n").join(" "))).toEqual(
      expected(unusualName, "w11:t4", "w11:pG"),
    );
  });

  it("names the role docs and required skills", () => {
    const body = familyTemplateBody("start", "spec-planner");
    expect(body).toContain("docs/spec-planner.md");
    expect(body).toContain("grilling");
    expect(body).toContain("domain-modeling");
    expect(body).toContain("grill the user to determine the spec until you both come to a mutual understanding of the requirements.");
  });

  it("stops when a required skill is missing", () => {
    const lines = familyTemplateBody("start", "spec-planner").split("\n");
    expect(lines).toContain("If a required skill is missing, name it to the user and stop before the first design question.");
  });

  it("describes the tab field", () => {
    const lines = familyTemplateBody("start", "spec-planner").split("\n");
    expect(lines).toContain("The `tab` field gives the herdr tab that the start made, or `null`.");
  });

  it("describes the report pane field", () => {
    const lines = familyTemplateBody("start", "spec-planner").split("\n");
    expect(lines).toContain("The `report_pane_id` field gives the herdr pane that you report to, or `null`.");
  });
});
