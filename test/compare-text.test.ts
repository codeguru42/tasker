import { describe, expect, it } from "vitest";
import { compareDigits, compareText } from "../src/compare-text.js";

describe("compareText", () => {
  it("gives a negative number for a smaller text", () => {
    expect(compareText("a", "b")).toBeLessThan(0);
  });

  it("gives a positive number for a larger text", () => {
    expect(compareText("b", "a")).toBeGreaterThan(0);
  });

  it("gives 0 for equal texts", () => {
    expect(compareText("a", "a")).toBe(0);
  });

  it("orders by code unit, not by locale", () => {
    expect(["a", "B"].sort(compareText)).toEqual(["B", "a"]);
  });
});

describe("compareDigits", () => {
  it("orders by value, not by text", () => {
    expect(["10", "9", "2"].sort(compareDigits)).toEqual(["2", "9", "10"]);
  });

  it("gives 0 for two numbers of the same value", () => {
    expect(compareDigits("7", "007")).toBe(0);
  });

  it("stays exact for a number above the safe integers", () => {
    expect(compareDigits("9007199254740992", "9007199254740993")).toBeLessThan(0);
  });
});
