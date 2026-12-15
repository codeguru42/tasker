import { describe, expect, it } from "vitest";
import { deadRunNote, expectedShowLines, expectedStateCommands, wrongStateError } from "./state-commands.js";

describe("deadRunNote", () => {
  it("gives the note text without a line end", () => {
    expect(deadRunNote("codeguru42/tasker#5", "executing")).toBe(
      "note: the run of codeguru42/tasker#5 died in executing; the task is now interrupted",
    );
  });
});

describe("expectedStateCommands", () => {
  it("gives the primary command and all commands of a state with a primary", () => {
    expect(expectedStateCommands("workspace_ready")).toEqual({
      primary: "plan",
      commands: ["plan", "update-branch", "abort"],
    });
  });

  it("gives no primary command for a state with two choices", () => {
    expect(expectedStateCommands("awaiting_plan_review")).toEqual({
      commands: ["refine", "approve", "update-branch", "abort"],
    });
  });

  it("gives the publication and landing choices for an accepted task", () => {
    expect(expectedStateCommands("accepted")).toEqual({
      commands: ["merge", "push", "mark-landed", "update-branch", "reopen", "abort"],
    });
  });

  it("offers reopen for a pushed task", () => {
    expect(expectedStateCommands("pushed")).toEqual({
      commands: ["open-pr", "mark-landed", "update-branch", "reopen", "abort"],
    });
  });

  it("offers merge for a peer-review task without a primary command", () => {
    expect(expectedStateCommands("in_peer_review")).toEqual({
      commands: ["merge", "mark-landed", "update-branch", "reopen", "abort"],
    });
  });

  it("lists open-pr before landing for a pushed task", () => {
    expect(expectedShowLines("pushed", "codeguru42/tasker#5")).toBe(
      "commands: tasker task open-pr codeguru42/tasker#5, tasker task mark-landed codeguru42/tasker#5, tasker task update-branch codeguru42/tasker#5, tasker task reopen codeguru42/tasker#5, tasker task abort codeguru42/tasker#5\n",
    );
  });

  it("gives nothing for a terminal state", () => {
    expect(expectedStateCommands("finished")).toBeUndefined();
  });
});

describe("expectedShowLines", () => {
  const key = "codeguru42/tasker#5";

  it("gives the next and also lines for a state with a primary command", () => {
    expect(expectedShowLines("workspace_ready", key)).toBe(
      "next: tasker task plan codeguru42/tasker#5\nalso: tasker task update-branch codeguru42/tasker#5, tasker task abort codeguru42/tasker#5\n",
    );
  });

  it("gives one commands line for a state with no primary command", () => {
    expect(expectedShowLines("awaiting_plan_review", key)).toBe(
      "commands: tasker task refine codeguru42/tasker#5, tasker task approve codeguru42/tasker#5, tasker task update-branch codeguru42/tasker#5, tasker task abort codeguru42/tasker#5\n",
    );
  });

  it("gives an empty string for a terminal state", () => {
    expect(expectedShowLines("finished", key)).toBe("");
  });
});

describe("wrongStateError", () => {
  const key = "codeguru42/tasker#5";

  it("gives the old text and the next sentence for a state with a primary command", () => {
    expect(wrongStateError("workspace_ready", key, "execute", "approved")).toBe(
      "the task of codeguru42/tasker#5 is in workspace_ready; tasker task execute needs approved. next: tasker task plan codeguru42/tasker#5 (also: tasker task update-branch codeguru42/tasker#5, tasker task abort codeguru42/tasker#5)",
    );
  });

  it("gives the commands sentence for a state with no primary command", () => {
    expect(wrongStateError("awaiting_plan_review", key, "execute", "approved")).toBe(
      "the task of codeguru42/tasker#5 is in awaiting_plan_review; tasker task execute needs approved. commands: tasker task refine codeguru42/tasker#5, tasker task approve codeguru42/tasker#5, tasker task update-branch codeguru42/tasker#5, tasker task abort codeguru42/tasker#5",
    );
  });

  it("gives only the old text for a terminal state", () => {
    expect(wrongStateError("finished", key, "finish", "landed or cleanup_failed")).toBe(
      "the task of codeguru42/tasker#5 is in finished; tasker task finish needs landed or cleanup_failed",
    );
  });
});
