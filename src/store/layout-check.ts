import { type BigIntStats, lstatSync, readdirSync, readFileSync, readlinkSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { compareText } from "../compare-text.js";
import { hasErrnoCode } from "../errno.js";
import { errorMessage } from "../error-message.js";
import { isInside } from "../real-path.js";
import { isLayoutTempName } from "./layout.js";
import type { LayoutMove } from "./layout-steps.js";

export interface CheckedFile {
  source: string;
  target: string;
  // delete-source: the target already holds the content of the source, for example after a run that stopped.
  action: "move" | "delete-source";
  kind: "file" | "link";
  // The new target text of a link.
  linkTarget?: string;
}

export interface CheckedMove {
  move: LayoutMove;
  // True when from and to are one file or one folder.
  oneEntry: boolean;
  // The files that move or count as moved, in sorted order. A file that is its own target is not in the list.
  files: CheckedFile[];
  // The temporary files of an earlier run under the source.
  tempFiles: string[];
  // Each folder at or under the source. A folder comes after the folders in it.
  folders: string[];
}

interface SourceFile {
  source: string;
  target: string;
  stat: BigIntStats;
  linkTarget?: string;
}

// The entry at path, with no link followed, or undefined when the path is missing. A path below a plain file is missing.
export function entryAt(path: string): BigIntStats | undefined {
  try {
    return lstatSync(path, { bigint: true });
  } catch (error) {
    if (hasErrnoCode(error, ["ENOENT", "ENOTDIR"])) return undefined;
    throw error;
  }
}

function isSameEntry(a: BigIntStats, b: BigIntStats): boolean {
  return a.dev === b.dev && a.ino === b.ino;
}

// True when path leads to a folder. It follows links. A broken link leads to no folder.
function leadsToFolder(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch (error) {
    if (hasErrnoCode(error, ["ENOENT", "ENOTDIR"])) return false;
    throw error;
  }
}

function overlaps(a: string, b: string): boolean {
  return isInside(a, b) || isInside(b, a);
}

function moveProblem({ from, to }: LayoutMove): string | undefined {
  if (!isAbsolute(from) || !isAbsolute(to)) return "a path is not absolute";
  if (from === to) return "the two paths are the same";
  return overlaps(from, to) ? "one path is in the other" : undefined;
}

function pairProblems(a: LayoutMove, b: LayoutMove): string[] {
  return [
    ...(overlaps(a.from, b.from) ? ["the two sources overlap"] : []),
    ...(overlaps(a.to, b.from) || overlaps(b.to, a.from) ? ["a target overlaps another source"] : []),
  ];
}

// Each path above path, the nearest first.
function pathsAbove(path: string): string[] {
  const above: string[] = [];
  for (let current = dirname(path); ; current = dirname(current)) {
    above.push(current);
    if (current === dirname(current)) return above;
  }
}

function pathsText({ from, to }: LayoutMove): string {
  return `${JSON.stringify(from)} to ${JSON.stringify(to)}`;
}

// Checks all moves of a layout step and finds what each file needs. It changes nothing on disk. problems holds one line
// for each problem, in the order moves, pairs of moves, reads, files. If problems has a line, no move may run.
export function checkMoves(moves: readonly LayoutMove[]): { problems: string[]; moves: CheckedMove[] } {
  const badMoves: string[] = [];
  const badPairs: string[] = [];
  // Two files can need the same path, so a failed read of it can occur two times. A set keeps one line.
  const badReads = new Set<string>();
  const conflicts: string[] = [];

  // The value of fn, which reads path. A failed read adds its line and gives undefined.
  const read = <T>(path: string, fn: () => T): T | undefined => {
    try {
      return fn();
    } catch (error) {
      badReads.add(`cannot read ${JSON.stringify(path)}: ${errorMessage(error)}`);
      return undefined;
    }
  };

  // The pair rules take only a move with no problem of its own, and the file check takes only a move with no problem.
  const singles = moves.filter((move) => {
    const problem = moveProblem(move);
    if (problem !== undefined) badMoves.push(`invalid move: ${pathsText(move)}: ${problem}`);
    return problem === undefined;
  });
  const inBadPair = new Set<LayoutMove>();
  singles.forEach((first, i) => {
    for (const second of singles.slice(i + 1)) {
      for (const problem of pairProblems(first, second)) {
        badPairs.push(`invalid moves: ${pathsText(first)} and ${pathsText(second)}: ${problem}`);
        inBadPair.add(first).add(second);
      }
    }
  });

  // Lists the entries of a move. A missing source gives empty lists.
  const listMove = (move: LayoutMove): { checked: CheckedMove; sources: SourceFile[] } => {
    const checked: CheckedMove = { move, oneEntry: false, files: [], tempFiles: [], folders: [] };
    const sources: SourceFile[] = [];
    const walk = (source: string, target: string, stat: BigIntStats | undefined): void => {
      if (stat === undefined) return;
      if (stat.isDirectory()) {
        for (const name of read(source, () => readdirSync(source))?.sort(compareText) ?? []) {
          const child = join(source, name);
          walk(
            child,
            join(target, name),
            read(child, () => entryAt(child)),
          );
        }
        checked.folders.push(source);
      } else if (isLayoutTempName(basename(source))) {
        checked.tempFiles.push(source);
      } else {
        const linkTarget = source === move.from && stat.isSymbolicLink() ? move.linkTarget : undefined;
        sources.push({ source, target, stat, ...(linkTarget === undefined ? {} : { linkTarget }) });
      }
    };
    const from = read(move.from, () => entryAt(move.from));
    const to = from && read(move.to, () => entryAt(move.to));
    checked.oneEntry = from !== undefined && to !== undefined && isSameEntry(from, to);
    walk(move.from, resolve(move.to), from);
    return { checked, sources };
  };
  const lists = singles.filter((move) => !inBadPair.has(move)).map(listMove);

  const targetCounts = new Map<string, number>();
  for (const { target } of lists.flatMap(({ sources }) => sources)) {
    targetCounts.set(target, (targetCounts.get(target) ?? 0) + 1);
  }

  // True when the target holds the content of the source. It gives undefined after a failed read.
  const hasContent = ({ source, target, stat, linkTarget }: SourceFile, there: BigIntStats): boolean | undefined => {
    if (stat.isSymbolicLink() && there.isSymbolicLink()) {
      const text = linkTarget ?? read(source, () => readlinkSync(source));
      const textThere = read(target, () => readlinkSync(target));
      return text === undefined || textThere === undefined ? undefined : text === textThere;
    }
    if (!stat.isFile() || !there.isFile() || stat.size !== there.size) return false;
    const bytes = read(source, () => readFileSync(source));
    const bytesThere = read(target, () => readFileSync(target));
    return bytes === undefined || bytesThere === undefined ? undefined : bytes.equals(bytesThere);
  };

  const hasFileAbove = (target: string): boolean => {
    const above = pathsAbove(target);
    if (above.some((path) => targetCounts.has(path))) return true;
    for (const path of above) {
      const entry = read(path, () => entryAt(path));
      if (entry !== undefined) return read(path, () => leadsToFolder(path)) === false;
    }
    return false;
  };

  // What the file needs. It gives undefined for a file that is its own target and for a file with a problem.
  const checkFile = (file: SourceFile): CheckedFile | undefined => {
    const { source, target, stat, linkTarget } = file;
    const there = read(target, () => entryAt(target));
    const ownTarget = there !== undefined && isSameEntry(stat, there);
    const sameContent = there !== undefined && !ownTarget ? hasContent(file, there) : undefined;
    const isLink = stat.isSymbolicLink();
    const reasons = [
      ...(sameContent === false ? ["the target differs"] : []),
      ...(hasFileAbove(target) ? ["a path above the target is a file"] : []),
      ...(targetCounts.get(target)! > 1 ? ["two sources have this target"] : []),
      ...(!stat.isFile() && !isLink ? ["the source is not a regular file or a link"] : []),
    ];
    for (const reason of reasons) {
      conflicts.push(`conflict: ${JSON.stringify(source)} to ${JSON.stringify(target)}: ${reason}`);
    }
    if (reasons.length > 0 || ownTarget) return undefined;
    return {
      source,
      target,
      action: sameContent ? "delete-source" : "move",
      kind: isLink ? "link" : "file",
      ...(linkTarget === undefined ? {} : { linkTarget }),
    };
  };
  const checkedMoves = lists.map(({ checked, sources }) => ({
    ...checked,
    files: sources.map(checkFile).filter((file) => file !== undefined),
  }));

  return { problems: [...badMoves, ...badPairs, ...badReads, ...conflicts], moves: checkedMoves };
}
