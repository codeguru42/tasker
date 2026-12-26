import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { writeQuestion } from "./question-files.js";
import { useTempDir } from "./temp.js";

describe("writeQuestion", () => {
  it("writes a question file that is one hour old", () => {
    const folder = useTempDir("tasker-question-files-");

    writeQuestion(folder, "sp-1.1", "a question\n");

    const question = join(folder, "questions", "sp-1.1.md");
    expect(readFileSync(question, "utf8")).toBe("a question\n");
    const ageMinutes = (Date.now() - statSync(question).mtimeMs) / 60_000;
    expect(ageMinutes).toBeGreaterThan(59);
    expect(ageMinutes).toBeLessThan(65);
  });

  it("writes the header one time and one row for each question", () => {
    const folder = useTempDir("tasker-question-files-");

    writeQuestion(folder, "sp-1.1", "one\n");
    writeQuestion(folder, "sp-1.2", "two\n", "open");

    expect(readFileSync(join(folder, "questions", "question-states.md"), "utf8")).toBe(
      "| Question ID | State |\n| --- | --- |\n| sp-1.1 | settled |\n| sp-1.2 | open |\n",
    );
  });
});
