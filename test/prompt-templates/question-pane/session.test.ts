import { statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { readPromptTemplate } from "../../../src/prompts/template-file.js";
import { expectOrder } from "../../helpers/doc-text.js";
import { questionPaneTemplateProblems } from "../../helpers/prompt-templates.js";

const path = packagePath("prompt-templates/question-pane/session.md");

function problems(values: Record<string, string>): string[] {
  return questionPaneTemplateProblems(path, values);
}

function body(): string {
  return readPromptTemplate(path).body;
}

const sample = {
  NAME: "question-x",
  OWNER_NAME: "orchestrator",
  OWNER_PANE_ID: "p_1",
  QUESTION_ID: "q1",
  WRITER_FOLDER: "/data/spec-planners/1/writer/",
  LOCAL_CLONE: "/tmp/clone",
  FIRST_REPLY: "Issue: x LINE-BREAK Second line",
};

describe("prompt-templates/question-pane/session.md", () => {
  it("has no problem after a fill", () => {
    expect(problems(sample)).toEqual([]);
  });

  it("reads the relocated question-pane rules", () => {
    const expectedPath = "docs/dev/question-pane/question-pane.md";
    const promptBody = body();
    const startReadPath = promptBody.split("Then read AGENTS.md, ")[1]?.split(", docs/dev/shared/working-with-the-user.md")[0];
    const rulesPath = (/In ([^,]+), the section The question session/.exec(promptBody))?.[1];

    expect(startReadPath).toBe(expectedPath);
    expect(rulesPath).toBe(expectedPath);
    expect(statSync(packagePath(expectedPath), { throwIfNoEntry: false })?.isFile()).toBe(true);
  });

  it("reads all of docs/dev/shared/doc-reads.md after a pull that worked", () => {
    expect(body()).toContain("read docs/dev/shared/doc-reads.md with the Read tool, in pieces to the end.");
  });

  it("names no section of docs/dev/shared/doc-reads.md as the start read", () => {
    expect(body()).not.toContain("The doc-read rule of docs/dev/shared/doc-reads.md");
  });

  it("keeps the old read of the five files", () => {
    expect(body()).toContain("run git fetch origin. Then read the five files with git show origin/main: and the path.");
  });

  it("shows the start line again on a status request before the first reply", () => {
    expect(body()).toContain(
      "Each time Claude Code asks for a status before that reply, show it again, alone, and continue.",
    );
  });

  it("gives a Codex session its name in a fourth start step", () => {
    expectOrder(body(), [
      "do only the four steps that follow",
      "Third, after a pull that worked,",
      "Fourth, only in Codex, run tasker name-codex-session {{NAME}}.",
      "FIRST-REPLY {{FIRST_REPLY}}",
    ]);
  });

  it("stops only if the name command still fails after the automatic review", () => {
    expect(body()).toContain(
      "If it still fails after the automatic review, show the command and the error, and stop.",
    );
  });

  it("holds no single quote", () => {
    expect(body().includes("'")).toBe(false);
  });

  it("stays within 300 words and 2000 characters", () => {
    expect(body().split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(300);
    expect(Array.from(body()).length).toBeLessThanOrEqual(2000);
  });
});
