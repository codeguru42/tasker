import { describe, expect, it } from "vitest";
import { startBlock } from "../../helpers/doc-text.js";
import { PLANNER_WAIT, plannerTemplateBody, START_LINE } from "../../helpers/planner-prompts.js";

const names = ["issue-draft", "issue-review", "issue-post"];
const readLines: Record<string, string> = {
  "issue-draft": "After a pull that passed, read each rule document listed above with the Read tool, in pieces to the end. Read no other document at your start.",
  "issue-review": "After a pull that passed, read each rule document listed above with the Read tool, in pieces to the end. Read no other document at your start.",
  "issue-post": "After a pull that passed, read the two rule documents with the Read tool, in pieces to the end. Read no other document at your start.",
};

function block(name: string): string | undefined {
  return startBlock(plannerTemplateBody(name));
}

describe("the start steps of the issue prompt templates", () => {
  for (const name of names) {
    it(`${name}.md has a start block that starts with the start line and holds the wait`, () => {
      const found = block(name);
      expect(found).toBeDefined();
      expect(found?.startsWith(START_LINE)).toBe(true);
      expect(found).toContain(PLANNER_WAIT);
    });
  }

  it("has the same start block in the three templates", () => {
    const blocks = names.map(block);
    expect(blocks[0]).toBeDefined();
    const common = blocks.map((found) => found?.slice(0, found.lastIndexOf("\nAfter a pull that passed")));
    expect(common[1]).toBe(common[0]);
    expect(common[2]).toBe(common[0]);
    for (const [index, name] of names.entries()) expect(blocks[index]).toContain(readLines[name]);
  });
});
