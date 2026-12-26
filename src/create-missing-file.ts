import { linkSync } from "node:fs";
import { hasErrnoCode } from "./errno.js";
import { placeTempFile } from "./replace-file.js";

// Writes a new file with text at path. It keeps each entry that exists at path, also a folder or a broken symlink.
// The link of a full temp file makes the new file, so path never holds a partial file.
export function createMissingFile(path: string, text: string): void {
  placeTempFile(path, text, undefined, (tmp) => {
    try {
      linkSync(tmp, path);
    } catch (error) {
      if (!hasErrnoCode(error, ["EEXIST"])) throw error;
    }
  });
}
