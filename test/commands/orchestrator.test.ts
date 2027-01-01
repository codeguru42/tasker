import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { commands } from "../../src/commands/index.js";
import type { Milestone } from "../../src/issues/milestone.js";
import { roleDatabasePath } from "../../src/store/layout.js";
import { runCommand } from "../helpers/cli.js";
import {
  completeSessions,
  expectSameConfigFile,
  missingEntries,
  refusedStartValues,
  sessionRole,
  useOneRepoConfig,
} from "../helpers/config.js";
import { failedGhAnswer, githubMilestonesAnswer } from "../helpers/fake-gh.js";
import {
  expectedCall,
  type HerdrAnswer,
  herdrScriptsDir,
  NEW_TAB_ID_LINES,
  newTabAnswer,
  SESSION_ID_ARGS,
  sessionIdOf,
  sessionStartAnswer,
  sessionStartFailure,
} from "../helpers/herdr.js";
import { openPlannerStoreAt } from "../helpers/planner-store.js";
import { readPromptFields } from "../helpers/prompt-blocks.js";
import { orchestratorMilestonePrompt, orchestratorSetPrompt } from "../helpers/prompt-templates.js";
import { EMPTY_STATE_TABLE } from "../helpers/question-files.js";
import { runStartCommand } from "../helpers/start-commands.js";
import { roleDatabaseTables, startValueColumns, storedStartValues, withRawDatabase } from "../helpers/store.js";
import { writeFileWithParents } from "../helpers/temp.js";

const REPO_KEY = "codeguru42/tasker";
const TITLE = "M31 — Orchestrator";
const SLUG = "m31-orchestrator";
const OWN_NAME = "orchestrator-m31";

// The command line of the start for the milestone. A test adds its other options.
const START = ["orchestrator", "start", TITLE, "--repo", REPO_KEY];
const readAnswer = (...milestones: Milestone[]) => githubMilestonesAnswer({ project: REPO_KEY, milestones });
const OPEN_MILESTONE = readAnswer({ title: TITLE, state: "open" });
const tabAnswer = newTabAnswer(OWN_NAME);
// The model and the effort of orchestrator in completeSessions().
const MODEL_ARGS = ["--model", "opus", "--effort", "high"];

function useOrchestrator(repoFields: Record<string, unknown> = {}) {
  const { path, dataRoot } = useOneRepoConfig(REPO_KEY, { sessions: completeSessions(), ...repoFields });
  const dbPath = roleDatabasePath(dataRoot);
  const folderOf = (slug: string) => join(dataRoot, "codeguru42-tasker", slug, "orchestrator");
  const folder = folderOf(SLUG);
  return {
    path,
    dataRoot,
    dbPath,
    folder,
    folderOf,
    questionStates: join(folder, "questions", "question-states.md"),
    // The answer of the session start for the milestone. fields holds the output of herdr.
    sessionAnswer: (
      fields: Omit<HerdrAnswer, "args"> = {},
      expected: { reportPaneId?: string; kind?: string; sessionArgs?: string[]; subagentOverrides?: string } = {},
    ): HerdrAnswer =>
      sessionStartAnswer(
        {
          agentName: OWN_NAME,
          kind: expected.kind,
          sessionArgs: ["-n", OWN_NAME, ...SESSION_ID_ARGS, ...(expected.sessionArgs ?? MODEL_ARGS)],
          prompt: orchestratorMilestonePrompt({
            slug: "m31",
            milestoneTitle: TITLE,
            folder,
            reportPaneId: expected.reportPaneId,
            subagentOverrides: expected.subagentOverrides,
          }),
        },
        fields,
      ),
    rows: () => roleDatabaseTables(dbPath),
    // Makes the role database and runs the SQL text in it.
    changeDatabase: async (sql: string): Promise<void> => {
      (await openPlannerStoreAt(dataRoot)).close();
      withRawDatabase(dbPath, (db) => db.exec(sql));
    },
  };
}

const NO_ROW = { roles: [], roleSessions: [], approvals: [] };

