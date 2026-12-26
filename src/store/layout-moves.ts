import { lstatSync, readdirSync, renameSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { compareText } from "../compare-text.js";
import { hasErrnoCode } from "../errno.js";
import { errorMessage } from "../error-message.js";
import { makeParentFolders } from "../parent-folders.js";
import type { LayoutMove } from "./layout-steps.js";

interface Entries {
  // Each file and link at or under the source of a move, as [source, target].
  files: [string, string][];
  // Each folder at or under the source. A folder comes after the folders in it.
  folders: string[];
}

// Lists the files of a move in sorted order. It follows no link. A missing source gives empty lists.
function entriesOf(move: LayoutMove): Entries {
  const entries: Entries = { files: [], folders: [] };
  const walk = (source: string, target: string): void => {
    const stat = lstatSync(source, { throwIfNoEntry: false });
    if (stat === undefined) return;
    if (!stat.isDirectory()) {
      entries.files.push([source, target]);
      return;
    }
    for (const name of readdirSync(source).sort(compareText)) walk(join(source, name), join(target, name));
    entries.folders.push(source);
  };
  walk(move.from, move.to);
  return entries;
}

function moveFile(source: string, target: string, linkTarget: string | undefined): void {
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

// Does the moves in their order. The first failure stops it. The files that moved before stay at their targets.
// If a source holds no file, its folders stay as they are.
export function runMoves(moves: readonly LayoutMove[]): void {
  for (const move of moves) {
    const { files, folders } = orCannotMove(move.from, move.to, () => entriesOf(move));
    if (files.length === 0) continue;
    for (const [source, target] of files) {
      orCannotMove(source, target, () => moveFile(source, target, move.linkTarget));
    }
    orCannotMove(move.from, move.to, () => folders.forEach(removeEmptyFolder));
  }
}
