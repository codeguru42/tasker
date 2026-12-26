import { renameSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { hasErrnoCode } from "../errno.js";
import { errorMessage } from "../error-message.js";
import { makeParentFolders } from "../parent-folders.js";
import type { CheckedFile, CheckedMove } from "./layout-check.js";

function moveFile({ source, target, action, linkTarget }: CheckedFile): void {
  if (action === "delete-source") {
    unlinkSync(source);
    return;
  }
  makeParentFolders(target);
  if (linkTarget === undefined) {
    renameSync(source, target);
    return;
  }
  symlinkSync(linkTarget, target);
  unlinkSync(source);
}

function removeEmptyFolder(folder: string): void {
  try {
    rmdirSync(folder);
  } catch (error) {
    if (!hasErrnoCode(error, ["ENOTEMPTY", "EEXIST", "ENOENT"])) throw error;
  }
}

// The value of fn. An error gets the text of a failed move from source to target.
function orCannotMove<T>(source: string, target: string, fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    throw new Error(`cannot move ${JSON.stringify(source)} to ${JSON.stringify(target)}: ${errorMessage(error)}`, {
      cause: error,
    });
  }
}

// Does the moves of a check with no problem, in their order. The first failure stops it. The files that moved before stay
// at their targets. If a source holds no file, its folders stay as they are.
export function runMoves(moves: readonly CheckedMove[]): void {
  for (const { move, files, folders } of moves) {
    if (files.length === 0) continue;
    for (const file of files) orCannotMove(file.source, file.target, () => moveFile(file));
    orCannotMove(move.from, move.to, () => folders.forEach(removeEmptyFolder));
  }
}
