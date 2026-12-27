import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { buildHerdrAgentStartArgs } from "../../src/herdr/command.js";
import {
  closeOwnHerdrTab,
  herdrTabOfPane,
  openHerdrTab,
  startHerdrSession,
  startHerdrSessionWithScreen,
  waitForHerdrSessionName,
} from "../../src/herdr/tabs.js";
import { fakeHerdr, type HerdrAnswer, herdrErrorJson } from "../helpers/herdr.js";
import { useProcessEnv } from "../helpers/temp.js";

const streamProbe = vi.hoisted(() => ({
  pathSeen: "",
  bytesRead: 0,
  closed: false,
  onClose: null as (() => void) | null,
}));

vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  return {
    ...fs,
    createReadStream: (...args: Parameters<typeof fs.createReadStream>) => {
      const stream = fs.createReadStream(...args);
      streamProbe.pathSeen = String(args[0]);
      stream.on("close", () => {
        streamProbe.bytesRead = stream.bytesRead;
        streamProbe.closed = true;
        streamProbe.onClose?.();
      });
      return stream;
    },
  };
});

function command(args: string[], stdout = "", stderr = "", exitCode = 0): HerdrAnswer {
  return { args, stdout, stderr, exitCode };
}

function worktreeTempDir(): string {
  const dir = mkdtempSync(".tabs-test-");
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function setup(answers: HerdrAnswer[]) {
  const dir = worktreeTempDir();
  const herdr = fakeHerdr(dir, answers);
  useProcessEnv({ PATH: herdr.env.PATH });
  return { ...herdr, dir };
}

describe("shared herdr tab operations", () => {
  it("opens a tab and returns its tab and pane IDs", async () => {
    const herdr = setup([
      command(
        ["tab", "create", "--workspace", "ws-1", "--cwd", "/repo", "--label", "plan", "--no-focus"],
        JSON.stringify({ result: { tab: { tab_id: "t-1" }, root_pane: { pane_id: "p-1" } } }),
      ),
    ]);

    await expect(openHerdrTab({ workspaceId: "ws-1", cwd: "/repo", label: "plan" })).resolves.toEqual({
      tabId: "t-1",
      paneId: "p-1",
    });
    expect(herdr.calls()).toHaveLength(1);
  });

  it.each(["tab", "pane"])("rejects a create result without its %s ID", async (missing) => {
    const result = { tab: { tab_id: "t-1" }, root_pane: { pane_id: "p-1" } };
    if (missing === "tab") delete (result.tab as { tab_id?: string }).tab_id;
    else delete (result.root_pane as { pane_id?: string }).pane_id;
    setup([
      command(
        ["tab", "create", "--workspace", "ws", "--cwd", "/repo", "--label", "x", "--no-focus"],
        JSON.stringify({ result }),
      ),
    ]);

    await expect(openHerdrTab({ workspaceId: "ws", cwd: "/repo", label: "x" })).rejects.toThrow();
  });

  it("rejects a non-object tab create response with the captured output", async () => {
    const stdout = "null";
    const herdr = setup([
      command(["tab", "create", "--workspace", "ws", "--cwd", "/repo", "--label", "x", "--no-focus"], stdout),
    ]);

    await expect(openHerdrTab({ workspaceId: "ws", cwd: "/repo", label: "x" })).rejects.toMatchObject({
      code: "invalid_json",
      command: "tab create --workspace ws --cwd /repo --label x --no-focus",
      stage: "open tab",
      stdout,
      stderr: "",
      exitCode: 0,
    });
    expect(herdr.calls()).toHaveLength(1);
  });

  it("prefers a parsable stderr error code over stdout", async () => {
    const stderr = herdrErrorJson("agent_name_not_found", "unknown agent");
    const stdout = JSON.stringify({ code: "other", message: "different" });
    const herdr = setup([
      command(["agent", "start", "a", "--kind", "pi", "--pane", "p", "--", "--x", "one two"], stdout, stderr, 1),
      command(["pane", "read", "p"], "sample screen"),
    ]);

    await expect(
      startHerdrSessionWithScreen({ agentName: "a", kind: "pi", paneId: "p", args: ["--x"], prompt: "one\ntwo" }),
    ).resolves.toEqual({
      status: "known-error",
      code: "agent_name_not_found",
      error: "unknown agent",
      screen: "sample screen",
    });
    expect(herdr.calls().map((call) => call.slice(0, 3))).toEqual([
      ["agent", "start", "a"],
      ["pane", "read", "p"],
    ]);
    expect(herdr.calls()[0]).toEqual(["agent", "start", "a", "--kind", "pi", "--pane", "p", "--", "--x", "one two"]);
  });

  it.each([
    {
      name: "agent_name_not_found",
      stdout: "",
      stderr: herdrErrorJson("agent_name_not_found", "unknown agent"),
      details: { code: "agent_name_not_found", message: "unknown agent" },
    },
    {
      name: "timeout",
      stdout: "",
      stderr: herdrErrorJson("timeout", "the agent did not start"),
      details: { code: "timeout", message: "the agent did not start" },
    },
    {
      name: "the plain timeout text",
      stdout: "timed out waiting for agent startup",
      stderr: "",
      details: { code: "timeout", message: "timed out waiting for agent startup" },
    },
  ])("rejects with the start error and reads no pane for $name", async ({ stdout, stderr, details }) => {
    const startArgs = ["agent", "start", "a", "--kind", "pi", "--pane", "p", "--", "hello"];
    const herdr = setup([command(startArgs, stdout, stderr, 1), command(["pane", "read", "p"], "screen")]);

    await expect(
      startHerdrSession({ agentName: "a", kind: "pi", paneId: "p", args: [], prompt: "hello" }),
    ).rejects.toMatchObject({ details });
    expect(herdr.calls()).toEqual([startArgs]);
  });

  it("builds one start argument for a prompt with mixed line breaks and quotes", async () => {
    const prompt = 'first\r\nsecond\rthird\nfourth "quoted" \\\\ tail';

    expect(
      buildHerdrAgentStartArgs({
        agentName: "a",
        kind: "pi",
        paneId: "p",
        args: ["--model", "model name"],
        prompt,
      }),
    ).toEqual([
      "agent",
      "start",
      "a",
      "--kind",
      "pi",
      "--pane",
      "p",
      "--",
      "--model",
      "model name",
      'first second third fourth "quoted" \\\\ tail',
    ]);
  });

  it("reports a missing tab ID with the shared field error shape", async () => {
    const stdout = JSON.stringify({ result: { root_pane: { pane_id: "p-1" } } });
    setup([command(["tab", "create", "--workspace", "ws", "--cwd", "/repo", "--label", "x", "--no-focus"], stdout)]);

    let caught: unknown;
    try {
      await openHerdrTab({ workspaceId: "ws", cwd: "/repo", label: "x" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toMatchObject({ code: "invalid_field", stage: "open tab", stdout, exitCode: 0 });
    expect((caught as { command: string }).command).not.toMatch(/^herdr /);
    expect((caught as Error).message).toContain("required field result.tab.tab_id is missing or invalid");
  });

  it("reads a stdout timeout when stderr is malformed and recovers the pane", async () => {
    const herdr = setup([
      command(
        ["agent", "start", "a", "--kind", "pi", "--pane", "p", "--", "hello"],
        JSON.stringify({ code: "timeout", message: "timed out waiting for agent startup" }),
        "not json",
        1,
      ),
      command(["pane", "read", "p"], "screen"),
    ]);
    await expect(
      startHerdrSessionWithScreen({ agentName: "a", kind: "pi", paneId: "p", args: [], prompt: "hello" }),
    ).resolves.toMatchObject({ status: "known-error", code: "timeout", screen: "screen" });
    expect(herdr.calls()).toHaveLength(2);
  });

  it("recovers the pane for plain-text timeout output without JSON", async () => {
    const herdr = setup([
      command(
        ["agent", "start", "a", "--kind", "pi", "--pane", "p", "--", "hello"],
        "timed out waiting for agent startup",
        "",
        1,
      ),
      command(["pane", "read", "p"], "screen"),
    ]);
    await expect(
      startHerdrSessionWithScreen({ agentName: "a", kind: "pi", paneId: "p", args: [], prompt: "hello" }),
    ).resolves.toMatchObject({ status: "known-error", code: "timeout", screen: "screen" });
    expect(herdr.calls()).toHaveLength(2);
  });

  it("gives the tab that holds the pane", async () => {
    const herdr = setup([
      command(
        ["pane", "get", "w1:p3"],
        JSON.stringify({
          id: "cli:pane:get",
          result: { pane: { pane_id: "w1:p3", tab_id: "w1:t8", workspace_id: "w1" }, type: "pane_info" },
        }),
      ),
    ]);

    // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds herdrTabOfPane.
    await expect(herdrTabOfPane("w1:p3")).resolves.toBe("w1:t8");
    expect(herdr.calls()).toEqual([["pane", "get", "w1:p3"]]);
  });

  it("rejects a pane answer with no tab ID", async () => {
    setup([command(["pane", "get", "w1:p3"], JSON.stringify({ result: { pane: { pane_id: "w1:p3" } } }))]);

    // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds herdrTabOfPane.
    await expect(herdrTabOfPane("w1:p3")).rejects.toMatchObject({
      code: "invalid_field",
      command: "pane get w1:p3",
      stage: "read tab of pane",
      message: expect.stringContaining("result.pane.tab_id") as string,
    });
  });

  it("gives the herdr error when it cannot read the pane", async () => {
    setup([command(["pane", "get", "w1:p3"], "", herdrErrorJson("pane_not_found", "no such pane"), 1)]);

    // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds herdrTabOfPane.
    await expect(herdrTabOfPane("w1:p3")).rejects.toMatchObject({
      code: "pane_not_found",
      stage: "read tab of pane",
    });
  });

  it("closes only after identity and single-pane checks", async () => {
    const herdr = setup([
      command(
        ["agent", "list"],
        JSON.stringify({ result: { agents: [{ terminal_title_stripped: "planner", tab_id: "t", pane_id: "p" }] } }),
      ),
      command(["tab", "get", "t"], JSON.stringify({ result: { tab: { pane_count: 1 } } })),
      command(["tab", "close", "t"]),
    ]);
    await expect(closeOwnHerdrTab({ ownName: "planner", tabId: "t", paneId: "p" })).resolves.toBeUndefined();
    expect(herdr.calls().map((call) => call.slice(0, 2))).toEqual([
      ["agent", "list"],
      ["tab", "get"],
      ["tab", "close"],
    ]);
  });

  it.each([
    [
      "duplicate title",
      [
        { terminal_title_stripped: "planner", tab_id: "t", pane_id: "p" },
        { terminal_title_stripped: "planner", tab_id: "t", pane_id: "p" },
      ],
    ],
    ["stale IDs", [{ terminal_title_stripped: "planner", tab_id: "old", pane_id: "old" }]],
  ])("keeps the tab open for %s", async (_case, agents) => {
    const herdr = setup([command(["agent", "list"], JSON.stringify({ result: { agents } }))]);
    await expect(closeOwnHerdrTab({ ownName: "planner", tabId: "t", paneId: "p" })).rejects.toThrow();
    expect(herdr.calls()).toHaveLength(1);
  });

  it("keeps the tab open when pane count is not one", async () => {
    const herdr = setup([
      command(
        ["agent", "list"],
        JSON.stringify({ result: { agents: [{ terminal_title_stripped: "planner", tab_id: "t", pane_id: "p" }] } }),
      ),
      command(["tab", "get", "t"], JSON.stringify({ result: { tab: { pane_count: 2 } } })),
    ]);
    await expect(closeOwnHerdrTab({ ownName: "planner", tabId: "t", paneId: "p" })).rejects.toThrow();
    expect(herdr.calls()).toHaveLength(2);
  });

  it("stops tab close when the first agent list response is not an object", async () => {
    const stdout = "null";
    const herdr = setup([command(["agent", "list"], stdout)]);
    await expect(closeOwnHerdrTab({ ownName: "planner", tabId: "t", paneId: "p" })).rejects.toMatchObject({
      code: "invalid_json",
      command: "agent list",
      stage: "check own session identity",
      stdout,
    });
    expect(herdr.calls()).toEqual([["agent", "list"]]);
  });

  it("stops tab close when the tab get response is not an object", async () => {
    const stdout = "null";
    const herdr = setup([
      command(
        ["agent", "list"],
        JSON.stringify({ result: { agents: [{ terminal_title_stripped: "planner", tab_id: "t", pane_id: "p" }] } }),
      ),
      command(["tab", "get", "t"], stdout),
    ]);
    await expect(closeOwnHerdrTab({ ownName: "planner", tabId: "t", paneId: "p" })).rejects.toMatchObject({
      code: "invalid_json",
      command: "tab get t",
      stage: "check tab pane count",
      stdout,
    });
    expect(herdr.calls().map((call) => call.slice(0, 2))).toEqual([
      ["agent", "list"],
      ["tab", "get"],
    ]);
  });

  it("waits for a valid name record and rejects a wrong name", async () => {
    const dir = worktreeTempDir();
    const sessionPath = resolve(dir, "session.jsonl");
    const herdr = fakeHerdr(dir, [
      command(
        ["agent", "list"],
        JSON.stringify({ result: { agents: [{ pane_id: "p", agent_session: { value: sessionPath } }] } }),
      ),
    ]);
    useProcessEnv({ PATH: herdr.env.PATH });
    writeFileSync(sessionPath, '{"type":"session_info","name":"other"}\n');
    await expect(
      waitForHerdrSessionName({ paneId: "p", expectedName: "wanted", deadlineAt: Date.now() + 1_000 }),
    ).rejects.toThrow("expected wanted, found other");
    expect(herdr.calls()).toHaveLength(1);
  });

  it("parses a session record after non-JSON and ignores spacing around its type field", async () => {
    const dir = worktreeTempDir();
    const sessionPath = resolve(dir, "session.jsonl");
    const herdr = fakeHerdr(dir, [
      command(
        ["agent", "list"],
        JSON.stringify({ result: { agents: [{ pane_id: "p", agent_session: { value: sessionPath } }] } }),
      ),
    ]);
    useProcessEnv({ PATH: herdr.env.PATH });
    writeFileSync(sessionPath, 'not json\n{"type" : "session_info","name":"wanted"}\n');

    await expect(
      waitForHerdrSessionName({ paneId: "p", expectedName: "wanted", deadlineAt: Date.now() + 1_000 }),
    ).resolves.toBeUndefined();
    expect(herdr.calls()).toHaveLength(1);
  });

  it("rejects the first session record name even when a later record matches", async () => {
    const dir = worktreeTempDir();
    const sessionPath = resolve(dir, "session.jsonl");
    const herdr = fakeHerdr(dir, [
      command(
        ["agent", "list"],
        JSON.stringify({ result: { agents: [{ pane_id: "p", agent_session: { value: sessionPath } }] } }),
      ),
    ]);
    useProcessEnv({ PATH: herdr.env.PATH });
    writeFileSync(sessionPath, '{"type":"session_info","name":"other"}\n{"type":"session_info","name":"wanted"}\n');

    await expect(
      waitForHerdrSessionName({ paneId: "p", expectedName: "wanted", deadlineAt: Date.now() + 1_000 }),
    ).rejects.toThrow("expected wanted, found other");
    expect(herdr.calls()).toHaveLength(1);
  });

  it("stops name lookup when its agent list response is not an object", async () => {
    const stdout = "null";
    const herdr = setup([command(["agent", "list"], stdout)]);
    await expect(
      waitForHerdrSessionName({ paneId: "p", expectedName: "wanted", deadlineAt: Date.now() + 1_000 }),
    ).rejects.toMatchObject({
      code: "invalid_json",
      command: "agent list",
      stage: "read session name",
      stdout,
    });
    expect(herdr.calls()).toEqual([["agent", "list"]]);
  });

  it("rejects an expired deadline before it reads herdr", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const herdr = setup([command(["agent", "list"], JSON.stringify({ result: { agents: [] } }))]);

    try {
      await expect(
        waitForHerdrSessionName({ paneId: "p", expectedName: "wanted", deadlineAt: 10_000 }),
      ).rejects.toThrow("the session name did not appear before the deadline");
      expect(herdr.calls()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects a matching name returned at the deadline", async () => {
    const dir = worktreeTempDir();
    const sessionPath = resolve(dir, "session.jsonl");
    const herdr = fakeHerdr(dir, [
      command(
        ["agent", "list"],
        JSON.stringify({ result: { agents: [{ pane_id: "p", agent_session: { value: sessionPath } }] } }),
      ),
    ]);
    useProcessEnv({ PATH: herdr.env.PATH });
    const now = vi.spyOn(Date, "now").mockImplementation(() => (herdr.calls().length === 0 ? 10_000 : 11_000));
    writeFileSync(sessionPath, '{"type":"session_info","name":"wanted"}\n');

    try {
      await expect(
        waitForHerdrSessionName({ paneId: "p", expectedName: "wanted", deadlineAt: 11_000 }),
      ).rejects.toThrow("the session name did not appear before the deadline");
      expect(herdr.calls()).toHaveLength(1);
    } finally {
      now.mockRestore();
    }
  });

  it("stops after a pending read reaches the deadline", async () => {
    const herdr = setup([
      command(["agent", "list"], JSON.stringify({ result: { agents: [] } })),
      command(["agent", "list"], JSON.stringify({ result: { agents: [] } })),
    ]);
    const now = vi.spyOn(Date, "now").mockImplementation(() => (herdr.calls().length === 0 ? 10_000 : 11_000));

    try {
      await expect(
        waitForHerdrSessionName({ paneId: "p", expectedName: "wanted", deadlineAt: 11_000 }),
      ).rejects.toThrow("the session name did not appear before the deadline");
      expect(herdr.calls()).toHaveLength(1);
    } finally {
      now.mockRestore();
    }
  });

  it("stops reading the session file after the first session info line", async () => {
    const dir = worktreeTempDir();
    const sessionPath = resolve(dir, "session.jsonl");
    const contents = '{"type":"session_info","name":"wanted"}\n' + `${"x".repeat(2 * 1024 * 1024)}\n`;
    writeFileSync(sessionPath, contents);
    streamProbe.pathSeen = "";
    streamProbe.bytesRead = 0;
    streamProbe.closed = false;
    let resolveClosed!: () => void;
    const closed = new Promise<void>((resolve) => {
      resolveClosed = resolve;
    });
    streamProbe.onClose = resolveClosed;
    const list = fakeHerdr(dir, [
      command(
        ["agent", "list"],
        JSON.stringify({ result: { agents: [{ pane_id: "p", agent_session: { value: sessionPath } }] } }),
      ),
    ]);
    useProcessEnv({ PATH: list.env.PATH });
    const now = vi.spyOn(Date, "now").mockReturnValue(10_000);

    try {
      await expect(
        waitForHerdrSessionName({ paneId: "p", expectedName: "wanted", deadlineAt: 11_000 }),
      ).resolves.toBeUndefined();
      await closed;
      expect(streamProbe.pathSeen).toBe(sessionPath);
      expect(streamProbe.closed).toBe(true);
      expect(streamProbe.bytesRead).toBeLessThan(Buffer.byteLength(contents));
    } finally {
      now.mockRestore();
      streamProbe.onClose = null;
    }
  });
});
