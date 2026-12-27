import { rmSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { readGithubBlockers } from "../../src/issues/github/blockers.js";
import { readGithubIssue } from "../../src/issues/github/issue.js";
import {
  blockerReadCalls,
  boardMoveArgs,
  boardMoveCalls,
  orderedTrackerWriteCalls,
  failedGhAnswer,
  fakeGh,
  githubDoctorAnswers,
  ghTokenAnswer,
  githubBlockersAnswer,
  githubIssueAnswer,
  githubLabelsAfter,
  githubMilestoneCreateAnswer,
  githubMilestonesAnswer,
  githubWriteAnswer,
  runFakeGh,
  trackerWriteCalls,
  writeFakeGh,
} from "./fake-gh.js";
import { useTempDir } from "./temp.js";

describe("failedGhAnswer", () => {
  it("keeps the arguments and gives the error with exit code 1 and no output", () => {
    expect(failedGhAnswer({ args: ["api", "user"], stdout: "octo" }, "HTTP 500\n")).toEqual({
      args: ["api", "user"],
      stderr: "HTTP 500\n",
      exitCode: 1,
    });
  });
});

describe("githubMilestonesAnswer", () => {
  it("gives the arguments of the read and one JSON object for each milestone", () => {
    expect(
      githubMilestonesAnswer({
        project: "octo/app",
        milestones: [
          { title: "M1 — Start", state: "closed" },
          { title: 'A "quoted"\ntitle', state: "open" },
        ],
      }),
    ).toEqual({
      args: [
        "api",
        "repos/octo/app/milestones?state=all&per_page=100",
        "--paginate",
        "--jq",
        ".[] | {title, state} | tojson",
      ],
      stdout: '{"state":"closed","title":"M1 — Start"}\n{"state":"open","title":"A \\"quoted\\"\\ntitle"}\n',
    });
  });

  it("gives an empty output for no milestone", () => {
    expect(githubMilestonesAnswer({ project: "octo/app", milestones: [] }).stdout).toBe("");
  });
});

describe("githubMilestoneCreateAnswer", () => {
  it("gives the arguments of the make and an open milestone with the title", () => {
    const { args, stdout } = githubMilestoneCreateAnswer({ project: "octo/app", title: "M1 — Start" });

    expect(args).toEqual(["api", "--method", "POST", "repos/octo/app/milestones", "-f", "title=M1 — Start"]);
    expect(JSON.parse(stdout ?? "")).toEqual({ title: "M1 — Start", state: "open" });
  });
});

describe("fakeGh", () => {
  let dir: string;

  beforeEach(() => {
    dir = useTempDir("tasker-fake-gh-");
  });

  const run = (env: NodeJS.ProcessEnv, ...args: string[]) => runFakeGh(env, args);

  it("keeps issue and card writes in call order and excludes reads", () => {
    const gh = fakeGh(dir, {}, [
      ghTokenAnswer("octo", "tok"),
      { args: ["issue", "edit", "1"] },
      { args: ["issue", "view", "1"] },
      { args: ["project", "item-edit", "2"] },
      { args: ["issue", "close", "1"] },
    ]);
    run(gh.env, "auth", "token", "--hostname", "github.com", "--user", "octo");
    run(gh.env, "issue", "edit", "1");
    run(gh.env, "issue", "view", "1");
    run(gh.env, "project", "item-edit", "2");
    run(gh.env, "issue", "close", "1");

    expect(orderedTrackerWriteCalls(gh)).toEqual([
      ["issue", "edit", "1"],
      ["project", "item-edit", "2"],
      ["issue", "close", "1"],
    ]);
  });

  it("runs the selected fake gh with the supplied environment and arguments", () => {
    const gh = fakeGh(dir, {}, [{ args: ["listed"], stdout: "listed\n" }], { logEnv: ["FAKE_GH_MARKER"] });
    const env = { ...gh.env, PATH: "/does-not-exist", FAKE_GH_MARKER: "from-caller" };
    const result = runFakeGh(env, ["listed"]);
    expect(result.stdout).toBe("listed\n");
    expect(gh.calls()).toEqual([{ args: ["listed"], ghToken: undefined, env: { FAKE_GH_MARKER: "from-caller" } }]);
  });

  it("returns an unexpected fake gh call and logs it", () => {
    const gh = fakeGh(dir, {}, []);
    const result = runFakeGh(gh.env, ["unexpected", "call"]);
    expect(result.status).toBe(99);
    expect(gh.unanswered()).toEqual([["unexpected", "call"]]);
    rmSync(`${gh.logPath}.unanswered`);
  });

  it("selects its executable when the child PATH cannot find gh", () => {
    const gh = fakeGh(dir, {}, [{ args: ["listed"], stdout: "listed\n" }]);
    const env = { ...gh.env, PATH: "/does-not-exist" };

    expect(isAbsolute(gh.env.TASKER_GH_BIN ?? "")).toBe(true);
    expect(gh.env.TASKER_GH_BIN).toBe(join(dir, "bin", "gh"));
    expect(run(env, "listed").stdout).toBe("listed\n");
    expect(run(env, "unexpected").status).toBe(99);
    rmSync(`${gh.logPath}.unanswered`);
  });

  it("answers a listed call with the stdout, stderr and exit code of its answer", () => {
    const gh = fakeGh(dir, {}, [{ args: ["issue", "view", "7"], stdout: "out\n", stderr: "err\n", exitCode: 3 }]);
    const result = run(gh.env, "issue", "view", "7");
    expect(result.stdout).toBe("out\n");
    expect(result.stderr).toBe("err\n");
    expect(result.status).toBe(3);
  });

  it("waits delaySeconds before it prints the stdout", () => {
    const gh = fakeGh(dir, {}, [{ args: ["slow"], stdout: "late\n", delaySeconds: 0.3 }]);
    const start = Date.now();
    const result = run(gh.env, "slow");
    expect(Date.now() - start).toBeGreaterThanOrEqual(250);
    expect(result.stdout).toBe("late\n");
    expect(result.status).toBe(0);
  });

  it("throws for a delay that is not a plain number of seconds", () => {
    expect(() => fakeGh(dir, {}, [{ args: ["slow"], delaySeconds: -1 }])).toThrow("bad delay for the fake gh: -1");
  });

  it("matches an argument with spaces, quotes and a newline", () => {
    const odd = "a b 'c' \"d\"\ne";
    const gh = fakeGh(dir, {}, [{ args: ["api", odd], stdout: "ok" }]);
    expect(run(gh.env, "api", odd).stdout).toBe("ok");
  });

  it("does not match a call with one more argument or another order", () => {
    const gh = fakeGh(dir, {}, [{ args: ["a", "b"], stdout: "ok" }]);
    expect(run(gh.env, "a", "b", "c").status).toBe(99);
    expect(run(gh.env, "b", "a").status).toBe(99);
    expect(run(gh.env, "a").status).toBe(99);
    expect(gh.unanswered()).toEqual([["a", "b", "c"], ["b", "a"], ["a"]]);
    // Clear the log, so that the check of fakeGh() at the end of the test passes.
    rmSync(`${gh.logPath}.unanswered`);
  });

  it("answers a call with no arguments", () => {
    const gh = fakeGh(dir, {}, [{ args: [], stdout: "none" }]);
    expect(run(gh.env).stdout).toBe("none");
  });

  it("uses the first answer when two answers have the same arguments", () => {
    const gh = fakeGh(dir, {}, [
      { args: ["x"], stdout: "first" },
      { args: ["x"], stdout: "second" },
    ]);
    expect(run(gh.env, "x").stdout).toBe("first");
  });

  it("logs the arguments of each call and the GH_TOKEN value", () => {
    const gh = fakeGh(dir, {}, [{ args: ["x"] }, { args: ["y", "z"] }]);
    run(gh.env, "x");
    run({ ...gh.env, GH_TOKEN: "tok" }, "y", "z");
    expect(gh.calls()).toEqual([
      { args: ["x"], ghToken: undefined, env: {} },
      { args: ["y", "z"], ghToken: "tok", env: {} },
    ]);
  });

  it("logs each logEnv name: a value, an empty value and a name that is not set", () => {
    const gh = fakeGh(dir, {}, [{ args: ["x"] }], { logEnv: ["A_ONE", "B_TWO", "C_THREE"] });
    run({ ...gh.env, A_ONE: "1", B_TWO: "" }, "x");
    expect(gh.calls()).toEqual([
      {
        args: ["x"],
        ghToken: undefined,
        env: { A_ONE: "1", B_TWO: "", C_THREE: undefined },
      },
    ]);
  });

  it("gives ghTokenAnswer() the arguments of the token call", () => {
    const gh = fakeGh(dir, {}, [ghTokenAnswer("octo", "tok")]);
    const result = run(gh.env, "auth", "token", "--hostname", "github.com", "--user", "octo");
    expect(result.stdout).toBe("tok\n");
    expect(result.status).toBe(0);
  });

  it("stops by a signal after it prints, with killWith", () => {
    const gh = fakeGh(dir, {}, [{ args: ["x"], stdout: "partial", killWith: "TERM" }]);
    const result = run(gh.env, "x");
    expect(result.stdout).toBe("partial");
    expect(result.signal).toBe("SIGTERM");
    expect(result.status).toBeNull();
  });

  it("exits with 99 on a call with no answer and lists the call", () => {
    const gh = fakeGh(dir, {}, [{ args: ["x"] }]);
    const result = run(gh.env, "nope", "1");
    expect(result.status).toBe(99);
    expect(result.stderr).toContain("fake gh: no answer for: nope 1");
    expect(gh.unanswered()).toEqual([["nope", "1"]]);
    expect(() => gh.assertAnswered()).toThrow();
    // Clear the log, so that the check of fakeGh() at the end of the test passes.
    rmSync(`${gh.logPath}.unanswered`);
  });

  it("does not throw from assertAnswered() when every call has an answer", () => {
    const gh = fakeGh(dir, {}, [{ args: ["x"] }]);
    run(gh.env, "x");
    expect(() => gh.assertAnswered()).not.toThrow();
  });

  it("puts only its own bin folder on the PATH", () => {
    const gh = fakeGh(dir, { HOME: dir }, []);
    expect(gh.env.PATH).toBe(join(dir, "bin"));
    expect(gh.env.HOME).toBe(dir);
  });

  it("throws for a logEnv name that is not a name", () => {
    expect(() => writeFakeGh(join(dir, "bin"), join(dir, "gh.log"), [], ["A B"])).toThrow();
  });

  it("throws for a killWith value that is not a signal name", () => {
    expect(() => writeFakeGh(join(dir, "bin"), join(dir, "gh.log"), [{ args: [], killWith: "TERM; rm" }])).toThrow();
  });
});

describe("githubIssueAnswer", () => {
  it("answers the view call of an issue with the JSON of gh", () => {
    const answer = githubIssueAnswer({ project: "octo/repo", number: 7, labels: ["bug"] });

    expect(answer.args).toEqual([
      "issue",
      "view",
      "7",
      "-R",
      "octo/repo",
      "--json",
      "number,title,body,url,labels,state,comments",
    ]);
    expect(JSON.parse(answer.stdout ?? "")).toMatchObject({
      number: 7,
      title: "Issue 7",
      url: "https://github.com/octo/repo/issues/7",
      labels: [{ name: "bug" }],
      state: "OPEN",
    });
  });

  it("gives no comments in the JSON of an issue by default", () => {
    const answer = githubIssueAnswer({ project: "octo/repo", number: 7 });

    expect(JSON.parse(answer.stdout ?? "")).toMatchObject({ comments: [] });
  });

  it("gives the comments that it is given in the JSON of an issue", () => {
    const comments = [{ author: { login: "alice" }, createdAt: "2026-01-01T00:00:00Z", body: "B" }];
    const answer = githubIssueAnswer({ project: "octo/repo", number: 7, comments });

    expect(JSON.parse(answer.stdout ?? "")).toMatchObject({ comments });
  });

  it("gives the comments of an issue to readGithubIssue through the fake gh", async () => {
    const dir = useTempDir("tasker-issue-comments-");
    const gh = fakeGh(dir, {}, [
      ghTokenAnswer("octo", "gho_test"),
      githubIssueAnswer({
        project: "octo/repo",
        number: 7,
        comments: [{ author: { login: "alice" }, createdAt: "2026-01-01T00:00:00Z", body: "first" }],
      }),
    ]);
    const ref = { key: "octo/repo#7", repoKey: "repo", shortRef: "octo-repo-7" };

    const issue = await readGithubIssue(ref, "octo", gh.env);

    expect(issue.comments).toEqual([{ author: "alice", created: "2026-01-01T00:00:00Z", body: "first" }]);
  });

  it("gives an issue to readGithubIssue through the fake gh", async () => {
    const dir = useTempDir("tasker-issue-answer-");
    const gh = fakeGh(dir, {}, [
      ghTokenAnswer("octo", "gho_test"),
      githubIssueAnswer({ project: "octo/repo", number: 7, title: "T", state: "CLOSED", labels: ["bug"] }),
    ]);
    const ref = { key: "octo/repo#7", repoKey: "repo", shortRef: "octo-repo-7" };

    const issue = await readGithubIssue(ref, "octo", gh.env);

    expect(issue).toMatchObject({ title: "T", state: "closed", labels: ["bug"] });
  });
});

describe("githubWriteAnswer", () => {
  it("answers the edit call of an issue with the arguments after -R", () => {
    const answer = githubWriteAnswer({
      project: "octo/repo",
      number: 7,
      verb: "edit",
      rest: ["--add-label", "done"],
    });

    expect(answer.args).toEqual(["issue", "edit", "7", "-R", "octo/repo", "--add-label", "done"]);
    expect(answer.exitCode).toBeUndefined();
  });

  it("gives the stderr and the exit code of a failed close call", () => {
    const answer = githubWriteAnswer({
      project: "octo/repo",
      number: 7,
      verb: "close",
      rest: ["--reason", "completed"],
      stderr: "boom\n",
      exitCode: 1,
    });

    expect(answer.args).toEqual(["issue", "close", "7", "-R", "octo/repo", "--reason", "completed"]);
    expect(answer.stderr).toBe("boom\n");
    expect(answer.exitCode).toBe(1);
  });
});

describe("trackerWriteCalls", () => {
  it("gives the arguments of the edit and close calls only, in order", () => {
    const dir = useTempDir("tasker-write-calls-");
    const gh = fakeGh(dir, {}, [
      ghTokenAnswer("octo", "t"),
      githubIssueAnswer({ project: "octo/repo", number: 7 }),
      githubWriteAnswer({ project: "octo/repo", number: 7, verb: "edit", rest: ["--add-assignee", "@me"] }),
      githubWriteAnswer({ project: "octo/repo", number: 7, verb: "close", rest: ["--reason", "completed"] }),
    ]);
    const run = (...args: string[]) => runFakeGh(gh.env, args);

    run("auth", "token", "--hostname", "github.com", "--user", "octo");
    run("issue", "edit", "7", "-R", "octo/repo", "--add-assignee", "@me");
    run("issue", "view", "7", "-R", "octo/repo", "--json", "number,title,body,url,labels,state,comments");
    run("issue", "close", "7", "-R", "octo/repo", "--reason", "completed");

    expect(trackerWriteCalls(gh)).toEqual([
      ["issue", "edit", "7", "-R", "octo/repo", "--add-assignee", "@me"],
      ["issue", "close", "7", "-R", "octo/repo", "--reason", "completed"],
    ]);
  });

  it("gives an empty list when gh made no write", () => {
    const gh = fakeGh(useTempDir("tasker-write-calls-"), {}, []);

    expect(trackerWriteCalls(gh)).toEqual([]);
  });
});

describe("boardMoveCalls", () => {
  it("gives an empty list when gh made no card move", () => {
    const gh = fakeGh(useTempDir("tasker-board-move-calls-"), {}, []);

    expect(boardMoveCalls(gh)).toEqual([]);
  });

  it("gives the arguments of item-edit calls only, in order", () => {
    const gh = fakeGh(useTempDir("tasker-board-move-calls-"), {}, [
      ghTokenAnswer("octo", "t"),
      githubIssueAnswer({ project: "octo/repo", number: 7 }),
      {
        args: boardMoveArgs(
          { owner: "octo", number: 3, field: "Status" },
          { project: "octo/repo", number: 7 },
          "Doing",
        ),
      },
    ]);
    runFakeGh(gh.env, ghTokenAnswer("octo", "t").args);
    runFakeGh(gh.env, githubIssueAnswer({ project: "octo/repo", number: 7 }).args);
    const move = boardMoveArgs(
      { owner: "octo", number: 3, field: "Status" },
      { project: "octo/repo", number: 7 },
      "Doing",
    );
    runFakeGh(gh.env, move);

    expect(boardMoveCalls(gh)).toEqual([move]);
  });
});

describe("boardMoveArgs", () => {
  it("builds the full item-edit argument list from board and issue values", () => {
    expect(
      boardMoveArgs({ owner: "octo", number: 3, field: "Status" }, { project: "org/repo", number: 27 }, "Doing"),
    ).toEqual([
      "project",
      "item-edit",
      "3",
      "--owner",
      "octo",
      "--url",
      "https://github.com/org/repo/issues/27",
      "--field",
      "Status",
      "--value",
      "Doing",
    ]);
  });
});

describe("githubLabelsAfter", () => {
  const edit = (number: number, flag: string, label: string) =>
    githubWriteAnswer({ project: "octo/repo", number, verb: "edit", rest: [flag, label] });

  it("applies the logged add and remove calls to the start labels, in order", () => {
    const answers = [
      edit(7, "--add-label", "wip"),
      edit(7, "--add-label", "wip"),
      edit(7, "--remove-label", "bug"),
      edit(7, "--remove-label", "none"),
    ];
    const gh = fakeGh(useTempDir("tasker-labels-after-"), {}, answers);
    for (const answer of answers) runFakeGh(gh.env, answer.args);

    expect(githubLabelsAfter(gh, { project: "octo/repo", number: 7, labels: ["bug", "docs"] })).toEqual([
      "docs",
      "wip",
    ]);
  });

  it("ignores a call for another issue number", () => {
    const answer = edit(8, "--add-label", "wip");
    const gh = fakeGh(useTempDir("tasker-labels-after-"), {}, [answer]);
    runFakeGh(gh.env, answer.args);

    expect(githubLabelsAfter(gh, { project: "octo/repo", number: 7 })).toEqual([]);
  });
});

describe("githubBlockersAnswer", () => {
  const ref = { key: "octo/repo#7", repoKey: "octo/repo", shortRef: "issue-7" };

  it("answers the read of the blockers of the issue", async () => {
    const gh = fakeGh(useTempDir("tasker-blockers-answer-"), {}, [
      ghTokenAnswer("octo", "t"),
      githubBlockersAnswer({
        project: "octo/repo",
        number: 7,
        blockers: [
          { number: 3, state: "OPEN" },
          { number: 9, state: "CLOSED", project: "other/lib" },
        ],
      }),
    ]);

    await expect(readGithubBlockers(ref, "octo", gh.env)).resolves.toEqual([
      { key: "octo/repo#3", state: "open" },
      { key: "other/lib#9", state: "closed" },
    ]);
  });

  it("answers an empty list when the issue has no blockers", async () => {
    const gh = fakeGh(useTempDir("tasker-blockers-answer-"), {}, [
      ghTokenAnswer("octo", "t"),
      githubBlockersAnswer({ project: "octo/repo", number: 7 }),
    ]);

    await expect(readGithubBlockers(ref, "octo", gh.env)).resolves.toEqual([]);
  });
});

describe("blockerReadCalls", () => {
  it("gives the arguments of the graphql calls only, in order", () => {
    const gh = fakeGh(useTempDir("tasker-blocker-calls-"), {}, [
      ghTokenAnswer("octo", "t"),
      githubIssueAnswer({ project: "octo/repo", number: 7 }),
      githubBlockersAnswer({ project: "octo/repo", number: 7 }),
    ]);
    const run = (...args: string[]) => runFakeGh(gh.env, args);
    const blockersArgs = githubBlockersAnswer({ project: "octo/repo", number: 7 }).args;

    run("issue", "view", "7", "-R", "octo/repo", "--json", "number,title,body,url,labels,state,comments");
    run(...blockersArgs);

    expect(blockerReadCalls(gh)).toEqual([blockersArgs]);
  });

  it("gives an empty list when gh made no graphql call", () => {
    const gh = fakeGh(useTempDir("tasker-blocker-calls-"), {}, []);

    expect(blockerReadCalls(gh)).toEqual([]);
  });
});

describe("githubDoctorAnswers", () => {
  const repoKey = "codeguru42/tasker";
  const runAll = (gh: ReturnType<typeof fakeGh>, args: readonly string[]) => runFakeGh(gh.env, args);

  it("answers the version, the user, the repo and each label that is set", () => {
    const gh = fakeGh(
      useTempDir("tasker-doctor-answers-"),
      {},
      githubDoctorAnswers(repoKey, {
        account: "codeguru42",
        inProgressLabel: "in progress",
        doneLabel: "done",
        reviewLabel: "peer-review",
      }),
    );

    expect(runAll(gh, ["--version"])).toMatchObject({ status: 0, stdout: "gh version 2.101.0 (2026-09-15)\n" });
    expect(runAll(gh, ["api", "user", "--jq", ".login"])).toMatchObject({ status: 0, stdout: "codeguru42\n" });
    expect(runAll(gh, ["repo", "view", repoKey, "--json", "nameWithOwner"])).toMatchObject({ status: 0, stdout: "{}" });
    expect(runAll(gh, ["api", "repos/codeguru42/tasker/labels/in%20progress"])).toMatchObject({
      status: 0,
      stdout: "{}",
    });
    expect(runAll(gh, ["api", "repos/codeguru42/tasker/labels/done"])).toMatchObject({ status: 0, stdout: "{}" });
    expect(runAll(gh, ["api", "repos/codeguru42/tasker/labels/peer-review"])).toMatchObject({
      status: 0,
      stdout: "{}",
    });
    expect(gh.unanswered()).toEqual([]);
  });

  it("uses tracker.project for the repo and the labels when it is set", () => {
    const gh = fakeGh(
      useTempDir("tasker-doctor-answers-"),
      {},
      githubDoctorAnswers(repoKey, { account: "codeguru42", project: "octo/other", reviewLabel: "review" }),
    );

    expect(runAll(gh, ["repo", "view", "octo/other", "--json", "nameWithOwner"]).status).toBe(0);
    expect(runAll(gh, ["api", "repos/octo/other/labels/review"]).status).toBe(0);
  });

  it("answers the field list of the board with the set values, one time each without regard to case", () => {
    const gh = fakeGh(
      useTempDir("tasker-doctor-answers-"),
      {},
      githubDoctorAnswers(repoKey, {
        account: "codeguru42",
        board: { owner: "octo", number: 3, inProgress: "Doing", done: "Done", abort: "doing" },
      }),
    );

    const result = runAll(gh, ["project", "field-list", "3", "--owner", "octo", "--format", "json", "--limit", "100"]);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      fields: [
        {
          id: "Status",
          name: "Status",
          type: "ProjectV2SingleSelectField",
          options: [
            { id: "Doing", name: "Doing" },
            { id: "Done", name: "Done" },
          ],
        },
      ],
      totalCount: 1,
    });
  });

  it("names the field of the board with board.field", () => {
    const gh = fakeGh(
      useTempDir("tasker-doctor-answers-"),
      {},
      githubDoctorAnswers(repoKey, { account: "codeguru42", board: { owner: "octo", number: 3, field: "Column" } }),
    );

    const result = runAll(gh, ["project", "field-list", "3", "--owner", "octo", "--format", "json", "--limit", "100"]);

    expect(JSON.parse(result.stdout).fields[0].name).toBe("Column");
  });
});
