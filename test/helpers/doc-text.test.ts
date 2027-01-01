import { describe, expect, it } from "vitest";
import {
  docPaths,
  expectOrder,
  filesUnder,
  markdownSection,
  markdownSectionWithParts,
  markdownSubsection,
  sharedWordRuns,
  startBlock,
  words,
} from "./doc-text.js";

describe("filesUnder", () => {
  it("gives the files of the folder and of its nested folders", () => {
    const paths = filesUnder("docs");
    expect(paths).toContain("docs/config.md");
    expect(paths).toContain("docs/dev/shared/rules.md");
  });

  it("gives no folder", () => {
    expect(filesUnder("docs")).not.toContain("docs/dev");
  });

  it("gives each path one time, from the package root", () => {
    const paths = filesUnder("docs");
    expect(paths.filter((path) => !path.startsWith("docs/"))).toEqual([]);
    expect(new Set(paths).size).toBe(paths.length);
  });
});

describe("markdownSectionWithParts", () => {
  const text = "## One\nline a\n\n### Part\nline b\n\n## One more\nline c\n";

  it("gives the lines and the subsections up to the next section", () => {
    expect(markdownSectionWithParts(text, "One")).toBe("line a\n\n### Part\nline b");
    expect(markdownSectionWithParts(text, "One more")).toBe("line c");
  });

  it("gives undefined for a missing heading", () => {
    expect(markdownSectionWithParts(text, "Part")).toBeUndefined();
  });
});

describe("markdownSection", () => {
  it("gives the lines up to the next heading", () => {
    const text = "# Title\n\n## One\nline a\nline b\n\n## Two\nline c\n";
    expect(markdownSection(text, "One")).toBe("line a\nline b");
  });

  it("gives the lines up to the end of the text", () => {
    const text = "## One\nline a\n\n## Two\nline c\nline d\n";
    expect(markdownSection(text, "Two")).toBe("line c\nline d");
  });

  it("stops at a heading of any level", () => {
    const text = "## One\nline a\n### Deeper\nline b\n";
    expect(markdownSection(text, "One")).toBe("line a");
  });

  it("gives undefined for a missing heading", () => {
    expect(markdownSection("## One\nline a\n", "Three")).toBeUndefined();
  });

  it("removes the blank lines at the start and at the end", () => {
    const text = "## One\n\n\nline a\n\nline b\n\n\n## Two\n";
    expect(markdownSection(text, "One")).toBe("line a\n\nline b");
  });
});

describe("markdownSubsection", () => {
  it("gives the subsection up to the next level-three heading", () => {
    const text = "## One\n### First\nline a\nline b\n\n### Second\nline c\n";
    expect(markdownSubsection(text, "First")).toBe("### First\nline a\nline b\n");
  });

  it("keeps deeper headings and stops at the next level-two heading", () => {
    const text = "### First\nline a\n#### Deeper\nline b\n\n## Second\nline c\n";
    expect(markdownSubsection(text, "First")).toBe("### First\nline a\n#### Deeper\nline b\n");
  });

  it("stops at the next level-one heading", () => {
    const text = "### First\nline a\n\n# Second\nline b\n";
    expect(markdownSubsection(text, "First")).toBe("### First\nline a\n");
  });

  it("gives the subsection up to the end of the text", () => {
    expect(markdownSubsection("### Last\nline a\n", "Last")).toBe("### Last\nline a\n");
  });

  it("gives an empty string for a missing heading", () => {
    expect(markdownSubsection("### First\nline a\n", "Missing")).toBe("");
  });

  it("does not match a deeper heading with the same text", () => {
    const text = "#### The escape hatch\nwrong\n### The escape hatch\nright\n";
    expect(markdownSubsection(text, "The escape hatch")).toBe("### The escape hatch\nright\n");
  });

  it("does not match a longer heading with the same prefix", () => {
    const text = "### The escape hatch details\nwrong\n### The escape hatch\nright\n";
    expect(markdownSubsection(text, "The escape hatch")).toBe("### The escape hatch\nright\n");
  });

  it("gives an empty string when only mismatched headings occur", () => {
    const text = "#### The escape hatch\nwrong\n### The escape hatch details\nalso wrong\n";
    expect(markdownSubsection(text, "The escape hatch")).toBe("");
  });
});

describe("docPaths", () => {
  it("gives each doc path in order with no duplicates", () => {
    const text = "Read docs/dev/b.md and docs/a.md, then `docs/dev/b.md` again and docs/dev/sub-dir/c_d.md.";
    expect(docPaths(text)).toEqual(["docs/dev/b.md", "docs/a.md", "docs/dev/sub-dir/c_d.md"]);
  });

  it("gives an empty list when no doc path occurs", () => {
    expect(docPaths("no path here, only README.md")).toEqual([]);
  });
});

describe("sharedWordRuns", () => {
  it("gives a run of words that a line break splits in the doc", () => {
    const body = "one two three four five six seven eight nine";
    const doc = "intro one two three\nfour five six\nseven eight outro";
    expect(sharedWordRuns(body, doc)).toEqual(["one two three four five six seven eight"]);
  });

  it("gives each shared run one time, with a custom size", () => {
    const body = "alpha beta gamma delta";
    const doc = "alpha beta gamma\n\nalpha beta gamma";
    expect(sharedWordRuns(body, doc, 3)).toEqual(["alpha beta gamma"]);
  });

  it("gives an empty list when no run is shared", () => {
    const body = "one two three four five six seven eight";
    const doc = "one two three four five six seven nine";
    expect(sharedWordRuns(body, doc)).toEqual([]);
  });
});

describe("startBlock", () => {
  const first = "Do the start steps in the folder where your session starts, which is the local clone.";
  const last = "After a pull that passed, read the hashes.";

  it("gives the block with its first and last line", () => {
    const body = `Intro line.\n\n${first}\nMiddle line.\n${last}\nMore text.\n`;
    expect(startBlock(body)).toBe(`${first}\nMiddle line.\n${last}`);
  });

  it("gives undefined when the first line is missing", () => {
    expect(startBlock(`Intro.\n${last}\n`)).toBeUndefined();
  });

  it("gives undefined when the last line is missing", () => {
    expect(startBlock(`${first}\nMiddle line.\n`)).toBeUndefined();
  });
});

describe("words", () => {
  it("splits on white space and drops empty words", () => {
    expect(words("  one\ttwo\n three  ")).toEqual(["one", "two", "three"]);
  });

  it("gives no word for an empty text", () => {
    expect(words("")).toEqual([]);
  });
});

describe("expectOrder", () => {
  it("passes for texts in their order, also with a text that occurs two times", () => {
    expect(() => expectOrder("one two one three", ["one", "two", "one", "three"])).not.toThrow();
  });

  it("throws for a missing text", () => {
    expect(() => expectOrder("one two", ["one", "three"])).toThrow('"three" is missing or has the wrong place');
  });

  it("throws for a text in the wrong place", () => {
    expect(() => expectOrder("one two three", ["one", "three", "two"])).toThrow(
      '"two" is missing or has the wrong place',
    );
  });

  it("throws for a text that starts before the end of the one before it", () => {
    expect(() => expectOrder("abcd", ["abc", "bcd"])).toThrow('"bcd" is missing or has the wrong place');
  });
});
