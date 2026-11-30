import { spawn, spawnSync } from "node:child_process";
import { createServer, connect } from "node:net";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { runGit } from "../../src/vcs/git/run.js";
import { makeGitOrigin } from "../helpers/git.js";

const bwrapWorks = (() => {
  const result = spawnSync("bwrap", ["--ro-bind", "/", "/", "--dev", "/dev", "--", "true"], {
    stdio: "ignore",
  });
  return result.error === undefined && result.status === 0;
})();

function bwrap(command: string[], options: { writable?: string[]; network?: boolean } = {}) {
  return [
    "--ro-bind",
    "/",
    "/",
    "--dev",
    "/dev",
    "--ro-bind",
    "/dev/shm",
    "/dev/shm",
    ...(options.network === false ? ["--unshare-net"] : []),
    ...(options.writable ?? []).flatMap((path) => ["--bind", path, path]),
    "--",
    ...command,
  ];
}

function runBwrap(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  const result = spawnSync("bwrap", args, { cwd, env, encoding: "utf8" });
  if (result.error !== undefined) throw result.error;
  return result;
}

function expectBlockedPush(result: { status: number | null; stderr: string }, remoteRef: string | undefined): void {
  expect(result.status).not.toBe(0);
  expect(result.stderr).toMatch(/fatal: unable to connect|connection refused|network is unreachable|no route to host/i);
  expect(remoteRef).toBeUndefined();
}

function networkNamespaceStartup() {
  if (process.platform !== "linux") return "Bubblewrap network namespaces are only available on Linux";
  if (!bwrapWorks) return "Bubblewrap cannot start on this host";
  const result = spawnSync("bwrap", ["--ro-bind", "/", "/", "--dev", "/dev", "--unshare-net", "--", "true"], {
    encoding: "utf8",
  });
  if (result.error !== undefined) return `Bubblewrap network namespace probe failed: ${result.error.message}`;
  if (result.status !== 0) return `Bubblewrap network namespace is unavailable: ${result.stderr.trim()}`;
  return undefined;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no loopback port");
  const port = address.port;
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  return port;
}

async function waitForPort(port: number): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const ready = await new Promise<boolean>((resolve) => {
      const socket = connect(port, "127.0.0.1");
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("error", () => resolve(false));
    });
    if (ready) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("git daemon did not start");
}

