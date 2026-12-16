import { describe, expect, it } from "vitest";
import { readPromptFields } from "./prompt-blocks.js";

describe("readPromptFields", () => {
  it("reads the object from a fenced JSON block", () => {
    expect(readPromptFields('Before\n```json\n{"name":"one","count":2}\n```\nAfter')).toEqual({
      name: "one",
      count: 2,
    });
  });

  it("throws when the prompt has no JSON block", () => {
    expect(() => readPromptFields("No fields here.")).toThrow(
      "one JSON field block must remain after the prompt lines join",
    );
  });
});
