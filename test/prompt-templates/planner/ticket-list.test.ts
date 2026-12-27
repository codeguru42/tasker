import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { fillPlannerTemplate, plannerTemplateBody } from "../../helpers/planner-prompts.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";

const path = packagePath("prompt-templates/planner/ticket-list.md");

const fields = {
  SUBAGENT_NAME: "ticket-list-1",
  REPO_KEY: "codeguru42/tasker",
  INITIAL_NAME: 'M32: The "ticket" planner',
  MILESTONE: 'M32: The "ticket" planner',
  REQUEST_PATH: null,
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
      "INITIAL_NAME",
      "MILESTONE",
      "REQUEST_PATH",
      "LIST_FILE",
      "DECISIONS",
      "FINDINGS",
    ]);
  });

  it("takes the exact milestone title or null", () => {
    expect(readPromptTemplate(path).placeholders.MILESTONE).toBe(
      "The exact title of the milestone, or null for a ticket planner with no milestone.",
    );
  });

  it("takes the path of the worked-out request or null", () => {
    expect(readPromptTemplate(path).placeholders.REQUEST_PATH).toBe(
      "The absolute path of the worked-out request of a ticket planner with no milestone, or null.",
    );
  });

  it("leaves no {{ after a fill and gives the JSON fields", () => {
    const filled = fillPlannerTemplate("ticket-list", sample);
    expect(filled).not.toContain("{{");
    expect(readPromptFields(filled)).toEqual({
      subagent_name: fields.SUBAGENT_NAME,
      repo_key: fields.REPO_KEY,
      initial_name: fields.INITIAL_NAME,
      milestone: fields.MILESTONE,
      request_path: null,
      list_file: fields.LIST_FILE,
    });
  });

  it("gives the path of the request and no milestone for a ticket planner with no milestone", () => {
    const requestPath = "/tmp/fix-login/ticket-planner/1/request.md";
    const filled = fillPlannerTemplate("ticket-list", { ...sample, MILESTONE: null, REQUEST_PATH: requestPath });
    expect(filled).not.toContain("{{");
    expect(readPromptFields(filled)).toMatchObject({ milestone: null, request_path: requestPath });
  });

  it.each([
    "## Requirements of the request",
    "out of the group",
    "Never edit the request file.",
    "This also holds for a requirement that a decision below gives.",
  ])("gives this rule for a worked-out request: %s", (words) => {
    expect(plannerTemplateBody("ticket-list")).toContain(words);
  });

  it("reads the approved spec and the handoff note with the commands", () => {
    const body = plannerTemplateBody("ticket-list");
    expect(body).toContain("tasker spec-planner show-spec <initial_name> --repo <repo_key>");
    expect(body).toContain("tasker spec-planner show-handoff <initial_name> --repo <repo_key>");
    expect(body).not.toContain("spec_file");
    expect(body).not.toContain("handoff_file");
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
