import { basename, dirname, join, relative, sep } from "node:path";
import { isInside } from "../../src/real-path.js";

// The real node:fs, also in a test file that mocks node:fs.
const real = process.getBuiltinModule("node:fs");

// The names in folder. A path that is missing or no folder has none.
function namesIn(folder: string): string[] {
  try {
    return real.readdirSync(folder);
  } catch {
    return [];
  }
}

// The path with the name on disk for each part below root that differs from it only in upper and lower case. A missing
// part stays as given. A path outside root also stays as given.
export function foldPath(root: string, path: string): string {
  if (!isInside(path, root)) return path;
  return relative(root, path)
    .split(sep)
    .reduce((current, part) => {
      const names = namesIn(current);
      const name = names.includes(part) ? part : names.find((other) => other.toLowerCase() === part.toLowerCase());
      return join(current, name ?? part);
    }, root);
}

// Functions of node:fs that act as on a file system that ignores the difference between upper and lower case below the
// root. When root gives undefined, they act as the real functions.
export function caseFoldFs(root: () => string | undefined) {
  const fold = (path: unknown): unknown => {
    const folder = root();
    return typeof path === "string" && folder !== undefined ? foldPath(folder, path) : path;
  };
  // fn with each argument in places, from 0, as a folded path.
  const folded = <F extends (...args: never[]) => unknown>(fn: F, ...places: number[]): F => {
    const call = fn as unknown as (...args: unknown[]) => unknown;
    return ((...args: unknown[]) =>
      call(...args.map((arg, i) => (places.includes(i) ? fold(arg) : arg)))) as unknown as F;
  };
  return {
    copyFileSync: folded(real.copyFileSync, 0, 1),
    existsSync: folded(real.existsSync, 0),
    linkSync: folded(real.linkSync, 0, 1),
    lstatSync: folded(real.lstatSync, 0),
    mkdirSync: folded(real.mkdirSync, 0),
    openSync: folded(real.openSync, 0),
    readdirSync: folded(real.readdirSync, 0),
    readFileSync: folded(real.readFileSync, 0),
    readlinkSync: folded(real.readlinkSync, 0),
    // The last part of the new path stays as given, so a rename can change only the case of a name.
    renameSync(from: string, to: string): void {
      real.renameSync(fold(from) as string, join(fold(dirname(to)) as string, basename(to)));
    },
    rmdirSync: folded(real.rmdirSync, 0),
    rmSync: folded(real.rmSync, 0),
    statSync: folded(real.statSync, 0),
    symlinkSync: folded(real.symlinkSync, 1),
    unlinkSync: folded(real.unlinkSync, 0),
    utimesSync: folded(real.utimesSync, 0),
    writeFileSync: folded(real.writeFileSync, 0),
  };
}
