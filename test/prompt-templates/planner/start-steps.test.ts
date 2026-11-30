import { describe, expect, it } from "vitest";
import { startBlock } from "../../helpers/doc-text.js";
import { PLANNER_WAIT, plannerTemplateBody, START_LINE } from "../../helpers/planner-prompts.js";

const names = ["issue-draft", "issue-review", "issue-post"];
const draftAndReviewReadLine =
  "After a pull that passed, read each rule document listed above with the Read tool, in pieces to the end. Read no other document at your start.";
const postReadLine = "After a pull that passed, read the two rule documents with the Read tool, in pieces to the end. Read no other document at your start.";

function block(name: string): string | undefined {
  return startBlock(plannerTemplateBody(name));
}

function splitBlock(name: string): { commonSteps: string; finalLine: string } | undefined {
  const found = block(name);
  if (found === undefined) return undefined;

  const lines = found.split("\n");
  const finalLine = lines.pop()!;
  return { commonSteps: lines.join("\n"), finalLine };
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
    const blocks = names.map(splitBlock);
    expect(blocks[0]).toBeDefined();
    const common = blocks.map((found) => found?.commonSteps);
    expect(common[1]).toBe(common[0]);
    expect(common[2]).toBe(common[0]);
    expect(blocks[0]?.finalLine).toBe(draftAndReviewReadLine);
    expect(blocks[1]?.finalLine).toBe(draftAndReviewReadLine);
    expect(blocks[2]?.finalLine).toBe(postReadLine);
  });
});
