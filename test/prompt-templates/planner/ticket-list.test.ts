import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { fillPlannerTemplate, plannerTemplateBody } from "../../helpers/planner-prompts.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";

const path = packagePath("prompt-templates/planner/ticket-list.md");

const fields = {
  SUBAGENT_NAME: "ticket-list-1",
  REPO_KEY: "codeguru42/tasker",
  MILESTONE: 'M32: The "ticket" planner',
  SPEC_FILE: "/tmp/m32/spec.md",
  HANDOFF_FILE: "/tmp/m32/handoff.md",
  LIST_FILE: "/tmp/m32/ticket-planner/ticket-list.md",
};

const sample = {
  ...fields,
  DECISIONS: "Q3: Drop the ticket for the export.",
  FINDINGS: "T2 has no blocker reason.",
};

describe("prompt-templates/planner/ticket-list.md", () => {
  it("is a valid prompt template", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
  });

  it("has exactly the placeholders of the ticket list in their order", () => {
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual([
      "SUBAGENT_NAME",
      "REPO_KEY",
      "MILESTONE",
      "SPEC_FILE",
      "HANDOFF_FILE",
      "LIST_FILE",
      "DECISIONS",
      "FINDINGS",
    ]);
  });

  it("takes the milestone title from the start prompt", () => {
    expect(readPromptTemplate(path).placeholders.MILESTONE).toBe("The milestone title of the start prompt.");
  });

  it("leaves no {{ after a fill and gives the six JSON fields", () => {
    const filled = fillPlannerTemplate("ticket-list", sample);
    expect(filled).not.toContain("{{");
    expect(readPromptFields(filled)).toEqual({
      subagent_name: fields.SUBAGENT_NAME,
      repo_key: fields.REPO_KEY,
      milestone: fields.MILESTONE,
      spec_file: fields.SPEC_FILE,
      handoff_file: fields.HANDOFF_FILE,
      list_file: fields.LIST_FILE,
    });
  });

  it.each(["docs/dev/planner.md", "docs/dev/issue-subagents.md"])("names the rule document %s", (doc) => {
    expect(plannerTemplateBody("ticket-list")).toContain(doc);
  });

  it.each([
    "gh issue list -R <repo_key> --state open --limit 1000 --json number,title,milestone",
    'gh issue list -R <repo_key> --state open --search "<words> in:title,body" --limit 1000 --json number,title',
    "gh issue view <number> -R <repo_key> --json title,body",
    "You judge which issues can overlap a ticket.",
  ])("gives this part of the issue read: %s", (words) => {
    expect(plannerTemplateBody("ticket-list")).toContain(words);
  });

  it("does not read the body of each open issue in one list", () => {
    expect(plannerTemplateBody("ticket-list")).not.toContain("title,body,milestone");
  });

  it.each(["Never edit the spec.", "Start no subagent.", "SubagentHandback"])("gives the limit or the tool: %s", (words) => {
    expect(plannerTemplateBody("ticket-list")).toContain(words);
  });

  it("ends with a result after a failed write", () => {
    expect(plannerTemplateBody("ticket-list")).toContain("If the write fails, end with a result");
  });

  it("fills no gap of the spec with a guess", () => {
    expect(plannerTemplateBody("ticket-list")).toContain("Do not fill it with a guess.");
  });

  it("gives all findings of the last review", () => {
    expect(readPromptTemplate(path).placeholders.FINDINGS).toBe(
      "All findings of the last review, one on each line, or none.",
    );
  });

  it("changes the list or dismisses a finding again", () => {
    expect(plannerTemplateBody("ticket-list")).toContain(
      "This also holds for a finding that gives the reason of an earlier dismissal.",
    );
  });

  it("gives each decision with its question id or its date", () => {
    expect(readPromptTemplate(path).placeholders.DECISIONS).toBe(
      "The words of the user on the list or on a gap, word for word with the question id or the date, or none.",
    );
  });

  it.each([
    "Mark the point as a guess in the list and give the question id or the date of the decision.",
    "The reason names the question id or the date of the decision.",
  ])("accepts a date for a decision with no question id: %s", (words) => {
    expect(plannerTemplateBody("ticket-list")).toContain(words);
  });
});
