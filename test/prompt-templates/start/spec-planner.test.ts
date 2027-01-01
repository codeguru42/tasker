import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { markdownSection, markdownSubsection, readDoc, words } from "../../helpers/doc-text.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

const path = familyTemplatePath("start", "spec-planner");
const placeholders = [
  "REPO_KEY",
  "INITIAL_NAME",
  "MILESTONE_SLUG",
  "SPEC_PLANNER_NUMBER",
  "SPEC_PLANNER_FOLDER",
  "FOLLOW_UP_SPEC_PLANNER",
  "TAB",
  "REPORT_PANE_ID",
  "SCRIPTS_DIR",
  "POINTS_PATH",
  "SUBAGENT_OVERRIDES",
  "NAME_COMMAND",
];

const INTERVIEW_EXCEPTION =
  "For the spec planner, [the interview rule](../spec-planner/spec-planner.md#the-interview) wins over each rule of this section that puts every open question in a round.";

/** Give a `##` section of the spec planner rules with one space between its words. */
function specPlannerSection(heading: string): string {
  return words(markdownSection(readDoc("docs/dev/spec-planner/spec-planner.md"), heading) ?? "").join(" ");
}

function values(initialName: string, tab: string | null, reportPaneId: string | null) {
  return {
    REPO_KEY: "codeguru42/tasker",
    INITIAL_NAME: initialName,
    MILESTONE_SLUG: "m32-initial-planner",
    SPEC_PLANNER_NUMBER: 1,
    SPEC_PLANNER_FOLDER: "/data/codeguru42-tasker/m32-initial-planner/spec-planners/1/",
    FOLLOW_UP_SPEC_PLANNER: false,
    TAB: tab,
    REPORT_PANE_ID: reportPaneId,
    SCRIPTS_DIR: "/opt/tasker/herdr-scripts",
    POINTS_PATH: null,
    SUBAGENT_OVERRIDES: null,
    NAME_COMMAND: null,
  };
}

function expected(initialName: string, tab: string | null, reportPaneId: string | null) {
  return {
    repo_key: "codeguru42/tasker",
    initial_name: initialName,
    milestone_slug: "m32-initial-planner",
    spec_planner_number: 1,
    spec_planner_folder: "/data/codeguru42-tasker/m32-initial-planner/spec-planners/1/",
    follow_up_spec_planner: false,
    tab,
    report_pane_id: reportPaneId,
    scripts_dir: "/opt/tasker/herdr-scripts",
    points_path: null,
    subagent_overrides: null,
    name_command: null,
  };
}

describe("prompt-templates/start/spec-planner.md", () => {
  it("has valid front matter and declares each placeholder", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual(placeholders);
  });

  // Case 10
  it("names the milestone slug in the front matter and in the JSON field", () => {
    const text = readFileSync(path, "utf8");
    expect(text).toContain("\n  MILESTONE_SLUG: The milestone slug.\n");
    expect(text).not.toContain("PLANNER_SLUG");
    const filled = fillFamilyTemplate("start", "spec-planner", values("M32 — Initial Planner", null, null));
    expect(readPromptFields(filled)).toMatchObject({ milestone_slug: "m32-initial-planner" });
    expect(filled).not.toContain("planner_slug");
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
    expect(body).toContain("grill the user to determine the spec until you both come to a mutual understanding of the requirements.");
  });

  it("stops when a required skill is missing", () => {
    const lines = familyTemplateBody("start", "spec-planner").split("\n");
    expect(lines).toContain("If a required skill is missing, name it to the user and stop before the first design question.");
  });

  it("explains the field for the last steps", () => {
    const text = words(familyTemplateBody("start", "spec-planner")).join(" ");
    expect(text).toContain(
      "The `follow_up_spec_planner` field says which last steps you do. `true` means the steps of a follow up spec planner. `false` means the steps of spec planner 1, also when your number is above 1.",
    );
  });

  it("describes the tab field", () => {
    const lines = familyTemplateBody("start", "spec-planner").split("\n");
    expect(lines).toContain("The `tab` field gives the herdr tab that the start made, or `null`.");
  });

  it("describes the report pane field", () => {
    const lines = familyTemplateBody("start", "spec-planner").split("\n");
    expect(lines).toContain("The `report_pane_id` field gives the herdr pane for your ack and your reports, or `null`.");
  });

  it("asks for one ack before the check of the required skill", () => {
    const body = familyTemplateBody("start", "spec-planner");
    const ack = [
      "If `report_pane_id` is not `null`, send one ack to that pane right after your start reads.",
      "Send it before your first question to the user.",
      'The section "The ack of the start" of `docs/dev/spec-planner/spec-planner.md` gives the text of the ack.',
      "If `report_pane_id` is `null`, send no ack.",
    ].join("\n");
    expect(body).toContain(`\n${ack}\n`);
    expect(body.indexOf("\nIf a required skill is missing")).toBeGreaterThan(body.indexOf(ack));
  });

  it("describes the folder of the herdr scripts", () => {
    expect(readPromptTemplate(path).placeholders).toHaveProperty("SCRIPTS_DIR");
    const lines = familyTemplateBody("start", "spec-planner").split("\n");
    expect(lines).toContain("The `scripts_dir` field gives the folder of the herdr scripts.");
    expect(lines).toContain(
      "Take the path of each herdr script from `scripts_dir`, for example `<scripts_dir>/send-pane-message.js`.",
    );
  });

  it("describes the points file", () => {
    expect(readPromptTemplate(path).placeholders).toHaveProperty("POINTS_PATH");
    const body = familyTemplateBody("start", "spec-planner");
    expect(body).toContain(
      "The `points_path` field gives the file with the points that you must add to the spec, or `null`.",
    );
    expect(body).toContain("If the read fails, tell the user the command and the error.");
  });
});

describe("the ack of the start of the spec planner", () => {
  it.each([
    "SPEC-PLANNER: ACK. The spec planner started. Own name: <own name>. Pane ID: <own pane id>.",
    "It is not the final report.",
    "This rule also holds for a session that follows the prompt of a start with `--no-session`.",
    "<scripts_dir>/send-pane-message.js",
    "$HERDR_PANE_ID",
    "After an empty value or a failed send, go on with your start steps.",
    "If `report_pane_id` is `null`, send no ack.",
  ])("contains: %s", (text) => {
    expect(specPlannerSection("The ack of the start")).toContain(text);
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
    for (const section of [reply, grilling]) {
      // A text with one copy of the sentence splits into two parts.
      expect(words(section).join(" ").split(INTERVIEW_EXCEPTION)).toHaveLength(2);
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
