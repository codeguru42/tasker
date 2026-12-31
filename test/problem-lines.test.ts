import { describe, expect, it } from "vitest";
import { problemLines } from "../src/problem-lines.js";

describe("problemLines", () => {
  it("gives one line for each problem", () => {
    expect(problemLines(["a is missing", "b: unrecognized key"])).toBe("  - a is missing\n  - b: unrecognized key");
  });

  it("puts no newline after the last problem", () => {
    expect(problemLines(["a is missing"])).toBe("  - a is missing");
  });
});
