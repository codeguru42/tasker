import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { readPromptTemplate } from "../../../src/prompts/template-file.js";
import { questionPaneTemplateProblems, sessionReadProblems } from "../../helpers/prompt-templates.js";

const path = packagePath("prompt-templates/question-pane/opener.md");

function problems(values: Record<string, string | null>): string[] {
  return questionPaneTemplateProblems(path, values);
}

const sample = {
  NAME: "value-NAME",
  OWNER_NAME: "value-OWNER_NAME",
  OWNER_PANE_ID: "value-OWNER_PANE_ID",
  LOCAL_CLONE: "value-LOCAL_CLONE",
  REPO_KEY: "value-REPO_KEY",
  QUESTION_ID: "value-QUESTION_ID",
  SCRIPTS_DIR: null,
  WRITER_FOLDER: "value-WRITER_FOLDER",
  FIRST_REPLY: "Issue: x\nSecond line",
};

describe("prompt-templates/question-pane/opener.md", () => {
  it("has no problem after a fill", () => {
    expect(problems(sample)).toEqual([]);
  });

  it("keeps a brace name in the first reply word for word", () => {
    expect(problems({ ...sample, FIRST_REPLY: "Issue: x\nThe text {{NAME}} stays." })).toEqual([]);
  });

  it("reads the body of the session file", () => {
    expect(sessionReadProblems(path)).toEqual([]);
  });

  describe("the read of the question entry", () => {
    const body = readPromptTemplate(path).body;
    const orchestratorAt = body.indexOf("For an orchestrator, keep these steps in order:");
    const planner = body.slice(body.indexOf("For a planner,"), orchestratorAt);
    const orchestrator = body.slice(orchestratorAt);
    const missingPath = "repos.<repo_key>.sessions.question";

    it.each([
      ["planner", planner],
      ["orchestrator", orchestrator],
    ])("reads the entry and reports its path if it is missing: %s", (_owner, text) => {
      expect(orchestratorAt).toBeGreaterThan(-1);
      expect(text).toContain("`.sessions.question`");
      expect(text).toContain(missingPath);
    });

    it("gives the rule for a missing entry before the split of the pane", () => {
      const rule = orchestrator.indexOf(missingPath);
      expect(rule).toBeGreaterThan(-1);
      expect(rule).toBeLessThan(orchestrator.indexOf("herdr pane split"));
    });

    it.each([".sessions.kind", ".sessions.models", "Omit them if there is no role entry"])(
      "does not contain: %s",
      (words) => {
        expect(body).not.toContain(words);
      },
    );
  });
});
