import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { AssistantProviderId } from "../../src/assistant/provider.js";
import { commands } from "../../src/commands/index.js";
import { roleDatabasePath } from "../../src/store/layout.js";
import { runCommand } from "../helpers/cli.js";
import { completeSessions, sessionRole, useOneRepoConfig } from "../helpers/config.js";
import { type FakeAppServerOptions, useFakeCodexAppServer } from "../helpers/fake-codex-app-server.js";
import { withPlannerStoreAt } from "../helpers/planner-store.js";
import { roleDatabaseTables } from "../helpers/store.js";
import { useMissingFile, useProcessEnv } from "../helpers/temp.js";

const CODEX_ID = "019b2c11-7a52-7e10-9a3c-5f0d1e2b3c4d";
const SESSION_ID = "5d1c7a90-3f1e-4b57-8c55-2a6f7a0d9b11";
const OWN_NAME = "ticket-planner-m1 x y'z";
const GOOD_RESULT = { code: 0, out: `name: ${OWN_NAME}\ncodex id: ${CODEX_ID}\n`, err: "" };
const NOT_STORED =
  "The name is set and proved. The Codex ID is not stored. If the sandbox of Codex blocked the store, run this " +
  "command again through the automatic review. If not, or if it fails again, tell the user this error and go on " +
  "with the start.\n";

const WITH_SESSION_ID = ["--session-id", SESSION_ID];

// Runs the command in the shell of a Codex session with a fake app server.
async function nameSession(
  options: readonly string[] = [],
  {
    ownName = OWN_NAME,
    codexId = CODEX_ID,
    server = {},
  }: { ownName?: string; codexId?: string | null; server?: FakeAppServerOptions } = {},
) {
  const fake = useFakeCodexAppServer(server);
  useProcessEnv({ PATH: fake.binDir, CODEX_THREAD_ID: codexId ?? undefined });
  const result = await runCommand(commands, "name-codex-session", ownName, ...options);
  return { result, calls: fake.calls(), messages: fake.messages() };
}

// A configuration file and a data root with no role database.
function useRoles() {
  const { dataRoot } = useOneRepoConfig("codeguru42/tasker", { sessions: completeSessions() });
  const dbPath = roleDatabasePath(dataRoot);
  return {
    dbPath,
    rows: () => roleDatabaseTables(dbPath),
    // Stores an older session with no session ID, and then the session with SESSION_ID.
    seed: (provider: AssistantProviderId = "codex") =>
      withPlannerStoreAt(dataRoot, (store) => {
        const { model, effort, subagents } = sessionRole("ticket-planner", provider);
        const roleId = store.insertTicketPlanner({
          repoKey: "codeguru42/tasker",
          milestoneSlug: "m1",
          initialName: "M1",
          runNumber: 1,
          noMilestone: false,
          tabId: "w1:t2",
          paneId: "w1:p2",
          reportPaneId: null,
        });
        store.addRoleSession({
          roleId,
          tabId: "w1:t3",
          paneId: "w1:p3",
          reportPaneId: null,
          startValues: {
            sessionId: SESSION_ID,
            provider,
            model: String(model),
            effort: String(effort),
            config: {},
            subagents: subagents as Record<string, unknown>,
          },
        });
      }),
  };
}

