import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const ruleDocPath = "docs/dev/shared/pane-proposals.md";

describe("the rule doc", () => {
  it("exists and has the front matter of a load doc", () => {
    expect(existsSync(packagePath(ruleDocPath))).toBe(true);
    const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(readDoc(ruleDocPath))?.[1] ?? "";
    expect(frontMatter).toMatch(/^name: pane-proposals$/m);
    expect(frontMatter).toMatch(/^description: Load this/m);
  });

  it("names the folder keys, the mkdir step and the number rule", () => {
    const text = readDoc(ruleDocPath);
    for (const value of ["spec_planner_folder", "final_path", "ad_hoc_folder", "mkdir -p", "<number>.md"]) {
      expect(text).toContain(value);
    }
  });

  it("holds no banned modal, dash, semicolon, requirement number or product name", () => {
    const text = readDoc(ruleDocPath);
    // The quoted words of the user (blockquote lines) are kept word for word, so they can hold a banned modal.
    const authorText = text
      .split("\n")
      .filter((line) => !line.startsWith(">"))
      .join("\n");
    expect(authorText).not.toMatch(/\b(should|could|would|might|may)\b/i);
    expect(authorText).not.toContain("—");
    expect(authorText).not.toContain(";");
    expect(authorText).not.toMatch(/requirement \d/i);
    expect(authorText).not.toMatch(/\bclaude\b|\bpi\b/i);
  });

  it("is linked from the pane owner index and from AGENTS.md and the doc layout", () => {
    expect(readDoc("docs/pane-owner.md")).toContain("dev/shared/pane-proposals.md");
    expect(readDoc("AGENTS.md")).toContain("docs/dev/shared/pane-proposals.md");
    expect(readDoc("docs/dev/doc-layout.md")).toContain("pane-proposals.md");
  });

  it("is not linked from the other role indexes", () => {
    for (const path of ["docs/planner.md", "docs/spec-planner.md", "docs/orchestrator.md", "docs/planner-subagent.md"]) {
      expect(readDoc(path), path).not.toContain("pane-proposals.md");
    }
  });
});

