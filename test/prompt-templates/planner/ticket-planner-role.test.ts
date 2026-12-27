import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { flat, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const GLOSSARY = "docs/dev/shared/GLOSSARY.md";

/** Give the path of each file that can name the role. */
function scannedPaths(): string[] {
  const folders = ["docs", "prompt-templates", "skills", ".claude/skills/session-review", "test"];
  const found = folders.flatMap((folder) =>
    readdirSync(packagePath(folder), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(packagePath("."), join(entry.parentPath, entry.name))),
  );
  return ["AGENTS.md", ...found];
}

/**
 * Give `<path>: <count>` for each file that holds a match. Wrapped lines join, and the case of letters does not count.
 * `keep` gives the part of a file that the search reads.
 */
function filesWith(pattern: string, keep = (_path: string, text: string) => text): string[] {
  return scannedPaths().flatMap((path) => {
    const count = [...flat(keep(path, readDoc(path))).matchAll(new RegExp(pattern, "gi"))].length;
    return count === 0 ? [] : [`${path}: ${count}`];
  });
}

/** Give the text with no glossary entry of a kind, because such an entry can use other words to define the kind. */
const withoutKindEntries = (path: string, text: string) =>
  path === GLOSSARY
    ? text
        .split(/\n\s*\n/)
        .filter((block) => !/^\*\*(Milestone planner|Ticket set planner)\*\*:/.test(block))
        .join("\n\n")
    : text;

// Each old name is built from parts, so that the search does not find this file.
describe("the old names of the ticket planner", () => {
  it.each([
    ["M32", "ticket planner"],
    ["ticket", "planning session"],
    ["M32", "session"],
    ["ticket", "session"],
  ])("are in no file: %s + %s", (...parts) => {
    expect(filesWith(parts.join(" "))).toEqual([]);
  });

  it.each([
    ["ticket planner", "with no milestone"],
    ["ticket planner", "of a milestone"],
  ])("are only in the glossary entry of a kind: %s + %s", (...parts) => {
    expect(filesWith(parts.join(" "), withoutKindEntries)).toEqual([]);
  });
});

const START_MILESTONE = "`tasker ticket-planner start <initial name>`";
const START_TICKET_SET = "`tasker ticket-planner start`";
const END = "`tasker ticket-planner end <name>`";

describe("the ticket planner in the glossary", () => {
  const glossary = readDoc(GLOSSARY);
  const blocks = glossary.split(/\n\s*\n/);
  const entry = (term: string) => flat(blocks.find((block) => block.startsWith(`**${term}**:`)));

  it.each(["milestone planner", "ticket set planner", START_MILESTONE, START_TICKET_SET, END])(
    "names in the entry of the role: %s",
    (words) => {
      expect(entry("Ticket planner").toLowerCase()).toContain(words.toLowerCase());
    },
  );

  it.each(["Milestone planner", "Ticket set planner"])("defines a kind of the role: %s", (term) => {
    expect(entry(term)).toMatch(/\bkind of the \[?ticket planner\b/i);
  });

  it.each(["slug", "milestone-slug"])("has the anchor of an entry: %s", (id) => {
    expect(blocks.map((block) => block.trim())).toContain(`<a id="${id}"></a>`);
  });
});

describe("the section of the ticket planner", () => {
  const subsection = markdownSubsection(readDoc("docs/dev/planner.md"), "The ticket planner");
  const section = flat(subsection);

  it.each([
    START_MILESTONE,
    START_TICKET_SET,
    END,
    "A rule that needs a spec, a spec planner or a milestone holds only for a milestone planner.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("has one column for each kind in the table of the differences", () => {
    expect(subsection).toMatch(/^\| Difference +\| Milestone planner +\| Ticket set planner +\|$/m);
  });

  it.each(["The input", "The approval of the tickets", "The milestone"])("has the table row: %s", (name) => {
    const rows = subsection.split("\n").filter((line) => line.startsWith(`| ${name} `));
    expect(rows).toHaveLength(1);
  });
});

describe("the ticket planner in the indexes and in the doc layout", () => {
  it("has the role index", () => {
    expect(flat(readDoc("docs/planner.md"))).toContain("This page is the role index of the ticket planner.");
  });

  it.each(["the role index of the ticket planner", "the rules of the ticket planner"])(
    "is in the index of the docs: %s",
    (words) => {
      expect(flat(readDoc("AGENTS.md"))).toContain(words);
    },
  );

  it("is no deprecated role, and only the operator is one", () => {
    const sentences = flat(readDoc("docs/dev/doc-layout.md"))
      .split(/(?<=\.) /)
      .filter((sentence) => sentence.includes("deprecated"));
    expect(sentences.filter((sentence) => sentence.includes("operator"))).toHaveLength(1);
    expect(sentences.filter((sentence) => sentence.includes("planner"))).toEqual([]);
  });
});
