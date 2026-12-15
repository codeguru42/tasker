import { describe, expect, it } from "vitest";
import { STATES, TERMINAL_STATES } from "../../src/state/machine.js";
import {
  acceptedStates,
  acceptsState,
  errorSentence,
  nextCell,
  showLines,
  stateCommands,
  type TaskCommand,
} from "../../src/state/commands.js";
import { runTaskCommand } from "../helpers/cli.js";
import { expectedStateCommands } from "../helpers/state-commands.js";
import { commandsInHelp } from "../skill-coverage.js";

const ACTIVE_STATES = STATES.filter((state) => !TERMINAL_STATES.has(state));

// The states that each command accepts, written by hand. The states do not change with the table.
const ACCEPTED: Record<TaskCommand, readonly string[]> = {
  start: ["provisioning"],
  plan: ["workspace_ready"],
  refine: ["awaiting_plan_review", "reviewed", "failed"],
  approve: ["awaiting_plan_review"],
  unapprove: ["approved"],
  execute: ["approved"],
  verify: ["executed"],
  review: ["awaiting_work_review"],
  "dismiss-review": ["reviewed"],
  accept: ["awaiting_work_review"],
  merge: ["accepted", "in_peer_review"],
  "open-pr": ["pushed"],
  push: ["accepted"],
  "mark-landed": ["accepted", "pushed", "in_peer_review"],
  reopen: ["accepted", "pushed", "in_peer_review"],
  finish: ["landed", "cleanup_failed"],
  retry: ["failed"],
  resume: ["quota_blocked", "interrupted"],
  "approve-credits": ["quota_blocked", "awaiting_quota_approval"],
  "update-branch": [
    "workspace_ready",
    "awaiting_plan_review",
    "approved",
    "executed",
    "awaiting_work_review",
    "reviewed",
    "accepted",
    "pushed",
    "in_peer_review",
    "cleanup_failed",
    "failed",
  ],
  abort: ACTIVE_STATES,
};

describe("stateCommands", () => {
  it.each(ACTIVE_STATES)("has a row for %s", (state) => {
    expect(stateCommands(state)).toBeDefined();
  });

  it.each([...TERMINAL_STATES])("has no row for %s", (state) => {
    expect(stateCommands(state)).toBeUndefined();
  });

  it("has no row for an unknown state", () => {
    expect(stateCommands("nonsense")).toBeUndefined();
  });

  it("offers push beside merge for an accepted task", () => {
    expect(stateCommands("accepted")).toEqual({
      commands: ["merge", "push", "mark-landed", "update-branch", "reopen", "abort"],
    });
  });

  it("offers merge from peer review without a primary command", () => {
    expect(stateCommands("in_peer_review")).toEqual({
      commands: ["merge", "mark-landed", "update-branch", "reopen", "abort"],
    });
    expect(acceptsState("merge", "in_peer_review")).toBe(true);
  });

  it("offers reopen beside landing commands for accepted and pushed tasks", () => {
    expect(stateCommands("accepted")?.commands).toContain("reopen");
    expect(stateCommands("pushed")?.commands).toContain("reopen");
  });

  it("offers open-pr before landing for a pushed task", () => {
    expect(stateCommands("pushed")?.commands).toEqual(["open-pr", "mark-landed", "update-branch", "reopen", "abort"]);
  });

  it.each(STATES)("gives the expected row for %s", (state) => {
    expect(stateCommands(state)).toEqual(expectedStateCommands(state));
  });

  it.each(ACTIVE_STATES)("puts the primary command first and abort last in the row of %s", (state) => {
    const row = stateCommands(state);
    expect(row?.commands.at(-1)).toBe("abort");
    if (row?.primary !== undefined) {
      expect(row.commands[0]).toBe(row.primary);
    }
  });

  it("names only commands that tasker task --help lists", async () => {
    const listed = commandsInHelp((await runTaskCommand("--help")).out);
    const named = new Set(ACTIVE_STATES.flatMap((state) => stateCommands(state)?.commands ?? []));
    for (const name of named) {
      expect(listed).toContain(name);
    }
  });
});

describe("acceptedStates", () => {
  it.each(Object.entries(ACCEPTED))("gives the states that %s accepts, in the order of STATES", (command, states) => {
    expect(acceptedStates(command as TaskCommand)).toEqual(states);
  });

  it("accepts push only from accepted", () => {
    expect(acceptedStates("push")).toEqual(["accepted"]);
  });
});

