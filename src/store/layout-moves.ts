import {
  closeSync,
  constants,
  copyFileSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readlinkSync,
  renameSync,
  rmdirSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
} from "node:fs";
import { dirname } from "node:path";
import { hasErrnoCode } from "../errno.js";
import { errorMessage } from "../error-message.js";
import type { CheckedFile, CheckedMove } from "./layout-check.js";
import { layoutTempPath } from "./layout.js";

// Runs fn and ignores an error with one of codes.
function ignoring(codes: readonly string[], fn: () => void): void {
  try {
    fn();
  } catch (error) {
    if (!hasErrnoCode(error, codes)) throw error;
  }
}

// Writes a file or folder through to the disk. The flag r also opens a folder and a file with the mode 0400.
function syncPath(path: string): void {
  const fd = openSync(path, "r");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

// Some file systems cannot sync a folder. A folder that the run removed needs no sync.
function syncFolder(folder: string): void {
  ignoring(["EINVAL", "ENOTSUP", "ENOENT"], () => syncPath(folder));
}

function deleteTempFile(path: string): void {
  ignoring(["ENOENT"], () => unlinkSync(path));
}

function removeEmptyFolder(folder: string): void {
  ignoring(["ENOTEMPTY", "EEXIST", "ENOENT"], () => rmdirSync(folder));
}

// Makes the missing folders above target. It gives the folder of target and each folder that got a new folder.
function makeTargetFolders(target: string): string[] {
  const folder = dirname(target);
  const firstMade = mkdirSync(folder, { recursive: true });
  const changed = [folder];
  if (firstMade === undefined) return changed;
  for (let current = folder; current !== dirname(firstMade) && current !== dirname(current);) {
    current = dirname(current);
    changed.push(current);
  }
  return changed;
}

// A rename writes over a file at the target, so the target must still be missing.
function renameToMissing(from: string, target: string): void {
  if (lstatSync(target, { throwIfNoEntry: false }) !== undefined) throw new Error("the target exists");
  renameSync(from, target);
}

// Puts a copy of the source at the target through a temporary file, so the target path never holds a part of a file.
function copyToTarget({ source, target, kind, linkTarget }: CheckedFile): void {
  const temp = layoutTempPath(target);
  try {
    if (kind === "link") {
      symlinkSync(linkTarget ?? readlinkSync(source), temp);
    } else {
      const { atime, mtime } = lstatSync(source);
      copyFileSync(source, temp, constants.COPYFILE_EXCL);
      utimesSync(temp, atime, mtime);
      syncPath(temp);
    }
    renameToMissing(temp, target);
  } catch (error) {
    try {
      deleteTempFile(temp);
    } catch {
      // The first error tells the cause. A later run deletes the temporary file.
    }
    throw error;
  }
}

// Renames the source to the target. It gives false when they are on two file systems.
function renamed(source: string, target: string): boolean {
  try {
    renameToMissing(source, target);
    return true;
  } catch (error) {
    if (hasErrnoCode(error, ["EXDEV"])) return false;
    throw error;
  }
}

// Moves one file and gives the folders that changed. It deletes the source only after the target is on the disk. It
// makes no hard link: with one, a stop can leave a source that no later run deletes, because the source and the target
// are then one file.
function moveFile(file: CheckedFile): string[] {
  const { source, target, action, kind, linkTarget } = file;
  deleteTempFile(layoutTempPath(target));
  const targetFolders = action === "move" ? makeTargetFolders(target) : [dirname(target)];
  const changed = [...targetFolders, dirname(source)];
  if (action === "move") {
    if (linkTarget === undefined && renamed(source, target)) return changed;
    copyToTarget(file);
  } else if (kind === "file") {
    syncPath(target);
  }
  targetFolders.forEach(syncFolder);
  unlinkSync(source);
  return changed;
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
  for (const { move, oneEntry, files, tempFiles, folders } of moves) {
    const { from, to } = move;
    // The two paths are one file or one folder, so a copy or a delete can lose the content.
    if (oneEntry) {
      orCannotMove(from, to, () => {
        renameSync(from, to);
        new Set([dirname(from), dirname(to)]).forEach(syncFolder);
      });
      continue;
    }
    const changed = new Set<string>();
    for (const file of files) {
      for (const folder of orCannotMove(file.source, file.target, () => moveFile(file))) changed.add(folder);
    }
    orCannotMove(from, to, () => {
      for (const path of tempFiles) {
        deleteTempFile(path);
        changed.add(dirname(path));
      }
      if (files.length > 0) {
        for (const folder of folders) {
          removeEmptyFolder(folder);
          changed.add(dirname(folder));
        }
      }
      changed.forEach(syncFolder);
    });
  }
}
