import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import type { AssistantProviderId } from "../../src/assistant/provider.js";
import type { SessionRole } from "../../src/config/schema.js";
import type { StoredStartValues } from "../../src/store/planner-store.js";
import { expectSameConfigFile, sessionRole } from "./config.js";
import type { FakeGhAnswer } from "./fake-gh.js";
import {
  ANY_ARG,
  expectedCall,
  type HerdrAnswer,
  identityArgs,
  newTabAnswer,
  sessionStartAnswer,
  UUID,
} from "./herdr.js";
import { readPromptFields } from "./prompt-blocks.js";
import { runStartCommand } from "./start-commands.js";
import { type roleDatabaseTables, startValueColumns, storedStartValues } from "./store.js";
import { writeFileWithParents } from "./temp.js";

// The roles that have a handoff command.
type HandoffRole = Exclude<SessionRole, "question">;
type Entry = Record<string, unknown>;

// The data root of a handoff test. rows() gives the rows of the role database.
interface HandoffDataRoot {
  path: string; // the configuration file
  dbPath: string;
  rows: () => ReturnType<typeof roleDatabaseTables>;
}

export const OLD_SESSION = { tabId: "w1:t2", paneId: "w1:p3" };
export const OLD_SESSION_ID = "5d1c7a90-3f1e-4b57-8c55-2a6f7a0d9b11";
export const NEW_SESSION = { tabId: "w1:t5", paneId: "w1:p6" };
export const NEW_SESSION_ID_LINES = "tab: w1:t5\npane: w1:p6\n";
export const NEW_SESSION_STILL_RUNS = "The session can still run in pane w1:p6.\n";
export const OLD_PANE = { HERDR_PANE_ID: OLD_SESSION.paneId };

// The keys and the values of the role in completeSessions(), with the given values on top.
export function entryWith(role: HandoffRole, fields: Entry, provider: AssistantProviderId = "claude"): Entry {
  return { ...sessionRole(role, provider), ...fields };
}

export const subagentsOf = (entry: Entry) => entry.subagents as Record<string, Entry>;

// The stored start values of the old session with the values of the entry.
export function storedValues({ provider, model, effort, config = {}, subagents }: Entry): StoredStartValues {
  return { sessionId: OLD_SESSION_ID, provider, model, effort, config, subagents } as StoredStartValues;
}

// Writes a handoff file in handoffs/ of the folder and gives its path.
export function writeHandoffFile(folder: string, name = "1.md"): string {
  const path = join(folder, "handoffs", name);
  writeFileWithParents(path, "# Handoff\n");
  return path;
}

// The error text for a file whose name is not <number>.md.
export function handoffNameProblem(value: string): string {
  return `the name of the handoff file must be <number>.md, with a number from 1 and no leading zero: ${JSON.stringify(value)}\n`;
}

// The steps of a handoff test for one role. The values are the defaults of the steps: agentName is the herdr agent name
// for 1.md, and launchArgs are the arguments of the provider for the stored values.
export function roleHandoff(defaults: {
  role: HandoffRole;
  repoKey: string;
  initialName: string;
  ownName: string;
  agentName: string;
  launchArgs: readonly string[];
}) {
  // The answer of the start of the new session. fields holds the output of herdr. A codex start gets no own name and no
  // session ID.
  const sessionAnswer = (
    fields: Omit<HerdrAnswer, "args"> = {},
    expected: { ownName?: string; agentName?: string; kind?: string; launchArgs?: string[] } = {},
  ): HerdrAnswer =>
    sessionStartAnswer(
      {
        agentName: expected.agentName ?? defaults.agentName,
        kind: expected.kind,
        paneId: NEW_SESSION.paneId,
        sessionArgs: [
          ...identityArgs(expected.kind ?? "claude", expected.ownName ?? defaults.ownName),
          ...(expected.launchArgs ?? defaults.launchArgs),
        ],
        prompt: ANY_ARG,
      },
      fields,
    );

  // Runs the handoff in the pane of the old session. No run changes the configuration file.
  const handOff = (
    { path }: HandoffDataRoot,
    file: string,
    {
      name = defaults.initialName,
      options = [],
      gh = [],
      herdr = [],
      env = OLD_PANE,
    }: {
      name?: string;
      options?: string[];
      gh?: readonly FakeGhAnswer[];
      herdr?: HerdrAnswer[];
      env?: NodeJS.ProcessEnv;
    } = {},
  ) =>
    expectSameConfigFile(path, () =>
      runStartCommand(
        { gh, herdr, env },
        ...[defaults.role, "handoff", name, file, "--repo", defaults.repoKey, ...options],
      ),
    );

  // Hands off with success. It compares the output, the herdr arguments and the gh calls, and gives the start call and
  // the fields of the prompt. With no gh answer, it expects no gh call.
  const goodHandoff = async (
    dataRoot: HandoffDataRoot,
    file: string,
    {
      session = sessionAnswer(),
      tab = newTabAnswer(defaults.ownName, NEW_SESSION),
      gh = [],
      ...input
    }: {
      session?: HerdrAnswer;
      tab?: HerdrAnswer;
      gh?: readonly FakeGhAnswer[];
      name?: string;
      options?: string[];
    } = {},
  ) => {
    const { result, ghCalls, herdrCalls } = await handOff(dataRoot, file, { ...input, gh, herdr: [tab, session] });

    expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
    expect(herdrCalls).toEqual([tab.args, expectedCall(session.args)]);
    expect(ghCalls).toEqual(gh.map(({ args }) => args));
    return { call: herdrCalls[1], fields: readPromptFields(herdrCalls[1].at(-1) ?? "") };
  };

  // Makes sure that the handoff added one session with the values of the entry and changed no other row. It gives the
  // new row.
  const expectNewSession = (
    dataRoot: HandoffDataRoot,
    before: ReturnType<typeof roleDatabaseTables>,
    added: { roleId: number; entry: Entry; sessionId: string; reportPaneId?: string },
  ) => {
    const { roleSessions, ...others } = dataRoot.rows();
    const { roleSessions: oldSessions, ...oldOthers } = before;
    expect(others).toEqual(oldOthers);
    expect(roleSessions.slice(0, -1)).toEqual(oldSessions);
    const row = roleSessions[roleSessions.length - 1];
    expect(row).toMatchObject({
      role_id: added.roleId,
      tab_id: NEW_SESSION.tabId,
      pane_id: NEW_SESSION.paneId,
      report_pane_id: added.reportPaneId ?? null,
      started_at: expect.any(String) as string,
    });
    expect(startValueColumns(row)).toEqual(storedStartValues(added.entry, added.sessionId));
    expect(added.sessionId).toMatch(UUID);
    expect(added.sessionId).not.toBe(OLD_SESSION_ID);
    return row;
  };

  // Runs a command that stops before the tab opens, and gives its error text.
  const stoppedHandoff = async (
    dataRoot: HandoffDataRoot,
    run: () => ReturnType<typeof runStartCommand>,
  ): Promise<string> => {
    // A read with rows() makes a missing file.
    const sessionRows = () => (existsSync(dataRoot.dbPath) ? dataRoot.rows().roleSessions : []);
    const before = sessionRows();

    const { result, herdrCalls } = await run();

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(herdrCalls.filter(([group, action]) => group === "tab" && action === "create")).toEqual([]);
    expect(sessionRows()).toEqual(before);
    return result.err;
  };

  return { sessionAnswer, handOff, goodHandoff, expectNewSession, stoppedHandoff };
}
