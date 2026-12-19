import { describe, expect, it } from "vitest";
import { showEvents } from "../../src/commands/show-events.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import { useThreeRepoDataRoot } from "../helpers/config.js";
import { deadRunNote } from "../helpers/state-commands.js";
import { dayAt, eventsOf, latestTaskOf, seedDeadRun, seedTasks, withDataRootStore } from "../helpers/store.js";

const TASKER = "codeguru42/tasker";
const OTHER = "codeguru42/other";
const KEY = `${TASKER}#5`;

// The line of the created event of the task that seedApprovedTask seeds.
const CREATED_LINE = `${dayAt(2)} created {"state":"approved"}\n`;

const runShowEvents = (...args: string[]) => runCommand(showEvents, "show-events", ...args);

// Seeds the task KEY in approved at dayAt(2).
function seedApprovedTask(dataRoot: string) {
  const [task] = seedTasks(dataRoot, [{ issueKey: KEY, repoKey: TASKER, state: "approved", at: dayAt(2) }]);
  return task;
}

// Appends one event to the task at dayAt(day).
function appendAt(dataRoot: string, taskId: number, day: number, type: string, data?: unknown): void {
  withDataRootStore(dataRoot, (store) => store.appendEvent(taskId, type, data), { now: () => new Date(dayAt(day)) });
}

describe("show-events", () => {
  it("prints one line for each event in the order of the event id", async () => {
    const { dataRoot } = useThreeRepoDataRoot();
    const task = seedApprovedTask(dataRoot);
    appendAt(dataRoot, task.id, 4, "first", { number: 1 });
    appendAt(dataRoot, task.id, 3, "second", { number: 2 });

    const result = await runShowEvents(KEY, "--repo", TASKER);

    expect(result).toEqual({
      code: 0,
      err: "",
      out: `${CREATED_LINE}${dayAt(4)} first {"number":1}\n${dayAt(3)} second {"number":2}\n`,
    });
  });

  it("prints no third field for an event with no data", async () => {
    const { dataRoot } = useThreeRepoDataRoot();
    const task = seedApprovedTask(dataRoot);
    appendAt(dataRoot, task.id, 3, "note");

    const result = await runShowEvents(KEY, "--repo", TASKER);

    expect(result).toEqual({ code: 0, err: "", out: `${CREATED_LINE}${dayAt(3)} note\n` });
  });

  it("prints data that is zero, false or an empty text", async () => {
    const { dataRoot } = useThreeRepoDataRoot();
    const task = seedApprovedTask(dataRoot);
    appendAt(dataRoot, task.id, 3, "zero", 0);
    appendAt(dataRoot, task.id, 3, "no", false);
    appendAt(dataRoot, task.id, 3, "empty", "");

    const result = await runShowEvents(KEY, "--repo", TASKER);

    expect(result).toEqual({
      code: 0,
      err: "",
      out: `${CREATED_LINE}${dayAt(3)} zero 0\n${dayAt(3)} no false\n${dayAt(3)} empty ""\n`,
    });
  });

  it("prints data with a line break and a space on one line as JSON", async () => {
    const { dataRoot } = useThreeRepoDataRoot();
    const task = seedApprovedTask(dataRoot);
    appendAt(dataRoot, task.id, 3, "note", { feedback: "use main\nand keep\r\nthe tests" });

    const result = await runShowEvents(KEY, "--repo", TASKER);

    const data = String.raw`{"feedback":"use main\nand keep\r\nthe tests"}`;
    expect(result).toEqual({ code: 0, err: "", out: `${CREATED_LINE}${dayAt(3)} note ${data}\n` });
  });

  it("picks the task of the repo of --repo", async () => {
    const { dataRoot } = useThreeRepoDataRoot();
    seedApprovedTask(dataRoot);
    seedTasks(dataRoot, [{ issueKey: KEY, repoKey: "fork", state: "workspace_ready", at: dayAt(3) }]);

    const result = await runShowEvents(KEY, "--repo", "fork");

    expect(result).toEqual({ code: 0, err: "", out: `${dayAt(3)} created {"state":"workspace_ready"}\n` });
  });

  it("prints the events of a cancelled task", async () => {
    const { dataRoot } = useThreeRepoDataRoot();
    seedTasks(dataRoot, [{ issueKey: KEY, repoKey: TASKER, state: "cancelled", at: dayAt(2) }]);

    const result = await runShowEvents(KEY, "--repo", TASKER);

    expect(result).toEqual({ code: 0, err: "", out: `${dayAt(2)} created {"state":"cancelled"}\n` });
  });

  it("prints an error for an issue with no task", async () => {
    useThreeRepoDataRoot();

    const result = await runShowEvents(`${OTHER}#9`);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: "no task for the issue codeguru42/other#9 in the repo codeguru42/other\n",
    });
  });

  it("writes no event and changes no task", async () => {
    const { dataRoot } = useThreeRepoDataRoot();
    seedApprovedTask(dataRoot);
    const count = eventsOf(dataRoot, KEY).length;
    const task = latestTaskOf(dataRoot, KEY);

    const result = await runShowEvents(KEY, "--repo", TASKER);

    expect(result.code).toBe(0);
    expect(eventsOf(dataRoot, KEY)).toHaveLength(count);
    expect(latestTaskOf(dataRoot, KEY)).toEqual(task);
  });

  it("ends the list with the move of a dead run to interrupted and writes the note on stderr", async () => {
    const { dataRoot } = useThreeRepoDataRoot();
    const task = seedApprovedTask(dataRoot);
    seedDeadRun(dataRoot, task.id, "executing");

    const result = await runShowEvents(KEY, "--repo", TASKER);

    expect(result.code).toBe(0);
    expect(result.err).toBe(`${deadRunNote(KEY, "executing")}\n`);
    expect(result.out.split("\n")).toEqual([
      CREATED_LINE.trimEnd(),
      expect.stringMatching(
        /^\S+ transition \{"cause":"dead_run","childPid":null,"from":"executing","to":"interrupted"\}$/,
      ),
      "",
    ]);
  });

  it("prints the help line of the command and of --repo for --help", async () => {
    const { code, help } = await runHelp(showEvents, "show-events");

    expect(code).toBe(0);
    expect(help).toContain("Print each event of the task of an issue, oldest first: its time, its type and its data");
    expect(help).toContain("Use the repo with this key when two repos share the project of the issue");
  });
});
