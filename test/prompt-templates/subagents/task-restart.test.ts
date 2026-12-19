import { describe, expect, it } from "vitest";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { fieldsOf } from "../../helpers/prompts.js";
import { fillSubagentTemplate, subagentTemplateBody, subagentTemplatePath } from "../../helpers/subagent-prompts.js";

const sample: Record<string, string> = {
  ISSUE_KEY: "codeguru42/tasker#108",
  SESSION_NAME: "codeguru42-tasker-108-2",
  TASK_STATE: "executing",
  WORKTREE_PATH: "../tasker-worktrees/codeguru42-tasker-108-2",
};

function fill(): string {
  return fillSubagentTemplate("task-restart", sample);
}

describe("prompt template subagents/task-restart", () => {
  it("is a valid prompt template", () => {
    expect(checkPromptTemplate(subagentTemplatePath("task-restart"))).toEqual([]);
  });

  it("has exactly the placeholders of the issue", () => {
    expect(Object.keys(readPromptTemplate(subagentTemplatePath("task-restart")).placeholders)).toEqual([
      "ISSUE_KEY",
      "SESSION_NAME",
      "TASK_STATE",
      "WORKTREE_PATH",
    ]);
  });

  it("fills with fillTemplate with no throw, so no placeholder name collides with an untrusted name", () => {
    expect(() => fill()).not.toThrow();
  });

  it("holds the suffix and the state after a fill", () => {
    const filled = fill();
    expect(filled).not.toContain("{{");
    expect(filled).toContain("codeguru42-tasker-108-2");
    expect(fieldsOf(filled).task_state).toBe("executing");
    expect(filled).toContain("../tasker-worktrees/codeguru42-tasker-108-2");
  });

  it("captures the restart fields", () => {
    const values = { ...sample, WORKTREE_PATH: "../work 'tree' \\\\path\nnext" };
    const filled = fillSubagentTemplate("task-restart", values);
    const expected = {
      issue_key: sample.ISSUE_KEY,
      session_name: sample.SESSION_NAME,
      task_state: "executing",
      worktree_path: values.WORKTREE_PATH,
    };
    expect(fieldsOf(filled)).toEqual(expected);
    expect(fieldsOf(filled.split("\n").join(" "))).toEqual(expected);
  });

  it("names the source of the task state and the worktree of the new session", () => {
    const filled = fill();
    expect(filled).toContain(
      "The `task_state` field is the state from the `state:` line of `tasker task show <issue_key>`.",
    );
    expect(filled).toContain("The `worktree_path` field is the task worktree of your new session name.");
  });

  it("says that it is a second session and names the suffix", () => {
    const body = subagentTemplateBody("task-restart");
    expect(body).toContain("You are a second session for a ticket");
    expect(body).toContain("has a suffix");
  });
});
