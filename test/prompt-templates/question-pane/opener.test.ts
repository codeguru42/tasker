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

    const step4 = orchestrator.slice(
      orchestrator.indexOf("\n4. Run `tasker show-config"),
      orchestrator.indexOf("\n5. Run `herdr pane split"),
    );
    const failedRead =
      "If the exit code is not 0 or the output is not JSON, the read failed. " +
      "After a failed read, split no pane and start no session. " +
      "Report the command, the exit code and the error, and report no missing path.";
    const missingEntry =
      "If a read that works gives no such entry, split no pane and start no session. " +
      `Report the missing path \`${missingPath}\`.`;

    describe.each([
      ["planner", planner, "open-question-pane.js"],
      ["step 4 of the orchestrator", step4, undefined],
    ])("a failed read: %s", (_owner, text, start) => {
      it("opens no pane and reports the command, the exit code and the error", () => {
        expect(text).toContain(failedRead);
      });

      it("reports the missing path only after a read that works", () => {
        expect(text).toContain(missingEntry);
        expect(text.split(missingPath)).toHaveLength(2);
        expect(text.indexOf(missingEntry)).toBeGreaterThan(text.indexOf(failedRead));
      });

      it("does no later step", () => {
        const stop = text.indexOf("After a failed read or a missing entry, do no later step.");
        expect(stop).toBeGreaterThan(text.indexOf(missingEntry));
        if (start !== undefined) expect(text.indexOf(start)).toBeGreaterThan(stop);
      });
    });
  });
});
