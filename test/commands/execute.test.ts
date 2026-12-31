import { describe, expect, it } from "vitest";
import { execute } from "../../src/commands/execute.js";
import { transitionTask } from "../../src/state/machine.js";
import { executeTranscriptPath } from "../../src/store/layout.js";
import { stubAssistantRuns } from "../helpers/assistant-run.js";
import { runCommand } from "../helpers/cli.js";
import { expectSameConfigFile, mixedAssistant } from "../helpers/config.js";
import { planTodo, seedExecuteFixTurn, seedExecuteSession, turnResultStream } from "../helpers/plan.js";
import { eventsOf, latestTaskOf, seedDeadRun, withDataRootStore } from "../helpers/store.js";
import {
  type ExecuteFixture,
  expectCommandRefused,
  expectNoAssistantRun,
  useExecuteFixture,
} from "../helpers/task-fixtures.js";
import { deadRunNote, wrongStateError } from "../helpers/state-commands.js";

const KEY = "codeguru42/tasker#5";
const REPO = "codeguru42/tasker";
const TODOS = [planTodo("a"), planTodo("b", ["a"])];

const runExecute = (key = KEY, ...extra: string[]) => runCommand(execute, "execute", key, ...extra);

const transcriptOf = (fixture: ExecuteFixture): string =>
  executeTranscriptPath(fixture.started.dataRoot, latestTaskOf(fixture.started.dataRoot, KEY), 1);

describe("tasker task execute", () => {
  it("prints the result of a run of two todos and moves the task to executed", async () => {
    const fixture = await useExecuteFixture({ stream: turnResultStream("done") }, { answer: { todos: TODOS } });

    const result = await runExecute();

    expect(result).toEqual({
      code: 0,
      out: [
        `executed ${KEY} at revision v1`,
        "todos: 2 of 2 done",
        "denials: 0",
        `transcript: ${transcriptOf(fixture)}`,
        "",
      ].join("\n"),
      err: "",
    });
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("executed");
  });

  it("prints the fix turn line when the run did the fix turn", async () => {
    const fixture = await useExecuteFixture({ stream: turnResultStream("done") }, { answer: { todos: [TODOS[0]] } });
    withDataRootStore(fixture.started.dataRoot, (store) => seedExecuteFixTurn(store, fixture.task.id, 1, "queued"));

    const result = await runExecute();

    expect(result.code).toBe(0);
    expect(result.out).toBe(
      [
        `executed ${KEY} at revision v1`,
        "todos: 1 of 1 done",
        "fix turn: done",
        "denials: 0",
        `transcript: ${transcriptOf(fixture)}`,
        "",
      ].join("\n"),
    );
  });

  it("refuses a task that is not in approved, with the message on stderr and no write", async () => {
    const fixture = await useExecuteFixture({ stream: turnResultStream("done") });
    withDataRootStore(fixture.started.dataRoot, (store) =>
      transitionTask(store, fixture.task.id, "awaiting_plan_review"),
    );
    const events = eventsOf(fixture.started.dataRoot, KEY);

    const result = await runExecute();

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `${wrongStateError("awaiting_plan_review", KEY, "execute", "approved")}\n`,
    });
    expect(eventsOf(fixture.started.dataRoot, KEY)).toEqual(events);
    expect(fixture.claude.calls()).toEqual([]);
  });

  it("moves a dead run to interrupted, prints the note, then refuses and runs no assistant", async () => {
    const fixture = await useExecuteFixture({ stream: turnResultStream("done") });
    seedDeadRun(fixture.started.dataRoot, fixture.task.id, "executing");

    const result = await runExecute();

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `${deadRunNote(KEY, "executing")}\n` + `${wrongStateError("interrupted", KEY, "execute", "approved")}\n`,
    });
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("interrupted");
    expectNoAssistantRun(fixture);
  });

  it("exits with 1 and prints no output line when a turn fails", async () => {
    const fixture = await useExecuteFixture(
      { stream: turnResultStream("blocked", "No disk.") },
      { answer: { todos: [TODOS[0]] } },
    );

    const result = await runExecute();

    expect(result).toEqual({ code: 1, out: "", err: "todo `a` (Do a) reported blocked: No disk.\n" });
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("failed");
  });

  it("takes the repo from --repo", async () => {
    await useExecuteFixture({ stream: turnResultStream("done") }, { answer: { todos: [TODOS[0]] } });

    const result = await runExecute(KEY, "--repo", REPO);

    expect(result.code).toBe(0);
    expect(result.out.startsWith(`executed ${KEY} at revision v1\n`)).toBe(true);
  });
});