describe("orchestrator start", () => {
  it("stores the start and makes the folders and the question state file", async () => {
    const { folder, questionStates, rows, sessionAnswer } = useOrchestrator();

    const { result } = await runStartCommand({ gh: [OPEN_MILESTONE], herdr: [tabAnswer, sessionAnswer()] }, ...START);

    expect(result.code).toBe(0);
    const { roles, roleSessions } = rows();
    expect(roles).toMatchObject([
      { role_type: "orchestrator", repo_key: REPO_KEY, milestone_slug: SLUG, initial_name: TITLE, ended: 0 },
    ]);
    expect(roleSessions).toMatchObject([{ role_id: roles[0].id, tab_id: "w1:t2", pane_id: "w1:p2" }]);
    for (const name of ["drafts", "questions", "proposals", "writer", "decisions"]) {
      expect(existsSync(join(folder, name)), name).toBe(true);
    }
    expect(readFileSync(questionStates, "utf8")).toBe(EMPTY_STATE_TABLE);
    expect(existsSync(join(folder, "handoffs"))).toBe(false);
  });

  it("stores the start values and the session ID", async () => {
    const { rows, sessionAnswer } = useOrchestrator();

    const { result, herdrCalls } = await runStartCommand(
      { gh: [OPEN_MILESTONE], herdr: [tabAnswer, sessionAnswer()] },
      ...START,
    );

    expect(result.code).toBe(0);
    const values = rows().roleSessions.map(startValueColumns);
    expect(values).toEqual([storedStartValues(completeSessions().orchestrator, sessionIdOf(herdrCalls[1]))]);
    const { "issue-planner": issuePlanner, ...others } = values[0].subagents as Record<string, { subagents?: object }>;
    expect(Object.keys(others).sort()).toEqual(["opener", "reuse", "task", "write"]);
    expect(Object.keys(issuePlanner.subagents ?? {}).sort()).toEqual(["issue-draft", "issue-post", "issue-review"]);
  });

  it("stores the own name of a milestone scope with the session", async () => {
    const { rows, sessionAnswer } = useOrchestrator();

    const { result } = await runStartCommand({ gh: [OPEN_MILESTONE], herdr: [tabAnswer, sessionAnswer()] }, ...START);

    expect(result.code).toBe(0);
    expect(rows().roleSessions).toMatchObject([{ orchestrator_own_name: "orchestrator-m31" }]);
  });

  it("stores the own name of a set scope with the session", async () => {
    const { folderOf, rows } = useOrchestrator();
    const ownName = "orchestrator-docs-fix";
    const issueKey = `${REPO_KEY}#756`;
    const session = sessionStartAnswer({
      agentName: ownName,
      sessionArgs: ["-n", ownName, ...SESSION_ID_ARGS, ...MODEL_ARGS],
      prompt: orchestratorSetPrompt({ slug: "docs-fix", issueKeys: issueKey, folder: folderOf("docs-fix") }),
    });

    const { result } = await runStartCommand(
      { herdr: [newTabAnswer(ownName), session] },
      ...["orchestrator", "start", "Docs fix", "--repo", REPO_KEY, "--issues", issueKey],
    );

    expect(result.code).toBe(0);
    expect(rows().roleSessions).toMatchObject([{ orchestrator_own_name: ownName }]);
  });

  describe("the override options", () => {
    const entry = sessionRole("orchestrator");
    const piEntry = sessionRole("orchestrator", "pi");
    const subagents = entry.subagents as Record<string, unknown>;

    it.each([
      {
        name: "the effort",
        configured: { ...entry, effort: "medium" },
        options: ["--effort", "high"],
        kind: "claude",
        sessionArgs: ["--model", "opus", "--effort", "high"],
        stored: { ...entry, effort: "high" },
      },
      {
        name: "only the model of a task subagent",
        configured: entry,
        options: ["--subagents", '{"task": {"model": "opus"}}'],
        kind: "claude",
        sessionArgs: MODEL_ARGS,
        subagentOverrides: '{"task":{"model":"opus"}}',
        stored: { ...entry, subagents: { ...subagents, task: { model: "opus", effort: "medium" } } },
      },
      {
        name: "no value for an empty object of --subagents",
        configured: entry,
        options: ["--subagents", "{}"],
        kind: "claude",
        sessionArgs: MODEL_ARGS,
        subagentOverrides: "{}",
        stored: entry,
      },
      {
        name: "the provider pi with its models",
        configured: entry,
        options: [
          ...["--provider", "pi", "--model", String(piEntry.model)],
          ...["--subagents", JSON.stringify(piEntry.subagents)],
        ],
        kind: "pi",
        sessionArgs: ["--provider", "openai-codex", "--model", "openai-codex/gpt-5", "--thinking", "high"],
        subagentOverrides: JSON.stringify(piEntry.subagents),
        stored: piEntry,
      },
    ])("give $name to the start and change no file", async ({ configured, options, stored, ...expected }) => {
      const { path, rows, sessionAnswer } = useOrchestrator({
        sessions: { ...completeSessions(), orchestrator: configured },
      });
      const session = sessionAnswer({}, expected);

      const { result, herdrCalls } = await expectSameConfigFile(path, () =>
        runStartCommand({ gh: [OPEN_MILESTONE], herdr: [tabAnswer, session] }, ...START, ...options),
      );

      expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
      expect(herdrCalls).toEqual([tabAnswer.args, expectedCall(session.args)]);
      expect(rows().roleSessions.map(startValueColumns)).toEqual([
        storedStartValues(stored, sessionIdOf(herdrCalls[1])),
      ]);
    });

    it("stop for a subagent of another role", async () => {
      const { path, dataRoot } = useOrchestrator();

      const { result, ghCalls, herdrCalls } = await expectSameConfigFile(path, () =>
        runStartCommand({}, ...START, "--subagents", '{"ticket-list": {"model": "opus", "effort": "low"}}'),
      );

      expect(result).toEqual({
        code: 1,
        out: "",
        err: refusedStartValues(REPO_KEY, "orchestrator", ["subagents.ticket-list: unrecognized key"]),
      });
      expect([ghCalls, herdrCalls]).toEqual([[], []]);
      expect(existsSync(dataRoot)).toBe(false);
    });
  });

  describe("the session entry", () => {
    const SET_NAME = "orchestrator-docs-fix";
    const START_SET = ["orchestrator", "start", "Docs fix", "--repo", REPO_KEY, "--issues", `${REPO_KEY}#756`];

    it.each([
      { provider: "claude", other: "pi", args: MODEL_ARGS },
      {
        provider: "pi",
        other: "claude",
        args: ["--provider", "openai-codex", "--model", "openai-codex/gpt-5", "--thinking", "high"],
      },
    ] as const)("starts a $provider session with the entry of orchestrator", async ({ provider, other, args }) => {
      const { folderOf, sessionAnswer } = useOrchestrator({
        sessions: completeSessions({
          orchestrator: provider,
          "ticket-planner": other,
          "spec-planner": other,
          question: other,
        }),
      });
      const session = sessionAnswer({}, { kind: provider, sessionArgs: [...args] });
      const setTab = newTabAnswer(SET_NAME);
      const setSession = sessionStartAnswer({
        agentName: SET_NAME,
        kind: provider,
        sessionArgs: ["-n", SET_NAME, ...SESSION_ID_ARGS, ...args],
        prompt: orchestratorSetPrompt({
          slug: "docs-fix",
          issueKeys: `${REPO_KEY}#756`,
          folder: folderOf("docs-fix"),
        }),
      });

      const milestone = await runStartCommand({ gh: [OPEN_MILESTONE], herdr: [tabAnswer, session] }, ...START);
      const set = await runStartCommand({ herdr: [setTab, setSession] }, ...START_SET);

      expect(milestone.result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
      expect(milestone.herdrCalls).toEqual([tabAnswer.args, expectedCall(session.args)]);
      expect(set.result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
      expect(set.herdrCalls).toEqual([setTab.args, expectedCall(setSession.args)]);
    });

    it.each([
      ["a milestone", START],
      ["a ticket set", START_SET],
    ])("makes nothing for %s when the entry of orchestrator is missing", async (_name, argv) => {
      const { dataRoot } = useOrchestrator({ sessions: { ...completeSessions(), orchestrator: undefined } });

      const { result, ghCalls, herdrCalls } = await runStartCommand({}, ...argv);

      expect(result).toEqual({
        code: 1,
        out: "",
        err: missingEntries(REPO_KEY, ["orchestrator"]),
      });
      expect([ghCalls, herdrCalls]).toEqual([[], []]);
      expect(existsSync(dataRoot)).toBe(false);
    });

    describe.each([
      ["question is missing", { ...completeSessions(), question: undefined }, ["question"]],
      ["the repo has no sessions", undefined, ["orchestrator", "question"]],
    ] as [string, Record<string, unknown> | undefined, string[]][])("when %s", (_case, sessions, missing) => {
      it.each([
        ["a milestone", START],
        ["a ticket set", START_SET],
      ])("names each missing entry and makes nothing for %s", async (_name, argv) => {
        const { dataRoot } = useOrchestrator({ sessions });

        const { result, ghCalls, herdrCalls } = await runStartCommand({}, ...argv);

        expect(result).toEqual({ code: 1, out: "", err: missingEntries(REPO_KEY, missing) });
        expect([ghCalls, herdrCalls]).toEqual([[], []]);
        expect(existsSync(dataRoot)).toBe(false);
      });
    });
  });

  it.each([
    { name: "null without --report-to", args: [], reportPaneId: undefined },
    { name: "the pane of --report-to", args: ["--report-to", "w11:p20"], reportPaneId: "w11:p20" },
  ])("gives the folder, the scripts folder and $name in the prompt", async ({ args, reportPaneId }) => {
    const { folder, rows, sessionAnswer } = useOrchestrator();

    const { result, herdrCalls } = await runStartCommand(
      { gh: [OPEN_MILESTONE], herdr: [tabAnswer, sessionAnswer({}, { reportPaneId })] },
      ...START,
      ...args,
    );

    expect(result.code).toBe(0);
    expect(readPromptFields(herdrCalls[1].at(-1) ?? "")).toEqual({
      orchestrator_folder: folder,
      scripts_dir: herdrScriptsDir,
      report_pane_id: reportPaneId ?? null,
      subagent_overrides: null,
    });
    expect(rows().roleSessions).toMatchObject([{ report_pane_id: reportPaneId ?? null }]);
  });

  it("uses the exact title of the milestone for another form of its name", async () => {
    const { folder, sessionAnswer } = useOrchestrator();
    const session = sessionAnswer();

    const { result, herdrCalls } = await runStartCommand(
      { gh: [OPEN_MILESTONE], herdr: [tabAnswer, session] },
      "orchestrator",
      "start",
      "m31: orchestrator",
      "--repo",
      REPO_KEY,
    );

    expect(result.code).toBe(0);
    expect(herdrCalls).toEqual([tabAnswer.args, expectedCall(session.args)]);
    expect(existsSync(folder)).toBe(true);
  });

  // test/issues/milestone.test.ts has the exact texts of the errors of the search.
  it.each([
    {
      name: "no match",
      read: readAnswer({ title: "M32 — Initial Planner", state: "open" }),
      err: /^no milestone has the slug m31-orchestrator\n$/,
    },
    { name: "a closed match", read: readAnswer({ title: TITLE, state: "closed" }), err: /is closed/ },
    {
      name: "two matches",
      read: readAnswer({ title: TITLE, state: "open" }, { title: "m31: orchestrator", state: "closed" }),
      err: /more than one milestone/,
    },
    { name: "a failed search", read: failedGhAnswer(readAnswer(), "HTTP 500\n"), err: /HTTP 500/ },
  ])("stops with no folder, no tab and no row for $name", async ({ read, err }) => {
    const { folder, rows } = useOrchestrator();

    const { result, ghCalls, herdrCalls } = await runStartCommand({ gh: [read] }, ...START);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toMatch(err);
    expect(ghCalls).toEqual([read.args]);
    expect(herdrCalls).toEqual([]);
    expect(existsSync(folder)).toBe(false);
    expect(rows()).toEqual(NO_ROW);
  });

  it.each([
    { count: "one key", keys: ["#756"], issueKeys: "codeguru42/tasker#756" },
    { count: "two keys", keys: ["#756", "#522"], issueKeys: "codeguru42/tasker#756 and codeguru42/tasker#522" },
    {
      count: "three keys",
      keys: ["#756", "#522", "#748"],
      issueKeys: "codeguru42/tasker#756, codeguru42/tasker#522 and codeguru42/tasker#748",
    },
  ])("starts for a ticket set of $count with no search", async ({ keys, issueKeys }) => {
    const { folderOf } = useOrchestrator();
    const ownName = "orchestrator-docs-fix";
    const folder = folderOf("docs-fix");
    const tab = newTabAnswer(ownName);
    const session = sessionStartAnswer({
      agentName: ownName,
      sessionArgs: ["-n", ownName, ...SESSION_ID_ARGS, ...MODEL_ARGS],
      prompt: orchestratorSetPrompt({ slug: "docs-fix", issueKeys, folder }),
    });

    const { result, ghCalls, herdrCalls } = await runStartCommand(
      { herdr: [tab, session] },
      "orchestrator",
      "start",
      "Docs fix",
      "--repo",
      REPO_KEY,
      "--issues",
      ...keys.map((key) => `${REPO_KEY}${key}`),
    );

    expect(result.code).toBe(0);
    expect(ghCalls).toEqual([]);
    expect(herdrCalls).toEqual([tab.args, expectedCall(session.args)]);
    expect(existsSync(folder)).toBe(true);
  });

  it("keeps the files at a second start and adds one session to the role", async () => {
    const { folder, questionStates, rows, sessionAnswer } = useOrchestrator();
    const answers = { gh: [OPEN_MILESTONE], herdr: [tabAnswer, sessionAnswer()] };
    await runStartCommand(answers, ...START);
    const draft = join(folder, "drafts", "a.md");
    const statesText = `${EMPTY_STATE_TABLE}| or-1.1 | open |\n`;
    writeFileWithParents(draft, "draft\n");
    writeFileWithParents(questionStates, statesText);

    const { result } = await runStartCommand(answers, ...START);

    expect(result.code).toBe(0);
    expect(readFileSync(draft, "utf8")).toBe("draft\n");
    expect(readFileSync(questionStates, "utf8")).toBe(statesText);
    expect(rows().roles).toHaveLength(1);
    expect(rows().roleSessions).toHaveLength(2);
  });

  it("keeps the folders and stores no row when the tab does not open", async () => {
    const { questionStates, rows } = useOrchestrator();

    const { result } = await runStartCommand(
      { gh: [OPEN_MILESTONE], herdr: [{ args: tabAnswer.args, stderr: "no workspace", exitCode: 1 }] },
      ...START,
    );

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("no workspace");
    expect(existsSync(questionStates)).toBe(true);
    expect(rows()).toEqual(NO_ROW);
  });

  it("removes only the second start when herdr refuses its agent name", async () => {
    const { rows, sessionAnswer } = useOrchestrator();
    await runStartCommand({ gh: [OPEN_MILESTONE], herdr: [tabAnswer, sessionAnswer()] }, ...START);
    const before = rows();
    expect(before.roleSessions).toHaveLength(1);

    const { result } = await runStartCommand(
      { gh: [OPEN_MILESTONE], herdr: [tabAnswer, sessionAnswer(sessionStartFailure("agent_name_taken"))] },
      ...START,
    );

    expect(result.code).toBe(1);
    expect(rows()).toEqual(before);
  });

  it("prints the IDs of the open tab and starts no session when it cannot store the start", async () => {
    const { changeDatabase, rows } = useOrchestrator();
    await changeDatabase(
      "CREATE TRIGGER refuse BEFORE INSERT ON role_sessions BEGIN SELECT RAISE(ABORT, 'session refused'); END",
    );

    const { result, herdrCalls } = await runStartCommand({ gh: [OPEN_MILESTONE], herdr: [tabAnswer] }, ...START);

    expect(result).toEqual({ code: 1, out: "", err: `session refused\n${NEW_TAB_ID_LINES}` });
    expect(herdrCalls).toEqual([tabAnswer.args]);
    expect(rows()).toEqual(NO_ROW);
  });

  it("gives the removal error in the last line and keeps the rows when it cannot remove the start", async () => {
    const { changeDatabase, rows, sessionAnswer } = useOrchestrator();
    await changeDatabase(
      "CREATE TRIGGER refuse BEFORE DELETE ON role_sessions BEGIN SELECT RAISE(ABORT, 'removal refused'); END",
    );

    const { result } = await runStartCommand(
      { gh: [OPEN_MILESTONE], herdr: [tabAnswer, sessionAnswer(sessionStartFailure("agent_name_taken"))] },
      ...START,
    );

    expect(result.code).toBe(1);
    expect(result.err.trimEnd().split("\n").at(-1)).toBe(
      "cannot remove the start of the orchestrator from the role database: removal refused",
    );
    expect(rows().roles).toHaveLength(1);
    expect(rows().roleSessions).toHaveLength(1);
  });

  it("stops before the search when it cannot read the role database", async () => {
    const { changeDatabase, folder } = useOrchestrator();
    await changeDatabase("ALTER TABLE roles RENAME TO renamed_roles");

    const { result, ghCalls, herdrCalls } = await runStartCommand({}, ...START);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("no such table");
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(folder)).toBe(false);
  });

  it.each([
    { name: "a bad --report-to", args: ["--report-to", "p20"], env: {}, err: "--report-to must be" },
    { name: "no HERDR_PANE_ID", args: [], env: { HERDR_PANE_ID: undefined }, err: "HERDR_PANE_ID must be" },
  ])("stops for $name before the role database opens", async ({ args, env, err }) => {
    const { dbPath } = useOrchestrator();

    const { result, ghCalls, herdrCalls } = await runStartCommand({ env }, ...START, ...args);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain(err);
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(dbPath)).toBe(false);
  });

  it("names its options in the help and no option of another start", async () => {
    const { code, out } = await runCommand(commands, "orchestrator", "start", "--help");

    expect(code).toBe(0);
    for (const text of ["<initial name>", "--issues <key...>", "--repo <key>", "--report-to <pane-id>"]) {
      expect(out).toContain(text);
    }
    for (const text of ["--new-tab", "--no-session", "--handoff"]) expect(out).not.toContain(text);
  });
});
