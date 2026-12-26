import { describe, expect, it } from "vitest";
import { isWholeNumberText } from "../src/whole-number-text.js";

describe("isWholeNumberText", () => {
  it.each(["1", "2", "10"])("is true for %j", (text) => {
    expect(isWholeNumberText(text)).toBe(true);
  });

  it.each(["", "0", "01", "-1", "1.0", " 1", "a"])("is false for %j", (text) => {
    expect(isWholeNumberText(text)).toBe(false);
  });
});
