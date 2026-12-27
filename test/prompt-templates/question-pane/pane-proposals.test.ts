import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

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
    for (const value of ["spec_planner_folder", "run_folder", "mkdir -p", "<number>.md"]) {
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

describe("the kind of a file in the docs", () => {
  const kindSection = () => flat(markdownSection(readDoc(ruleDocPath), "The kind of a file"));
  const noFieldSection = () => flat(markdownSubsection(readDoc(ruleDocPath), "A file with no field"));

  it.each([
    "`File kind: pane proposal`",
    "`File kind: work record`",
    "The field is the first line of the file, and an empty line follows it.",
    "The kind of a file is not the kind in the record of a pane item.",
    "covers only a file of that kind",
  ])("gives the field and its limits: %s", (words) => {
    expect(kindSection()).toContain(words);
  });

  // Case 10
  it("gives the kinds of a proposal and a lesson in the queue of the orchestrator", () => {
    expect(kindSection()).toContain(
      "an accepted proposal in the queue of the orchestrator is a pane proposal, and a lesson there is a work record",
    );
  });

  it("makes each file with no field in the queue of the spec planner a pane proposal file", () => {
    expect(noFieldSection()).toContain(
      "In `proposals/` of the spec planner, with its outside folder `outside-spec/`, each such file is a pane proposal file.",
    );
  });

  // Case 9
  it("gives the steps of the ticket planning session for a file with no field", () => {
    const text = noFieldSection();
    expect.soft(text).toContain(
      "If the text shows a work record, for example for a milestone ticket, the session adds the field `File kind: work record`.",
    );
    expect.soft(text).toContain("The session handles each other file with no field");
    expect.soft(text).toContain("If the word of the user gives the kind, the session adds the field.");
  });

  it("makes an approved review finding of the ticket planning session a pane proposal", () => {
    expect(flat(markdownSection(readDoc(ruleDocPath), "The pane proposals"))).toContain(
      "Each approved review finding of the ticket planning session.",
    );
  });

  it("is linked from the proposal file section of the planner subagent doc", () => {
    expect(
      markdownSubsection(readDoc("docs/dev/planner-subagent/planner-subagent.md"), "The proposal file"),
    ).toContain("../shared/pane-proposals.md#the-kind-of-a-file");
  });

  it("gives an approved review finding no name of its own in the planner subagent doc", () => {
    expect(flat(readDoc("docs/dev/planner-subagent/planner-subagent.md"))).toContain(
      "the item can be a ticket, a pane proposal or an answer of the user",
    );
  });

  it.each([
    "**Work record**:",
    "An approved review finding of the ticket planning session is also a pane proposal.",
    "the field `File kind: pane proposal`",
    "the field `File kind: work record`",
  ])("is in the glossary: %s", (words) => {
    expect(flat(readDoc("docs/dev/shared/GLOSSARY.md"))).toContain(words);
  });

  it("links the rule for a moved file with no field from the data root doc", () => {
    expect(readDoc("docs/dev/code/data-root.md")).toContain("../shared/pane-proposals.md#a-file-with-no-field");
  });
});

describe("the number of a new file in the docs", () => {
  const folderSection = () => flat(markdownSection(readDoc(ruleDocPath), "The folder and the name"));

  it.each(["lists the folder where the new file goes", "The files of both kinds count."])(
    "comes from all files of the folder: %s",
    (words) => {
      expect(folderSection()).toContain(words);
    },
  );

  // Case 8
  it("is 1 more than the highest number of both kinds in an example", () => {
    expect(folderSection()).toContain(
      "the queue holds the work record `1.md` and the pane proposal file `2.md`. Then the next file of each kind is `3.md`.",
    );
  });
});

describe("the queue of the spec planner in the docs", () => {
  it("has an exception for both kinds of file in the own-worktree rule", () => {
    expect(flat(markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The own-worktree rule"))).toContain(
      "It can list, read and write the pane proposal files and work records of the queue.",
    );
  });

  it("has the same exception in the gate of the data folder", () => {
    expect(flat(markdownSection(readDoc(ruleDocPath), "The gate of the data folder"))).toContain(
      "an exception for its queue `proposals/`, with the outside folder, and for its outside link",
    );
  });

  it.each([
    "The number comes from the folder where the new file goes.",
    "`proposals/` and `proposals/outside-spec/` have separate numbers",
    "the outside link leads only to `outside-spec/`",
  ])("has separate numbers in its two folders: %s", (words) => {
    expect(flat(markdownSection(readDoc(ruleDocPath), "The folder and the name"))).toContain(words);
  });

  it("gives only the place of a work record of the spec planner", () => {
    const text = flat(markdownSection(readDoc(ruleDocPath), "The folder and the name"));
    expect(text).toContain(
      "A work record of the spec planner goes directly in `proposals/`. No rule of the docs tells the spec planner to write a work record today.",
    );
    expect(text).not.toContain("The spec planner writes its work records");
  });

  it("holds both kinds of file in the spec planner artifacts", () => {
    expect(flat(markdownSection(readDoc("docs/dev/spec-planner/spec-planner.md"), "Artifacts"))).toContain(
      "The queue `proposals/` is the place for your pane proposal files and your work records.",
    );
  });

  it("tells the spec planner in its artifacts that no rule asks for a work record", () => {
    expect(flat(markdownSection(readDoc("docs/dev/spec-planner/spec-planner.md"), "Artifacts"))).toContain(
      "No rule tells you to write a work record today",
    );
  });

  it("holds both kinds of file in its row of the data root doc", () => {
    const row = readDoc("docs/dev/code/data-root.md")
      .split("\n")
      .find((line) => line.includes("/spec-planners/<n>/proposals/`"));
    expect(row).toContain("The queue of the spec planner for its pane proposal files and its work records.");
  });
});

describe("a row with an old path in the docs", () => {
  /** Give the text from the heading of the part to the next heading, or an empty text if the part is missing. */
  const oldPathPart = () => {
    const text = readDoc("docs/dev/planner-subagent/planner-subagent.md");
    return flat(/^#### A row with an old path\n[\s\S]*?(?=^#{1,6} |$(?![\s\S]))/m.exec(text)?.[0]);
  };

  it.each([
    "right after it reads its state file",
    "The judgment is open on purpose.",
    "a wrong change marks another file as `ended`",
    "The rows of the outside proposals keep their paths",
  ])("has this rule: %s", (words) => {
    expect(oldPathPart()).toContain(words);
  });

  // Case 11
  it("gets the new path and keeps its state if the session is sure of the file", () => {
    expect(oldPathPart()).toContain("Then the row gets the path `proposals/5.md` and keeps the state `ended`.");
  });

  // Case 12
  it("stays as it is if the session is not sure of the file", () => {
    expect(oldPathPart()).toContain("Then the row stays, and `proposals/6.md` has the state `waiting`.");
  });

  it("has a link in the data root doc", () => {
    expect(readDoc("docs/dev/code/data-root.md")).toContain(
      "../planner-subagent/planner-subagent.md#a-row-with-an-old-path",
    );
  });
});

describe("the data root doc", () => {
  const dataRootDoc = "docs/dev/code/data-root.md";

  it("names the ticket planning session file and links the rule doc", () => {
    const row = readDoc(dataRootDoc)
      .split("\n")
      .find((line) => line.includes("ticket-planner/<n>/proposals/<number>.md"));
    expect(row).toBeDefined();
    expect(row).toContain("../shared/pane-proposals.md");
  });

  it("names the folder of run 1 in no table row", () => {
    const rows = readDoc(dataRootDoc)
      .split("\n")
      .filter((line) => line.startsWith("|"));
    expect(rows.filter((row) => row.includes("ticket-planner/1/"))).toEqual([]);
  });

  // Case 12
  it("keeps the orchestrator path and gives the ticket planner no folder of its own for pane proposals", () => {
    const text = readDoc(dataRootDoc);
    const rows = text.split("\n").filter((line) => line.startsWith("|"));
    const orchestratorPath = "| `<dataRoot>/<repo slug>/<folder name>/orchestrator/` ";
    expect(rows.filter((row) => row.startsWith(orchestratorPath))).toHaveLength(1);
    expect.soft(rows.filter((row) => /ticket-planner\/[^`|]*pane-proposals\//.test(row))).toEqual([]);
    expect
      .soft(flat(text))
      .toContain("It is the place of the pane proposal files and the work records of the role.");
  });

  it("holds no request folder and no pane item proposal folder", () => {
    const text = readDoc(dataRootDoc);
    expect(text).not.toContain("pane-requests/");
    expect(text).not.toContain("pane-proposals/<pane item id>");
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
  ])("are all in the folder of the current run or the folder of the outside links in %s", (path) => {
    const text = readDoc(path);
    expect(text).toContain("ticket-planner/<n>/");
    expect(text).not.toContain("ticket-planner/1/");
    expect(text).not.toMatch(/ticket-planner\/(?!<n>\/|outside-spec\/)/);
  });

  it("take the run number of the question ids from the run folder in the question pane doc", () => {
    const text = flat(readDoc("docs/dev/question-pane/question-pane.md"));
    expect(text).toContain("The run number is the `<n>` of its run folder");
    expect(text).not.toContain("does not choose the folder");
  });

  it("give each run its own folder in the data root doc", () => {
    const text = flat(readDoc("docs/dev/code/data-root.md"));
    expect(text).toContain("A start after a forced end makes a new run with the next number.");
    expect(text).toContain("The run number of the question ids of the ticket planning session is the same number.");
    expect(text).not.toContain("works in `ticket-planner/1/` in each of its runs");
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
    expect(flat(readDoc(limitsDoc))).toContain("writes work records in `ticket-planner/<n>/proposals/`");
  });

  it("gives the pane proposals and the approved findings of the ticket planning session the same folder", () => {
    expect(flat(readDoc(limitsDoc))).toContain(
      "writes accepted pane proposals and approved findings in `ticket-planner/<n>/proposals/`",
    );
  });

  it("adds no gate for the ticket planning session in the rule doc", () => {
    const section = markdownSection(readDoc(ruleDocPath), "The gate of the data folder");
    expect(section?.replace(/\s+/g, " ")).toContain("adds no gate for the ticket planning session. Its other files");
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

  it("links the rule doc from the proposal file section and drops the temporary proposal folder rule", () => {
    const section = flat(markdownSubsection(readDoc(plannerSubagentDoc), "The proposal file"));
    expect(section).toContain("../shared/pane-proposals.md");
    expect(section).not.toContain("/tmp/tasker/<own name>/proposals");
  });

  it("names the one queue of a role with both kinds of file", () => {
    expect(flat(markdownSubsection(readDoc(plannerSubagentDoc), "The proposal file"))).toContain(
      "The folder `proposals/` of a role is its one queue. It holds both kinds of file: the pane proposal files and the work records.",
    );
  });

  it("gives the number rule to the ticket planning session with a link to its home", () => {
    const section = flat(markdownSubsection(readDoc(plannerSubagentDoc), "The proposal file"));
    expect(section).toContain(
      "The same number rule holds for the pane proposal files and the work records of the M32 ticket planning session. The files of both kinds count.",
    );
    expect(section).toContain("(../shared/pane-proposals.md#the-folder-and-the-name)");
  });

  it("gives the ticket planning session one queue folder in the owner table", () => {
    expect(readDoc(plannerSubagentDoc)).toContain(
      "`proposals/` in `ticket-planner/<n>/` of the same milestone, and the folder behind each outside link",
    );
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

  it("links the rule doc from the planner doc", () => {
    const text = readDoc(plannerDoc);
    expect(text).toContain("shared/pane-proposals.md");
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