describe("name-codex-session", () => {
  it("names the session with no configuration file and no role database", async () => {
    useProcessEnv({ TASKER_CONFIG: useMissingFile("tasker-name-codex-", "config.json") });

    const { result, messages } = await nameSession();

    expect(result).toEqual(GOOD_RESULT);
    expect(messages).toContainEqual(
      expect.objectContaining({ method: "thread/name/set", params: { threadId: CODEX_ID, name: OWN_NAME } }),
    );
  });

  it("stores the Codex ID in the row of --session-id and changes no other value", async () => {
    const { rows, seed } = useRoles();
    await seed();
    const before = rows();

    const { result } = await nameSession(WITH_SESSION_ID);

    expect(result).toEqual(GOOD_RESULT);
    const [older, session] = before.roleSessions;
    expect(session).toMatchObject({ session_id: SESSION_ID, provider_session_id: null });
    expect(rows()).toEqual({ ...before, roleSessions: [older, { ...session, provider_session_id: CODEX_ID }] });
  });

  it("changes no row without --session-id", async () => {
    const { rows, seed } = useRoles();
    await seed();
    const before = rows();

    const { result } = await nameSession();

    expect(result).toEqual(GOOD_RESULT);
    expect(rows()).toEqual(before);
  });

  it("gives the same output and the same row in a second run", async () => {
    const { rows, seed } = useRoles();
    await seed();
    const first = await nameSession(WITH_SESSION_ID);
    const between = rows();

    const second = await nameSession(WITH_SESSION_ID);

    expect([first.result, second.result]).toEqual([GOOD_RESULT, GOOD_RESULT]);
    expect(rows()).toEqual(between);
  });

  it.each([null, "", "  "])("stops before the app server for the CODEX_THREAD_ID %j", async (codexId) => {
    const { rows, seed } = useRoles();
    await seed();
    const before = rows();

    const { result, calls } = await nameSession(WITH_SESSION_ID, { codexId });

    expect(result).toEqual({ code: 1, out: "", err: "CODEX_THREAD_ID is missing or blank\n" });
    expect(calls).toEqual([]);
    expect(rows()).toEqual(before);
  });

  it.each(["", "  "])("stops before the app server for the own name %j", async (ownName) => {
    const { result, calls } = await nameSession([], { ownName });

    expect(result).toEqual({ code: 1, out: "", err: "the own name is empty or blank\n" });
    expect(calls).toEqual([]);
  });

  it.each<[string, FakeAppServerOptions, string]>([
    [
      "an error of the app server",
      { errors: { "thread/name/set": "no rollout found" } },
      "codex app-server: thread/name/set failed: no rollout found\n",
    ],
    [
      "another name in the read",
      { readName: "other" },
      `Codex gives the name "other" for the session ${CODEX_ID}, not ${JSON.stringify(OWN_NAME)}\n`,
    ],
  ])("stores nothing after %s", async (_name, server, err) => {
    const { rows, seed } = useRoles();
    await seed();
    const before = rows();

    const { result } = await nameSession(WITH_SESSION_ID, { server });

    expect(result).toEqual({ code: 1, out: "", err });
    expect(rows()).toEqual(before);
  });

  describe("a failed store after the proof", () => {
    it.each<[string, AssistantProviderId, string]>([
      ["an unknown session ID", "codex", "0b0f6a52-5d0c-4c39-9d3e-0f4f8f6f2a11"],
      ["the session ID of a claude session", "claude", SESSION_ID],
    ])("gives the error and the next step for %s", async (_name, provider, sessionId) => {
      const { rows, seed } = useRoles();
      await seed(provider);
      const before = rows();

      const { result } = await nameSession(["--session-id", sessionId]);

      expect(result).toEqual({
        code: 1,
        out: "",
        err: `the role database has no Codex session with the session ID ${sessionId}\n${NOT_STORED}`,
      });
      expect(rows()).toEqual(before);
    });

    it("gives the error and the next step and makes no role database when there is none", async () => {
      const { dbPath } = useRoles();

      const { result } = await nameSession(WITH_SESSION_ID);

      expect(result).toEqual({ code: 1, out: "", err: `the role database does not exist: ${dbPath}\n${NOT_STORED}` });
      expect(existsSync(dbPath)).toBe(false);
    });

    it("gives the error and the next step for a missing configuration file", async () => {
      const path = useMissingFile("tasker-name-codex-", "config.json");
      useProcessEnv({ TASKER_CONFIG: path });

      const { result } = await nameSession(WITH_SESSION_ID);

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toContain(path);
      expect(result.err.endsWith(`\n${NOT_STORED}`)).toBe(true);
    });
  });
});
