import { describe, expect, it } from "vitest";
import { abort } from "../../src/commands/abort.js";
import { finish } from "../../src/commands/finish.js";
import { start } from "../../src/commands/start.js";
import { runCommand } from "../helpers/cli.js";
import {
  acliWriteResult,
  assignArgs,
  AUTH_STATUS_ARGS,
  BACKLOG_ISSUE_VIEW,
  fakeAcli,
  type FakeAcli,
  type FakeAcliAnswer,
  issueViewArgs,
  linksViewArgs,
  MEASURED_AUTH_STATUS,
  NO_LINKS_VIEW,
  transitionArgs,
} from "../helpers/fake-acli.js";
import { eventDataOf, eventsOf, latestTaskOf, placeTask, withDataRootStore } from "../helpers/store.js";
import { useStartFixture } from "../helpers/task-fixtures.js";
import { useProcessEnv, useTempDir } from "../helpers/temp.js";

// The setup of a test of a Jira repo: a start fixture with a jira tracker and a fake acli that answers the calls
// of tasker task start and tasker task finish for TEST-5. keys are extra keys of issueTracker. An answer in answers replaces
// the default answer for the same args, or adds a new one.
async function useJiraTask(
  keys: Record<string, unknown> = {},
  answers: readonly FakeAcliAnswer[] = [],
): Promise<{ dataRoot: string; acli: FakeAcli }> {
  const fixture = await useStartFixture({
    repo: {
      issueTracker: {
        provider: "jira",
        project: "TEST",
        updateOnStart: true,
        updateOnFinish: true,
        inProgressStatus: "In Progress",
        doneStatus: "Done",
        ...keys,
      },
    },
  });
  const defaults: FakeAcliAnswer[] = [
    { args: AUTH_STATUS_ARGS, stdout: MEASURED_AUTH_STATUS },
    { args: issueViewArgs("TEST-5"), stdout: BACKLOG_ISSUE_VIEW },
    { args: linksViewArgs("TEST-5"), stdout: NO_LINKS_VIEW },
    { args: assignArgs("TEST-5", "@me"), stdout: acliWriteResult("SUCCESS", "assigned") },
    { args: transitionArgs("TEST-5", "In Progress"), stdout: acliWriteResult("SUCCESS", "moved") },
    { args: transitionArgs("TEST-5", "Done"), stdout: acliWriteResult("SUCCESS", "moved") },
  ].filter((answer) => !answers.some((extra) => JSON.stringify(extra.args) === JSON.stringify(answer.args)));
  const acli = fakeAcli(useTempDir("tasker-jira-"), {}, [...defaults, ...answers]);
  useProcessEnv({ TASKER_ACLI_BIN: String(acli.env.TASKER_ACLI_BIN) });
  return { dataRoot: fixture.dataRoot, acli };
}

const argsOf = (acli: FakeAcli) => acli.calls().map((call) => call.args);

