import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createMissingFile } from "../src/create-missing-file.js";
import { errnoCode } from "../src/errno.js";
import { thrownBy } from "./helpers/errors.js";
import { useMissingFile, useTempDir, useTempFile } from "./helpers/temp.js";

const TEXT = "The new text\n";

function create(path: string): void {
  createMissingFile(path, TEXT);
}

describe("createMissingFile", () => {
  it("writes a new file with the text and leaves no other file", () => {
    const dir = useTempDir("tasker-create-missing-");
    const path = join(dir, "file.md");

    create(path);

    expect(readFileSync(path, "utf8")).toBe(TEXT);
    expect(readdirSync(dir)).toEqual(["file.md"]);
  });

  it("keeps the bytes of a file that exists", () => {
    const path = useTempFile("tasker-create-missing-", "file.md", "Other text");

    create(path);

    expect(readFileSync(path, "utf8")).toBe("Other text");
    expect(readdirSync(dirname(path))).toEqual(["file.md"]);
  });

  it("throws an error that is not EEXIST and leaves no file", () => {
    const path = useMissingFile("tasker-create-missing-", "file.md");

    const error = thrownBy(() => create(path));

    expect(errnoCode(error)).toBe("ENOENT");
    expect(readdirSync(dirname(dirname(path)))).toEqual([]);
  });
});