describe("the data root doc", () => {
  const dataRootDoc = "docs/dev/code/data-root.md";

  it("names the ticket planning session file and the ad hoc file, and links the rule doc", () => {
    const text = readDoc(dataRootDoc);
    expect(text).toContain("ticket-planner/1/pane-proposals/<number>.md");
    const adHocRow = text.split("\n").find((line) => line.includes("pane-proposals/<number>.md") && line.includes("ad hoc"));
    expect(adHocRow).toBeDefined();
    expect(adHocRow).toContain("../shared/pane-proposals.md");
  });

  // Case 12
  it("keeps the orchestrator path and gives the pane proposals of the ticket planner in the folder of run 1", () => {
    const text = readDoc(dataRootDoc);
    const rows = text.split("\n").filter((line) => line.startsWith("|"));
    const orchestratorPath = "| `<dataRoot>/<repo slug>/<folder name>/orchestrator/` ";
    expect(rows.filter((row) => row.startsWith(orchestratorPath))).toHaveLength(1);
    const paneProposalRows = rows.filter((row) => /ticket-planner\/[^`|]*pane-proposals\//.test(row));
    expect(paneProposalRows).toHaveLength(2);
    for (const row of paneProposalRows) expect(row).toContain("/ticket-planner/1/pane-proposals/");
    expect(text.replace(/\s+/g, " ")).toContain(
      "The M32 ticket planning session still writes its pane proposal files in `ticket-planner/1/pane-proposals/`. No path helper of a role folder gives that path.",
    );
  });

  it("holds no request folder and no pane item proposal folder", () => {
    const text = readDoc(dataRootDoc);
    expect(text).not.toContain("pane-requests/");
    expect(text).not.toContain("pane-proposals/<pane item id>");
  });

  it("holds no proposals folder in the temporary folder paragraph", () => {
    const paragraph = readDoc(dataRootDoc)
      .split(/\n\s*\n/)
      .find((block) => block.includes("/tmp/tasker/<own name>/"));
    expect(paragraph).toBeDefined();
    expect(paragraph).not.toMatch(/(^|[^-\w])proposals\//);
  });
});

describe("the paths of the M32 ticket planning session", () => {
  it.each([
    "docs/dev/planner.md",
    "docs/dev/planner-subagent/planner-subagent.md",
    "docs/dev/shared/items.md",
    "docs/dev/shared/limits.md",
    "docs/dev/shared/working-with-the-user.md",
    "docs/dev/shared/pane-proposals.md",
    "docs/dev/question-pane/question-pane.md",
  ])("are all in the folder of run 1, the folder of a named run or the folder of the outside links in %s", (path) => {
    const text = readDoc(path);
    expect(text).toContain("ticket-planner/1/");
    expect(text).not.toMatch(/ticket-planner\/(?!1\/|outside-spec\/|<run>\/)/);
  });

  it.each(["docs/dev/code/data-root.md", "docs/dev/question-pane/question-pane.md"])(
    "stay in the folder of run 1 in each run in %s",
    (path) => {
      expect(readDoc(path).replace(/\s+/g, " ")).toContain("works in `ticket-planner/1/` in each of its runs");
    },
  );

  it("stay in the folder of run 1 after a forced end, with a link to the run number", () => {
    const text = readDoc("docs/dev/code/data-root.md");
    expect(text.replace(/\s+/g, " ")).toContain("also after a forced end");
    expect(text).toContain("question-pane.md#terms");
  });
});

describe("the limits doc", () => {
  const limitsDoc = "docs/dev/shared/limits.md";

  it("gives the spec planner an exception for its outside folder and links the rule doc", () => {
    const section = markdownSubsection(readDoc(limitsDoc), "The own-worktree rule");
    expect(section).toContain("spec planner");
    expect(section).toContain("proposals/outside-spec/");
    expect(section).toContain("pane-proposals.md#the-gate-of-the-data-folder");
  });

  it("keeps the paragraph about what the ticket planning session writes", () => {
    expect(readDoc(limitsDoc)).toContain("writes work records in `ticket-planner/1/proposals/`");
  });

  it("adds no gate for the ticket planning session or the ticket set planner in the rule doc", () => {
    const section = markdownSection(readDoc(ruleDocPath), "The gate of the data folder");
    expect(section).toContain("adds no gate for the ticket planning session or the ticket set planner");
  });
});

describe("the question pane doc", () => {
  const questionPaneDoc = "docs/dev/question-pane/question-pane.md";
  const stateTableRows = [
    "A message gives a doc proposal",
    "A decision message gives a request",
    "A report of a round arrives",
    "The report of the rounds arrives, and each condition of a reuse holds",
    "The report of the rounds arrives, and a condition of a reuse fails",
  ];

  function stateRow(text: string, cell: string): string | undefined {
    return text.split("\n").find((line) => line.startsWith(`| ${cell} `));
  }

  it("links the rule doc from the pane owner text", () => {
    expect(readDoc(questionPaneDoc)).toContain("../shared/pane-proposals.md");
  });

  it("holds no request folder and no pane item proposal folder", () => {
    const text = readDoc(questionPaneDoc);
    expect(text).not.toContain("pane-requests/");
    expect(text).not.toContain("pane-proposals/<pane item id>");
  });

  it("keeps the pane item id formula", () => {
    expect(readDoc(questionPaneDoc)).toContain("<question id>-p<pane opening number>-m<message number>-<item index>");
  });

  it("links the rule doc from each state table row of a planner pane owner", () => {
    const text = readDoc(questionPaneDoc);
    for (const cell of stateTableRows) {
      const row = stateRow(text, cell);
      expect(row, cell).toBeDefined();
      expect(row, cell).toContain("pane-proposals.md");
    }
  });
});

describe("the planner subagent doc", () => {
  const plannerSubagentDoc = "docs/dev/planner-subagent/planner-subagent.md";
  const flat = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ");

  it("links the rule doc from the proposal file section and drops the temporary proposal folder rule", () => {
    const section = flat(markdownSubsection(readDoc(plannerSubagentDoc), "The proposal file"));
    expect(section).toContain("../shared/pane-proposals.md");
    expect(section).not.toContain("/tmp/tasker/<own name>/proposals");
  });

  it("says that the split never divides one pane proposal", () => {
    expect(flat(markdownSection(readDoc(plannerSubagentDoc), "The start"))).toMatch(/never divides one \[pane proposal\]/);
  });

  it("says what a running planner subagent of a pane owner is", () => {
    expect(flat(markdownSubsection(readDoc(plannerSubagentDoc), "The wait for a busy path"))).toMatch(
      /a running planner subagent is each planner subagent that the pane owner started/,
    );
  });

  it("links the no-drop rule from the cover and settled question sections", () => {
    const text = readDoc(plannerSubagentDoc);
    expect(flat(markdownSubsection(text, "The work for each cover"))).toContain(
      "pane-proposals.md#no-drop-with-no-word-of-the-user",
    );
    expect(flat(markdownSubsection(text, "A settled question"))).toContain(
      "pane-proposals.md#no-drop-with-no-word-of-the-user",
    );
  });
});

describe("the planner docs", () => {
  const plannerDoc = "docs/dev/planner.md";
  const dropLink = "shared/pane-proposals.md#no-drop-with-no-word-of-the-user";
  const flat = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ");

  it("links the rule doc and the ad hoc folder value from the planner doc", () => {
    const text = readDoc(plannerDoc);
    expect(text).toContain("shared/pane-proposals.md");
    expect(text).toContain("ad_hoc_folder");
    expect(text).not.toContain("pane-requests/");
    expect(text).not.toContain("/tmp/tasker/<own name>/proposals");
  });

  it("links the drop rule from the M32 planner, the post of a draft and the issue subagent paragraphs", () => {
    const text = readDoc(plannerDoc);
    expect(flat(markdownSubsection(text, "The M32 ticket planner"))).toContain(dropLink);
    expect(flat(markdownSubsection(text, "The post of a draft"))).toContain(dropLink);
    const paragraph = text
      .split(/\n\s*\n/)
      .find((block) => block.includes("Before a planner subagent starts the first issue-draft subagent"));
    expect(flat(paragraph)).toContain(dropLink);
  });

  it("names a planner that is a pane owner in the issue subagent section", () => {
    expect(flat(markdownSection(readDoc(plannerDoc), "The issue subagents of a planner"))).toContain(
      "A planner that is a pane owner gives each pane proposal to a planner subagent. See [Pane proposal files](shared/pane-proposals.md).",
    );
  });

  it("links the rule doc from the spec planner artifacts", () => {
    expect(markdownSection(readDoc("docs/dev/spec-planner/spec-planner.md"), "Artifacts")).toContain("pane-proposals.md");
  });

  it("defines the pane proposal terms in the glossary", () => {
    const glossary = readDoc("docs/dev/shared/GLOSSARY.md");
    expect(glossary).toContain("**Pane proposal**");
    expect(glossary).toContain("**Pane proposal file**");
  });
});
