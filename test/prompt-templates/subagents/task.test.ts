import { describe, expect, it } from "vitest";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { fieldsOf } from "../../helpers/prompts.js";
import { fillSubagentTemplate, subagentTemplateBody, subagentTemplatePath } from "../../helpers/subagent-prompts.js";

const ONE_WRITE =
  'The comment of step 11 of "Run one ticket" is your only write on GitHub issues, labels and the project board.';
const DENIAL = "After a denial, your report gives the exact command and the exact text of the denial, in full.";

const sample: Parameters<typeof fillSubagentTemplate>[1] = {
  ISSUE_KEY: "codeguru42/tasker#108",
  MILESTONE: null,
  OFF_LIMITS: null,
  LANDING_ORDER: "codeguru42/tasker#108",
  PARENT: null,
  QUOTA_SLOT: "slot-1",
  QUOTA_JOB: false,
  SESSION_NAME: "codeguru42-tasker-108",
  AGENT_FOLDER: "/tmp/agent-108",
  COMMENT_LINKS: null,
  TICKET_DOCS: null,
  HINTS: "none",
};

function fill(values: Parameters<typeof fillSubagentTemplate>[1] = {}): string {
  return fillSubagentTemplate("task", { ...sample, ...values });
}

describe("prompt template subagents/task", () => {
  it("is a valid prompt template", () => {
    expect(checkPromptTemplate(subagentTemplatePath("task"))).toEqual([]);
  });

  it("has exactly the placeholders of the issue", () => {
    expect(Object.keys(readPromptTemplate(subagentTemplatePath("task")).placeholders)).toEqual([
      "ISSUE_KEY",
      "MILESTONE",
      "OFF_LIMITS",
      "LANDING_ORDER",
      "PARENT",
      "QUOTA_SLOT",
      "QUOTA_JOB",
      "SESSION_NAME",
      "AGENT_FOLDER",
      "COMMENT_LINKS",
      "TICKET_DOCS",
      "HINTS",
    ]);
  });

  it("fills with fillTemplate with no throw, so no placeholder name collides with an untrusted name", () => {
    expect(() => fill()).not.toThrow();
  });

  it("leaves no {{ after a fill and holds the issue key", () => {
    const filled = fill();
    expect(filled).not.toContain("{{");
    expect(filled).toContain("codeguru42/tasker#108");
  });

  it("captures the structured task fields", () => {
    const values = { ...sample, ISSUE_KEY: "issue '108' \\\\key\nnext" };
    const filled = fillSubagentTemplate("task", values);
    const expected = {
      issue_key: values.ISSUE_KEY,
      milestone: sample.MILESTONE,
      off_limits: sample.OFF_LIMITS,
      landing_order: sample.LANDING_ORDER,
      parent: sample.PARENT,
      quota_slot: sample.QUOTA_SLOT,
      quota_job: false,
      session_name: sample.SESSION_NAME,
      agent_folder: sample.AGENT_FOLDER,
      comment_links: sample.COMMENT_LINKS,
      ticket_docs: sample.TICKET_DOCS,
    };
    expect(fieldsOf(filled)).toEqual(expected);
    expect(fieldsOf(filled.split("\n").join(" "))).toEqual(expected);
  });

  it("names each path of the base list", () => {
    const filled = fill();
    for (const path of [
      "AGENTS.md",
      "docs/orchestrator.md",
      "docs/sessions.md",
      "docs/dev/shared/GLOSSARY.md",
      "docs/dev/shared/rules.md",
      "docs/dev/task-subagent/first-refine.md",
      "docs/dev/task-subagent/rebase-conflicts.md",
      "docs/dev/shared/working-with-the-user.md",
      '"The pages"',
      "docs/dev/shared/handoff.md",
      "docs/dev/orchestrator/handoff-orchestrator.md",
    ]) {
      expect(filled).toContain(path);
    }
  });

  it("gives the plain-form merge with the three bans", () => {
    const filled = fill();
    expect(filled).toContain("tasker task merge <issue_key>");
    expect(filled).toContain("Use no `cd`, no pipe and no `2>&1`.");
  });

  it("gives a Codex session the single-quoted merge command", () => {
    expect(fill()).toContain(
      "In a Codex session, run `tasker task merge '<issue_key>'`, with single quotes around the GitHub issue key.",
    );
  });

  it("gives each other session the unquoted merge command", () => {
    expect(fill()).toContain("In each other session, run `tasker task merge <issue_key>`, with no quotes.");
  });

  it("asks for the exact command and the full denial", () => {
    expect(fill()).toContain(DENIAL);
  });

  it("states the one write on GitHub", () => {
    expect(fill()).toContain(ONE_WRITE);
  });

  it("gives the worktree path form and no instruction to read the worktree: line", () => {
    expect(fill()).toContain("../tasker-worktrees/<session_name>");
    const lines = subagentTemplateBody("task")
      .split("\n")
      .filter((line) => line.includes("worktree:"));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line.startsWith("Never")).toBe(true);
  });

  it("states that a ticket with parent none is not stacked", () => {
    const filled = fill({ PARENT: null });
    expect(fieldsOf(filled).parent).toBeNull();
    expect(filled).toContain("If `parent` is null, this ticket has no parent and is not stacked.");
  });

  it("holds the parent of a stacked ticket", () => {
    const filled = fill({ PARENT: "codeguru42/tasker#107" });
    expect(fieldsOf(filled).parent).toBe("codeguru42/tasker#107");
    expect(filled).not.toContain("{{");
  });

  it("holds a null comment_links field when there are no comment links", () => {
    const filled = fill({ COMMENT_LINKS: null });
    expect(filled).toContain(ONE_WRITE);
    expect(fieldsOf(filled).comment_links).toBeNull();
  });

  it("holds each comment link", () => {
    const links = "https://github.com/codeguru42/tasker/issues/108#issuecomment-1\nhttps://github.com/codeguru42/tasker/issues/108#issuecomment-2";
    const filled = fill({ COMMENT_LINKS: links });
    expect(fieldsOf(filled).comment_links).toBe(links);
  });

  it("tells the task subagent that each comment link is part of the issue", () => {
    const filled = fill({ COMMENT_LINKS: "https://github.com/codeguru42/tasker/issues/108#issuecomment-1" });
    expect(filled).toContain(
      "Each link in `comment_links` names a comment that is part of the issue, so read each of these comments with the issue.",
    );
  });
});
