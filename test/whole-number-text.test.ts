import { describe, expect, it } from "vitest";
import { fileNumberText, isWholeNumberText } from "../src/whole-number-text.js";

describe("isWholeNumberText", () => {
  it.each(["1", "2", "10"])("is true for %j", (text) => {
    expect(isWholeNumberText(text)).toBe(true);
  });

  it.each(["", "0", "01", "-1", "1.0", " 1", "a"])("is false for %j", (text) => {
    expect(isWholeNumberText(text)).toBe(false);
  });
});

describe("fileNumberText", () => {
  it.each([
    ["1.md", "1"],
    ["10.md", "10"],
    ["9007199254740993.md", "9007199254740993"],
  ])("gives the number of %j", (name, number) => {
    expect(fileNumberText(name)).toBe(number);
  });

  it.each(["notes.txt", "0.md", "02.md", "1", "1.txt", "1.MD", "1.md.md", ".md", "a/1.md"])(
    "gives undefined for %j",
    (name) => {
      expect(fileNumberText(name)).toBeUndefined();
    },
  );
});
