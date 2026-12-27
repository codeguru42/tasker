import { describe, expect, it } from "vitest";
import { fillReport } from "../../src/prompts/report.js";

function fill(template: string, values: Record<string, string | undefined>): string {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call
  return fillReport({ name: "sample", template, values });
}

describe("fillReport", () => {
  it("fills each block and ends the text with one line end", () => {
    expect(fill("A {{ONE}}\n\nB {{TWO}}\n", { ONE: "x", TWO: "y" })).toBe("A x\n\nB y\n");
  });

  it.each([
    ["undefined", undefined],
    ["an empty string", ""],
    ["white space", " \t\n "],
  ])("drops a block with its heading line when its only value is %s", (_label, value) => {
    expect(fill("A {{ONE}}\n\nHeading:\n{{TWO}}\n\nC {{THREE}}\n", { ONE: "x", TWO: value, THREE: "z" })).toBe(
      "A x\n\nC z\n",
    );
  });

  it("keeps a block with no placeholder", () => {
    expect(fill("Fixed text\n\nB {{TWO}}\n", { TWO: undefined })).toBe("Fixed text\n");
  });

  it("rejects a block that has only some of its values", () => {
    expect(() => fill("{{ONE}} and {{TWO}}\n", { ONE: "x", TWO: undefined })).toThrow("needs a value for {{TWO}}");
  });

  it.each([
    ["a text", "z"],
    ["undefined", undefined],
  ])("rejects a value name that the template does not use when the value is %s", (_label, value) => {
    expect(() => fill("A {{ONE}}\n", { ONE: "x", THREE: value })).toThrow("report sample has no {{THREE}} to fill");
  });

  it("keeps a value word for word", () => {
    const value = "`code` $& $1 \"double\" 'single' {{TWO}}\nnext line\n\nafter a blank line";

    expect(fill("A {{ONE}}\n\nB {{TWO}}\n", { ONE: value, TWO: "y" })).toBe(`A ${value}\n\nB y\n`);
  });

  it("fills another template with other placeholder names and another order", () => {
    const template = "Next: {{NEXT_STEP}} ({{OWNER}})\n\nDone:\n{{RESULTS}}\n\n{{TITLE}}\n";

    expect(fill(template, { TITLE: "Week 1", RESULTS: "1. built", NEXT_STEP: "ship", OWNER: "team" })).toBe(
      "Next: ship (team)\n\nDone:\n1. built\n\nWeek 1\n",
    );
  });

  it("gives an empty string when no block stays", () => {
    expect(fill("A {{ONE}}\n\nB {{TWO}}\n", { ONE: undefined, TWO: "" })).toBe("");
  });
});
