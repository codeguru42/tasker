import { mkdtempSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import {
  closeHerdrQuestionPane,
  openHerdrQuestionPane,
  reuseHerdrQuestionPane,
  sendHerdrPaneMessage,
  showHerdrQuestionNotification,
  type JudgeFirstReply,
} from "../../src/herdr/question-panes.js";
import { readArgLog, writeFakeCommand, logLine } from "../helpers/fake-commands.js";
import { fakeHerdr, type HerdrAnswer, herdrErrorJson, sessionStartFailure } from "../helpers/herdr.js";
import { useProcessEnv } from "../helpers/temp.js";
import { shellQuote } from "../../src/shell-quote.js";

function answer(args: string[], stdout = "", stderr = "", exitCode = 0): HerdrAnswer {
  return { args, stdout, stderr, exitCode };
}

function setup(answers: HerdrAnswer[]) {
  const dir = mkdtempSync(".question-pane-test-");
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const herdr = fakeHerdr(dir, answers);
  const binDir = join(dir, "bin");
  const herdrPath = join(binDir, "herdr");
  const queuedHerdrPath = join(binDir, "herdr-queued");
  renameSync(herdrPath, queuedHerdrPath);
  const traceLog = join(dir, "trace.log");
  const timeoutLog = join(dir, "timeout.log");
  writeFakeCommand(binDir, "herdr", `${logLine(traceLog, ["'herdr'"])}\nexec ${shellQuote(queuedHerdrPath)} "$@"`);
  writeFakeCommand(binDir, "timeout", `${logLine(traceLog, ["'timeout'"])}\n${logLine(timeoutLog)}`);
  useProcessEnv({ PATH: binDir });
  return {
    herdr,
    timeoutLog,
    timeoutCalls: () => readArgLog(timeoutLog),
    traceCalls: () => readArgLog(traceLog),
  };
}

const judgeFirst: JudgeFirstReply = async ({ paneId, attempt, screen }) => {
  expect({ paneId, attempt, screen }).toEqual({ paneId: "q-pane", attempt: 1, screen: "first reply" });
  return true;
};

describe("shared herdr question-pane operations", () => {
  it("opens a pane, starts the agent, and proves its first reply", async () => {
    const trace = setup([
      answer(
        ["pane", "split", "owner-pane", "--direction", "right", "--cwd", "/repo"],
        JSON.stringify({ result: { pane: { pane_id: "q-pane" } } }),
      ),
      answer([
        "agent",
        "start",
        "opener",
        "--kind",
        "pi",
        "--pane",
        "q-pane",
        "--",
        "--name",
        "opener",
        "prompt line one prompt line two",
      ]),
      answer(["pane", "read", "q-pane"], "first reply"),
    ]);

    const result = await openHerdrQuestionPane(
      {
        ownerPaneId: "owner-pane",
        cwd: "/repo",
        agentName: "opener",
        kind: "pi",
        args: ["--name", "opener"],
        prompt: "prompt line one\nprompt line two",
      },
      judgeFirst,
    );

    expect(result.paneId).toBe("q-pane");
    expect(trace.herdr.calls()).toEqual([
      ["pane", "split", "owner-pane", "--direction", "right", "--cwd", "/repo"],
      [
        "agent",
        "start",
        "opener",
        "--kind",
        "pi",
        "--pane",
        "q-pane",
        "--",
        "--name",
        "opener",
        "prompt line one prompt line two",
      ],
      ["pane", "read", "q-pane"],
    ]);
    expect(trace.timeoutCalls()).toEqual([]);
    expect(trace.traceCalls()).toEqual([
      ["herdr", "pane", "split", "owner-pane", "--direction", "right", "--cwd", "/repo"],
      [
        "herdr",
        "agent",
        "start",
        "opener",
        "--kind",
        "pi",
        "--pane",
        "q-pane",
        "--",
        "--name",
        "opener",
        "prompt line one prompt line two",
      ],
      ["herdr", "pane", "read", "q-pane"],
    ]);
  });

  it("reports a non-object pane split response with its captured output", async () => {
    const stdout = "[]";
    const trace = setup([answer(["pane", "split", "owner-pane", "--direction", "right", "--cwd", "/repo"], stdout)]);

    await expect(
      openHerdrQuestionPane(
        {
          ownerPaneId: "owner-pane",
          cwd: "/repo",
          agentName: "opener",
          kind: "pi",
          args: [],
          prompt: "session prompt",
        },
        async () => true,
      ),
    ).rejects.toMatchObject({
      code: "invalid_json",
      command: "pane split owner-pane --direction right --cwd /repo",
      stage: "split question pane",
      stdout,
      stderr: "",
    });
    expect(trace.herdr.calls()).toEqual([["pane", "split", "owner-pane", "--direction", "right", "--cwd", "/repo"]]);
  });

  it("sends a message with one-second wait and enter", async () => {
    const trace = setup([
      answer(["pane", "send-text", "q-pane", "QUESTION q-1: Please review this."]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
    ]);

    await sendHerdrPaneMessage({ paneId: "q-pane", text: "QUESTION q-1: Please review this." });

    expect(trace.herdr.calls()).toEqual([
      ["pane", "send-text", "q-pane", "QUESTION q-1: Please review this."],
      ["pane", "send-keys", "q-pane", "enter"],
    ]);
    expect(trace.timeoutCalls()).toEqual([["20", "bash", "-c", "sleep 1"]]);
  });

  it("stops a send when the first herdr command fails", async () => {
    const trace = setup([answer(["pane", "send-text", "q-pane", "body"], "", "denied", 1)]);

    await expect(sendHerdrPaneMessage({ paneId: "q-pane", text: "body" })).rejects.toThrow();
    expect(trace.herdr.calls()).toHaveLength(1);
    expect(trace.timeoutCalls()).toEqual([]);
  });

  it("closes a pane when herdr returns a parsed pane_not_found code", async () => {
    const trace = setup([answer(["pane", "close", "q-pane"], "", herdrErrorJson("pane_not_found", "gone"), 1)]);

    await expect(closeHerdrQuestionPane("q-pane")).resolves.toBeUndefined();
    expect(trace.herdr.calls()).toEqual([["pane", "close", "q-pane"]]);
  });

  it("does not treat plain text that mentions pane_not_found as a parsed code", async () => {
    const trace = setup([answer(["pane", "close", "q-pane"], "", "pane_not_found", 1)]);

    await expect(closeHerdrQuestionPane("q-pane")).rejects.toThrow();
    expect(trace.herdr.calls()).toEqual([["pane", "close", "q-pane"]]);
  });

  it("passes the complete notification text as one argument", async () => {
    const trace = setup([
      answer(["notification", "show", "planner asks about q-1: Review this now!", "--sound", "request"]),
    ]);

    await showHerdrQuestionNotification({ title: "planner asks about q-1: Review this now!" });

    expect(trace.herdr.calls()).toEqual([
      ["notification", "show", "planner asks about q-1: Review this now!", "--sound", "request"],
    ]);
  });

  it("requires the exact notification argument order", async () => {
    const trace = setup([answer(["notification", "show", "notice", "--sound", "request"])]);

    await showHerdrQuestionNotification({ title: "notice" });

    expect(trace.herdr.calls()[0]).toEqual(["notification", "show", "notice", "--sound", "request"]);
  });

  it("refuses reuse when the old agent is blocked", async () => {
    const trace = setup([
      answer(
        ["agent", "wait", "q-pane", "--timeout", "600000"],
        JSON.stringify({ result: { agent: { agent_status: "blocked" } } }),
      ),
    ]);

    await expect(
      reuseHerdrQuestionPane({ paneId: "q-pane", prompt: "new prompt" }, async () => true),
    ).rejects.toThrow();
    expect(trace.herdr.calls()).toHaveLength(1);
    expect(trace.timeoutCalls()).toEqual([]);
  });

  it("clears an idle agent, waits for a new session, and submits the new prompt", async () => {
    const trace = setup([
      answer(
        ["agent", "wait", "q-pane", "--timeout", "600000"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(["pane", "send-text", "q-pane", "/clear"]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-new" } } } }),
      ),
      answer(["pane", "send-text", "q-pane", "the new prompt"]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
      answer(["pane", "read", "q-pane"], "first reply"),
    ]);

    const result = await reuseHerdrQuestionPane({ paneId: "q-pane", prompt: "the new prompt" }, judgeFirst);

    expect(result.paneId).toBe("q-pane");
    expect(trace.herdr.calls()).toEqual([
      ["agent", "wait", "q-pane", "--timeout", "600000"],
      ["agent", "get", "q-pane"],
      ["pane", "send-text", "q-pane", "/clear"],
      ["pane", "send-keys", "q-pane", "enter"],
      ["agent", "get", "q-pane"],
      ["pane", "send-text", "q-pane", "the new prompt"],
      ["pane", "send-keys", "q-pane", "enter"],
      ["pane", "read", "q-pane"],
    ]);
    expect(trace.timeoutCalls()).toEqual([
      ["20", "bash", "-c", "sleep 1"],
      ["20", "bash", "-c", "sleep 1"],
    ]);
  });

  it("reads after clear at once and waits through a missing value and a busy new session", async () => {
    const trace = setup([
      answer(
        ["agent", "wait", "q-pane", "--timeout", "600000"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(["pane", "send-text", "q-pane", "/clear"]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
      answer(["agent", "get", "q-pane"], JSON.stringify({ result: { agent: { agent_status: "idle" } } })),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "busy", agent_session: { value: "session-new" } } } }),
      ),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-new" } } } }),
      ),
      answer(["pane", "send-text", "q-pane", "the new prompt"]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
      answer(["pane", "read", "q-pane"], "first reply"),
    ]);

    const result = await reuseHerdrQuestionPane({ paneId: "q-pane", prompt: "the new prompt" }, judgeFirst);

    expect(result.paneId).toBe("q-pane");
    expect(trace.traceCalls()).toEqual([
      ["herdr", "agent", "wait", "q-pane", "--timeout", "600000"],
      ["herdr", "agent", "get", "q-pane"],
      ["herdr", "pane", "send-text", "q-pane", "/clear"],
      ["timeout", "20", "bash", "-c", "sleep 1"],
      ["herdr", "pane", "send-keys", "q-pane", "enter"],
      ["herdr", "agent", "get", "q-pane"],
      ["timeout", "20", "bash", "-c", "sleep 10"],
      ["herdr", "agent", "get", "q-pane"],
      ["timeout", "20", "bash", "-c", "sleep 10"],
      ["herdr", "agent", "get", "q-pane"],
      ["herdr", "pane", "send-text", "q-pane", "the new prompt"],
      ["timeout", "20", "bash", "-c", "sleep 1"],
      ["herdr", "pane", "send-keys", "q-pane", "enter"],
      ["herdr", "pane", "read", "q-pane"],
    ]);
  });

  it("rejects a non-object session container on the first read after clear", async () => {
    const invalidResponse = JSON.stringify({
      result: { agent: { agent_status: "idle", agent_session: 42 } },
    });
    const trace = setup([
      answer(
        ["agent", "wait", "q-pane", "--timeout", "600000"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(["pane", "send-text", "q-pane", "/clear"]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
      ...Array.from({ length: 6 }, () => answer(["agent", "get", "q-pane"], invalidResponse)),
    ]);

    await expect(
      reuseHerdrQuestionPane({ paneId: "q-pane", prompt: "the new prompt" }, async () => true),
    ).rejects.toMatchObject({
      code: "invalid_field",
      message: expect.stringContaining("required field result.agent.agent_session is missing or invalid"),
      stdout: invalidResponse,
      paneId: "q-pane",
    });
    expect(trace.herdr.calls()).toEqual([
      ["agent", "wait", "q-pane", "--timeout", "600000"],
      ["agent", "get", "q-pane"],
      ["pane", "send-text", "q-pane", "/clear"],
      ["pane", "send-keys", "q-pane", "enter"],
      ["agent", "get", "q-pane"],
    ]);
    expect(trace.herdr.calls()).not.toContainEqual(["pane", "send-text", "q-pane", "the new prompt"]);
    expect(trace.timeoutCalls()).toEqual([["20", "bash", "-c", "sleep 1"]]);
  });

  it("stops after six valid reads without a ready new session", async () => {
    const statuses = ["busy", "idle", "busy", "done", "idle", "busy"];
    const answers = [
      answer(
        ["agent", "wait", "q-pane", "--timeout", "600000"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(["pane", "send-text", "q-pane", "/clear"]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
      ...statuses.map((status, index) => {
        const sessionValue = index === 2 ? "session-new" : index === 1 || index === 4 ? "session-old" : undefined;
        return answer(
          ["agent", "get", "q-pane"],
          JSON.stringify({
            result: {
              agent: {
                agent_status: status,
                ...(sessionValue === undefined ? {} : { agent_session: { value: sessionValue } }),
              },
            },
          }),
        );
      }),
    ];
    const trace = setup(answers);

    const caught = await reuseHerdrQuestionPane({ paneId: "q-pane", prompt: "the new prompt" }, async () => true).then(
      () => undefined,
      (error: unknown) => error as { code?: string; paneId?: string; readsAfterClear?: unknown[] },
    );

    expect(caught).toMatchObject({
      code: "session_not_ready",
      paneId: "q-pane",
      message: expect.stringContaining("busy"),
    });
    expect(caught?.readsAfterClear).toEqual([
      { attempt: 1, sessionValue: undefined, status: "busy" },
      { attempt: 2, sessionValue: "session-old", status: "idle" },
      { attempt: 3, sessionValue: "session-new", status: "busy" },
      { attempt: 4, sessionValue: undefined, status: "done" },
      { attempt: 5, sessionValue: "session-old", status: "idle" },
      { attempt: 6, sessionValue: undefined, status: "busy" },
    ]);
    expect(trace.herdr.calls()).toEqual([
      ["agent", "wait", "q-pane", "--timeout", "600000"],
      ["agent", "get", "q-pane"],
      ["pane", "send-text", "q-pane", "/clear"],
      ["pane", "send-keys", "q-pane", "enter"],
      ...Array.from({ length: 6 }, () => ["agent", "get", "q-pane"]),
    ]);
    expect(trace.herdr.calls()).not.toContainEqual(["pane", "send-text", "q-pane", "the new prompt"]);
    expect(trace.timeoutCalls()).toEqual([
      ["20", "bash", "-c", "sleep 1"],
      ["20", "bash", "-c", "sleep 10"],
      ["20", "bash", "-c", "sleep 10"],
      ["20", "bash", "-c", "sleep 10"],
      ["20", "bash", "-c", "sleep 10"],
      ["20", "bash", "-c", "sleep 10"],
    ]);
  });

  it("reports missing and old values when six reads show no new session", async () => {
    const trace = setup([
      answer(
        ["agent", "wait", "q-pane", "--timeout", "600000"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(["pane", "send-text", "q-pane", "/clear"]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
      ...Array.from({ length: 6 }, (_, index) =>
        answer(
          ["agent", "get", "q-pane"],
          JSON.stringify({
            result: {
              agent: {
                agent_status: "idle",
                ...(index % 2 === 0 ? {} : { agent_session: { value: "session-old" } }),
              },
            },
          }),
        ),
      ),
    ]);

    const caught = await reuseHerdrQuestionPane({ paneId: "q-pane", prompt: "the new prompt" }, async () => true).then(
      () => undefined,
      (error: unknown) => error as { code?: string; message?: string; readsAfterClear?: unknown[] },
    );

    expect(caught).toMatchObject({
      code: "session_not_changed",
      message: expect.stringMatching(/no session value.*old session value/s),
    });
    expect(caught?.readsAfterClear).toEqual([
      { attempt: 1, sessionValue: undefined, status: "idle" },
      { attempt: 2, sessionValue: "session-old", status: "idle" },
      { attempt: 3, sessionValue: undefined, status: "idle" },
      { attempt: 4, sessionValue: "session-old", status: "idle" },
      { attempt: 5, sessionValue: undefined, status: "idle" },
      { attempt: 6, sessionValue: "session-old", status: "idle" },
    ]);
    expect(trace.herdr.calls()).toHaveLength(10);
  });

  it("stops after a blocked read following clear", async () => {
    const trace = setup([
      answer(
        ["agent", "wait", "q-pane", "--timeout", "600000"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(["pane", "send-text", "q-pane", "/clear"]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "blocked", agent_session: { value: "session-new" } } } }),
      ),
    ]);

    await expect(
      reuseHerdrQuestionPane({ paneId: "q-pane", prompt: "the new prompt" }, async () => true),
    ).rejects.toMatchObject({ code: "agent_blocked", paneId: "q-pane" });
    expect(trace.herdr.calls()).toEqual([
      ["agent", "wait", "q-pane", "--timeout", "600000"],
      ["agent", "get", "q-pane"],
      ["pane", "send-text", "q-pane", "/clear"],
      ["pane", "send-keys", "q-pane", "enter"],
      ["agent", "get", "q-pane"],
    ]);
    expect(trace.herdr.calls()).not.toContainEqual(["pane", "send-text", "q-pane", "the new prompt"]);
    expect(trace.timeoutCalls()).toEqual([["20", "bash", "-c", "sleep 1"]]);
  });

  it.each([
    ["failed", answer(["agent", "get", "q-pane"], "", "denied", 1)],
    ["malformed", answer(["agent", "get", "q-pane"], "not json")],
  ])("stops after a %s read following clear", async (_case, afterClear) => {
    const trace = setup([
      answer(
        ["agent", "wait", "q-pane", "--timeout", "600000"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(["pane", "send-text", "q-pane", "/clear"]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
      afterClear,
    ]);

    await expect(
      reuseHerdrQuestionPane({ paneId: "q-pane", prompt: "the new prompt" }, async () => true),
    ).rejects.toThrow();
    expect(trace.herdr.calls()).toEqual([
      ["agent", "wait", "q-pane", "--timeout", "600000"],
      ["agent", "get", "q-pane"],
      ["pane", "send-text", "q-pane", "/clear"],
      ["pane", "send-keys", "q-pane", "enter"],
      ["agent", "get", "q-pane"],
    ]);
    expect(trace.herdr.calls()).not.toContainEqual(["pane", "send-text", "q-pane", "the new prompt"]);
    expect(trace.timeoutCalls()).toEqual([["20", "bash", "-c", "sleep 1"]]);
  });

  it("carries clear state through a first-reply proof failure", async () => {
    const trace = setup([
      answer(
        ["agent", "wait", "q-pane", "--timeout", "600000"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-old" } } } }),
      ),
      answer(["pane", "send-text", "q-pane", "/clear"]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
      answer(
        ["agent", "get", "q-pane"],
        JSON.stringify({ result: { agent: { agent_status: "idle", agent_session: { value: "session-new" } } } }),
      ),
      answer(["pane", "send-text", "q-pane", "the new prompt"]),
      answer(["pane", "send-keys", "q-pane", "enter"]),
      ...Array.from({ length: 6 }, () => answer(["pane", "read", "q-pane"], "no reply")),
    ]);
    const caught = await reuseHerdrQuestionPane({ paneId: "q-pane", prompt: "the new prompt" }, async () => false).then(
      () => undefined,
      (error: unknown) => error as Record<string, unknown>,
    );

    expect(caught).toMatchObject({
      code: "first_reply_not_proved",
      paneId: "q-pane",
      oldSessionValue: "session-old",
      newSessionValue: "session-new",
      readsAfterClear: [{ attempt: 1, sessionValue: "session-new", status: "idle" }],
    });
    const callTrace = trace.traceCalls();
    const lastEnter = callTrace.reduce<number>(
      (last, call, index) =>
        call[0] === "herdr" && call[1] === "pane" && call[2] === "send-keys" && call[4] === "enter" ? index : last,
      -1,
    );
    expect(lastEnter).toBeGreaterThanOrEqual(0);
    expect(callTrace.slice(lastEnter + 1)).toEqual([
      ["herdr", "pane", "read", "q-pane"],
      ["timeout", "20", "bash", "-c", "sleep 10"],
      ["herdr", "pane", "read", "q-pane"],
      ["timeout", "20", "bash", "-c", "sleep 10"],
      ["herdr", "pane", "read", "q-pane"],
      ["timeout", "20", "bash", "-c", "sleep 10"],
      ["herdr", "pane", "read", "q-pane"],
      ["timeout", "20", "bash", "-c", "sleep 10"],
      ["herdr", "pane", "read", "q-pane"],
      ["timeout", "20", "bash", "-c", "sleep 10"],
      ["herdr", "pane", "read", "q-pane"],
    ]);
    expect(trace.timeoutCalls()).toEqual([
      ["20", "bash", "-c", "sleep 1"],
      ["20", "bash", "-c", "sleep 1"],
      ...Array.from({ length: 5 }, () => ["20", "bash", "-c", "sleep 10"]),
    ]);
  });

  it("keeps the start error when an open pane fails first-reply proof", async () => {
    const startError = herdrErrorJson("agent_name_not_found", "named agent is missing");
    const trace = setup([
      answer(
        ["pane", "split", "owner-pane", "--direction", "right", "--cwd", "/repo"],
        JSON.stringify({ result: { pane: { pane_id: "q-pane" } } }),
      ),
      answer(
        ["agent", "start", "opener", "--kind", "pi", "--pane", "q-pane", "--", "session prompt"],
        "",
        startError,
        1,
      ),
      ...Array.from({ length: 6 }, () => answer(["pane", "read", "q-pane"], "no reply")),
    ]);

    await expect(
      openHerdrQuestionPane(
        {
          ownerPaneId: "owner-pane",
          cwd: "/repo",
          agentName: "opener",
          kind: "pi",
          args: [],
          prompt: "session prompt",
        },
        async () => false,
      ),
    ).rejects.toMatchObject({
      paneId: "q-pane",
      startError: {
        code: "agent_name_not_found",
        message: "named agent is missing",
        command: "agent start opener --kind pi --pane q-pane -- <text>",
      },
    });
    expect(trace.herdr.calls()).toEqual([
      ["pane", "split", "owner-pane", "--direction", "right", "--cwd", "/repo"],
      ["agent", "start", "opener", "--kind", "pi", "--pane", "q-pane", "--", "session prompt"],
      ...Array.from({ length: 6 }, () => ["pane", "read", "q-pane"]),
    ]);
    expect(trace.timeoutCalls()).toEqual(Array.from({ length: 5 }, () => ["20", "bash", "-c", "sleep 10"]));
  });

  it("rejects close failures with a code other than pane_not_found", async () => {
    const trace = setup([
      answer(["pane", "close", "q-pane"], "", JSON.stringify({ code: "unknown", message: "failure" }), 1),
    ]);

    await expect(closeHerdrQuestionPane("q-pane")).rejects.toThrow();
    expect(trace.herdr.calls()).toHaveLength(1);
  });
});

describe("the start of a session in openHerdrQuestionPane", () => {
  const SPLIT = ["pane", "split", "owner-pane", "--direction", "right", "--cwd", "/repo"];
  const GET = ["agent", "get", "q-pane"];
  const READ = ["pane", "read", "q-pane"];
  const TIMEOUT_TEXT = "timed out waiting for agent startup";
  const startCall = (kind: string) => [
    ...["agent", "start", "question-x", "--kind", kind, "--pane", "q-pane"],
    ...["--", "session prompt"],
  ];
  const startCommand = (kind: string) => `agent start question-x --kind ${kind} --pane q-pane -- <text>`;

  // Opens a question pane. start is the output of herdr for the session start, and later holds the answers after it.
  function open(kind: string, start: Omit<HerdrAnswer, "args">, later: HerdrAnswer[]) {
    const { herdr } = setup([
      answer(SPLIT, JSON.stringify({ result: { pane: { pane_id: "q-pane" } } })),
      { args: startCall(kind), ...start },
      ...later,
    ]);
    const opened = openHerdrQuestionPane(
      { ownerPaneId: "owner-pane", cwd: "/repo", agentName: "question-x", kind, args: [], prompt: "session prompt" },
      judgeFirst,
    );
    return { opened, herdr };
  }

  // The start errors after which a codex session can run.
  const KNOWN_START_ERRORS = [
    { name: "timeout as JSON", start: sessionStartFailure("timeout"), code: "timeout", message: "the start failed" },
    {
      name: "agent_name_not_found as JSON",
      start: sessionStartFailure("agent_name_not_found"),
      code: "agent_name_not_found",
      message: "the start failed",
    },
    {
      name: "the timeout as plain text",
      start: { stdout: TIMEOUT_TEXT, exitCode: 1 },
      code: "timeout",
      message: TIMEOUT_TEXT,
    },
  ];

  it.each(KNOWN_START_ERRORS)("finds a codex session after $name", async ({ start, code, message }) => {
    const agent = JSON.stringify({ result: { agent: { agent_status: "idle" } } });
    const { opened, herdr } = open("codex", start, [answer(GET, agent), answer(READ, "first reply")]);

    expect(await opened).toMatchObject({
      paneId: "q-pane",
      proof: { attempt: 1, screen: "first reply" },
      report: { startError: { code, message, command: startCommand("codex") } },
    });
    expect(herdr.calls()).toEqual([SPLIT, startCall("codex"), GET, READ]);
  });

  it.each(KNOWN_START_ERRORS)("fails when no codex session runs after $name", async ({ start, code, message }) => {
    const noAgent = answer(GET, "", herdrErrorJson("agent_not_found", "no agent in the pane"), 1);
    const { opened, herdr } = open("codex", start, [noAgent]);

    await expect(opened).rejects.toMatchObject({
      paneId: "q-pane",
      startError: { code, message, command: startCommand("codex") },
      commandResults: [
        { command: SPLIT.join(" "), exitCode: 0 },
        { command: startCommand("codex"), exitCode: 1 },
        { command: GET.join(" "), exitCode: 1 },
      ],
    });
    expect(herdr.calls()).toEqual([SPLIT, startCall("codex"), GET]);
  });

  it.each([
    {
      name: "the code agent_not_ready",
      start: sessionStartFailure("agent_not_ready"),
      code: "agent_not_ready",
    },
    { name: "a plain text with no code", start: { stderr: "denied", exitCode: 1 }, code: "unknown" },
  ])("fails at once for a codex session after $name", async ({ start, code }) => {
    const { opened, herdr } = open("codex", start, []);

    await expect(opened).rejects.toMatchObject({
      paneId: "q-pane",
      startError: { code, command: startCommand("codex") },
    });
    expect(herdr.calls()).toEqual([SPLIT, startCall("codex")]);
  });

  it("reads no agent after a good start of a codex session", async () => {
    const { opened, herdr } = open("codex", {}, [answer(READ, "first reply")]);

    expect((await opened).report.startError).toBeUndefined();
    expect(herdr.calls()).toEqual([SPLIT, startCall("codex"), READ]);
  });

  it.each([
    { kind: "claude", name: "timeout as JSON", start: sessionStartFailure("timeout"), code: "timeout" },
    { kind: "pi", name: "timeout as JSON", start: sessionStartFailure("timeout"), code: "timeout" },
    { kind: "claude", name: "a plain text with no code", start: { stderr: "denied", exitCode: 1 }, code: "unknown" },
    { kind: "pi", name: "a plain text with no code", start: { stderr: "denied", exitCode: 1 }, code: "unknown" },
    {
      kind: "claude",
      name: "the timeout as plain text",
      start: { stdout: TIMEOUT_TEXT, exitCode: 1 },
      code: "timeout",
    },
  ])("reads the pane and no agent for a $kind session after $name", async ({ kind, start, code }) => {
    const { opened, herdr } = open(kind, start, [answer(READ, "first reply")]);

    expect((await opened).report.startError?.code).toBe(code);
    expect(herdr.calls()).toEqual([SPLIT, startCall(kind), READ]);
  });
});