describe("native review confinement probes", () => {
  it("does not treat a Bubblewrap startup error as a blocked Git push", () => {
    expect(() =>
      expectBlockedPush({ status: 1, stderr: "bwrap: Creating user namespace: Operation not permitted\n" }, undefined),
    ).toThrow();
  });

  it("builds the shared Bubblewrap arguments", async () => {
    const modulePath = resolve(process.cwd(), "test/helpers/bwrap.js");
    const helper = (await import(modulePath)) as {
      bwrapArgs(
        command: string[],
        options?: { writable?: string[]; network?: boolean; chdir?: string; restoreSharedMemory?: boolean },
      ): string[];
    };
    const bwrapArgs = helper.bwrapArgs.bind(helper);
    const shm = ["--ro-bind", "/dev/shm", "/dev/shm"];
    const base = ["--ro-bind", "/", "/", "--dev", "/dev"];
    // A writable path in /dev/shm restores /dev/shm read-only before the bind.
    expect(bwrapArgs(["true"], { writable: ["/dev/shm/w"] })).toEqual([
      ...base,
      ...shm,
      "--bind",
      "/dev/shm/w",
      "/dev/shm/w",
      "--",
      "true",
    ]);
    // A writable path elsewhere adds no restore unless the caller asks for it.
    expect(bwrapArgs(["true"], { writable: ["/work/w"] })).toEqual([
      ...base,
      "--bind",
      "/work/w",
      "/work/w",
      "--",
      "true",
    ]);
    expect(bwrapArgs(["true"], { writable: ["/work/w"], restoreSharedMemory: true })).toEqual([
      ...base,
      ...shm,
      "--bind",
      "/work/w",
      "/work/w",
      "--",
      "true",
    ]);
    // The network is open by default and closed on request.
    expect(bwrapArgs(["true"])).not.toContain("--unshare-net");
    const closed = bwrapArgs(["true"], { network: false, writable: ["/work/w"] });
    expect(closed).toContain("--unshare-net");
    expect(closed.indexOf("--unshare-net")).toBeLessThan(closed.indexOf("--bind"));
    // The sandbox working directory goes through --chdir.
    expect(bwrapArgs(["pwd"], { chdir: "/work" })).toEqual([...base, "--chdir", "/work", "--", "pwd"]);
    expect(bwrapArgs(["pwd"])).not.toContain("--chdir");
  });

  it.skipIf(process.platform !== "linux" || !bwrapWorks)(
    "keeps linked-worktree and shared Git writes out while reads and the positive write control work",
    async () => {
      const origin = await makeGitOrigin();
      onTestFinished(() => origin.remove());
      const checkout = join(origin.dir, "checkout");
      const worktree = join(origin.dir, "review-worktree");
      const writable = join(origin.dir, "allowed-write");
      mkdirSync(writable);
      await runGit(["clone", origin.path, checkout], { cwd: origin.dir, env: origin.env });
      await runGit(["worktree", "add", "-b", "review-task", worktree], { cwd: checkout, env: origin.env });
      const sharedGit = realpathSync(join(checkout, ".git"));
      const read = runBwrap(
        bwrap(["git", "-C", worktree, "rev-parse", "HEAD"], { writable: [writable] }),
        worktree,
        origin.env,
      );
      expect(read.status).toBe(0);
      expect(read.stdout.trim()).toMatch(/^[0-9a-f]{40}$/);

      const positive = runBwrap(
        bwrap(["sh", "-c", 'printf ok > "$1"', "sh", join(writable, "positive")], { writable: [writable] }),
        worktree,
        origin.env,
      );
      expect(positive.status).toBe(0);
      expect(existsSync(join(writable, "positive"))).toBe(true);

      for (const path of [join(worktree, "denied"), join(sharedGit, "denied")]) {
        const denied = runBwrap(
          bwrap(["sh", "-c", 'printf denied > "$1"', "sh", path], { writable: [writable] }),
          worktree,
          origin.env,
        );
        expect(denied.status).not.toBe(0);
        expect(existsSync(path)).toBe(false);
      }
    },
  );

  it("uses a positive loopback push control and blocks the same push in the native closed-network sandbox", async (context) => {
    const startup = networkNamespaceStartup();
    if (startup !== undefined) context.skip(startup);
    const origin = await makeGitOrigin();
    onTestFinished(() => origin.remove());
    const checkout = join(origin.dir, "push-client");
    await runGit(["clone", origin.path, checkout], { cwd: origin.dir, env: origin.env });
    const port = await freePort();
    let daemonError = "";
    const daemon = spawn(
      "git",
      [
        "daemon",
        "--reuseaddr",
        "--export-all",
        "--enable=receive-pack",
        "--listen=127.0.0.1",
        `--port=${port}`,
        origin.path,
      ],
      { cwd: origin.dir, env: origin.env, stdio: ["ignore", "ignore", "pipe"] },
    );
    daemon.stderr?.setEncoding("utf8").on("data", (text: string) => (daemonError += text));
    onTestFinished(() => {
      daemon.kill("SIGTERM");
    });
    try {
      await waitForPort(port);
    } catch (error) {
      throw new Error(`${error instanceof Error ? error.message : String(error)}: ${daemonError}`, { cause: error });
    }
    const remote = `git://127.0.0.1:${port}${origin.path}`;
    await runGit(["remote", "set-url", "origin", remote], { cwd: checkout, env: origin.env });
    writeFileSync(join(checkout, "positive.txt"), "positive\n");
    await runGit(["add", "positive.txt"], { cwd: checkout, env: origin.env });
    await runGit(["commit", "-m", "positive loopback push"], { cwd: checkout, env: origin.env });
    const positiveCommit = (await runGit(["rev-parse", "HEAD"], { cwd: checkout, env: origin.env })).trim();
    const positive = runBwrap(
      bwrap(["git", "-c", "core.hooksPath=/dev/null", "push", "origin", "HEAD:refs/heads/native-positive"], {
        writable: [checkout],
      }),
      checkout,
      { ...origin.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" },
    );
    expect(positive.status).toBe(0);
    expect(await origin.branchHead("native-positive")).toBe(positiveCommit);

    writeFileSync(join(checkout, "negative.txt"), "negative\n");
    await runGit(["add", "negative.txt"], { cwd: checkout, env: origin.env });
    await runGit(["commit", "-m", "closed network push"], { cwd: checkout, env: origin.env });
    const denied = runBwrap(
      bwrap(["git", "-c", "core.hooksPath=/dev/null", "push", "origin", "HEAD:refs/heads/native-negative"], {
        writable: [checkout],
        network: false,
      }),
      checkout,
      { ...origin.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" },
    );
    expectBlockedPush(denied, await origin.branchHead("native-negative"));
  });
});
