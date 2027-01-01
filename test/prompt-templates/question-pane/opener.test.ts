import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { readPromptTemplate } from "../../../src/prompts/template-file.js";
import { expectOrder } from "../../helpers/doc-text.js";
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

  const body = readPromptTemplate(path).body;
  const orchestratorAt = body.indexOf("For an orchestrator, keep these steps in order:");
  const planner = body.slice(body.indexOf("For a planner,"), orchestratorAt);
  const orchestrator = body.slice(orchestratorAt);

  describe("the start of a Codex session", () => {
    it.each([
      ["planner", planner],
      ["orchestrator", orchestrator],
    ])("gives the flags of Codex and no -n: %s", (_owner, text) => {
      expect.soft(text).toContain("`--approve-for-me --model <model> -c model_reasoning_effort=<effort>`");
      expect.soft(text).toContain("Codex gets no `-n`");
    });

    const step6 = orchestrator.slice(
      orchestrator.indexOf("\n6. Run `herdr agent start"),
      orchestrator.indexOf("\n7. Run `herdr pane read"),
    );

    it("keeps the read of the pane after each start error of Claude and pi", () => {
      expect(step6).toContain("If it fails, still do step 7");
    });

    it("looks for a Codex session after a start error before step 7", () => {
      expectOrder(step6, [
        "For Codex, after the start error `timeout` or `agent_name_not_found`, run `herdr agent get <new pane id>` before step 7.",
        "After exit code 0, do step 7.",
        "After another exit code, and after each other start error, report the failure, leave the pane open and read no pane.",
      ]);
    });
  });

  describe("the read of the question entry", () => {
    const missingPath = "repos.<repo_key>.sessions.question";

    it.each([
      ["planner", planner],
      ["orchestrator", orchestrator],
    ])("reads the entry and reports its path if it is missing: %s", (_owner, text) => {
      expect(orchestratorAt).toBeGreaterThan(-1);
      expect(text).toContain("`.sessions.question`");
      expect(text).toContain(missingPath);
    });

    it.each([
      ["planner", planner],
      ["orchestrator", orchestrator],
    ])("calls the program of the session its provider: %s", (_owner, text) => {
      expect.soft(text).toContain("Its `provider` is the provider of the session.");
      expect.soft(text).not.toContain("is the kind");
    });

    it("sets the field kind of the script to the provider for a planner", () => {
      expect.soft(planner).toContain("`kind` to the provider of the session");
      expect
        .soft(planner)
        .toContain("fields `ownerPaneId`, `cwd`, `agentName`, `kind`, `args`, `prompt`, and `decisionDir`");
    });

    it("sets the flag --kind to the provider for an orchestrator", () => {
      expect.soft(orchestrator).toContain("`<kind>` is the provider of the session from step 4.");
      expect.soft(orchestrator).toContain("herdr agent start <name> --kind <kind>");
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
