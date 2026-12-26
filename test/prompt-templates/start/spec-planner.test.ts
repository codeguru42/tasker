import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { markdownSection, markdownSubsection, words } from "../../helpers/doc-text.js";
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

const INTERVIEW_EXCEPTION =
  "For the spec planner, [the interview rule](../spec-planner/spec-planner.md#the-interview) wins over this bullet where this bullet puts every open question in a round.";

function readDoc(path: string): string {
  return readFileSync(packagePath(path), "utf8");
}

/** Give a `##` section of the spec planner rules with one space between its words. */
function specPlannerSection(heading: string): string {
  return words(markdownSection(readDoc("docs/dev/spec-planner/spec-planner.md"), heading) ?? "").join(" ");
}

/** Give the top-level bullet that starts with the words, with one space between its words. */
function bullet(section: string, start: string): string {
  const found = section.split(/\n(?=- )/).find((part) => part.startsWith(`- ${start}`));
  return words(found ?? "").join(" ");
}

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

  it("names the role docs and the one required skill", () => {
    const body = familyTemplateBody("start", "spec-planner");
    expect(body).toContain("docs/spec-planner.md");
    expect(body).not.toContain("grilling");
    expect(body.split("\n")).toContain("Use the skill `domain-modeling` to build the spec.");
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

describe("the interview rule of the spec planner", () => {
  it("defines the design tree and the frontier", () => {
    const section = specPlannerSection("The interview");
    expect(section).toContain("The design tree is the map of the decisions of the spec.");
    expect(section).toContain("The frontier is the set of open questions that depend on no other open question.");
  });

  it("gives the parts of the rule", () => {
    const section = specPlannerSection("The interview");
    expect(section).toContain("Keep a design tree of the spec. After the answers of a round, update the tree.");
    expect(section).toContain("In each round, ask only the questions of the frontier.");
    expect(section).toContain("Give a recommendation with each question");
    expect(section).toContain(
      'Take the word "yes" of the user to a question as the acceptance of the recommendation of that question.',
    );
  });

  it("gives all open questions on request", () => {
    const section = specPlannerSection("The interview");
    expect(section).toContain(
      "If the user asks to see the open questions, give all of them, also the questions outside the frontier.",
    );
    expect(section).toContain("../shared/working-with-the-user.md#the-spec-planners-questions");
  });

  it("keeps the queue order and the rules for an answer", () => {
    const section = specPlannerSection("The interview");
    expect(section).toContain("The frontier does not change which question a question pane shows.");
    expect(section).toContain('A "yes" to a confirm question accepts the decision that the confirm question shows');
    expect(section).toContain("../question-pane/question-pane.md#the-question-file");
    expect(section).toContain("../question-pane/question-pane.md#send-a-decision");
    expect(section).toContain("../shared/working-with-the-user.md#a-grilling-session");
    expect(section).toContain("../shared/working-with-the-user.md#a-decision-of-the-user");
  });

  it("wins over each rule that puts every open question in a round", () => {
    const doc = readDoc("docs/dev/shared/working-with-the-user.md");
    const reply = markdownSection(doc, "The form of a reply") ?? "";
    const grilling = markdownSubsection(doc, "A grilling session");
    const bullets = [
      bullet(reply, "A reply gives all open questions in one numbered list."),
      bullet(reply, "The list holds each question that is still open"),
      bullet(grilling, "In each round, the session puts every open decision in one numbered list"),
      bullet(grilling, "In every round, the session gives each open question in full."),
    ];
    for (const text of bullets) {
      expect(text).toContain(INTERVIEW_EXCEPTION);
    }
  });
});

describe("the required skill of the spec planner", () => {
  it("requires only domain-modeling in the rules", () => {
    const section = specPlannerSection("Skills");
    expect(section).toContain(
      "Use the skill `domain-modeling` to build the spec with the user. It is the only required skill.",
    );
    expect(section).toContain("If it is missing, name it to the user and stop before the first design question.");
    expect(section).not.toContain("grilling");
  });

  it("installs only domain-modeling on a new machine", () => {
    const setup = readDoc("docs/dev/orchestrator/setup.md");
    expect(setup).toContain(
      "npx skills@latest add mattpocock/skills --skill domain-modeling --agent claude-code --yes",
    );
    expect(setup).not.toContain("grilling");
  });
});