describe("tasker task execute with override options", () => {
  // A task in approved with two todos. The execute role is pi, and it trusts the extension a.
  const usePiRoleFixture = () => {
    const assistant = mixedAssistant();
    assistant.execute.config = { trustedExtensions: ["a"] };
    return useExecuteFixture({ stream: turnResultStream("done") }, { repo: { assistant }, answer: { todos: TODOS } });
  };

  const executeSessionOf = (fixture: ExecuteFixture) =>
    withDataRootStore(fixture.started.dataRoot, (store) => store.executeSession(fixture.task.id, 1));

  // Runs tasker task execute with the options and a stubbed assistant. It gives the recorded execute session and the
  // inputs of the assistant runs, one for each todo.
  const executeWith = async (fixture: ExecuteFixture, ...options: string[]) => {
    const inputs = stubAssistantRuns("prepareTaskExecuteRun", { result: "done", reason: null });
    const result = await expectSameConfigFile(fixture.started.configPath, () => runExecute(KEY, ...options));
    expect(result).toMatchObject({ code: 0, err: "" });
    expect(latestTaskOf(fixture.started.dataRoot, KEY).state).toBe("executed");
    expect(inputs).toHaveLength(2);
    return { session: executeSessionOf(fixture), inputs };
  };

  it("refuses another provider while the config of the role holds a key that the provider does not have", async () => {
    const fixture = await usePiRoleFixture();

    await expectCommandRefused(
      fixture.started,
      () => runExecute(KEY, "--provider", "claude", "--model", "opus"),
      "tasker task execute cannot use --provider, --model: the resulting values of the role execute are not valid:\n" +
        `  - repos.${REPO}.assistant.execute.config.trustedExtensions: unrecognized key\n`,
    );

    expectNoAssistantRun(fixture);
    expect(executeSessionOf(fixture)).toBeUndefined();
  });

  it("starts a session of another provider when --config {} drops the old config", async () => {
    const fixture = await usePiRoleFixture();

    const { session, inputs } = await executeWith(
      fixture,
      ...["--provider", "claude", "--model", "opus", "--config", "{}"],
    );

    expect(session).toMatchObject({ provider: "claude", model: "opus", effort: "medium", trustedExtensions: [] });
    for (const input of inputs) expect(input).toMatchObject({ model: "opus", effort: "medium" });
  });

  it("gives each turn the corrective turns of --config and keeps the other config keys of the role", async () => {
    const fixture = await usePiRoleFixture();

    const { session, inputs } = await executeWith(fixture, "--config", '{"correctiveTurns":3}');

    expect(session).toMatchObject({ provider: "pi", trustedExtensions: ["a"] });
    for (const input of inputs) expect(input).toMatchObject({ correctiveTurns: 3, trustedExtensions: ["a"] });
  });

  it("removes a config key of the role that --config sets to null", async () => {
    const fixture = await usePiRoleFixture();

    const { session, inputs } = await executeWith(fixture, "--config", '{"trustedExtensions":null}');

    expect(session).toMatchObject({ provider: "pi", trustedExtensions: [] });
    for (const input of inputs) expect(input.trustedExtensions).toEqual([]);
  });

  it("refuses the options when the run continues an execute session", async () => {
    const fixture = await usePiRoleFixture();
    const session = withDataRootStore(fixture.started.dataRoot, (store) =>
      seedExecuteSession(store, fixture.task.id, 1),
    );

    await expectCommandRefused(
      fixture.started,
      () => runExecute(KEY, "--effort", "low"),
      `tasker task execute cannot use --effort: the run continues the execute session of ${KEY}\n`,
    );

    expectNoAssistantRun(fixture);
    expect(executeSessionOf(fixture)).toEqual(session);
  });
});
