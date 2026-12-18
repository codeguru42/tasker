import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { markdownSection } from "../../helpers/doc-text.js";

const ruleDocPath = "docs/dev/shared/pane-proposals.md";

function readDoc(path: string): string {
  return readFileSync(packagePath(path), "utf8");
}

/** Give the text with each run of white space turned into one space, so that wrapped lines match. */
function flat(text: string | undefined): string {
  return (text ?? "").replace(/\s+/g, " ");
}

/** Give the relative path of each file under a folder of the package, found by a recursive read. */
function filesUnder(folder: string): string[] {
  const found: string[] = [];
  const walk = (relative: string): void => {
    for (const entry of readdirSync(packagePath(relative), { withFileTypes: true })) {
      const child = join(relative, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) found.push(child);
    }
  };
  walk(folder);
  return found;
}

describe("the home page of the start and handoff rule", () => {
  const newSections = [
    "The list at each start",
    "A start after a handoff",
    "The wait and the item before a handoff",
    "A restart with no handoff file",
    "The end of the work of the spec planner",
    "The failures at a start or a handoff",
  ];

  function section(heading: string): string | undefined {
    return markdownSection(readDoc(ruleDocPath), heading);
  }

  it("has a section for each start and handoff step", () => {
    for (const heading of newSections) {
      expect(section(heading), heading).not.toBeUndefined();
    }
  });

  it("gives the list at each start its steps, its folder link and the restart rule", () => {
    const text = flat(section("The list at each start"));
    expect(text).toContain("end of its start steps");
    expect(text).toContain("#the-folder-and-the-name");
  });

  it("gives a start after a handoff the order, the report and the spec planner file rules", () => {
    const text = flat(section("A start after a handoff"));
    expect(text).toContain("lowest number first");
    expect(text).toContain("reports the post or the drop to the spec planner");
    expect(text).toContain("deletes no file of the spec planner");
  });

  it("gives the wait and the item before a handoff its states and the item fields", () => {
    const text = flat(section("The wait and the item before a handoff"));
    expect(text).toContain("starts no new planner subagent");
    expect(text).toContain("only the word of the user ends the wait");
    expect(text).toContain("report_pane_id");
    expect(text).toContain("pane_item_id");
  });

  it("gives a restart with no handoff file the word of the user and the orchestrator link", () => {
    const text = flat(section("A restart with no handoff file"));
    expect(text).toContain("starts no planner from those files until the word of the user");
    expect(text).toContain("a-stop-with-no-handoff");
  });

  it("gives the end of the work of the spec planner the command, the wait and the failed list rule", () => {
    const text = flat(section("The end of the work of the spec planner"));
    expect(text).toContain("tasker plan-spec end");
    expect(text).toContain("no time limit");
    expect(text).toContain("until a list of its folder works or the user gives the word");
  });

  it("gives the failures at a start or a handoff the failure rule and the file rule", () => {
    const text = flat(section("The failures at a start or a handoff"));
    expect(text).toContain("limits.md#the-failure-rule");
    expect(text).toContain("each file stays");
  });

  it("holds no session kind word in the new sections", () => {
    for (const heading of newSections) {
      expect(section(heading), heading).not.toMatch(/\bclaude\b|\bpi\b|codex/i);
    }
  });

  it("has a front matter description that starts with a load line and names the start", () => {
    const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(readDoc(ruleDocPath))?.[1] ?? "";
    expect(frontMatter).toMatch(/^description: Load this/m);
    const description = /^description: (.*)$/m.exec(frontMatter)?.[1] ?? "";
    expect(description).toContain("start");
  });

  it("keeps the restart sentence in the home page only, under docs and prompt templates", () => {
    const sentence = "starts no planner from those files until the word of the user";
    const hits = [...filesUnder("docs"), ...filesUnder("prompt-templates")].filter((path) =>
      readDoc(path).includes(sentence),
    );
    expect(hits).toEqual([ruleDocPath]);
  });
});
