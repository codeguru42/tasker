import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { review } from "../../src/commands/review.js";
import { showReview } from "../../src/commands/show-review.js";
import { resume } from "../../src/commands/resume.js";
import { approveCredits } from "../../src/commands/approve-credits.js";
import { approve } from "../../src/commands/approve.js";
import { execute } from "../../src/commands/execute.js";
import { retry } from "../../src/commands/retry.js";
import { refine } from "../../src/commands/refine.js";
import { updateBranch } from "../../src/commands/update-branch.js";
import { verify } from "../../src/commands/verify.js";
import { planRevisionPath, planTranscriptPath, reviewTranscriptPath } from "../../src/store/layout.js";
import { archivePrompt } from "../../src/prompts/archive.js";
import { REVIEW_PROMPT_NAME } from "../../src/prompts/review.js";
import { taskerPrompt } from "../../src/prompts/tasker-template.js";
import { formatFindings } from "../../src/review/findings-text.js";
import { stubAssistantRuns } from "../helpers/assistant-run.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import { expectSameConfigFile, splitRoleModelsRepo } from "../helpers/config.js";
import {
  TEST_SESSION_ID,
  argAfter,
  claudeApprovalWarningEvent,
  claudeOverageEvent,
  claudeSample,
  withEventBeforeResult,
  withEventFirst,
  useFakeClaudeOnPath,
} from "../helpers/fake-claude.js";
import { overlapWarningText } from "../helpers/overlap.js";
import { quotaPauseLineExpected } from "../helpers/quota.js";
import {
  answerStream,
  planRevisionOf,
  recordTestPlanRevision,
  seedPlanRevision,
  seedPlanSession,
  seedReviewSession,
  seedTaskWithPlanFiles,
  transcriptLines,
  turnResultStream,
  validPlanAnswer,
} from "../helpers/plan.js";
import { reviewFeedbackContextExpected, reviewFinding, validReviewAnswer } from "../helpers/review.js";
import {
  databasePathOf,
  eventDataOf,
  dayAt,
  eventsOf,
  failTaskFrom,
  latestTaskOf,
  readRunMarker,
  seedCreditsApprovalIn,
  seedReview,
  seedDeadRun,
  withDataRootStore,
  reviewSessionRows,
  replaceWithVersion26Database,
  withRawDatabase,
} from "../helpers/store.js";
import {
  expectCommandRefused,
  expectNoAssistantRun,
  taskBranchTipOf,
  useRefineFixture,
  useReviewedRefineFixture,
  useReviewFixture,
  useStackedTasks,
  useSeededTask,
} from "../helpers/task-fixtures.js";
import { wrongStateError } from "../helpers/state-commands.js";
import { refinedLine } from "../helpers/command-output.js";
import {
  moveBranch,
  moveOrigin,
  pushBranch,
  pushMessageExpected,
  shell,
  signalTasker,
} from "../helpers/remote-push.js";
import { runGit } from "../../src/vcs/git/run.js";
import {
  commitInWorktree,
  gitOutput,
  LARGE_CHANGE,
  LARGE_CONTENT_MARKER,
  LARGE_MESSAGE_MARKER,
  useFailingGit,
} from "../helpers/git.js";

const KEY = "codeguru42/tasker#5";
const REPO = "codeguru42/tasker";

const runReview = (key = KEY, ...extra: string[]) => runCommand(review, "review", key, ...extra);
const runResume = (key = KEY, ...extra: string[]) => runCommand(resume, "resume", key, ...extra);
const runApproveCredits = (key = KEY, ...extra: string[]) =>
  runCommand(approveCredits, "approve-credits", key, ...extra);
const runShowReview = (key = KEY, ...extra: string[]) =>
  runCommand(showReview, "show-review", key, "--repo", REPO, ...extra);
const runVerify = (key = KEY) => runCommand(verify, "verify", key, "--repo", REPO);
const runApprove = (key = KEY) => runCommand(approve, "approve", key, "--repo", REPO);
const runExecute = (key = KEY) => runCommand(execute, "execute", key, "--repo", REPO);
const runRetry = (key = KEY) => runCommand(retry, "retry", key, "--repo", REPO);
const runUpdateBranch = (key = KEY) => runCommand(updateBranch, "update-branch", key, "--repo", REPO);

const FEEDBACK = "Keep the loop and add a test for the empty list.";

const runReviewFeedback = (feedback: string, key = KEY, ...extra: string[]) =>
  runCommand(review, "review", key, feedback, ...extra);
const runRefine = (feedback: string, key = KEY) => runCommand(refine, "refine", key, feedback, "--repo", REPO);

const reviewsOf = (dataRoot: string, taskId: number) =>
  withDataRootStore(dataRoot, (store) => store.listReviews(taskId));

function expectFailedReview(dataRoot: string, taskId: number, number: number, usageCount = 1) {
  const review = withDataRootStore(dataRoot, (store) => store.getReview(taskId, number));
  const events = eventsOf(dataRoot, KEY);
  const failedMove = [...events]
    .reverse()
    .find((event) => event.type === "transition" && (event.data as { to?: string }).to === "failed");
  expect(review).toMatchObject({
    number,
    outcome: "failed",
    error: (failedMove?.data as { error?: string } | undefined)?.error,
    revision: expect.stringMatching(/^[0-9a-f]{40}$/u),
    prompt: expect.stringMatching(/^review@[0-9a-f]{12}$/u),
    findings: [],
  });
  expect(review?.startedAt).toMatch(/^\d{4}-\d\d-\d\dT/u);
  expect(review?.endedAt).toMatch(/^\d{4}-\d\d-\d\dT/u);
  expect(review?.error).toBeTruthy();
  expect(reviewSessionRows(dataRoot, taskId).map((session) => session.review_number)).toContain(number);
  expect(events.filter((event) => event.type === "review")).toEqual([]);
  expect(eventDataOf(dataRoot, KEY, "usage")).toHaveLength(usageCount);
  return review!;
}

// The text that the command prints for a review with findings.
const outputOf = (dataRoot: string, number: number, count: string, findings: Parameters<typeof formatFindings>[0]) => {
  const task = latestTaskOf(dataRoot, KEY);
  return [
    `reviewed ${KEY}: review ${number}, ${count}`,
    `${formatFindings(findings)}prompt: ${archivePrompt(dataRoot, REVIEW_PROMPT_NAME, taskerPrompt(REVIEW_PROMPT_NAME)).path}`,
    `transcript: ${reviewTranscriptPath(dataRoot, task, number)}`,
    "",
  ].join("\n");
};