describe("a Jira repo", () => {
  it("tasker task start reads the issue and writes to the tracker", async () => {
    const { dataRoot, acli } = await useJiraTask();

    const { code, out } = await runCommand(start, "start", "TEST-5");

    expect(code).toBe(0);
    expect(argsOf(acli)).toEqual([
      AUTH_STATUS_ARGS,
      AUTH_STATUS_ARGS,
      issueViewArgs("TEST-5"),
      AUTH_STATUS_ARGS,
      linksViewArgs("TEST-5"),
      AUTH_STATUS_ARGS,
      assignArgs("TEST-5", "@me"),
      AUTH_STATUS_ARGS,
      transitionArgs("TEST-5", "In Progress"),
    ]);
    expect(out).toContain("assigned TEST-5 to @me on the tracker\nmarked TEST-5 in progress on the tracker\n");
    expect(eventDataOf(dataRoot, "TEST-5", "tracker_update")).toEqual([
      { action: "assign", result: "ok" },
      { action: "in_progress", result: "ok" },
    ]);
  });

  it("stops tasker task start at the doctor check for another site", async () => {
    const { dataRoot, acli } = await useJiraTask({ site: "other.atlassian.net" });

    const result = await runCommand(start, "start", "TEST-5");

    expect(result).toEqual({
      code: 1,
      out: "",
      err:
        "error acli auth: repo codeguru42/tasker names the site other.atlassian.net, but acli uses codeguru42.atlassian.net\n      Run acli jira auth switch --site other.atlassian.net.\n" +
        "a required doctor check of the tracker of codeguru42/tasker failed\n",
    });
    expect(argsOf(acli)).toEqual([AUTH_STATUS_ARGS]);
    expect(withDataRootStore(dataRoot, (store) => store.findLatestTask("codeguru42/tasker", "TEST-5"))).toBeUndefined();
  });

  it("warns when Jira has no in-progress status and still assigns the issue", async () => {
    const { dataRoot, acli } = await useJiraTask({ inProgressStatus: undefined });

    const { code, out, err } = await runCommand(start, "start", "TEST-5");

    expect(code).toBe(0);
    expect(err).toBe(
      "tasker saved main as the default base branch of codeguru42/tasker.\n" +
        "warning: did not mark TEST-5 in progress: issueTracker.inProgressStatus is not set\n",
    );
    expect(out).toContain("assigned TEST-5 to @me on the tracker\n");
    expect(argsOf(acli)).toEqual([
      AUTH_STATUS_ARGS,
      AUTH_STATUS_ARGS,
      issueViewArgs("TEST-5"),
      AUTH_STATUS_ARGS,
      linksViewArgs("TEST-5"),
      AUTH_STATUS_ARGS,
      assignArgs("TEST-5", "@me"),
    ]);
    expect(eventDataOf(dataRoot, "TEST-5", "tracker_update")).toEqual([{ action: "assign", result: "ok" }]);
    expect(latestTaskOf(dataRoot, "TEST-5").trackerMarked).toBe(false);
  });

  it("tasker task finish moves the issue to the done status", async () => {
    const { dataRoot, acli } = await useJiraTask();
    await runCommand(start, "start", "TEST-5");
    const before = acli.calls().length;
    withDataRootStore(dataRoot, (store) => placeTask(store, latestTaskOf(dataRoot, "TEST-5").id, "landed"));

    const { code } = await runCommand(finish, "finish", "TEST-5");

    expect(code).toBe(0);
    expect(argsOf(acli).slice(before)).toEqual([AUTH_STATUS_ARGS, transitionArgs("TEST-5", "Done")]);
    const updates = eventDataOf(dataRoot, "TEST-5", "tracker_update");
    expect(updates.at(-1)).toEqual({ action: "done", result: "ok" });
    expect(updates.filter((data) => (data as { action: string }).action === "done")).toHaveLength(1);
  });

  it("tasker task abort makes no call to the tracker when abortStatus is not set", async () => {
    const { dataRoot, acli } = await useJiraTask();
    await runCommand(start, "start", "TEST-5");
    const before = acli.calls().length;

    const { code, out } = await runCommand(abort, "abort", "TEST-5");

    expect(code).toBe(0);
    expect(acli.calls()).toHaveLength(before);
    expect(out).not.toContain("on the tracker");
    expect(eventDataOf(dataRoot, "TEST-5", "tracker_update")).toEqual([
      { action: "assign", result: "ok" },
      { action: "in_progress", result: "ok" },
    ]);
  });

  describe("abortStatus", () => {
    const CANCELLED = transitionArgs("TEST-5", "Cancelled");
    const MOVED = acliWriteResult("SUCCESS", "moved");
    const PREFIX =
      'warning: cannot move TEST-5 to the status "Cancelled" on the tracker: could not move TEST-5 to the status "Cancelled" of issueTracker.abortStatus: ';

    it("tasker task abort moves a marked issue to abortStatus", async () => {
      const { dataRoot, acli } = await useJiraTask({ abortStatus: "Cancelled" }, [{ args: CANCELLED, stdout: MOVED }]);
      await runCommand(start, "start", "TEST-5");
      const before = acli.calls().length;

      const { code, out } = await runCommand(abort, "abort", "TEST-5");

      expect(code).toBe(0);
      expect(argsOf(acli).slice(before)).toEqual([AUTH_STATUS_ARGS, CANCELLED]);
      expect(out).toContain('moved TEST-5 to the status "Cancelled" on the tracker\n');
      expect(eventDataOf(dataRoot, "TEST-5", "tracker_update").at(-1)).toEqual({ action: "abort", result: "ok" });
      expect(latestTaskOf(dataRoot, "TEST-5").state).toBe("cancelled");
    });

    it("ends the events of an abort with tracker_update and then transition", async () => {
      const { dataRoot } = await useJiraTask({ abortStatus: "Cancelled" }, [{ args: CANCELLED, stdout: MOVED }]);
      await runCommand(start, "start", "TEST-5");

      await runCommand(abort, "abort", "TEST-5");

      const types = eventsOf(dataRoot, "TEST-5").map((event) => event.type);
      expect(types.slice(-2)).toEqual(["tracker_update", "transition"]);
    });

    it.each([
      {
        name: "a failed acli call",
        answer: { stderr: "boom", exitCode: 1 },
        failure: "acli jira workitem failed with exit code 1: boom",
      },
      {
        name: "a FAILURE result with exit code 0",
        answer: { stdout: acliWriteResult("FAILURE", "No allowed transitions found for given status") },
        failure: "No allowed transitions found for given status",
      },
      {
        name: "a result with no string message",
        answer: { stdout: '{"results":[{"status":"FAILURE"}]}' },
        failure: "acli gave no message",
      },
      { name: "bad output", answer: { stdout: "not json" }, failure: "acli gave bad output" },
    ])("warns and still cancels the task for $name", async ({ answer, failure }) => {
      const { dataRoot } = await useJiraTask({ abortStatus: "Cancelled" }, [{ args: CANCELLED, ...answer }]);
      await runCommand(start, "start", "TEST-5");

      const { code, out, err } = await runCommand(abort, "abort", "TEST-5");

      expect(code).toBe(0);
      expect(err).toBe(`${PREFIX}${failure}\n`);
      expect(out).not.toContain("moved TEST-5");
      expect(eventDataOf(dataRoot, "TEST-5", "tracker_update").at(-1)).toEqual({
        action: "abort",
        result: "failed",
        error: `could not move TEST-5 to the status "Cancelled" of issueTracker.abortStatus: ${failure}`,
      });
      expect(latestTaskOf(dataRoot, "TEST-5").state).toBe("cancelled");
    });

    it("makes no call when the in_progress write of the start failed", async () => {
      const { dataRoot, acli } = await useJiraTask({ abortStatus: "Cancelled" }, [
        { args: transitionArgs("TEST-5", "In Progress"), stderr: "boom", exitCode: 1 },
      ]);
      await runCommand(start, "start", "TEST-5");
      expect(latestTaskOf(dataRoot, "TEST-5").trackerMarked).toBe(false);
      const before = acli.calls().length;

      const { code } = await runCommand(abort, "abort", "TEST-5");

      expect(code).toBe(0);
      expect(acli.calls()).toHaveLength(before);
      expect(latestTaskOf(dataRoot, "TEST-5").state).toBe("cancelled");
    });

    it("makes no call when the repo has no inProgressStatus", async () => {
      const { dataRoot, acli } = await useJiraTask({ abortStatus: "Cancelled", inProgressStatus: undefined });
      await runCommand(start, "start", "TEST-5");
      const before = acli.calls().length;

      await runCommand(abort, "abort", "TEST-5");

      expect(acli.calls()).toHaveLength(before);
      expect(latestTaskOf(dataRoot, "TEST-5").trackerMarked).toBe(false);
    });

    it("makes no call and no event when updateOnStart is false", async () => {
      const { dataRoot, acli } = await useJiraTask({ abortStatus: "Cancelled", updateOnStart: false });
      await runCommand(start, "start", "TEST-5");
      const before = acli.calls().length;

      await runCommand(abort, "abort", "TEST-5");

      expect(acli.calls()).toHaveLength(before);
      expect(eventDataOf(dataRoot, "TEST-5", "tracker_update")).toEqual([]);
    });
  });
});