describe("acceptsState", () => {
  it("is true when the row of the state names the command", () => {
    expect(acceptsState("plan", "workspace_ready")).toBe(true);
  });

  it("is true for a command with more than one state", () => {
    expect(acceptsState("refine", "reviewed")).toBe(true);
  });

  it("is false for another state", () => {
    expect(acceptsState("plan", "approved")).toBe(false);
  });

  it.each(["finished", "cancelled"])("is false for the terminal state %s", (state) => {
    expect(acceptsState("abort", state)).toBe(false);
  });

  it("is false for an unknown state", () => {
    expect(acceptsState("abort", "nonsense")).toBe(false);
  });
});

describe("showLines", () => {
  const key = "codeguru42/tasker#5";

  it("gives the next and also lines for a state with a primary command", () => {
    expect(showLines("approved", key)).toEqual([
      "next: tasker task execute codeguru42/tasker#5",
      "also: tasker task unapprove codeguru42/tasker#5, tasker task update-branch codeguru42/tasker#5, tasker task abort codeguru42/tasker#5",
    ]);
  });

  it("gives one commands line for a state with no primary command", () => {
    expect(showLines("reviewed", key)).toEqual([
      "commands: tasker task refine codeguru42/tasker#5, tasker task dismiss-review codeguru42/tasker#5, tasker task update-branch codeguru42/tasker#5, tasker task abort codeguru42/tasker#5",
    ]);
  });

  it("shows merge alongside landing and branch choices in peer review", () => {
    expect(showLines("in_peer_review", key)).toEqual([
      "commands: tasker task merge codeguru42/tasker#5, tasker task mark-landed codeguru42/tasker#5, tasker task update-branch codeguru42/tasker#5, tasker task reopen codeguru42/tasker#5, tasker task abort codeguru42/tasker#5",
    ]);
  });

  it("gives the abort line for a state that only aborts", () => {
    expect(showLines("executing", key)).toEqual(["commands: tasker task abort codeguru42/tasker#5"]);
  });

  it.each(["finished", "cancelled", "nonsense"])("gives no line for %s", (state) => {
    expect(showLines(state, key)).toEqual([]);
  });
});

describe("nextCell", () => {
  it("gives the primary command and the other commands for a state with a primary command", () => {
    expect(nextCell("workspace_ready")).toBe("plan (also: update-branch, abort)");
    expect(nextCell("approved")).toBe("execute (also: unapprove, update-branch, abort)");
  });

  it("gives the commands for a state with no primary command", () => {
    expect(nextCell("awaiting_plan_review")).toBe("refine, approve, update-branch, abort");
  });

  it("gives abort for a state that only aborts", () => {
    expect(nextCell("executing")).toBe("abort");
  });

  it.each(["finished", "cancelled", "nonsense"])("gives an empty string for %s", (state) => {
    expect(nextCell(state)).toBe("");
  });
});

describe("errorSentence", () => {
  const key = "codeguru42/tasker#5";

  it("gives the next command and the others for a state with a primary command", () => {
    expect(errorSentence("failed", key)).toBe(
      "next: tasker task retry codeguru42/tasker#5 (also: tasker task refine codeguru42/tasker#5, tasker task update-branch codeguru42/tasker#5, tasker task abort codeguru42/tasker#5)",
    );
  });

  it("gives the commands for a state with no primary command", () => {
    expect(errorSentence("awaiting_plan_review", key)).toBe(
      "commands: tasker task refine codeguru42/tasker#5, tasker task approve codeguru42/tasker#5, tasker task update-branch codeguru42/tasker#5, tasker task abort codeguru42/tasker#5",
    );
  });

  it("includes merge in peer-review wrong-state choices", () => {
    expect(errorSentence("in_peer_review", key)).toBe(
      "commands: tasker task merge codeguru42/tasker#5, tasker task mark-landed codeguru42/tasker#5, tasker task update-branch codeguru42/tasker#5, tasker task reopen codeguru42/tasker#5, tasker task abort codeguru42/tasker#5",
    );
  });

  it.each(["finished", "cancelled", "nonsense"])("gives nothing for %s", (state) => {
    expect(errorSentence(state, key)).toBeUndefined();
  });
});