describe("review", () => {
  it("records a review with findings and moves the task to reviewed", async () => {
    const stream = answerStream(
      validReviewAnswer({ findings: [reviewFinding(), reviewFinding({ file: "src/b.ts" })] }),
    );
    const work = await useReviewFixture({ stream }, { repo: splitRoleModelsRepo() });
    const { dataRoot } = work;
    const revision = await taskBranchTipOf(work);
    const before = eventsOf(dataRoot, KEY);

    const result = await runReview();

    const task = latestTaskOf(dataRoot, KEY);
    const stored = withDataRootStore(dataRoot, (store) => store.getReview(task.id, 1));
    expect(result).toEqual({ code: 0, out: outputOf(dataRoot, 1, "2 findings", stored!.findings), err: "" });
    expect(task.state).toBe("reviewed");
    expect(readRunMarker(databasePathOf(dataRoot), task.id)).toBeUndefined();
    expect(stored).toMatchObject({ number: 1, revision });
    expect(stored?.prompt).toMatch(/^review@[0-9a-f]{12}$/);
    expect(stored?.findings.map((entry) => entry.finding)).toEqual([
      reviewFinding(),
      reviewFinding({ file: "src/b.ts" }),
    ]);
    expect(eventsOf(dataRoot, KEY).slice(before.length)).toEqual([
      { type: "transition", data: { from: "awaiting_work_review", to: "reviewing" } },
      { type: "sandbox_cleanup", data: { removed: [] } },
      { type: "usage", data: expect.anything() },
      { type: "review", data: { number: 1, revision, findings: 2 } },
      { type: "transition", data: { from: "reviewing", to: "reviewed" } },
    ]);
    expect(transcriptLines(reviewTranscriptPath(dataRoot, task, 1))).toHaveLength(stream.length);
  });

  it("writes a sandbox_cleanup event with the sandboxCleanup of the outcome", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()), placeholders: [".bashrc"] });

    await runReview();

    expect(eventDataOf(work.dataRoot, KEY, "sandbox_cleanup")).toEqual([{ removed: [".bashrc"] }]);
  });

  it("runs a new session with the review model and gives the captured range and earlier reviews on stdin", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) }, { repo: splitRoleModelsRepo() });

    const result = await runReview();

    expect(result.code).toBe(0);
    const call = work.claude.calls()[0];
    const rows = reviewSessionRows(work.dataRoot, latestTaskOf(work.dataRoot, KEY).id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ review_number: 1, model: "opus", session_id: argAfter(call.argv, "--session-id") });
    expect(call.argv).not.toContain("--resume");
    expect(argAfter(call.argv, "--model")).toBe("opus");
    expect(call.stdin).toMatch(/<base-revision>[0-9a-f]{40}<\/base-revision>/);
    expect(call.stdin).toMatch(/<tip-revision>[0-9a-f]{40}<\/tip-revision>/);
    expect(call.stdin).not.toContain("<branch-commits>");
    expect(call.stdin).toContain("git --no-pager --no-optional-locks --no-replace-objects diff");
    expect(call.stdin).toContain("<earlier-reviews>No earlier review.</earlier-reviews>");
  });

  it("does not include dirty worktree files in the review prompt", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    writeFileSync(join(work.task.worktreePath!, "dirty-marker.txt"), "dirty marker content");

    await runReview();

    const stdin = work.claude.calls()[0].stdin;
    expect(stdin).not.toContain("dirty-marker.txt");
    expect(stdin).not.toContain("dirty marker content");
    expect(stdin).not.toContain("<branch-commits>");
  });

  it("keeps prompt size fixed for a large patch and a long commit message", async () => {
    const small = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    withDataRootStore(small.dataRoot, (store) => seedReview(store, small.task.id, {}, "awaiting_work_review"));
    await runReview();
    const smallPrompt = small.claude.calls()[0].stdin;

    const large = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    withDataRootStore(large.dataRoot, (store) => seedReview(store, large.task.id, {}, "awaiting_work_review"));
    await commitInWorktree(large.task.worktreePath!, large.env, LARGE_CHANGE);
    await runReview();
    const largePrompt = large.claude.calls()[0].stdin;

    expect(largePrompt.length).toBe(smallPrompt.length);
    expect(largePrompt).not.toContain(LARGE_CONTENT_MARKER);
    expect(largePrompt).not.toContain(LARGE_MESSAGE_MARKER);
    expect(largePrompt).toContain("Review 1");
  });

  it("reads a large patch in byte slices from the rendered review recipe", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    const longLine = "x".repeat(12_000);
    await commitInWorktree(work.task.worktreePath!, work.env, {
      file: "large-line.txt",
      content: `${longLine}\n`,
      message: "add a long line",
    });
    await runReview();

    const prompt = work.claude.calls()[0].stdin;
    const renderedRecipe = /^[ \t]*```bash\n([\s\S]*?<one Git read from rule 5>[\s\S]*?)\n[ \t]*```/mu.exec(
      prompt,
    )?.[1];
    expect(renderedRecipe).toBeDefined();
    if (renderedRecipe === undefined) return;
    const recipe = renderedRecipe
      .split("\n")
      .map((line) => (line.startsWith("    ") ? line.slice(4) : line))
      .join("\n");
    const base = /<base-revision>([0-9a-f]{40})<\/base-revision>/.exec(prompt)?.[1];
    const tip = /<tip-revision>([0-9a-f]{40})<\/tip-revision>/.exec(prompt)?.[1];
    expect(base).toMatch(/^[0-9a-f]{40}$/u);
    expect(tip).toMatch(/^[0-9a-f]{40}$/u);
    if (base === undefined || tip === undefined) return;

    const pageSize = 4096;
    const gitRead = `git --no-pager --no-optional-locks --no-replace-objects diff --no-color --no-ext-diff --no-textconv --no-renames ${base}...${tip} --`;
    const runRecipe = (read: string, offset: number) => {
      const command = recipe
        .replace("<one Git read from rule 5>", read)
        .replace(/\bN\b/gu, String(offset))
        .replace(/\bM\b/gu, String(pageSize));
      return spawnSync("bash", ["-c", command], {
        cwd: work.task.worktreePath!,
        env: work.env,
        maxBuffer: 1_000_000,
      });
    };
    const complete = spawnSync(
      "git",
      [
        "--no-pager",
        "--no-optional-locks",
        "--no-replace-objects",
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        `${base}...${tip}`,
        "--",
      ],
      { cwd: work.task.worktreePath!, env: work.env, maxBuffer: 1_000_000 },
    );
    expect(complete.status).toBe(0);
    expect(complete.stdout.includes(Buffer.from(longLine))).toBe(true);
    expect(longLine.length).toBeGreaterThan(pageSize);

    const pages: Buffer[] = [];
    for (let offset = 1; offset <= complete.stdout.length + pageSize; offset += pageSize) {
      const page = runRecipe(gitRead, offset);
      expect(page.status).toBe(0);
      pages.push(page.stdout);
      if (page.stdout.length < pageSize) break;
    }
    expect(Buffer.concat(pages)).toEqual(complete.stdout);

    const failedRead = runRecipe("bash -c 'exit 23'", 1);
    expect(failedRead.stdout).toHaveLength(0);
    expect(failedRead.status).not.toBe(0);
  });

  it("uses the rendered literal path filter for a patch with a glob character", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    const taskWorktree = work.task.worktreePath!;
    const directory = join(taskWorktree, "files");
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "literal*.txt"), "literal-star patch content\n");
    writeFileSync(join(directory, "literal-extra.txt"), "literal-extra patch content\n");
    await runGit(["add", "-A"], { cwd: taskWorktree, env: work.env });
    await runGit(["commit", "-m", "add literal path filter fixtures"], { cwd: taskWorktree, env: work.env });
    await runReview();

    const prompt = work.claude.calls()[0].stdin;
    const command =
      /git --no-pager --no-optional-locks --no-replace-objects diff --no-color --no-ext-diff --no-textconv --no-renames BASE\.\.\.TIP --/u.exec(
        prompt,
      )?.[0];
    const base = /<base-revision>([0-9a-f]{40})<\/base-revision>/u.exec(prompt)?.[1];
    const tip = /<tip-revision>([0-9a-f]{40})<\/tip-revision>/u.exec(prompt)?.[1];
    expect(command).toBeDefined();
    expect(base).toMatch(/^[0-9a-f]{40}$/u);
    expect(tip).toMatch(/^[0-9a-f]{40}$/u);
    if (command === undefined || base === undefined || tip === undefined) return;

    const filteredCommand = command.replace("BASE", base).replace("TIP", tip);
    const result = spawnSync("bash", ["-c", `${filteredCommand} ':(literal)files/literal*.txt'`], {
      cwd: taskWorktree,
      env: work.env,
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("literal-star patch content");
    expect(result.stdout).not.toContain("literal-extra patch content");
  });

  it("runs rendered commit patch commands for ordinary and merge commits", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    const taskWorktree = work.task.worktreePath!;
    const base = await taskBranchTipOf(work);
    const ordinary = await commitInWorktree(taskWorktree, work.env, {
      file: "ordinary.txt",
      content: "ordinary patch content\n",
      message: "ordinary patch message",
    });
    await runGit(["branch", "review-side", base], { cwd: taskWorktree, env: work.env });
    await commitInWorktree(taskWorktree, work.env, {
      file: "merge.txt",
      content: "first parent\n",
      message: "first parent",
    });
    await runGit(["checkout", "review-side"], { cwd: taskWorktree, env: work.env });
    await commitInWorktree(taskWorktree, work.env, {
      file: "merge.txt",
      content: "second parent\n",
      message: "second parent",
    });
    await runGit(["checkout", "-"], { cwd: taskWorktree, env: work.env });
    await runGit(["merge", "--no-ff", "-s", "ours", "--no-commit", "review-side"], {
      cwd: taskWorktree,
      env: work.env,
    });
    writeFileSync(join(taskWorktree, "merge.txt"), "resolved value\n");
    await runGit(["add", "-A"], { cwd: taskWorktree, env: work.env });
    await runGit(["commit", "-m", "merge resolution"], { cwd: taskWorktree, env: work.env });
    const merge = await gitOutput({ cwd: taskWorktree }, work.env, "rev-parse", "HEAD");

    await runReview();

    const prompt = work.claude.calls()[0].stdin;
    const command = /git --no-pager --no-optional-locks --no-replace-objects show [^\n]* COMMIT --/u.exec(prompt)?.[0];
    expect(command).toBeDefined();
    if (command === undefined) return;
    expect(command).toContain("show -c ");
    for (const [revision, expected] of [
      [ordinary, "ordinary patch content"],
      [merge, "resolved value"],
    ]) {
      const result = spawnSync("bash", ["-c", command.replace("COMMIT", revision)], {
        cwd: taskWorktree,
        env: work.env,
        encoding: "utf8",
      });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(expected);
      if (revision === ordinary) expect(result.stdout).toContain("ordinary patch message");
      else {
        expect(result.stdout).toContain("first parent");
        expect(result.stdout).toContain("second parent");
        expect(result.stdout).toContain("merge resolution");
      }
    }
  });

  it("keeps rendered review reads on the captured objects when a replacement ref exists", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    const taskWorktree = work.task.worktreePath!;
    const filePath = "replacement-evidence.txt";
    const originalContent = "captured object content\n";
    await commitInWorktree(taskWorktree, work.env, {
      file: filePath,
      content: originalContent,
      message: "captured evidence commit",
    });
    await runReview();

    const prompt = work.claude.calls()[0].stdin;
    const capturedBase = /<base-revision>([0-9a-f]{40})<\/base-revision>/u.exec(prompt)?.[1];
    const capturedTip = /<tip-revision>([0-9a-f]{40})<\/tip-revision>/u.exec(prompt)?.[1];
    expect(capturedTip).toMatch(/^[0-9a-f]{40}$/u);
    if (capturedBase === undefined || capturedTip === undefined) return;

    const commandOf = (pattern: RegExp) => pattern.exec(prompt)?.[0];
    const templates = {
      log: commandOf(/git --no-pager --no-optional-locks --no-replace-objects log --reverse[^`\n]*/u),
      diff: commandOf(/git --no-pager --no-optional-locks --no-replace-objects diff --no-color[^`\n]*/u),
      patch: commandOf(/git --no-pager --no-optional-locks --no-replace-objects show -c[^`\n]* COMMIT --/u),
      file: commandOf(/git --no-pager --no-optional-locks --no-replace-objects show 'TIP:path\/to\/file'/u),
    };
    expect(templates.log).toBeDefined();
    expect(templates.diff).toBeDefined();
    expect(templates.patch).toBeDefined();
    expect(templates.file).toBeDefined();
    if (Object.values(templates).some((command) => command === undefined)) return;

    const runRead = (command: string) =>
      spawnSync("bash", ["-c", command], {
        cwd: taskWorktree,
        env: work.env,
        encoding: "utf8",
      });
    const commands = {
      log: templates.log!.replaceAll("BASE", capturedBase).replaceAll("TIP", capturedTip),
      diff: templates.diff!.replaceAll("BASE", capturedBase).replaceAll("TIP", capturedTip),
      patch: templates.patch!.replace("COMMIT", capturedTip),
      file: templates.file!.replace("TIP", capturedTip).replace("path/to/file", filePath),
    };
    const original = Object.fromEntries(
      Object.entries(commands).map(([name, command]) => {
        const result = runRead(command);
        expect(result.status).toBe(0);
        return [name, result.stdout];
      }),
    );

    await runGit(["checkout", "--detach", capturedBase], { cwd: taskWorktree, env: work.env });
    await commitInWorktree(taskWorktree, work.env, {
      file: filePath,
      content: "replacement object content\n",
      message: "replacement object commit",
    });
    const replacement = await gitOutput({ cwd: taskWorktree }, work.env, "rev-parse", "HEAD");
    await runGit(["replace", capturedTip, replacement], { cwd: taskWorktree, env: work.env });
    const control = runRead(`git show '${capturedTip}:${filePath}'`);
    expect(control.status).toBe(0);
    expect(control.stdout).toBe("replacement object content\n");

    const afterReplacement = Object.fromEntries(
      Object.entries(commands).map(([name, command]) => [name, runRead(command).stdout]),
    );
    expect(afterReplacement).toEqual(original);
  });

  it("reviews an empty pinned range with a null error", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer({ findings: [], error: null })) });
    const base = await gitOutput({ gitDir: work.clone }, work.env, "rev-parse", "refs/remotes/origin/main");
    await gitOutput({ gitDir: work.clone }, work.env, "update-ref", `refs/heads/${String(work.task.branch)}`, base);

    const result = await runReview();

    expect(result.code).toBe(0);
    expect(work.claude.calls()[0].stdin).toContain(`<base-revision>${base}</base-revision>`);
    expect(work.claude.calls()[0].stdin).toContain(`<tip-revision>${base}</tip-revision>`);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("awaiting_work_review");
    expect(reviewsOf(work.dataRoot, work.task.id)).toMatchObject([{ findings: [] }]);
  });

  it("moves the task back to awaiting_work_review when the review has no findings", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer({ findings: [] })) });

    const result = await runReview();

    const task = latestTaskOf(work.dataRoot, KEY);
    expect(result.code).toBe(0);
    expect(result.out.split("\n")[0]).toBe(`reviewed ${KEY}: review 1, no findings`);
    expect(result.out.split("\n")[1]).toBe("no findings");
    expect(task.state).toBe("awaiting_work_review");
    expect(reviewsOf(work.dataRoot, task.id)).toMatchObject([{ number: 1, findings: [] }]);
  });

  it("says 1 finding for one finding", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });

    const result = await runReview();

    expect(result.out.split("\n")[0]).toBe(`reviewed ${KEY}: review 1, 1 finding`);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewed");
  });

  it("gives the earlier reviews with their findings and the revisions that followed", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    const { dataRoot } = work;
    const id = work.task.id;
    const at = (day: number) => ({ now: () => new Date(dayAt(day)) });
    withDataRootStore(dataRoot, (store) => seedPlanRevision(store, id, {}, "awaiting_work_review"), at(1));
    withDataRootStore(
      dataRoot,
      (store) => seedReview(store, id, { startedAt: dayAt(2), endedAt: dayAt(2) }, "awaiting_work_review"),
      at(2),
    );
    withDataRootStore(
      dataRoot,
      (store) => store.dismissReviewFindings(id, 1, [1], "Not a bug.", "awaiting_work_review"),
      at(2),
    );
    withDataRootStore(
      dataRoot,
      (store) => seedPlanRevision(store, id, { source: "refine", feedback: "Keep the loop." }, "awaiting_work_review"),
      at(3),
    );

    const result = await runReview();

    expect(result.code).toBe(0);
    const stdin = work.claude.calls()[0].stdin;
    expect(stdin).toContain("Review 1, at 4b825dc642cb:");
    expect(stdin).toContain("status: dismissed: Not a bug.");
    expect(stdin).toContain("Plan revision v2 (refine) followed this review with this user feedback: Keep the loop.");
    expect(stdin).not.toContain("Plan revision v1");
    expect(reviewsOf(dataRoot, id).map((item) => item.number)).toEqual([1, 2]);
    expect(existsSync(reviewTranscriptPath(dataRoot, latestTaskOf(dataRoot, KEY), 2))).toBe(true);
  });

  it("keeps refine feedback after failed review 1 in the next review prompt", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    const { dataRoot } = work;
    const id = work.task.id;
    const error = "The diff read failed.\nThe captured branch may have moved.";
    withDataRootStore(dataRoot, (store) => seedPlanRevision(store, id, {}, "awaiting_work_review"), {
      now: () => new Date(dayAt(1)),
    });
    withDataRootStore(
      dataRoot,
      (store) => {
        store.recordFailedReview(id, {
          number: 1,
          revision: "a".repeat(40),
          prompt: "review@000000000000",
          startedAt: dayAt(2),
          endedAt: dayAt(2),
          error,
        });
      },
      { now: () => new Date(dayAt(2)) },
    );
    withDataRootStore(
      dataRoot,
      (store) => seedPlanRevision(store, id, { source: "refine", feedback: "Keep the loop." }, "awaiting_work_review"),
      { now: () => new Date(dayAt(3)) },
    );

    const result = await runReview();

    expect(result.code).toBe(0);
    const stdin = work.claude.calls()[0].stdin;
    expect(stdin).toContain(`Review 1, at ${"a".repeat(40)}:`);
    expect(stdin).toContain(`<review-error>\n${error}\n</review-error>`);
    expect(stdin).toContain("Plan revision v2 (refine) followed this review with this user feedback: Keep the loop.");
    expect(reviewsOf(dataRoot, id).map((item) => [item.number, item.outcome])).toEqual([
      [1, "failed"],
      [2, "completed"],
    ]);
  });
});

describe("review history after a version 26 migration", () => {
  it("reviews a migrated waiting task as review 2 and prints the migrated failure", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    replaceWithVersion26Database(work.dataRoot, { taskId: work.task.id, createdAt: dayAt(2) });

    const migrated = withDataRootStore(work.dataRoot, (store) => store.getReview(work.task.id, 1));
    expect(migrated).toMatchObject({
      outcome: "failed",
      revision: "",
      prompt: "",
      startedAt: dayAt(2),
      endedAt: dayAt(2),
      error: "the migration recorded a failed review for a session with no review row",
      findings: [],
    });

    const result = await runReview();

    expect(result.code).toBe(0);
    expect(reviewsOf(work.dataRoot, work.task.id).map((row) => row.number)).toEqual([1, 2]);
    expect(result.out).toContain("review 2");
    expect(await runShowReview(KEY, "--review", "1")).toEqual({
      code: 0,
      err: "",
      out: `${KEY} review 1 of 2: failed (${dayAt(2)})\nthe migration recorded a failed review for a session with no review row\n`,
    });
  });

  it("verifies a migrated executed task, then reviews under the next number", async () => {
    const fixture = await useStackedTasks({ repo: { verify: { commands: ["true"], env: [] } } });
    const key = fixture.stacked.key;
    replaceWithVersion26Database(fixture.dataRoot, {
      taskId: fixture.stacked.task.id,
      createdAt: dayAt(2),
    });
    const migrated = withDataRootStore(fixture.dataRoot, (store) => store.getReview(fixture.stacked.task.id, 1));
    expect(migrated).toMatchObject({ outcome: "failed", revision: "", prompt: "" });

    const verified = await runVerify(key);
    expect(verified.code).toBe(0);
    expect(latestTaskOf(fixture.dataRoot, key).state).toBe("awaiting_work_review");

    const claude = useFakeClaudeOnPath({ stream: answerStream(validReviewAnswer()) });
    const reviewed = await runReview(key, "--repo", REPO);

    expect(reviewed.code).toBe(0);
    expect(reviewsOf(fixture.dataRoot, fixture.stacked.task.id).map((row) => row.number)).toEqual([1, 2]);
    expect(claude.calls()[0].stdin).toContain("Review 1:");
  });
});

describe("a review that does not finish", () => {
  const expectNoReview = (dataRoot: string) => {
    const task = latestTaskOf(dataRoot, KEY);
    expect(reviewsOf(dataRoot, task.id)).toEqual([]);
    return task;
  };

  it("fails the task when the assistant fails", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()), exitCode: 1, stderr: "boom" });

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/^reviewing failed: .+\n$/);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    const review = expectFailedReview(work.dataRoot, work.task.id, 1);
    expect(review.error).toMatch(/^reviewing failed:/u);
    expect(eventsOf(work.dataRoot, KEY).map((event) => event.type)).toContain("usage");
  });

  it("fails the task when the assistant runs longer than the plan limit", { timeout: 15_000 }, async () => {
    const work = await useReviewFixture(
      { stream: claudeSample("plain").slice(0, 2), untilStopped: true },
      { limits: { planTimeoutMin: 0.05 } },
    );

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err).toBe("reviewing timed out after 0.05 min\n");
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    expect(expectFailedReview(work.dataRoot, work.task.id, 1).error).toBe("reviewing timed out after 0.05 min");
  });

  it("blocks the task on a quota stop", async () => {
    const work = await useReviewFixture({
      turns: [{ stream: claudeSample("quota-stop"), exitCode: 1 }, { stream: answerStream(validReviewAnswer()) }],
    });

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.out).toMatch(/^reviewing stopped by a quota limit; /);
    const task = expectNoReview(work.dataRoot);
    expect(task.state).toBe("quota_blocked");
    expect(readRunMarker(databasePathOf(work.dataRoot), task.id)).toBeUndefined();
    expect(eventsOf(work.dataRoot, KEY).map((event) => event.type)).toContain("usage");
    expect(reviewsOf(work.dataRoot, task.id)).toEqual([]);
    expect(reviewSessionRows(work.dataRoot, task.id).map((row) => row.review_number)).toEqual([1]);

    const resumed = await runResume();

    expect(resumed.code).toBe(0);
    expect(reviewsOf(work.dataRoot, task.id).map((row) => row.number)).toEqual([1]);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewed");
  });

  it("fails the task for an answer that tasker refuses", async () => {
    const work = await useReviewFixture({
      stream: answerStream({ findings: [reviewFinding({ file: "./" })], error: null }),
    });

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err.startsWith("the assistant returned findings that tasker refuses:\n  - findings.0.file:")).toBe(
      true,
    );
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    expect(expectFailedReview(work.dataRoot, work.task.id, 1).error).toContain(
      "the assistant returned findings that tasker refuses",
    );
  });

  it.each([
    ["diagnostic", { findings: [], error: "The reviewer could not read the diff." }, "diagnostic"],
    ["blank diagnostic", { findings: [], error: "   " }, "refused"],
    [
      "diagnostic with findings",
      { findings: [reviewFinding()], error: "The reviewer could not read the diff." },
      "refused",
    ],
  ])("records a review failure for a %s", async (_name, answer, kind) => {
    const work = await useReviewFixture({ stream: answerStream(answer) });
    const before = eventsOf(work.dataRoot, KEY);

    const result = await runReview();

    const task = latestTaskOf(work.dataRoot, KEY);
    expect(result.code).toBe(1);
    if (kind === "diagnostic") {
      expect(result.err).toContain("reviewing failed: the reviewer could not get the diff");
      expect(result.err).toContain(answer.error);
    } else {
      expect(result.err).toContain("the assistant returned findings that tasker refuses:");
    }
    expect(task.state).toBe("failed");
    const stored = expectFailedReview(work.dataRoot, task.id, 1);
    expect(stored.error).toBe(result.err.trimEnd());
    expect(
      eventsOf(work.dataRoot, KEY)
        .slice(before.length)
        .map((event) => event.type),
    ).toContain("usage");
    expect(existsSync(reviewTranscriptPath(work.dataRoot, task, 1))).toBe(true);
  });

  it("fails a diff diagnostic before an advisory quota pause", async () => {
    const answer = { findings: [], error: "The diff read failed." };
    const work = await useReviewFixture(
      { stream: withEventBeforeResult(claudeApprovalWarningEvent(), answerStream(answer)) },
      { repo: { overagePolicy: "ask" } },
    );

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err).toContain("reviewing failed: the reviewer could not get the diff");
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    expect(expectFailedReview(work.dataRoot, work.task.id, 1).error).toContain(
      "reviewing failed: the reviewer could not get the diff",
    );
  });

  it.each([
    ["sandbox cleanup", "sandbox_cleanup", 0],
    ["usage", "usage", 0],
  ] as const)("records a failed review when the %s write fails", async (_name, event, usageCount) => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    withRawDatabase(databasePathOf(work.dataRoot), (db) =>
      db.exec(
        `CREATE TRIGGER reject_review_${event} BEFORE INSERT ON events WHEN NEW.type = '${event}' BEGIN SELECT RAISE(ABORT, '${event} rejected'); END`,
      ),
    );

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err).toContain(`${event} rejected`);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    const failed = expectFailedReview(work.dataRoot, work.task.id, 1, usageCount);
    expect(failed.error).toContain(`${event} rejected`);
    expect(reviewSessionRows(work.dataRoot, work.task.id)).toHaveLength(1);
  });

  it("records a failed review when a quota pause transition is rejected", async () => {
    const work = await useReviewFixture(
      { stream: withEventBeforeResult(claudeApprovalWarningEvent(), answerStream(validReviewAnswer())) },
      { repo: { overagePolicy: "ask" } },
    );
    withRawDatabase(databasePathOf(work.dataRoot), (db) =>
      db.exec(
        "CREATE TRIGGER reject_review_pause BEFORE INSERT ON events WHEN NEW.type = 'transition' AND json_extract(NEW.data, '$.to') = 'awaiting_quota_approval' BEGIN SELECT RAISE(ABORT, 'pause rejected'); END",
      ),
    );

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err).toContain("pause rejected");
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    expect(expectFailedReview(work.dataRoot, work.task.id, 1).error).toContain("pause rejected");
  });

  it("turns a rejected completed review write into a failed row", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    withRawDatabase(databasePathOf(work.dataRoot), (db) =>
      db.exec(
        "CREATE TRIGGER reject_completed_review BEFORE INSERT ON reviews WHEN NEW.outcome = 'completed' BEGIN SELECT RAISE(ABORT, 'completed review rejected'); END",
      ),
    );

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err).toContain("completed review rejected");
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    const failed = expectFailedReview(work.dataRoot, work.task.id, 1);
    expect(failed.error).toContain("completed review rejected");
    expect(reviewsOf(work.dataRoot, work.task.id)).toHaveLength(1);
  });

  it("interrupts a run whose failure transaction rolled back, then resumes its review number", async () => {
    const work = await useReviewFixture({
      turns: [
        { stream: answerStream(validReviewAnswer()), exitCode: 1, stderr: "provider failed" },
        { stream: answerStream(validReviewAnswer()) },
      ],
    });
    withRawDatabase(databasePathOf(work.dataRoot), (db) =>
      db.exec(
        "CREATE TRIGGER reject_failed_review BEFORE INSERT ON reviews WHEN NEW.outcome = 'failed' BEGIN SELECT RAISE(ABORT, 'failed review rejected'); END",
      ),
    );

    const failed = await runReview();

    expect(failed.code).toBe(1);
    expect(failed.err).toContain("failed review rejected");
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewing");
    expect(reviewsOf(work.dataRoot, work.task.id)).toEqual([]);
    expect(reviewSessionRows(work.dataRoot, work.task.id).map((row) => row.review_number)).toEqual([1]);

    withRawDatabase(databasePathOf(work.dataRoot), (db) => {
      db.exec("DROP TRIGGER reject_failed_review");
      db.prepare("DELETE FROM run_markers WHERE task_id = ?").run(work.task.id);
    });
    seedDeadRun(work.dataRoot, work.task.id, "reviewing");
    await runReview();
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("interrupted");

    const resumed = await runResume();

    expect(resumed.code).toBe(0);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewed");
    expect(reviewsOf(work.dataRoot, work.task.id).map((row) => row.number)).toEqual([1]);
    expect(reviewsOf(work.dataRoot, work.task.id)[0]?.outcome).toBe("completed");
  });

  it.each([
    ["failed row insert", "review_insert", "review insert rejected"],
    ["move to failed", "failed_move", "failed move rejected"],
  ] as const)("keeps the run state when the %s fails", async (_name, trigger, message) => {
    const work = await useReviewFixture({
      exitCode: 1,
      stderr: "provider failed",
      stream: answerStream(validReviewAnswer()),
    });
    withRawDatabase(databasePathOf(work.dataRoot), (db) => {
      if (trigger === "review_insert") {
        db.exec(
          `CREATE TRIGGER reject_failed_review BEFORE INSERT ON reviews WHEN NEW.outcome = 'failed' BEGIN SELECT RAISE(ABORT, '${message}'); END`,
        );
      } else {
        db.exec(
          `CREATE TRIGGER reject_failed_move BEFORE INSERT ON events WHEN NEW.type = 'transition' AND json_extract(NEW.data, '$.to') = 'failed' BEGIN SELECT RAISE(ABORT, '${message}'); END`,
        );
      }
    });

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err).toContain(message);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewing");
    expect(reviewsOf(work.dataRoot, work.task.id)).toEqual([]);
    expect(reviewSessionRows(work.dataRoot, work.task.id).map((row) => row.review_number)).toEqual([1]);
    expect(readRunMarker(databasePathOf(work.dataRoot), work.task.id)).toBeDefined();
    expect(eventsOf(work.dataRoot, KEY).filter((event) => event.type === "review")).toEqual([]);
  });
});

describe("a refused review", () => {
  it("prints the error and changes nothing", async () => {
    const fixture = await useSeededTask({ stream: answerStream(validReviewAnswer()) }, { state: "workspace_ready" });

    await expectCommandRefused(
      { dataRoot: fixture.dataRoot, key: KEY },
      () => runReview(),
      `${wrongStateError("workspace_ready", KEY, "review", "awaiting_work_review")}\n`,
    );
  });
});

// A task in awaiting_work_review with v1 approved, a passed verify run and review 1.
const startFeedback = (
  control: Parameters<typeof useReviewedRefineFixture>[0],
  options: Parameters<typeof useReviewedRefineFixture>[1] = {},
) => useReviewedRefineFixture(control, { ...options, state: "awaiting_work_review" });

const V2_ANSWER = validPlanAnswer({
  plan_markdown: "## Summary\n\nAdd the empty list test.\n",
  todos: [{ id: "only-todo", title: "Do the work", description: "Do all of it.", depends_on: [] }],
  questions: [],
});

describe("review failure recovery paths", () => {
  it("retries a migrated failed review without reusing its number", async () => {
    const work = await useReviewFixture({ stream: answerStream(validReviewAnswer()) });
    withDataRootStore(work.dataRoot, (store) => {
      failTaskFrom(store, work.task.id, "reviewing", "reviewing failed before the migration");
      seedReviewSession(store, work.task.id, 1, { sessionId: "migrated-review-session" });
    });
    replaceWithVersion26Database(work.dataRoot);

    const migrated = withDataRootStore(work.dataRoot, (store) => store.getReview(work.task.id, 1));
    expect(migrated).toMatchObject({ outcome: "failed", revision: "", prompt: "" });

    const retried = await runRetry();

    expect(retried.code).toBe(0);
    expect(reviewsOf(work.dataRoot, work.task.id).map((review) => review.number)).toEqual([1, 2]);
    expect(reviewSessionRows(work.dataRoot, work.task.id).map((session) => session.review_number)).toEqual([1, 2]);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewed");
  });

  it("updates a branch after a live review failure, verifies it, then reviews under number 2", async () => {
    const work = await useReviewFixture(
      {
        turns: [
          { stream: answerStream(validReviewAnswer()), exitCode: 1, stderr: "provider failed" },
          { stream: answerStream(validReviewAnswer()) },
        ],
      },
      { repo: { verify: { commands: ["true"], env: [] } } },
    );

    const failed = await runReview();
    expect(failed.code).toBe(1);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    await work.origin.addCommit("main");

    const updated = await runUpdateBranch();
    expect(updated.code).toBe(0);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("executed");
    const verified = await runVerify();
    expect(verified.code).toBe(0);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("awaiting_work_review");

    const reviewed = await runReview();
    expect(reviewed.code).toBe(0);
    expect(reviewsOf(work.dataRoot, work.task.id).map((review) => review.number)).toEqual([1, 2]);
  });

  it("refines a live review failure, approves and executes the plan, verifies, then reviews under number 2", async () => {
    const work = await useReviewFixture(
      {
        turns: [
          { stream: answerStream(validReviewAnswer()), exitCode: 1, stderr: "provider failed" },
          { stream: answerStream(V2_ANSWER) },
          { stream: turnResultStream("done") },
          { stream: answerStream(validReviewAnswer()) },
        ],
      },
      { repo: { verify: { commands: ["true"], env: [] } } },
    );
    withDataRootStore(work.dataRoot, (store) => {
      store.updateTask(work.task.id, { state: "planning" });
      recordTestPlanRevision(store, work.dataRoot, work.task.id, { answer: validPlanAnswer() }, "awaiting_plan_review");
      store.approvePlanRevision(work.task.id, 1, "approved");
      seedPlanSession(store, work.task.id);
      store.updateTask(work.task.id, { state: "awaiting_work_review" });
    });

    expect((await runReview()).code).toBe(1);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    const refined = await runRefine(FEEDBACK);
    expect(refined).toMatchObject({ code: 0, err: "" });
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("awaiting_plan_review");
    expect((await runApprove()).code).toBe(0);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("approved");
    expect((await runExecute()).code).toBe(0);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("executed");
    expect((await runVerify()).code).toBe(0);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("awaiting_work_review");

    const reviewed = await runReview();
    expect(reviewed.code).toBe(0);
    expect(reviewsOf(work.dataRoot, work.task.id).map((review) => review.number)).toEqual([1, 2]);
  });
});

describe("review with feedback", () => {
  it("refuses a task with no worktree and changes nothing", async () => {
    const fixture = await useSeededTask({ stream: answerStream(V2_ANSWER) }, { state: "awaiting_work_review" });

    await expectCommandRefused(
      { dataRoot: fixture.dataRoot, key: KEY },
      () => runReviewFeedback(FEEDBACK),
      `the task of ${KEY} has no worktree\n`,
    );

    expectNoAssistantRun({ claude: fixture.claude, started: { dataRoot: fixture.dataRoot } });
  });

  it("records revision v2 with the source review-feedback and the feedback", async () => {
    const stream = answerStream(V2_ANSWER);
    const fixture = await startFeedback({ stream });
    const { dataRoot } = fixture.started;
    const before = eventsOf(dataRoot, KEY);

    const result = await runReviewFeedback(FEEDBACK);

    const task = latestTaskOf(dataRoot, KEY);
    const revision = planRevisionOf(dataRoot, task.id, 2);
    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    expect(result.out.split("\n")).toEqual([
      refinedLine(KEY, 2),
      `plan: ${planRevisionPath(dataRoot, task, 2)}`,
      expect.stringMatching(/^prompt: /),
      "todos:",
      "- only-todo: Do the work",
      "questions: 0",
      "",
    ]);
    expect(task.state).toBe("awaiting_plan_review");
    expect(readRunMarker(databasePathOf(dataRoot), task.id)).toBeUndefined();
    expect(revision).toMatchObject({ version: 2, source: "review-feedback", feedback: FEEDBACK, answer: V2_ANSWER });
    expect(eventsOf(dataRoot, KEY).slice(before.length)).toEqual([
      { type: "transition", data: { feedback: FEEDBACK, from: "awaiting_work_review", to: "refining" } },
      { type: "sandbox_cleanup", data: { removed: [] } },
      { type: "usage", data: expect.anything() },
      { type: "plan_revision", data: { version: 2, prompt: revision!.prompt } },
      { type: "transition", data: { from: "refining", to: "awaiting_plan_review" } },
    ]);
    expect(transcriptLines(planTranscriptPath(dataRoot, task, 2))).toHaveLength(stream.length);
    expect(reviewsOf(dataRoot, task.id).map((item) => item.number)).toEqual([1]);
  });

  it("continues the recorded plan session", async () => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER) });

    const result = await runReviewFeedback(FEEDBACK);

    expect(result.code).toBe(0);
    const argv = fixture.claude.calls()[0].argv;
    expect(argv[argv.indexOf("--resume") + 1]).toBe(TEST_SESSION_ID);
    expect(argv).not.toContain("--session-id");
  });

  it("gives the revision of the work, the verify run and the feedback on the stdin", async () => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER) });
    const tip = await taskBranchTipOf({ clone: fixture.started.clone, env: fixture.started.env, task: fixture.task });

    await runReviewFeedback(FEEDBACK);

    const stdin = fixture.claude.calls()[0].stdin;
    expect(stdin).toContain(`<context>${reviewFeedbackContextExpected(tip, 1)}</context>`);
    expect(stdin).toContain(`<feedback>${FEEDBACK}</feedback>`);
  });

  it("says that no verify run is recorded for a task with no verify run", async () => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER) }, { verifyRun: false });
    const tip = await taskBranchTipOf({ clone: fixture.started.clone, env: fixture.started.env, task: fixture.task });

    await runReviewFeedback(FEEDBACK);

    expect(fixture.claude.calls()[0].stdin).toContain(`<context>${reviewFeedbackContextExpected(tip, null)}</context>`);
  });

  it("names no review in the context, also for a task with a seeded review", async () => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER) });
    const tip = await taskBranchTipOf({ clone: fixture.started.clone, env: fixture.started.env, task: fixture.task });

    await runReviewFeedback(FEEDBACK);

    const stdin = fixture.claude.calls()[0].stdin;
    const context = /<context>([\s\S]*)<\/context>/.exec(stdin)?.[1];
    expect(context).toBe(reviewFeedbackContextExpected(tip, 1));
    expect(stdin).not.toContain("The loop skips the last item.");
    expect(stdin).not.toContain("The count is off by one.");
  });

  it.each(["", "   "])("refuses the feedback %j as empty and changes nothing", async (feedback) => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER) });
    const { dataRoot } = fixture.started;

    await expectCommandRefused(fixture.started, () => runReviewFeedback(feedback), "the feedback is empty\n");

    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_work_review");
    expectNoAssistantRun(fixture);
    expect(planRevisionOf(dataRoot, fixture.task.id, 2)).toBeUndefined();
  });

  it("refuses a task in awaiting_plan_review and changes nothing", async () => {
    const fixture = await useRefineFixture({ stream: answerStream(V2_ANSWER) });

    await expectCommandRefused(
      fixture.started,
      () => runReviewFeedback(FEEDBACK),
      `${wrongStateError("awaiting_plan_review", KEY, "review", "awaiting_work_review")}\n`,
    );

    expectNoAssistantRun(fixture);
    expect(planRevisionOf(fixture.started.dataRoot, fixture.task.id, 2)).toBeUndefined();
  });

  it("fails the task when the assistant fails", async () => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER), exitCode: 1, stderr: "boom" });
    const { dataRoot } = fixture.started;

    const result = await runReviewFeedback(FEEDBACK);

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/^refining failed: .+\n$/);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
    expect(planRevisionOf(dataRoot, fixture.task.id, 2)).toBeUndefined();
  });

  it("fails the task when the assistant runs longer than the plan limit", { timeout: 15_000 }, async () => {
    const fixture = await startFeedback(
      { stream: claudeSample("plain").slice(0, 2), untilStopped: true },
      { limits: { planTimeoutMin: 0.05 } },
    );

    const result = await runReviewFeedback(FEEDBACK);

    expect(result.code).toBe(1);
    expect(result.err).toBe("refining timed out after 0.05 min\n");
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("failed");
  });

  it("blocks the task on a quota stop", async () => {
    const fixture = await startFeedback({ stream: claudeSample("quota-stop"), exitCode: 1 });

    const result = await runReviewFeedback(FEEDBACK);

    expect(result.code).toBe(1);
    expect(result.out).toMatch(/^refining stopped by a quota limit; /);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("quota_blocked");
  });

  it("fails the task for an answer that tasker refuses, and writes no v2", async () => {
    const fixture = await startFeedback({ stream: answerStream(validPlanAnswer({ todos: [] })) });

    const result = await runReviewFeedback(FEEDBACK);

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/^the assistant returned a plan that tasker refuses:/);
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("failed");
    expect(planRevisionOf(fixture.started.dataRoot, fixture.task.id, 2)).toBeUndefined();
  });

  it("refuses a task with no plan session and changes nothing", async () => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER) });
    withDataRootStore(fixture.started.dataRoot, (store) => store.clearPlanSession(fixture.task.id));

    await expectCommandRefused(
      fixture.started,
      () => runReviewFeedback(FEEDBACK),
      `the task of ${KEY} has no plan session\n`,
    );

    expectNoAssistantRun(fixture);
  });

  it("warns of a shared file with the last line of tasker task plan", async () => {
    const fixture = await startFeedback({
      stream: answerStream(validPlanAnswer({ files_changed: ["src/a.ts"] })),
    });
    seedTaskWithPlanFiles(
      fixture.started.dataRoot,
      { issueKey: "codeguru42/tasker#6", repoKey: "codeguru42/tasker", state: "awaiting_plan_review", at: dayAt(3) },
      ["src/a.ts"],
    );

    const result = await runReviewFeedback(FEEDBACK);

    expect(result.code).toBe(0);
    expect(result.out).toMatch(/^refined /);
    expect(result.err).toBe(
      overlapWarningText(
        [{ issueKey: "codeguru42/tasker#6", state: "awaiting_plan_review", files: ["src/a.ts"] }],
        ["tasker does not refuse. Decide before you approve."],
      ),
    );
  });

  it("still runs the automated review without feedback", async () => {
    const fixture = await startFeedback({ stream: answerStream(validReviewAnswer()) });

    const result = await runReview();

    expect(result.code).toBe(0);
    expect(result.out).toMatch(new RegExp(`^reviewed ${KEY}: review 2, 1 finding\n`));
    expect(planRevisionOf(fixture.started.dataRoot, fixture.task.id, 2)).toBeUndefined();
  });

  it("shows the feedback argument in the help", async () => {
    const result = await runHelp(review, "review");

    expect(result.code).toBe(0);
    expect(result.help).toContain("<issue> [feedback]");
    expect(result.help).toContain("Your feedback on the committed work, quoted as one argument.");
  });
  it("gives the full ids of the base and of the tip, and keeps a large commit out of the stdin", async () => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER) });
    await commitInWorktree(fixture.started.worktree, fixture.started.env, LARGE_CHANGE);
    const { clone, env } = fixture.started;
    const base = await gitOutput({ gitDir: clone }, env, "rev-parse", "refs/remotes/origin/main^{commit}");
    const tip = await taskBranchTipOf({ clone, env, task: fixture.task });

    await runReviewFeedback(FEEDBACK);

    const stdin = fixture.claude.calls()[0].stdin;
    expect(stdin).not.toContain(LARGE_CONTENT_MARKER);
    expect(stdin).not.toContain(LARGE_MESSAGE_MARKER);
    expect(stdin).toContain(`<base-revision>${base}</base-revision>`);
    expect(stdin).toContain(`<tip-revision>${tip}</tip-revision>`);
  });

  it("refuses a missing v1 plan file and changes no state, event or assistant run", async () => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER) });
    const { dataRoot } = fixture.started;
    const before = eventsOf(dataRoot, KEY);
    rmSync(planRevisionPath(dataRoot, fixture.task, 1));

    const result = await runReviewFeedback(FEEDBACK);

    expect(result.code).toBe(1);
    expect(result.err).toContain("cannot read the plan file");
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_work_review");
    expect(eventsOf(dataRoot, KEY)).toEqual(before);
    expectNoAssistantRun({ claude: fixture.claude, started: { dataRoot } });
  });

  it("refuses when git cannot read a commit id and changes no state, event or assistant run", async () => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER) });
    const { dataRoot } = fixture.started;
    const before = eventsOf(dataRoot, KEY);
    useFailingGit("cat-file");

    const result = await runReviewFeedback(FEEDBACK);

    expect(result.code).toBe(1);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_work_review");
    expect(eventsOf(dataRoot, KEY)).toEqual(before);
    expectNoAssistantRun({ claude: fixture.claude, started: { dataRoot } });
  });
});

describe("review with override options", () => {
  it("starts a review session with the given provider and model, and the effort of the role", async () => {
    const inputs = stubAssistantRuns("prepareTaskPlanModeRun", validReviewAnswer());
    const work = await useReviewFixture({ stream: [] });

    const result = await expectSameConfigFile(work.configPath, () =>
      runReview(KEY, "--provider", "codex", "--model", "gpt-5"),
    );

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewed");
    const rows = reviewSessionRows(work.dataRoot, work.task.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ review_number: 1, provider: "codex", model: "gpt-5", effort: "high" });
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({ role: "review", model: "gpt-5", effort: "high" });
  });

  it("refuses the options with feedback, because the run continues the plan session", async () => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER) });
    const { dataRoot } = fixture.started;

    await expectCommandRefused(
      fixture.started,
      () => runReviewFeedback(FEEDBACK, KEY, "--effort", "low"),
      `tasker task review cannot use --effort: the run continues the plan session of ${KEY}\n`,
    );

    expectNoAssistantRun(fixture);
    expect(planRevisionOf(dataRoot, fixture.task.id, 2)).toBeUndefined();
    expect(withDataRootStore(dataRoot, (store) => store.planSession(fixture.task.id))).toEqual(fixture.session);
  });
});

describe("review with a quota warning", () => {
  const RESETS_AT = 1792206000;
  const ask = { repo: { overagePolicy: "ask" } };

  it("pauses the task under ask and records no review", async () => {
    const work = await useReviewFixture(
      {
        turns: [
          { stream: withEventBeforeResult(claudeApprovalWarningEvent(), answerStream(validReviewAnswer())) },
          { stream: answerStream(validReviewAnswer()) },
        ],
      },
      ask,
    );

    const result = await runReview();

    expect(result).toEqual({ code: 1, out: quotaPauseLineExpected("reviewing", 95, RESETS_AT), err: "" });
    const task = latestTaskOf(work.dataRoot, KEY);
    expect(task.state).toBe("awaiting_quota_approval");
    expect(eventsOf(work.dataRoot, KEY).at(-1)).toEqual({
      type: "transition",
      data: { from: "reviewing", to: "awaiting_quota_approval", utilization: 0.95, resetsAt: RESETS_AT },
    });
    expect(reviewsOf(work.dataRoot, task.id)).toEqual([]);
    expect(readRunMarker(databasePathOf(work.dataRoot), task.id)).toBeUndefined();
    expect(reviewSessionRows(work.dataRoot, task.id).map((row) => row.review_number)).toEqual([1]);

    const approved = await runApproveCredits();

    expect(approved.code).toBe(0);
    expect(reviewsOf(work.dataRoot, task.id).map((row) => row.number)).toEqual([1]);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewed");
  });

  it("does not pause under decline", async () => {
    const work = await useReviewFixture({
      stream: withEventBeforeResult(claudeApprovalWarningEvent(), answerStream(validReviewAnswer())),
    });

    const result = await runReview();

    expect(result.code).toBe(0);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewed");
  });

  it("gives the approved window to the overage stop under decline", async () => {
    const work = await useReviewFixture({
      stream: withEventFirst(claudeOverageEvent(), answerStream(validReviewAnswer())),
    });
    seedCreditsApprovalIn(work.dataRoot, latestTaskOf(work.dataRoot, KEY).id, RESETS_AT);

    const result = await runReview();

    expect(result.code).toBe(0);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewed");
  });
});

describe("review interrupted by a signal", () => {
  it("keeps the review number while resume starts the paused attempt again", async () => {
    const work = await useReviewFixture({
      turns: [
        { stream: [], exec: shell(signalTasker("SIGINT")), untilStopped: true },
        { stream: answerStream(validReviewAnswer()) },
      ],
    });

    const interrupted = await runReview();

    expect(interrupted.code).toBe(1);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("interrupted");
    expect(reviewsOf(work.dataRoot, work.task.id)).toEqual([]);
    expect(reviewSessionRows(work.dataRoot, work.task.id).map((row) => row.review_number)).toEqual([1]);

    const resumed = await runResume();

    expect(resumed.code).toBe(0);
    expect(reviewsOf(work.dataRoot, work.task.id).map((row) => row.number)).toEqual([1]);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("reviewed");
  });
});

describe("review with feedback and a quota warning", () => {
  const RESETS_AT = 1792206000;

  it("pauses the task as refining under ask and writes no v2", async () => {
    const fixture = await startFeedback(
      { stream: withEventBeforeResult(claudeApprovalWarningEvent(), answerStream(V2_ANSWER)) },
      { repo: { overagePolicy: "ask" } },
    );
    const { dataRoot } = fixture.started;

    const result = await runReviewFeedback(FEEDBACK);

    expect(result).toEqual({ code: 1, out: quotaPauseLineExpected("refining", 95, RESETS_AT), err: "" });
    expect(latestTaskOf(dataRoot, KEY).state).toBe("awaiting_quota_approval");
    expect(eventsOf(dataRoot, KEY).at(-1)).toEqual({
      type: "transition",
      data: { from: "refining", to: "awaiting_quota_approval", utilization: 0.95, resetsAt: RESETS_AT },
    });
    expect(planRevisionOf(dataRoot, fixture.task.id, 2)).toBeUndefined();
  });
});

describe("review push guard", () => {
  const stream = () => answerStream(validReviewAnswer());

  it("fails the task when the branch appears on the remote", async () => {
    const work = await useReviewFixture({ stream: stream(), exec: pushBranch });
    const branch = work.task.branch!;

    const result = await runReview();

    const mainHead = await work.origin.branchHead("main");
    expect(result.code).toBe(1);
    expect(result.err).toBe(`${pushMessageExpected(branch, "absent", String(mainHead))}\n`);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    expect(expectFailedReview(work.dataRoot, work.task.id, 1).error).toBe(result.err.trimEnd());
  });

  it("fails the task when a push moves the tip", async () => {
    const work = await useReviewFixture({ stream: stream(), exec: moveBranch });
    const branch = work.task.branch!;
    await work.origin.createBranch(branch);
    await work.origin.createBranch("pushed");
    const moved = await work.origin.addCommit("pushed");
    const mainHead = await work.origin.branchHead("main");

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err).toBe(`${pushMessageExpected(branch, String(mainHead), moved)}\n`);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    expect(expectFailedReview(work.dataRoot, work.task.id, 1).error).toBe(result.err.trimEnd());
  });

  it("keeps the remote-tip failure ahead of a diff diagnostic", async () => {
    const work = await useReviewFixture({
      stream: answerStream({ findings: [], error: "The diff read failed." }),
      exec: moveOrigin,
    });

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err).toMatch(/^cannot read the remote after the run: /);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    expect(expectFailedReview(work.dataRoot, work.task.id, 1).error).toBe(result.err.trimEnd());
  });

  it("leaves the task in its state when the remote cannot be read before the run", async () => {
    const work = await useReviewFixture({ stream: stream() });
    const task = latestTaskOf(work.dataRoot, KEY);
    renameSync(work.origin.path, `${work.origin.path}-moved`);

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err.startsWith("cannot read the remote before the run: ")).toBe(true);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("awaiting_work_review");
    expect(reviewSessionRows(work.dataRoot, task.id)).toEqual([]);
    expect(existsSync(reviewTranscriptPath(work.dataRoot, task, 1))).toBe(false);
    expectNoAssistantRun({ claude: work.claude, started: { dataRoot: work.dataRoot } });
  });

  it("fails the task when the remote cannot be read after the run", async () => {
    const work = await useReviewFixture({ stream: stream(), exec: moveOrigin });

    const result = await runReview();

    expect(result.code).toBe(1);
    expect(result.err.startsWith("cannot read the remote after the run: ")).toBe(true);
    expect(latestTaskOf(work.dataRoot, KEY).state).toBe("failed");
    expect(expectFailedReview(work.dataRoot, work.task.id, 1).error).toBe(result.err.trimEnd());
  });

  it("fails the task when a push happens in a review with feedback", async () => {
    const fixture = await startFeedback({ stream: answerStream(V2_ANSWER), exec: pushBranch });
    const { dataRoot, origin, branch } = fixture.started;

    const result = await runReviewFeedback(FEEDBACK);

    const mainHead = await origin.branchHead("main");
    expect(result.err).toBe(`${pushMessageExpected(branch, "absent", String(mainHead))}\n`);
    expect(latestTaskOf(dataRoot, KEY).state).toBe("failed");
  });
});
