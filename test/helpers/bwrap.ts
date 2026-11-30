import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { isInside } from "../../src/real-path.js";

export interface BwrapOptions {
  // Paths open for writes. Everything else stays read-only.
  writable?: readonly string[];
  // False closes the network with --unshare-net. The host network stays open by default.
  network?: boolean;
  // Working directory inside the sandbox.
  chdir?: string;
  // Restores /dev/shm read-only before the writable binds, also when no writable path is inside it.
  restoreSharedMemory?: boolean;
}

// The bwrap arguments: / read-only, a fresh /dev, then each writable path bound writable.
export function bwrapArgs(command: readonly string[], options: BwrapOptions = {}): string[] {
  const writable = options.writable ?? [];
  const restoresSharedMemory =
    options.restoreSharedMemory === true || writable.some((path) => isInside(path, "/dev/shm"));
  return [
    "--ro-bind",
    "/",
    "/",
    "--dev",
    "/dev",
    ...(restoresSharedMemory ? ["--ro-bind", "/dev/shm", "/dev/shm"] : []),
    ...(options.network === false ? ["--unshare-net"] : []),
    ...writable.flatMap((path) => ["--bind", path, path]),
    ...(options.chdir === undefined ? [] : ["--chdir", options.chdir]),
    "--",
    ...command,
  ];
}

// Runs bwrap with the given arguments. Throws when the process cannot start.
export function runBwrap(
  args: readonly string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): SpawnSyncReturns<string> {
  const result = spawnSync("bwrap", [...args], { ...options, encoding: "utf8" });
  if (result.error !== undefined) throw result.error;
  return result;
}

// Starts bwrap with the options and runs `true`. Keeps a spawn error in the result.
export function bwrapProbe(options: BwrapOptions = {}): SpawnSyncReturns<string> {
  return spawnSync("bwrap", bwrapArgs(["true"], options), { encoding: "utf8" });
}

// True when bwrap runs with the options on this host.
export function bwrapStarts(options: BwrapOptions = {}): boolean {
  const result = bwrapProbe(options);
  return result.error === undefined && result.status === 0;
}
