import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { caseFoldFs, foldPath } from "./case-fold-fs.js";
import { useTempDir, writeFileWithParents } from "./temp.js";

function useFolder() {
  const root = useTempDir("tasker-case-fold-");
  writeFileWithParents(join(root, "Old", "Sub", "a.md"), "A\n");
  return { root, fs: caseFoldFs(() => root) };
}

describe("foldPath", () => {
  it("gives the names on disk and keeps the missing parts", () => {
    const { root } = useFolder();
    expect(foldPath(root, join(root, "old", "SUB", "A.md"))).toBe(join(root, "Old", "Sub", "a.md"));
    expect(foldPath(root, join(root, "old", "New", "b.md"))).toBe(join(root, "Old", "New", "b.md"));
    expect(foldPath(root, root)).toBe(root);
  });

  it("keeps a path outside the root", () => {
    const { root } = useFolder();
    expect(foldPath(join(root, "Old"), join(root, "old"))).toBe(join(root, "old"));
  });
});

describe("caseFoldFs", () => {
  it("finds a file by a path in another case", () => {
    const { root, fs } = useFolder();
    expect(fs.readFileSync(join(root, "old", "sub", "a.md"), "utf8")).toBe("A\n");
    expect(fs.readdirSync(join(root, "old"))).toEqual(["Sub"]);
  });

  it("gives one inode number for both names", () => {
    const { root, fs } = useFolder();
    const [a, b] = ["Old", "old"].map((name) => fs.lstatSync(join(root, name), { bigint: true }));
    expect([a.dev, a.ino]).toEqual([b.dev, b.ino]);
  });

  it("changes the name on disk in a rename to another case", () => {
    const { root, fs } = useFolder();
    fs.renameSync(join(root, "Old"), join(root, "old"));
    expect(readdirSync(root)).toEqual(["old"]);
    expect(existsSync(join(root, "old", "Sub", "a.md"))).toBe(true);
  });

  it("folds the folder of the new path in a rename", () => {
    const { root, fs } = useFolder();
    mkdirSync(join(root, "Other"));
    fs.renameSync(join(root, "old", "sub", "a.md"), join(root, "other", "B.md"));
    expect(readdirSync(join(root, "Other"))).toEqual(["B.md"]);
  });

  it("acts as the real functions with no root", () => {
    const { root } = useFolder();
    writeFileSync(join(root, "b.md"), "B\n");
    const fs = caseFoldFs(() => undefined);
    expect(fs.existsSync(join(root, "old"))).toBe(false);
    expect(fs.readFileSync(join(root, "b.md"), "utf8")).toBe("B\n");
  });
});
