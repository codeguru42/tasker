import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fetchOrigin } from "../../../src/vcs/git/changes.js";
import { fetchLanding } from "../../../src/vcs/git/landing.js";
import { GitError } from "../../../src/vcs/git/run.js";
import { createTaskWorktree } from "../../../src/vcs/git/worktree.js";
import { failureOf } from "../../helpers/errors.js";
import { readArgLog, realCommandPath } from "../../helpers/fake-commands.js";
import {
  addCloneCommit,
  commitInWorktree,
  copyCloneBranchToOrigin,
  gitOutput,
  gitRecorderEnv,
  gitRefusingEnv,
  landBranchOnOriginMain,
  makeGitClone,
  makeGitOrigin,
  taskNames,
  type GitOrigin,
} from "../../helpers/git.js";

describe("fetchLanding", () => {
  let origin: GitOrigin;
  let env: NodeJS.ProcessEnv;
  let clone: string;
  let path: string;
  let branch: string;

  const BASE = "refs/remotes/origin/main";
  const NOT_LANDED = { landed: false, errors: [] };
  const LANDED = { landed: true };

  beforeEach(async () => {
    origin = await makeGitOrigin();
    env = origin.env;
    clone = await makeGitClone(origin);
    ({ branch, worktree: path } = taskNames(join(origin.dir, "worktrees"), 15));
    await createTaskWorktree({ clone, env, path, branch, baseRevision: BASE });
  });

  afterEach(() => {
    origin.remove();
  });

  const landing = (extra: Partial<Parameters<typeof fetchLanding>[0]> = {}) =>
    fetchLanding({ clone, env, sshKey: undefined, branch, base: "main", ...extra });
  const inClone = (...args: string[]) => gitOutput({ gitDir: clone }, env, ...args);
  const commit = (file: string, content: string) => commitInWorktree(path, env, { file, content });
  const refusing = (subcommand: string) => gitRefusingEnv(origin.dir, env, subcommand);
  // Puts the task branch on origin, under its own name or as the branch to.
  const publish = (to?: string) => copyCloneBranchToOrigin({ origin: origin.path, clone, branch, to, env });
  // The env with text as the global git configuration. Only the call of fetchLanding() gets it.
  const withGitConfig = (text: string): NodeJS.ProcessEnv => {
    const file = join(origin.dir, "user.gitconfig");
    writeFileSync(file, text);
    return { ...env, GIT_CONFIG_GLOBAL: file };
  };
  // Two task commits that change the same file, one squash commit on main, and a later change of a task line. So only
  // the patch of the whole task is on main.
  const squashAndChange = async () => {
    await commit("a.txt", "one\n");
    await commit("a.txt", "one\ntwo\n");
    await publish();
    await origin.addSquash("main", branch);
    await origin.addCommit("main", { file: "a.txt", content: "later\n" });
  };

  describe("the tests", () => {
    it("does not find work that did not land, and fetches origin", async () => {
      await commit("a.txt", "one\n");
      const tip = await origin.addCommit("main");
      expect(await landing()).toEqual(NOT_LANDED);
      expect(await inClone("rev-parse", BASE)).toBe(tip);
    });

    it("finds a fast-forward by the ancestor test alone", async () => {
      await commit("a.txt", "one\n");
      await landBranchOnOriginMain({ origin: origin.path, clone, branch, env });
      expect(await landing({ env: refusing("merge-tree") })).toEqual(LANDED);
    });

    it("finds a merge commit", async () => {
      await commit("a.txt", "one\n");
      await publish();
      await origin.addCommit("main");
      await origin.addMerge("main", branch);
      expect(await landing()).toEqual(LANDED);
    });

    it("finds a rebase merge by the patch of each commit alone", async () => {
      await commit("a.txt", "one\n");
      await commit("b.txt", "two\n");
      await publish();
      await origin.addCommit("main");
      await origin.addRebase("main", branch);
      await origin.addCommit("main", { file: "a.txt", content: "later\n" });
      expect(await landing()).toEqual(LANDED);
    });

    it("finds a squash merge by the patch of the whole task alone", async () => {
      await squashAndChange();
      expect(await landing()).toEqual(LANDED);
    });

    it("finds the same result through other commits by the merge result alone", async () => {
      await commit("a.txt", "one\ntwo\n");
      await origin.addCommit("main", { file: "a.txt", content: "one\n" });
      await origin.addCommit("main", { file: "a.txt", content: "one\ntwo\n" });
      expect(await landing()).toEqual(LANDED);
    });

    it("finds a squash merge that no later commit changed without the log of a base tip", async () => {
      const base = "refs/heads/x";
      await commit("a.txt", "one\n");
      await commit("a.txt", "one\ntwo\n");
      await publish();
      await inClone("update-ref", base, BASE);
      await origin.createBranch("x");
      await origin.addSquash("x", branch);
      const recorder = gitRecorderEnv(origin.dir, env);
      expect(await landing({ base, env: recorder.env })).toEqual(LANDED);
      const calls = readArgLog(recorder.log);
      expect(calls.filter((args) => args.includes("log"))).toEqual([]);
      expect(calls.filter((args) => args.includes("merge-tree"))).toHaveLength(2);
    });

    it("does not count a partial landing", async () => {
      await commit("a.txt", "one\n");
      await commit("b.txt", "two\n");
      await origin.addCommit("main", { file: "a.txt", content: "one\n" });
      expect(await landing()).toEqual(NOT_LANDED);
    });

    it("does not count an empty commit when the merge test gives no answer", async () => {
      await addCloneCommit(clone, env, branch);
      expect(await landing({ env: refusing("merge-tree") })).toEqual({
        landed: false,
        errors: ["git merge-tree failed with exit code 129: usage: git merge-tree"],
      });
    });
  });

  describe("the git configuration of the user", () => {
    it("does not hide a gitlink that is not on the base", async () => {
      const inWorktree = (...args: string[]) => gitOutput({ cwd: path }, env, ...args);
      const content = "one\n";
      const baseTip = await inClone("rev-parse", BASE);
      writeFileSync(join(path, "t"), content);
      await inWorktree("add", "t");
      await inWorktree("update-index", "--add", "--cacheinfo", `160000,${baseTip},sub`);
      await inWorktree("commit", "-m", "add t and a gitlink");
      expect(await inWorktree("ls-tree", "--name-only", "HEAD")).toBe("README.md\nsub\nt");
      await origin.addCommit("main", { file: "t", content });
      expect(await landing({ env: withGitConfig("[diff]\n\tignoreSubmodules = all\n") })).toEqual(NOT_LANDED);
    });

    it("does not count the same line in another block of the file", async () => {
      const text = (first: string, second: string) =>
        `one\n${first}two\nthree\nfour\nfive\nsix\nseven\n${second}eight\n`;
      await commit("a.txt", text("", ""));
      await landBranchOnOriginMain({ origin: origin.path, clone, branch, env });
      await commit("a.txt", text("added\n", ""));
      await origin.addCommit("main", { file: "a.txt", content: text("", "added\n") });
      expect(await landing({ env: withGitConfig("[diff]\n\tcontext = 0\n") })).toEqual(NOT_LANDED);
    });

    it("does not change the patch of a squash merge", async () => {
      await squashAndChange();
      const config = [
        "[diff]",
        `\texternal = ${realCommandPath("false")}`,
        "\tnoprefix = true",
        "\tmnemonicPrefix = true",
        "[log]",
        "\tshowSignature = true",
        "[format]",
        "\tpretty = fuller",
        "",
      ].join("\n");
      expect(await landing({ env: withGitConfig(config) })).toEqual(LANDED);
    });
  });

  describe("a local base", () => {
    const base = "refs/heads/x";

    it("finds work on origin that the local branch does not hold", async () => {
      await inClone("update-ref", base, BASE);
      await commit("a.txt", "one\n");
      await publish("x");
      expect(await landing({ base })).toEqual(LANDED);
    });

    it("finds work on origin when the local branch is missing", async () => {
      await commit("a.txt", "one\n");
      await publish("x");
      expect(await landing({ base })).toEqual(LANDED);
    });

    it("finds work on the local branch when origin has no such branch", async () => {
      await commit("a.txt", "one\n");
      await inClone("update-ref", base, `refs/heads/${branch}`);
      expect(await landing({ base })).toEqual(LANDED);
    });

    it("rejects when both branches are missing", async () => {
      await commit("a.txt", "one\n");
      const error = await failureOf(landing({ base }), Error);
      expect(error.message).toBe("no base tip exists: refs/heads/x, refs/remotes/origin/x");
    });
  });

  describe("a base on origin", () => {
    it("does not read a local branch with the name of the base", async () => {
      await commit("a.txt", "one\n");
      await inClone("update-ref", "refs/heads/main", `refs/heads/${branch}`);
      expect(await landing()).toEqual(NOT_LANDED);
    });

    it("rejects when the branch is gone from origin", async () => {
      await origin.createBranch("gone");
      await fetchOrigin({ clone, env, sshKey: undefined });
      expect(await inClone("rev-parse", "refs/remotes/origin/gone")).toBe(await origin.branchHead("gone"));
      await gitOutput({ gitDir: origin.path }, env, "update-ref", "-d", "refs/heads/gone");
      const error = await failureOf(landing({ base: "gone" }), Error);
      expect(error.message).toBe("no base tip exists: refs/remotes/origin/gone");
    });
  });

  describe("errors", () => {
    it.each(["merge-base", "cherry", "diff", "log", "patch-id", "merge-tree"])(
      "gives the error of git %s one time and goes on",
      async (subcommand) => {
        await commit("a.txt", "one\n");
        await origin.addCommit("main");
        expect(await landing({ env: refusing(subcommand) })).toEqual({
          landed: false,
          errors: [`git ${subcommand} failed with exit code 129: usage: git ${subcommand}`],
        });
      },
    );

    it("gives the same error of two base tips one time", async () => {
      const base = "refs/heads/x";
      await commit("a.txt", "one\n");
      await inClone("update-ref", base, BASE);
      await origin.createBranch("x");
      await origin.addCommit("x");
      expect(await landing({ base, env: refusing("merge-tree") })).toEqual({
        landed: false,
        errors: ["git merge-tree failed with exit code 129: usage: git merge-tree"],
      });
    });

    it("rejects a bad branch name before the fetch", async () => {
      const before = await inClone("rev-parse", BASE);
      await origin.addCommit("main");
      const error = await failureOf(landing({ branch: "-x" }), Error);
      expect(error.message).toBe('not a task branch name: "-x"');
      expect(await inClone("rev-parse", BASE)).toBe(before);
    });

    it("rejects when the origin folder is missing", async () => {
      await commit("a.txt", "one\n");
      rmSync(origin.path, { recursive: true });
      const error = await failureOf(landing(), GitError);
      expect(error.subcommand).toBe("fetch");
    });
  });
});
