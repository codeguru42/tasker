import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { docPaths, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";
import {
  fillPlannerTemplate,
  ISSUE_RESULT_ASK,
  PLANNER_WAIT,
  plannerDocWordRuns,
  plannerTemplateBody,
  RULE_DOCS_NONE,
  SOURCE_LEAD,
  standsAfterStartBlock,
} from "../../helpers/planner-prompts.js";

const path = packagePath("prompt-templates/planner/issue-review.md");

const RULE_DOCS = "docs/dev/issue-subagents.md\ndocs/dev/issue-review.md\ndocs/dev/issue-text.md";
const BANS_FIXTURE = "The issue-review subagent keeps these bans:\n\n- Ban one.\n- Ban two.";

const sample = {
  RULE_DOCS,
  DRAFT_FILE: "/tmp/drafts/planner-1-draft.md",
  SUBAGENT_NAME: "issue-review-1",
  SOURCE: "Add a retry to the sync.\nSender: user\nDate: 2026-11-23",
  MILESTONE: "M31 — Orchestrator",
  REVIEW_BANS: BANS_FIXTURE,
  DRAFT_KIND: "an issue",
  REPO_KEY: "codeguru42/tasker",
  ISSUE_KEY: "none",
};

describe("prompt-templates/planner/issue-review.md", () => {
  it("is a valid prompt template", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
  });

  it("has exactly the placeholders of the issue", () => {
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual([
      "RULE_DOCS",
      "DRAFT_FILE",
      "SUBAGENT_NAME",
      "SOURCE",
      "MILESTONE",
      "REVIEW_BANS",
      "DRAFT_KIND",
      "REPO_KEY",
      "ISSUE_KEY",
    ]);
  });

  it("leaves no {{ after a fill and holds the result ask and the rule documents", () => {
    const filled = fillPlannerTemplate("issue-review", sample);
    expect(filled).not.toContain("{{");
    expect(filled).toContain(ISSUE_RESULT_ASK);
    for (const line of RULE_DOCS.split("\n")) expect(filled).toContain(line);
  });

  it("has no docs/ path in the body", () => {
    expect(docPaths(plannerTemplateBody("issue-review"))).toEqual([]);
  });

  it("names the three rule documents in a filled prompt, apart from the bans", () => {
    const filled = fillPlannerTemplate("issue-review", { ...sample, REVIEW_BANS: "none" });
    expect(docPaths(filled)).toEqual(["docs/dev/issue-subagents.md", "docs/dev/issue-review.md", "docs/dev/issue-text.md"]);
  });

  it("shares no 8-word run with docs/dev/planner-subagent/planner-subagent.md", () => {
    expect(plannerDocWordRuns(plannerTemplateBody("issue-review"))).toEqual([]);
  });

  it("says what to do when the rule documents are none", () => {
    const filled = fillPlannerTemplate("issue-review", { ...sample, RULE_DOCS: "none" });
    expect(filled).toContain(RULE_DOCS_NONE);
    expect(filled).not.toContain("the prompt names no rule document.");
  });

  it("gives the rule documents sentence after the start steps", () => {
    const filled = fillPlannerTemplate("issue-review", { ...sample, RULE_DOCS: "none" });
    expect(standsAfterStartBlock(filled, RULE_DOCS_NONE)).toBe(true);
  });

  it("fills the bans with a fixture word for word", () => {
    const filled = fillPlannerTemplate("issue-review", sample);
    expect(filled).toContain(BANS_FIXTURE);
    expect(filled).not.toContain("{{");
  });

  it("fills the bans with the real section of docs/dev/issue-review.md", () => {
    const doc = readFileSync(packagePath("docs/dev/issue-review.md"), "utf8");
    const section = markdownSection(doc, "The bans of an issue-review subagent");
    expect(section).toBeDefined();
    expect(section?.trim()).not.toBe("");
    const filled = fillPlannerTemplate("issue-review", { ...sample, REVIEW_BANS: section ?? "" });
    expect(filled).toContain(section);
    expect(filled).not.toContain("{{");
  });

  it("does not make the bans data", () => {
    expect(plannerTemplateBody("issue-review")).not.toContain("the text of the bans");
  });

  it("ends with the source lead and the source", () => {
    expect(plannerTemplateBody("issue-review").trimEnd().endsWith(`${SOURCE_LEAD}\n{{SOURCE}}`)).toBe(true);
  });

  it("gives the bans before the source lead", () => {
    expect(plannerTemplateBody("issue-review").indexOf("Keep each ban of this list:")).toBeGreaterThan(-1);
    expect(plannerTemplateBody("issue-review").indexOf("Keep each ban of this list:")).toBeLessThan(plannerTemplateBody("issue-review").indexOf(SOURCE_LEAD));
  });

  it("gives the wait command with its quotes", () => {
    const filled = fillPlannerTemplate("issue-review", sample);
    expect(filled).toContain(PLANNER_WAIT);
    expect(filled).not.toContain("bash -c sleep 5");
  });

  it("holds each fact of a comment review", () => {
    const filled = fillPlannerTemplate("issue-review", {
      ...sample,
      DRAFT_KIND: "a comment",
      ISSUE_KEY: "codeguru42/tasker#968",
    });
    expect(filled).toContain("Kind of the draft: a comment");
    expect(filled).toContain("Repo key: codeguru42/tasker");
    expect(filled).toContain("Issue key: codeguru42/tasker#968");
    expect(filled).toContain(
      "If the kind of the draft is a comment, the issue key names the issue that gets the comment, and the rule documents give the tests of a comment.",
    );
    expect(filled).toContain("If the issue key is none, the draft names no existing issue.");
    expect(filled).toContain("Add a retry to the sync.");
    expect(filled).toContain(BANS_FIXTURE);
    expect(filled).not.toContain("{{");
    expect(plannerTemplateBody("issue-review").trimEnd().endsWith(`${SOURCE_LEAD}\n{{SOURCE}}`)).toBe(true);
  });

  it("permits none for the milestone", () => {
    expect(readPromptTemplate(path).placeholders.MILESTONE).toBe("The milestone of the draft, or none.");
  });

  it("gives the milestone of the draft", () => {
    expect(fillPlannerTemplate("issue-review", sample)).toContain("Milestone: M31 — Orchestrator");
  });

  it("says what the milestone none means", () => {
    const filled = fillPlannerTemplate("issue-review", { ...sample, MILESTONE: "none" });
    expect(filled).toContain("Milestone: none");
    expect(filled).toContain("If the milestone is none, a new issue gets no milestone.");
    expect(filled).toContain(
      "For a comment or a change of an open issue, the milestone none says nothing about the milestone of the existing issue.",
    );
  });

  it("lets the pick for an outside proposal win in the tests of a draft", () => {
    const section = (markdownSection(readDoc("docs/dev/issue-review.md"), "The tests of a draft") ?? "").replace(
      /\s+/g,
      " ",
    );
    expect(section).toContain(
      "[The milestone of an outside proposal](planner-subagent/planner-subagent.md#the-milestone-of-an-outside-proposal) wins over [The milestone of an issue](issue-subagents.md#the-milestone-of-an-issue)",
    );
    expect(section).toContain("gives no finding about a picked milestone, a milestone of the user or `none`");
  });

  it("marks the source of an outside proposal", () => {
    const doc = readDoc("docs/dev/planner-subagent/planner-subagent.md");
    expect(markdownSection(doc, "The milestone of an outside proposal")).toContain(
      "The item is an outside proposal, and its milestone follows the rule for outside proposals.",
    );
  });

  it("has the milestone in the documented values of the prompt", () => {
    const doc = readDoc("docs/dev/planner-subagent/planner-subagent.md");
    expect(markdownSubsection(doc, "The prompt of an issue subagent").replace(/\s+/g, " ")).toContain(
      "It gives the milestone of the draft, or `none`, in the placeholder `MILESTONE`.",
    );
    expect(markdownSubsection(readDoc("docs/dev/planner.md"), "The M32 ticket planner").replace(/\s+/g, " ")).toContain(
      "`MILESTONE` input to the issue-draft prompt and the issue-review prompt",
    );
  });
});
