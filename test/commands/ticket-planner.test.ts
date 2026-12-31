import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { commands } from "../../src/commands/index.js";
import type { Milestone } from "../../src/issues/milestone.js";
import { shellQuote } from "../../src/shell-quote.js";
import { roleDatabasePath } from "../../src/store/layout.js";
import type { StoredStartValues } from "../../src/store/planner-store.js";
import { runCommand } from "../helpers/cli.js";
import {
  completeSessions,
  expectSameConfigFile,
  missingEntries,
  refusedStartValues,
  sessionRole,
  useOneRepoConfig,
} from "../helpers/config.js";
import { pathWithFirst } from "../helpers/fake-commands.js";
import {
  failedGhAnswer,
  fakeGh,
  ghTokenAnswer,
  githubMilestoneCreateAnswer,
  githubMilestonesAnswer,
} from "../helpers/fake-gh.js";
import { makeGitOrigin } from "../helpers/git.js";
import {
  ANY_ARG,
  expectedCall,
  fakeHerdrInTemp,
  type HerdrAnswer,
  herdrErrorJson,
  herdrScriptsDir,
  NEW_TAB_ID_LINES,
  newTabAnswer,
  SESSION_ID_ARGS,
  sessionIdOf,
  sessionStartAnswer,
  sessionStartFailure,
  UUID,
} from "../helpers/herdr.js";
import {
  endNewestSpecPlanner,
  openPlannerStoreAt,
  withPlannerStoreAt,
  writeApprovedSpec,
} from "../helpers/planner-store.js";
import { readPromptFields } from "../helpers/prompt-blocks.js";
import { writeOutsideProposals, writeProposalStates } from "../helpers/proposal-files.js";
import { ticketPlannerNoMilestoneHandoffPrompt, ticketPlannerPrompt } from "../helpers/prompt-templates.js";
import { EMPTY_STATE_TABLE } from "../helpers/question-files.js";
import { runStartCommand } from "../helpers/start-commands.js";
import {
  makeOldPlannerDatabase,
  roleDatabaseTables,
  startValueColumns,
  storedStartValues,
  withRawDatabase,
} from "../helpers/store.js";
import { treeSnapshot, useProcessEnv, useTempDir, writeFileWithParents } from "../helpers/temp.js";

const REPO_KEY = "codeguru42/tasker";
const INITIAL_NAME = "M32 — Initial Planner";
const SLUG = "m32-initial-planner";
const OWN_NAME = "ticket-planner-m32-initial-planner";
const AGENT_NAME = "ticket-planner-m32-initial-plann";
const STILL_RUNS = "The session can still run in pane w1:p2.\n";
const HANDOFF_FILE = "2026-12-25-1530-m36-ticket-planner-ticket-planner.md";
const OPEN_ERROR = `the milestone ${SLUG} already has an open ticket planner in tab w1:t2\n`;

// The command line of the start. A test adds its other options.
const START = ["ticket-planner", "start", INITIAL_NAME, "--repo", REPO_KEY];
const readAnswer = (...milestones: Milestone[]) => githubMilestonesAnswer({ project: REPO_KEY, milestones });
const createAnswer = githubMilestoneCreateAnswer({ project: REPO_KEY, title: INITIAL_NAME });
// The answers of a tracker that has no milestone and makes one.
const NEW_MILESTONE = [readAnswer(), createAnswer];

const tabAnswer = newTabAnswer(OWN_NAME);
// The model and the effort of ticket-planner in completeSessions().
const MODEL_ARGS = ["--model", "sonnet", "--effort", "xhigh"];

interface FixtureOptions {
  sessions?: Record<string, unknown>;
  issueTracker?: Record<string, unknown>;
  // false makes no approved spec.
  spec?: boolean;
}

// The runs in an expected start prompt. The default is run 1 with no older run.
interface ExpectedRuns {
  run?: number;
  olderRuns?: number[];
}

// The run folders in an expected start prompt.
function runFolders(milestone: string, { run = 1, olderRuns }: ExpectedRuns = {}) {
  const folder = (number: number) => join(milestone, "ticket-planner", String(number));
  return { runFolder: folder(run), olderRunFolders: olderRuns?.map(folder) };
}

function useTicketPlanner({ spec = true, ...repoFields }: FixtureOptions = {}) {
  const { path, dataRoot } = useOneRepoConfig(REPO_KEY, { sessions: completeSessions(), ...repoFields });
  const milestone = join(dataRoot, "codeguru42-tasker", SLUG);
  const finalPath = join(milestone, "spec-planners", "final");
  if (spec) writeApprovedSpec(dataRoot, "codeguru42-tasker", SLUG);
  const dbPath = roleDatabasePath(dataRoot);

  // The answer of the session start. fields holds the output of herdr.
  const sessionAnswer = (
    fields: Omit<HerdrAnswer, "args"> = {},
    expected: ExpectedRuns & {
      title?: string;
      reportPaneId?: string;
      kind?: string;
      sessionArgs?: string[];
      subagentOverrides?: string;
    } = {},
  ): HerdrAnswer =>
    sessionStartAnswer(
      {
        agentName: AGENT_NAME,
        kind: expected.kind,
        sessionArgs: ["-n", OWN_NAME, ...SESSION_ID_ARGS, ...(expected.sessionArgs ?? MODEL_ARGS)],
        prompt: ticketPlannerPrompt({
          repoKey: REPO_KEY,
          initialName: INITIAL_NAME,
          milestoneSlug: SLUG,
          milestoneTitle: expected.title ?? INITIAL_NAME,
          finalPath,
          ...runFolders(milestone, expected),
          reportPaneId: expected.reportPaneId,
          subagentOverrides: expected.subagentOverrides,
        }),
      },
      fields,
    );

  return {
    path,
    dataRoot,
    dbPath,
    finalPath,
    ticketPlanner: join(milestone, "ticket-planner"),
    runFolder: join(milestone, "ticket-planner", "1"),
    sessionAnswer,
    rows: () => roleDatabaseTables(dbPath),
    // Stores a ticket planner in tab w1:t2 and gives the ID of its role.
    seed: ({ runNumber = 1 }: { runNumber?: number } = {}): Promise<number> =>
      withPlannerStoreAt(dataRoot, (store) =>
        store.insertTicketPlanner({
          repoKey: REPO_KEY,
          milestoneSlug: SLUG,
          initialName: INITIAL_NAME,
          runNumber,
          noMilestone: false,
          tabId: "w1:t2",
          paneId: "w1:p2",
          reportPaneId: null,
        }),
      ),
    // Ends the role as tasker ticket-planner end --force does. It closes no tab.
    forceEnd: (roleId: number): Promise<boolean> =>
      withPlannerStoreAt(dataRoot, (store) => store.endRole(roleId, "forced")),
  };
}

type Fixture = ReturnType<typeof useTicketPlanner>;

function expectNoRow(fixture: Fixture): void {
  expect(fixture.rows()).toEqual({ roles: [], roleSessions: [], approvals: [] });
}

describe("ticket-planner start", () => {
  // Case 1
  it("makes the milestone and the run folder, stores the rows and prints the IDs", async () => {
    const fixture = useTicketPlanner();
    const session = fixture.sessionAnswer();

    const { result, ghCalls, herdrCalls } = await runStartCommand(
      { gh: NEW_MILESTONE, herdr: [tabAnswer, session] },
      ...START,
    );

    expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
    expect(ghCalls).toEqual(NEW_MILESTONE.map(({ args }) => args));
    expect(herdrCalls).toEqual([tabAnswer.args, expectedCall(session.args)]);
    const { roles, roleSessions } = fixture.rows();
    expect(roles).toMatchObject([
      {
        role_type: "ticket-planner",
        repo_key: REPO_KEY,
        milestone_slug: SLUG,
        initial_name: INITIAL_NAME,
        spec_planner_number: null,
        ticket_planner_run: 1,
        ticket_planner_no_milestone: 0,
        ended: 0,
      },
    ]);
    expect(roleSessions).toMatchObject([
      { role_id: roles[0].id, tab_id: "w1:t2", pane_id: "w1:p2", report_pane_id: null },
    ]);
    for (const folder of ["drafts", "questions", "proposals", "writer", "decisions"]) {
      expect(existsSync(join(fixture.runFolder, folder)), folder).toBe(true);
    }
    expect(readFileSync(join(fixture.runFolder, "questions", "question-states.md"), "utf8")).toBe(EMPTY_STATE_TABLE);
  });

  it("stores the start values and the session ID", async () => {
    const fixture = useTicketPlanner();

    const { result, herdrCalls } = await runStartCommand(
      { gh: NEW_MILESTONE, herdr: [tabAnswer, fixture.sessionAnswer()] },
      ...START,
    );

    expect(result.code).toBe(0);
    expect(fixture.rows().roleSessions.map(startValueColumns)).toEqual([
      storedStartValues(completeSessions()["ticket-planner"], sessionIdOf(herdrCalls[1])),
    ]);
  });

  it("changes only the effort of the post subagent for this start", async () => {
    const fixture = useTicketPlanner();
    const expected = structuredClone(completeSessions()["ticket-planner"]) as {
      subagents: { "issue-planner": { subagents: Record<string, { effort: string }> } };
    };
    expected.subagents["issue-planner"].subagents["issue-post"].effort = "high";
    const subagentOverrides = '{"issue-planner":{"subagents":{"issue-post":{"effort":"high"}}}}';

    const { result, herdrCalls } = await expectSameConfigFile(fixture.path, () =>
      runStartCommand(
        { gh: NEW_MILESTONE, herdr: [tabAnswer, fixture.sessionAnswer({}, { subagentOverrides })] },
        ...START,
        ...["--subagents", '{"issue-planner": {"subagents": {"issue-post": {"effort": "high"}}}}'],
      ),
    );

    expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
    expect(fixture.rows().roleSessions.map(startValueColumns)).toEqual([
      storedStartValues(expected, sessionIdOf(herdrCalls[1])),
    ]);
  });

  // Case 2
  it.each([
    { name: "null without --report-to", args: [], reportPaneId: undefined },
    { name: "the pane of --report-to", args: ["--report-to", "w11:p20"], reportPaneId: "w11:p20" },
  ])("gives the title, the scripts folder and $name in the prompt", async ({ args, reportPaneId }) => {
    const fixture = useTicketPlanner();

    const { result, herdrCalls } = await runStartCommand(
      { gh: NEW_MILESTONE, herdr: [tabAnswer, fixture.sessionAnswer({}, { reportPaneId })] },
      ...START,
      ...args,
    );

    expect(result.code).toBe(0);
    const fields = readPromptFields(herdrCalls[1].at(-1) ?? "");
    expect(fields).toMatchObject({
      milestone_title: INITIAL_NAME,
      scripts_dir: herdrScriptsDir,
      report_pane_id: reportPaneId ?? null,
    });
    expect(existsSync(join(String(fields.scripts_dir), "send-pane-message.js"))).toBe(true);
    expect(fixture.rows().roleSessions).toMatchObject([{ report_pane_id: reportPaneId ?? null }]);
  });

  it("gives the folder of run 1 and no older run in the prompt", async () => {
    const fixture = useTicketPlanner();
    const session = sessionStartAnswer({
      agentName: AGENT_NAME,
      sessionArgs: ["-n", OWN_NAME, ...SESSION_ID_ARGS, ...MODEL_ARGS],
      prompt: ANY_ARG,
    });

    const { result, herdrCalls } = await runStartCommand({ gh: NEW_MILESTONE, herdr: [tabAnswer, session] }, ...START);

    expect(result.code).toBe(0);
    expect(readPromptFields(herdrCalls[1].at(-1) ?? "")).toMatchObject({
      run_folder: fixture.runFolder,
      older_run_folders: null,
    });
  });

  // Case 4
  it("stops when the milestone has no approved spec", async () => {
    const fixture = useTicketPlanner({ spec: false });

    const { result, ghCalls, herdrCalls } = await runStartCommand({}, ...START);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `the milestone ${SLUG} has no approved spec at ${join(fixture.finalPath, "spec.md")}\n`,
    });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(fixture.ticketPlanner)).toBe(false);
    expectNoRow(fixture);
  });

  it("stops when it cannot read the approved spec", async () => {
    const fixture = useTicketPlanner();
    const specPath = join(fixture.finalPath, "spec.md");
    rmSync(specPath);
    mkdirSync(specPath);

    const { result, ghCalls, herdrCalls } = await runStartCommand({}, ...START);

    expect(result).toEqual({ code: 1, out: "", err: `cannot read the approved spec at ${specPath}: EISDIR\n` });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(fixture.ticketPlanner)).toBe(false);
    expectNoRow(fixture);
  });

  // Cases 5 and 6, and an open row with no tab.
  it.each([
    { name: "an open ticket planner", sql: undefined, err: OPEN_ERROR },
    {
      name: "an ended ticket planner",
      sql: "UPDATE roles SET ended = 1",
      err: `the ticket planner of the milestone ${SLUG} ended\n`,
    },
    {
      name: "an ended ticket planner with a normal end",
      sql: "UPDATE roles SET ended = 1, end_kind = 'normal'",
      err: `the ticket planner of the milestone ${SLUG} ended\n`,
    },
    {
      name: "an open ticket planner with no stored tab",
      sql: "DELETE FROM role_sessions",
      err: `the milestone ${SLUG} already has an open ticket planner, but the role database has no tab for it\n`,
    },
  ])("stops for a milestone with $name", async ({ sql, err }) => {
    const fixture = useTicketPlanner();
    await fixture.seed();
    if (sql !== undefined) withRawDatabase(fixture.dbPath, (db) => db.exec(sql));
    const before = fixture.rows();

    const { result, ghCalls, herdrCalls } = await runStartCommand({}, ...START);

    expect(result).toEqual({ code: 1, out: "", err });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(fixture.ticketPlanner)).toBe(false);
    expect(fixture.rows()).toEqual(before);
  });

  // Case 7
  it.each(["m32: initial planner", 'M32: "Initial"\nPlanner'])(
    "uses the open milestone %j with its exact title and does not change it",
    async (title) => {
      const fixture = useTicketPlanner();
      const read = readAnswer({ title: "—", state: "open" }, { title, state: "open" });

      const { result, ghCalls, herdrCalls } = await runStartCommand(
        {
          gh: [read],
          herdr: [tabAnswer, fixture.sessionAnswer({}, { title })],
        },
        ...START,
      );

      expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
      expect(ghCalls).toEqual([read.args]);
      expect(readPromptFields(herdrCalls[1].at(-1) ?? "")).toMatchObject({ milestone_title: title });
    },
  );

  // Cases 8 to 10. test/issues/milestone.test.ts has the exact texts of the errors.
  it.each([
    {
      name: "a closed milestone",
      gh: [readAnswer({ title: "m32: initial planner", state: "closed" })],
      err: "m32: initial planner",
    },
    {
      name: "two matching milestones",
      gh: [readAnswer({ title: INITIAL_NAME, state: "open" }, { title: "m32: initial planner", state: "closed" })],
      err: "m32: initial planner",
    },
    { name: "a failed search", gh: [failedGhAnswer(readAnswer(), "HTTP 500\n")], err: "HTTP 500" },
    { name: "a failed make", gh: [readAnswer(), failedGhAnswer(createAnswer, "HTTP 422\n")], err: "HTTP 422" },
  ])("stops with no row and no tab for $name", async ({ gh, err }) => {
    const fixture = useTicketPlanner();

    const { result, ghCalls, herdrCalls } = await runStartCommand({ gh }, ...START);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain(err);
    expect(ghCalls).toEqual(gh.map(({ args }) => args));
    expect(herdrCalls).toEqual([]);
    expect(existsSync(fixture.ticketPlanner)).toBe(false);
    expectNoRow(fixture);
  });

  // Case 11
  it("keeps the files of the run folder", async () => {
    const fixture = useTicketPlanner();
    const draft = join(fixture.runFolder, "drafts", "a.md");
    const states = join(fixture.runFolder, "questions", "question-states.md");
    const statesText = `${EMPTY_STATE_TABLE}| tp-1.1 | open |\n`;
    writeFileWithParents(draft, "draft\n");
    writeFileWithParents(states, statesText);

    const { result } = await runStartCommand(
      { gh: NEW_MILESTONE, herdr: [tabAnswer, fixture.sessionAnswer()] },
      ...START,
    );

    expect(result.code).toBe(0);
    expect(readFileSync(draft, "utf8")).toBe("draft\n");
    expect(readFileSync(states, "utf8")).toBe(statesText);
  });

  // Case 12
  it("stores no row when the tab does not open, and a second start uses the milestone", async () => {
    const fixture = useTicketPlanner();

    const first = await runStartCommand(
      {
        gh: NEW_MILESTONE,
        herdr: [{ args: tabAnswer.args, stderr: "no workspace", exitCode: 1 }],
      },
      ...START,
    );

    expect(first.result).toMatchObject({ code: 1, out: "" });
    expect(first.result.err).toContain("no workspace");
    expect(first.result.err).not.toContain("The session can still run");
    expectNoRow(fixture);

    const read = readAnswer({ title: INITIAL_NAME, state: "open" });
    const second = await runStartCommand({ gh: [read], herdr: [tabAnswer, fixture.sessionAnswer()] }, ...START);

    expect(second.result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
    expect(second.ghCalls).toEqual([read.args]);
    expect(fixture.rows().roles).toMatchObject([{ ticket_planner_run: 1 }]);
  });

  it("prints the IDs of the open tab and starts no session when it cannot store the rows", async () => {
    const fixture = useTicketPlanner();
    (await openPlannerStoreAt(fixture.dataRoot)).close();
    withRawDatabase(fixture.dbPath, (db) =>
      db.exec("CREATE TRIGGER refuse BEFORE INSERT ON role_sessions BEGIN SELECT RAISE(ABORT, 'session refused'); END"),
    );

    const { result, herdrCalls } = await runStartCommand({ gh: NEW_MILESTONE, herdr: [tabAnswer] }, ...START);

    expect(result).toEqual({ code: 1, out: "", err: `session refused\n${NEW_TAB_ID_LINES}` });
    expect(herdrCalls).toEqual([tabAnswer.args]);
    expectNoRow(fixture);
  });

  // Case 13
  it.each([
    ["the code timeout", sessionStartFailure("timeout")],
    ["the code agent_name_not_found", sessionStartFailure("agent_name_not_found")],
    ["no code", { stderr: "herdr stopped", exitCode: 1 }],
  ])("keeps the rows after a start error with %s, and a second start stops", async (_name, answer) => {
    const fixture = useTicketPlanner();

    const first = await runStartCommand(
      { gh: NEW_MILESTONE, herdr: [tabAnswer, fixture.sessionAnswer(answer)] },
      ...START,
    );

    expect(first.result).toMatchObject({ code: 1, out: "" });
    expect(first.result.err.endsWith(`\n${NEW_TAB_ID_LINES}${STILL_RUNS}`)).toBe(true);
    const rows = fixture.rows();
    expect(rows.roles).toMatchObject([{ ticket_planner_run: 1, ended: 0 }]);
    expect(rows.roleSessions).toMatchObject([{ tab_id: "w1:t2", pane_id: "w1:p2" }]);

    const second = await runStartCommand({}, ...START);

    expect(second.result).toEqual({ code: 1, out: "", err: OPEN_ERROR });
    expect([second.ghCalls, second.herdrCalls]).toEqual([[], []]);
    expect(fixture.rows()).toEqual(rows);
  });

  // Case 14
  it("removes the rows when herdr refuses the agent name", async () => {
    const fixture = useTicketPlanner();

    const { result } = await runStartCommand(
      {
        gh: NEW_MILESTONE,
        herdr: [tabAnswer, fixture.sessionAnswer(sessionStartFailure("agent_name_taken"))],
      },
      ...START,
    );

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `Herdr start failed: agent_name_taken\nthe start failed\n${NEW_TAB_ID_LINES}${STILL_RUNS}`,
    });
    expectNoRow(fixture);
  });

  it("gives the start error and the removal error when it cannot remove the rows", async () => {
    const fixture = useTicketPlanner();
    (await openPlannerStoreAt(fixture.dataRoot)).close();
    withRawDatabase(fixture.dbPath, (db) =>
      db.exec("CREATE TRIGGER refuse BEFORE DELETE ON roles BEGIN SELECT RAISE(ABORT, 'removal refused'); END"),
    );

    const { result } = await runStartCommand(
      {
        gh: NEW_MILESTONE,
        herdr: [tabAnswer, fixture.sessionAnswer(sessionStartFailure("agent_name_taken"))],
      },
      ...START,
    );

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `Herdr start failed: agent_name_taken\nthe start failed\n${NEW_TAB_ID_LINES}${STILL_RUNS}cannot remove the ticket planner from the role database: removal refused\n`,
    });
    expect(fixture.rows().roles).toHaveLength(1);
  });

  // Case 15
  it.each([
    ["a good start", {}, 0],
    ["a start error", sessionStartFailure("timeout"), 1],
  ])("reads no pane after %s", async (_name, answer, code) => {
    const fixture = useTicketPlanner();

    const { result, herdrCalls } = await runStartCommand(
      {
        gh: NEW_MILESTONE,
        herdr: [tabAnswer, fixture.sessionAnswer(answer), { args: ["pane", "read", "w1:p2"], stdout: "SCREEN-TEXT" }],
      },
      ...START,
    );

    expect(result.code).toBe(code);
    expect(result.err).not.toContain("SCREEN-TEXT");
    expect(herdrCalls.map(([group, verb]) => `${group} ${verb}`)).toEqual(["tab create", "agent start"]);
  });

  it.each([
    { name: "a bad --report-to", args: ["--report-to", "p20"], env: {}, err: "--report-to must be" },
    { name: "no HERDR_PANE_ID", args: [], env: { HERDR_PANE_ID: undefined }, err: "HERDR_PANE_ID must be" },
  ])("stops for $name before the role database opens", async ({ args, env, err }) => {
    const fixture = useTicketPlanner();

    const { result, ghCalls, herdrCalls } = await runStartCommand({ env }, ...START, ...args);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain(err);
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(fixture.dbPath)).toBe(false);
  });

  // Each row has its own problem and all later problems.
  it.each([
    { first: "--report-to must be", name: "—", repo: "nope", reportTo: "p20" },
    { first: "repo key not found", name: "—", repo: "nope", reportTo: "w11:p20" },
    { first: "cannot make a path slug", name: "—", repo: REPO_KEY, reportTo: "w11:p20" },
    { first: "HERDR_PANE_ID must be", name: INITIAL_NAME, repo: REPO_KEY, reportTo: "w11:p20" },
  ])("gives only the first error: $first", async ({ first, name, repo, reportTo }) => {
    useTicketPlanner({ spec: false });

    const { result, ghCalls, herdrCalls } = await runStartCommand(
      { env: { HERDR_PANE_ID: undefined } },
      ...["ticket-planner", "start", name, "--repo", repo, "--report-to", reportTo],
    );

    expect(result).toMatchObject({ code: 1, out: "" });
    const errors = ["--report-to must be", "repo key not found", "cannot make a path slug", "HERDR_PANE_ID must be"];
    expect(errors.filter((error) => result.err.includes(error))).toEqual([first]);
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
  });

  it("changes an old planner.db to roles.db before the check of the spec", async () => {
    const fixture = useTicketPlanner({ spec: false });
    const oldPath = makeOldPlannerDatabase(fixture.dataRoot, 1, [
      { repoKey: REPO_KEY, slug: "M32-Initial-Planner", initialName: INITIAL_NAME },
    ]);

    const { result } = await runStartCommand({}, ...START);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("has no approved spec");
    expect(existsSync(oldPath)).toBe(false);
    expect(fixture.rows().roles).toMatchObject([{ role_type: "spec-planner", milestone_slug: SLUG }]);
  });

  it("stops with no row for a Jira repo", async () => {
    const fixture = useTicketPlanner({ issueTracker: { provider: "jira", project: "TEST" } });

    const { result, ghCalls, herdrCalls } = await runStartCommand({}, ...START);

    expect(result).toEqual({ code: 1, out: "", err: "the jira tracker has no milestones\n" });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(fixture.ticketPlanner)).toBe(false);
    expectNoRow(fixture);
  });

  it("names its options in the help and no option of a start in the present terminal", async () => {
    const { code, out } = await runCommand(commands, "ticket-planner", "start", "--help");

    expect(code).toBe(0);
    expect(out).toContain("[initial name]");
    expect(out).toContain("--repo <key>");
    expect(out).toContain("--report-to <pane-id>");
    expect(out).toContain("--handoff <file>");
    expect(out).not.toContain("--new-tab");
    expect(out).not.toContain("--no-session");
  });
});

const FIRST_NAME = /^ticket-planner-set-[a-z0-9]{6}$/;
const START_NO_NAME = ["ticket-planner", "start", "--repo", REPO_KEY];

// The good herdr answers of a start with no initial name. The first name and the session ID in the prompt are random.
function noNameAnswers(session: { kind?: string; sessionArgs?: string[] } = {}): HerdrAnswer[] {
  return [
    newTabAnswer(ANY_ARG),
    sessionStartAnswer({
      agentName: ANY_ARG,
      kind: session.kind,
      sessionArgs: ["-n", ANY_ARG, ...SESSION_ID_ARGS, ...(session.sessionArgs ?? MODEL_ARGS)],
      prompt: ANY_ARG,
    }),
  ];
}

// The label of the tab, the herdr agent name and the session name of the two calls of a start.
function startNames([tabCall, sessionCall]: string[][]): string[] {
  return [tabCall[tabCall.indexOf("--label") + 1], sessionCall[2], sessionCall[sessionCall.indexOf("-n") + 1]];
}

describe("ticket-planner start with no initial name", () => {
  it("sends no request to the issue tracker and makes no folder and no role database", async () => {
    const { dataRoot, dbPath } = useTicketPlanner({ spec: false });

    const { result, ghCalls } = await runStartCommand({ herdr: noNameAnswers() }, ...START_NO_NAME);

    expect(result.code).toBe(0);
    expect(ghCalls).toEqual([]);
    expect(existsSync(join(dataRoot, "codeguru42-tasker"))).toBe(false);
    expect(existsSync(dbPath)).toBe(false);
  });

  it("keeps the rows of the role database", async () => {
    const fixture = useTicketPlanner({ spec: false });
    await fixture.seed();
    const before = fixture.rows();

    const { result } = await runStartCommand({ herdr: noNameAnswers() }, ...START_NO_NAME);

    expect(result.code).toBe(0);
    expect(fixture.rows()).toEqual(before);
  });

  it("does not change an old planner.db to roles.db", async () => {
    const { dataRoot, dbPath } = useTicketPlanner({ spec: false });
    const oldPath = makeOldPlannerDatabase(dataRoot, 1);

    const { result } = await runStartCommand({ herdr: noNameAnswers() }, ...START_NO_NAME);

    expect(result.code).toBe(0);
    expect(existsSync(oldPath)).toBe(true);
    expect(existsSync(dbPath)).toBe(false);
  });

  it.each([
    { name: "null without --report-to", args: [], reportPaneId: undefined },
    { name: "the pane of --report-to", args: ["--report-to", "w11:p20"], reportPaneId: "w11:p20" },
  ])("gives the scripts folder and $name in the prompt", async ({ args, reportPaneId }) => {
    useTicketPlanner({ spec: false });

    const { result, herdrCalls } = await runStartCommand({ herdr: noNameAnswers() }, ...START_NO_NAME, ...args);

    expect(result.code).toBe(0);
    const fields = readPromptFields(herdrCalls[1].at(-1) ?? "");
    expect(fields).toEqual({
      repo_key: REPO_KEY,
      report_pane_id: reportPaneId ?? null,
      scripts_dir: herdrScriptsDir,
      subagent_overrides: null,
    });
    expect(existsSync(join(String(fields.scripts_dir), "send-pane-message.js"))).toBe(true);
  });

  it("gives two starts two different names", async () => {
    useTicketPlanner({ spec: false });

    const first = await runStartCommand({ herdr: noNameAnswers() }, ...START_NO_NAME);
    const second = await runStartCommand({ herdr: noNameAnswers() }, ...START_NO_NAME);

    expect([first.result.code, second.result.code]).toEqual([0, 0]);
    expect(startNames(first.herdrCalls)[0]).not.toBe(startNames(second.herdrCalls)[0]);
  });

  it("gives the values of the override options to the session and stores nothing", async () => {
    const { path, dataRoot } = useTicketPlanner({ spec: false });
    const answers = noNameAnswers({ sessionArgs: ["--model", "opus", "--effort", "low"] });

    const { result, herdrCalls } = await expectSameConfigFile(path, () =>
      runStartCommand({ herdr: answers }, ...START_NO_NAME, "--model", "opus", "--effort", "low"),
    );

    expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
    expect(herdrCalls).toEqual(answers.map(({ args }) => expectedCall(args)));
    expect(existsSync(dataRoot)).toBe(false);
  });

  it("starts for a Jira repo", async () => {
    useTicketPlanner({ spec: false, issueTracker: { provider: "jira", project: "TEST" } });

    const { result } = await runStartCommand({ herdr: noNameAnswers() }, ...START_NO_NAME);

    expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
  });

  it.each([
    {
      name: "a bad --report-to",
      args: ["--repo", REPO_KEY, "--report-to", "p20"],
      env: {},
      err: "--report-to must be",
    },
    { name: "an unknown --repo", args: ["--repo", "nope"], env: {}, err: "repo key not found: nope" },
    {
      name: "no HERDR_PANE_ID",
      args: ["--repo", REPO_KEY],
      env: { HERDR_PANE_ID: undefined },
      err: "HERDR_PANE_ID must be",
    },
  ])("stops for $name and opens no tab", async ({ args, env, err }) => {
    useTicketPlanner({ spec: false });

    const { result, herdrCalls } = await runStartCommand({ env }, "ticket-planner", "start", ...args);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain(err);
    expect(herdrCalls).toEqual([]);
  });

  it.each([HANDOFF_FILE, "notes.md"])("stops for --handoff %s", async (file) => {
    useTicketPlanner({ spec: false });

    const { result, ghCalls, herdrCalls } = await runStartCommand({}, ...START_NO_NAME, "--handoff", file);

    expect(result).toEqual({ code: 1, out: "", err: "--handoff needs an initial name\n" });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
  });
});

const REQUEST_NAME = "Fix Login";
const REQUEST_SLUG = "fix-login";
const NAME_ENV = { HERDR_TAB_ID: "w1:t2", HERDR_PANE_ID: "w1:p2" };

// The good herdr answers of the renames of the command. They accept each name.
const RENAMES: HerdrAnswer[] = [
  { args: ["tab", "rename", "w1:t2", ANY_ARG] },
  { args: ["agent", "rename", "w1:p2", ANY_ARG] },
  { args: ["pane", "send-text", "w1:p2", ANY_ARG] },
  { args: ["pane", "send-keys", "w1:p2", "enter"] },
];

// The answer of herdr for a rename of the agent in the first turn of its session, and the error line for it.
const PENDING = {
  stderr: herdrErrorJson("agent_launch_pending", "agent name cannot change while startup is pending"),
  exitCode: 1,
};
const PENDING_LINE =
  "rename agent: herdr agent rename w1:p2 ticket-planner-fix-login failed (agent_launch_pending): agent name cannot change while startup is pending";
const STORED_LINE = "The name is stored. Do not run the command again.";

const SESSION_ID = "0b0f6a52-5d0c-4c39-9d3e-0f4f8f6f2a11";

// The object of --start-values for a start with the raw entry.
function startValuesOf(entry: Record<string, unknown>, sessionId = SESSION_ID): Record<string, unknown> {
  const { provider, model, effort, config = {}, subagents } = entry;
  return { session_id: sessionId, provider, model, effort, config, subagents };
}

const CLAUDE_VALUES = JSON.stringify(startValuesOf(sessionRole("ticket-planner")));

const nameArgv = (name: string, startValues = CLAUDE_VALUES) => [
  ...["ticket-planner", "name", name, "--repo", REPO_KEY],
  ...["--start-values", startValues],
];

// Runs ticket-planner name in pane w1:p2. By default, the tracker has no milestone and each rename works.
function runName(
  name: string,
  {
    gh = [readAnswer()],
    herdr = RENAMES,
    env = {},
    startValues,
  }: Parameters<typeof runStartCommand>[0] & { startValues?: string } = {},
) {
  return runStartCommand({ gh, herdr, env: { ...NAME_ENV, ...env } }, ...nameArgv(name, startValues));
}

// The value of --start-values in the command line of a start prompt, after a shell removes the quotes.
function startValuesInPrompt(prompt: string): string {
  const quoted = /tasker ticket-planner name <name> --repo <repo_key> --start-values ((?:'[^']*'|\\')+)(?=\s)/.exec(
    prompt,
  );
  expect(quoted, "the command line of the prompt").not.toBeNull();
  // The PATH of a start command has only the fake commands.
  const shell = spawnSync("/bin/sh", ["-c", `set -- ${quoted?.[1] ?? ""}; printf '%s\\n' "$#" "$1"`], {
    encoding: "utf8",
  });
  const [count, value, ...rest] = shell.stdout.split("\n");
  expect([count, rest]).toEqual(["1", [""]]);
  return value;
}

// A data root for a ticket set planner.
function useRequest(repoFields: Pick<FixtureOptions, "sessions" | "issueTracker"> = {}) {
  const fixture = useTicketPlanner({ spec: false, ...repoFields });
  const nameFolder = join(fixture.dataRoot, "codeguru42-tasker", REQUEST_SLUG);
  return { ...fixture, nameFolder, runFolder: join(nameFolder, "ticket-planner", "1") };
}

describe("ticket-planner name", () => {
  // Cases 5 and 6
  it("makes the run folder, stores the rows and prints the name and the folder", async () => {
    const fixture = useRequest();

    const { result } = await runName(REQUEST_NAME);

    expect(result).toEqual({
      code: 0,
      out: `name: ticket-planner-fix-login\nfolder: ${fixture.runFolder}\n`,
      err: "",
    });
    for (const folder of ["drafts", "questions", "proposals", "writer", "decisions"]) {
      expect(existsSync(join(fixture.runFolder, folder)), folder).toBe(true);
    }
    expect(readFileSync(join(fixture.runFolder, "questions", "question-states.md"), "utf8")).toBe(EMPTY_STATE_TABLE);
    const { roles, roleSessions } = fixture.rows();
    expect(roles).toMatchObject([
      {
        role_type: "ticket-planner",
        repo_key: REPO_KEY,
        milestone_slug: REQUEST_SLUG,
        initial_name: REQUEST_NAME,
        ticket_planner_run: 1,
        ticket_planner_no_milestone: 1,
        ended: 0,
      },
    ]);
    expect(roleSessions).toMatchObject([
      {
        role_id: roles[0].id,
        tab_id: "w1:t2",
        pane_id: "w1:p2",
        report_pane_id: null,
        started_at: expect.any(String) as string,
      },
    ]);
    const found = await withPlannerStoreAt(fixture.dataRoot, (store) =>
      store.findTicketPlanner(REPO_KEY, REQUEST_SLUG),
    );
    expect(found).toMatchObject({ ended: false, tabId: "w1:t2", paneId: "w1:p2" });
  });

  // Case 10
  it.each([
    { name: "a closed milestone", milestones: [["fix: login", "closed"]], list: '"fix: login" (closed)' },
    { name: "an open milestone", milestones: [["fix: login", "open"]], list: '"fix: login" (open)' },
    {
      name: "two milestones",
      milestones: [
        ["fix: login", "closed"],
        ["Fix Login", "open"],
      ],
      list: '"fix: login" (closed), "Fix Login" (open)',
    },
  ] as { name: string; milestones: [string, Milestone["state"]][]; list: string }[])(
    "stops for $name with the slug",
    async ({ milestones, list }) => {
      const fixture = useRequest();
      const read = readAnswer(...milestones.map(([title, state]) => ({ title, state })));

      const { result, herdrCalls } = await runName(REQUEST_NAME, { gh: [read] });

      expect(result).toEqual({ code: 1, out: "", err: `a milestone already has the slug ${REQUEST_SLUG}: ${list}\n` });
      expect(herdrCalls).toEqual([]);
      expect(existsSync(fixture.nameFolder)).toBe(false);
      expectNoRow(fixture);
    },
  );

  // Case 11
  it.each([
    { name: "a folder", make: (path: string) => writeFileWithParents(join(path, "notes.md"), "notes\n") },
    { name: "a file", make: (path: string) => writeFileWithParents(path, "notes\n") },
  ])("stops for $name at the path of the name folder and does not change it", async ({ make }) => {
    const fixture = useRequest();
    make(fixture.nameFolder);
    const repoFolder = join(fixture.dataRoot, "codeguru42-tasker");
    const before = treeSnapshot(repoFolder);

    const { result, herdrCalls } = await runName(REQUEST_NAME);

    expect(result).toEqual({ code: 1, out: "", err: `the folder ${fixture.nameFolder} exists\n` });
    expect(herdrCalls).toEqual([]);
    expect(treeSnapshot(repoFolder)).toEqual(before);
    expectNoRow(fixture);
  });

  // Case 12
  it("stops for a failed search of the milestones", async () => {
    const fixture = useRequest();

    const { result, herdrCalls } = await runName(REQUEST_NAME, { gh: [failedGhAnswer(readAnswer(), "HTTP 500\n")] });

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("HTTP 500");
    expect(herdrCalls).toEqual([]);
    expect(existsSync(fixture.nameFolder)).toBe(false);
    expectNoRow(fixture);
  });

  it.each([
    { problem: "a missing HERDR_TAB_ID", env: { HERDR_TAB_ID: undefined }, lines: ["HERDR_TAB_ID"] },
    { problem: "a blank HERDR_TAB_ID", env: { HERDR_TAB_ID: " " }, lines: ["HERDR_TAB_ID"] },
    { problem: "a missing HERDR_PANE_ID", env: { HERDR_PANE_ID: undefined }, lines: ["HERDR_PANE_ID"] },
    { problem: "a blank HERDR_PANE_ID", env: { HERDR_PANE_ID: " " }, lines: ["HERDR_PANE_ID"] },
    {
      problem: "two missing IDs",
      env: { HERDR_TAB_ID: undefined, HERDR_PANE_ID: undefined },
      lines: ["HERDR_TAB_ID", "HERDR_PANE_ID"],
    },
  ])("stops for $problem before the role database opens", async ({ env, lines }) => {
    const fixture = useRequest();

    const { result, ghCalls, herdrCalls } = await runName(REQUEST_NAME, { env });

    const err = lines.map((variable) => `${variable} is missing or blank\n`).join("");
    expect(result).toEqual({ code: 1, out: "", err });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(fixture.nameFolder)).toBe(false);
    expect(existsSync(fixture.dbPath)).toBe(false);
  });

  it("gives a bad name, a missing ID and bad start values in one run", async () => {
    useRequest();

    const { result } = await runName("—", { env: { HERDR_TAB_ID: undefined }, startValues: "[]" });

    expect(result).toEqual({
      code: 1,
      out: "",
      err: 'cannot make a path slug from "—"\nHERDR_TAB_ID is missing or blank\n--start-values must be a JSON object\n',
    });
  });

  // Case 13
  it("removes the name folder when it cannot store the rows, and a second run works", async () => {
    const fixture = useRequest();
    (await openPlannerStoreAt(fixture.dataRoot)).close();
    withRawDatabase(fixture.dbPath, (db) =>
      db.exec("CREATE TRIGGER refuse BEFORE INSERT ON role_sessions BEGIN SELECT RAISE(ABORT, 'session refused'); END"),
    );

    const first = await runName(REQUEST_NAME);

    expect(first.result).toEqual({ code: 1, out: "", err: "session refused\n" });
    expect(first.herdrCalls).toEqual([]);
    expect(existsSync(fixture.nameFolder)).toBe(false);
    expectNoRow(fixture);

    withRawDatabase(fixture.dbPath, (db) => db.exec("DROP TRIGGER refuse"));
    const second = await runName(REQUEST_NAME);

    expect(second.result).toMatchObject({ code: 0, err: "" });
    expect(fixture.rows().roles).toHaveLength(1);
  });

  // With this umask, a new folder has the mode 0600, so nobody but root can make a folder in it.
  it.skipIf(process.getuid?.() === 0)("removes the name folder when it cannot make the run folder", async () => {
    const fixture = useRequest();
    (await openPlannerStoreAt(fixture.dataRoot)).close();
    mkdirSync(join(fixture.dataRoot, "codeguru42-tasker"), { recursive: true });
    const gh = fakeGh(useTempDir("tasker-name-gh-"), {}, [ghTokenAnswer("codeguru42", "gho_main"), readAnswer()]);
    const herdr = fakeHerdrInTemp([]);
    useProcessEnv({ ...NAME_ENV, PATH: herdr.env.PATH, TASKER_GH_BIN: gh.env.TASKER_GH_BIN });

    const before = process.umask(0o177);
    let result: Awaited<ReturnType<typeof runCommand>>;
    try {
      result = await runCommand(commands, ...nameArgv(REQUEST_NAME));
    } finally {
      process.umask(before);
    }

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("EACCES");
    expect(result.err).not.toContain("cannot remove the folder");
    expect(herdr.calls()).toEqual([]);
    expect(existsSync(fixture.nameFolder)).toBe(false);
    expectNoRow(fixture);
  });

  // Cases 7 to 9
  it.each([
    {
      kind: "claude" as const,
      name: REQUEST_NAME,
      finalName: "ticket-planner-fix-login",
      agentName: "ticket-planner-fix-login",
    },
    {
      kind: "claude" as const,
      name: "Fix the login page of the docs",
      finalName: "ticket-planner-fix-the-login-page-of-the-docs",
      agentName: "ticket-planner-fix-the-login-pag",
    },
    // tasker does not rename a pi session.
    {
      kind: "pi" as const,
      name: REQUEST_NAME,
      finalName: "ticket-planner-fix-login",
      agentName: "ticket-planner-fix-login",
    },
  ])("renames the tab, the agent and the session for the $kind request $name", async (row) => {
    useRequest();
    const startValues = JSON.stringify(startValuesOf(sessionRole("ticket-planner", row.kind)));

    const { result, herdrCalls } = await runName(row.name, { startValues });

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(herdrCalls).toEqual([
      ["tab", "rename", "w1:t2", row.finalName],
      ["agent", "rename", "w1:p2", row.agentName],
      ...(row.kind === "claude"
        ? [
            ["pane", "send-text", "w1:p2", `/rename ${row.finalName}`],
            ["pane", "send-keys", "w1:p2", "enter"],
          ]
        : []),
    ]);
  });

  // Case 14
  it("does the other renames and keeps the stored name when one rename fails", async () => {
    const fixture = useRequest();
    const [tab, agent, ...session] = RENAMES;

    const { result, herdrCalls } = await runName(REQUEST_NAME, { herdr: [tab, { ...agent, ...PENDING }, ...session] });

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `${PENDING_LINE}\nname: ticket-planner-fix-login\nfolder: ${fixture.runFolder}\n${STORED_LINE}\n`,
    });
    expect(herdrCalls).toEqual(RENAMES.map(({ args }) => expectedCall(args)));
    expect(existsSync(join(fixture.runFolder, "questions", "question-states.md"))).toBe(true);
    expect(fixture.rows().roles).toMatchObject([{ milestone_slug: REQUEST_SLUG, ended: 0 }]);
    expect(fixture.rows().roleSessions).toMatchObject([{ tab_id: "w1:t2", pane_id: "w1:p2" }]);
  });

  it("gives one error line for each failed rename", async () => {
    const fixture = useRequest();
    const [tab, agent, text] = RENAMES;
    const failure = (message: string) => ({ stderr: herdrErrorJson("unknown_target", message), exitCode: 1 });

    const { result, herdrCalls } = await runName(REQUEST_NAME, {
      herdr: [
        { ...tab, ...failure("no tab") },
        { ...agent, ...PENDING },
        { ...text, ...failure("no\npane") },
      ],
    });

    expect(result).toMatchObject({ code: 1, out: "" });
    const [tabLine, agentLine, sessionLine, ...rest] = result.err.split("\n");
    expect(tabLine).toBe("rename tab: herdr tab rename w1:t2 ticket-planner-fix-login failed (unknown_target): no tab");
    expect(agentLine).toBe(PENDING_LINE);
    expect(sessionLine).toContain("no\\npane");
    expect(rest).toEqual(["name: ticket-planner-fix-login", `folder: ${fixture.runFolder}`, STORED_LINE, ""]);
    expect(herdrCalls).toHaveLength(3);
  });

  it("changes nothing in a second run after a failed rename", async () => {
    const fixture = useRequest();
    const [tab, agent, ...session] = RENAMES;
    const first = await runName(REQUEST_NAME, { herdr: [tab, { ...agent, ...PENDING }, ...session] });
    expect(first.result.err).toContain(STORED_LINE);
    const files = treeSnapshot(fixture.nameFolder);
    const rows = fixture.rows();

    const { result, herdrCalls } = await runName(REQUEST_NAME);

    expect(result).toEqual({ code: 1, out: "", err: 'this session already has a name: "Fix Login"\n' });
    expect(herdrCalls).toEqual([]);
    expect(treeSnapshot(fixture.nameFolder)).toEqual(files);
    expect(fixture.rows()).toEqual(rows);
  });

  it("stops for a name that is too long for a folder", async () => {
    const fixture = useRequest();
    const name = "a".repeat(300);

    const { result, herdrCalls } = await runName(name);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain(`cannot make the folder ${join(fixture.dataRoot, "codeguru42-tasker", name)}: `);
    expect(result.err).toContain("ENAMETOOLONG");
    expect(herdrCalls).toEqual([]);
    expectNoRow(fixture);
  });

  it("stops for a bad role database before a call of the issue tracker", async () => {
    const fixture = useRequest();
    writeFileWithParents(fixture.dbPath, "not sqlite");

    const { result, ghCalls, herdrCalls } = await runName(REQUEST_NAME);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("file is not a database");
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(fixture.nameFolder)).toBe(false);
  });

  it("stops with no --repo in a folder whose origin no repo has", async () => {
    const origin = await makeGitOrigin();
    onTestFinished(() => origin.remove());
    const folder = process.cwd();
    onTestFinished(() => process.chdir(folder));
    useRequest();
    const herdr = fakeHerdrInTemp([]);
    useProcessEnv({ ...NAME_ENV, PATH: pathWithFirst(herdr.env.PATH, process.env) });
    process.chdir(join(origin.dir, "work"));

    const result = await runCommand(
      commands,
      ...["ticket-planner", "name", REQUEST_NAME, "--start-values", CLAUDE_VALUES],
    );

    expect(result).toEqual({
      code: 1,
      out: "",
      err: "no configured repo matches the URL of origin; pass --repo <key>\n",
    });
    expect(herdr.calls()).toEqual([]);
  });

  it("stops with no folder and no row for a Jira repo", async () => {
    const fixture = useRequest({ issueTracker: { provider: "jira", project: "TEST" } });

    const { result, herdrCalls } = await runName(REQUEST_NAME);

    expect(result).toEqual({ code: 1, out: "", err: "the jira tracker has no milestones\n" });
    expect(herdrCalls).toEqual([]);
    expect(existsSync(fixture.nameFolder)).toBe(false);
    expectNoRow(fixture);
  });

  // Case 15
  it("gives no approved spec to a later start with the same name", async () => {
    const fixture = useRequest();
    const named = await runName(REQUEST_NAME);
    expect(named.result.code).toBe(0);

    const { result, herdrCalls } = await runStartCommand(
      {},
      "ticket-planner",
      "start",
      REQUEST_NAME,
      "--repo",
      REPO_KEY,
    );

    const specPath = join(fixture.nameFolder, "spec-planners", "final", "spec.md");
    expect(result).toEqual({
      code: 1,
      out: "",
      err: `the milestone ${REQUEST_SLUG} has no approved spec at ${specPath}\n`,
    });
    expect(herdrCalls).toEqual([]);
  });

  describe("the start values", () => {
    const PI_ARGS = ["--provider", "openrouter", "--model", "openrouter/auto", "--thinking", "xhigh"];

    // Starts a session with no initial name and gives the values of its prompt and its session ID.
    async function startedValues(session: { kind: string; sessionArgs: string[] }, options: string[]) {
      const { result, herdrCalls } = await runStartCommand(
        { herdr: noNameAnswers(session) },
        ...START_NO_NAME,
        ...options,
      );
      expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
      return { startValues: startValuesInPrompt(herdrCalls[1].at(-1) ?? ""), sessionId: sessionIdOf(herdrCalls[1]) };
    }

    // The options that give each value of the entry to a start.
    const overrides = ({ provider, model, effort, config = {}, subagents }: Record<string, unknown>) => [
      ...["--provider", String(provider), "--model", String(model), "--effort", String(effort)],
      ...["--config", JSON.stringify(config), "--subagents", JSON.stringify(subagents)],
    ];

    it.each([
      {
        provider: "pi" as const,
        configured: "claude" as const,
        config: { correctiveTurns: 2 },
        sessionArgs: PI_ARGS,
        paneCalls: [],
      },
      {
        provider: "claude" as const,
        configured: "pi" as const,
        config: {},
        sessionArgs: MODEL_ARGS,
        paneCalls: [
          ["pane", "send-text", "w1:p2", "/rename ticket-planner-fix-login"],
          ["pane", "send-keys", "w1:p2", "enter"],
        ],
      },
    ])(
      "of a $provider start go from the prompt to the row with the entry on $configured",
      async ({ provider, configured, config, sessionArgs, paneCalls }) => {
        const fixture = useRequest({ sessions: completeSessions({ "ticket-planner": configured }) });
        const entry = { ...sessionRole("ticket-planner", provider), config };
        const { startValues, sessionId } = await startedValues({ kind: provider, sessionArgs }, overrides(entry));
        expect(JSON.parse(startValues)).toEqual(startValuesOf(entry, sessionId));

        const { result, herdrCalls } = await expectSameConfigFile(fixture.path, () =>
          runName(REQUEST_NAME, { startValues }),
        );

        expect(result).toMatchObject({ code: 0, err: "" });
        expect(fixture.rows().roleSessions.map(startValueColumns)).toEqual([storedStartValues(entry, sessionId)]);
        expect(herdrCalls.filter(([group]) => group === "pane")).toEqual(paneCalls);
      },
    );

    it("keep a model with an apostrophe", async () => {
      const fixture = useRequest();
      const model = "openrouter/o'neill's-model";
      const entry = sessionRole("ticket-planner", "pi");
      (entry.subagents as Record<string, unknown>).write = { model, effort: "low" };
      const { startValues, sessionId } = await startedValues({ kind: "pi", sessionArgs: PI_ARGS }, overrides(entry));

      const { result } = await runName(REQUEST_NAME, { startValues });

      expect(result).toMatchObject({ code: 0, err: "" });
      expect(fixture.rows().roleSessions.map(startValueColumns)).toEqual([storedStartValues(entry, sessionId)]);
    });

    const VALUES = startValuesOf(sessionRole("ticket-planner"));

    it.each([
      { name: "bad JSON", startValues: "{", parts: ["--start-values is not valid JSON: "] },
      { name: "an array", startValues: "[]", parts: ["--start-values must be a JSON object\n"] },
      {
        name: "an unknown key",
        startValues: JSON.stringify({ ...VALUES, maxPlannerSubagents: 5 }),
        parts: ["--start-values", "maxPlannerSubagents"],
      },
      {
        name: "a missing key",
        startValues: JSON.stringify({ ...VALUES, effort: undefined }),
        parts: ["--start-values", "effort"],
      },
      {
        name: "a session_id that is no UUID",
        startValues: JSON.stringify({ ...VALUES, session_id: "7" }),
        parts: ["--start-values", "session_id"],
      },
      {
        name: "a model of another provider",
        startValues: JSON.stringify({ ...VALUES, model: "openrouter/auto" }),
        parts: ["--start-values", "is not a claude model: openrouter/auto"],
      },
      {
        name: "a missing subagent",
        startValues: JSON.stringify({
          ...VALUES,
          subagents: { ...(VALUES.subagents as Record<string, unknown>), "ticket-list": undefined },
        }),
        parts: ["--start-values", "subagents.ticket-list"],
      },
    ])("stop the command for $name", async ({ startValues, parts }) => {
      const fixture = useRequest();

      const { result, ghCalls, herdrCalls } = await runName(REQUEST_NAME, { startValues });

      expect(result).toMatchObject({ code: 1, out: "" });
      for (const part of parts) expect(result.err).toContain(part);
      expect([ghCalls, herdrCalls]).toEqual([[], []]);
      expect(existsSync(fixture.dataRoot)).toBe(false);
    });

    it("are required", async () => {
      const fixture = useRequest();

      const { result, ghCalls, herdrCalls } = await runStartCommand(
        { gh: [readAnswer()], herdr: RENAMES, env: NAME_ENV },
        ...["ticket-planner", "name", REQUEST_NAME, "--repo", REPO_KEY],
      );

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toContain("required option '--start-values <json>' not specified");
      expect([ghCalls, herdrCalls]).toEqual([[], []]);
      expect(existsSync(fixture.dataRoot)).toBe(false);
    });

    it.each([
      {
        name: "an existing milestone",
        gh: [readAnswer({ title: REQUEST_NAME, state: "open" })],
        prepare: () => undefined,
        err: "a milestone already has the slug fix-login",
      },
      {
        name: "an existing folder",
        gh: [readAnswer()],
        prepare: (folder: string) => mkdirSync(folder, { recursive: true }),
        err: "fix-login exists",
      },
    ])("work again with another name after $name refused the first name", async ({ gh, prepare, err }) => {
      const fixture = useRequest();
      prepare(fixture.nameFolder);
      const first = await runName(REQUEST_NAME, { gh });
      expect(first.result).toMatchObject({ code: 1, out: "" });
      expect(first.result.err).toContain(err);

      const { result } = await runName("Fix Logout");

      expect(result).toMatchObject({ code: 0, err: "" });
      const { roles, roleSessions } = fixture.rows();
      expect(roles).toMatchObject([{ initial_name: "Fix Logout", milestone_slug: "fix-logout" }]);
      expect(roleSessions).toMatchObject([{ role_id: roles[0].id, session_id: SESSION_ID }]);
    });

    it.each([REQUEST_NAME, 'Fix "Login"'])("refuse a second name for a session with the name %s", async (first) => {
      const fixture = useRequest();
      expect((await runName(first)).result.code).toBe(0);
      const before = fixture.rows();

      const { result, ghCalls, herdrCalls } = await runName("Fix Logout");

      expect(result).toEqual({
        code: 1,
        out: "",
        err: `this session already has a name: ${JSON.stringify(first)}\n`,
      });
      expect([ghCalls, herdrCalls]).toEqual([[], []]);
      expect(existsSync(join(fixture.dataRoot, "codeguru42-tasker", "fix-logout"))).toBe(false);
      expect(fixture.rows()).toEqual(before);
    });
  });

  it("names the command and each other command in the help of the group", async () => {
    const { code, out } = await runCommand(commands, "ticket-planner", "--help");

    expect(code).toBe(0);
    expect(out).toMatch(/^ {2}name \[options\] <name>/m);
    expect(out.replace(/\s+/g, " ")).toContain(
      "Start, name or hand off a ticket planner, close the old tab after its handoff, end it, or print its data, its proposal files or its report",
    );
  });
});

describe("ticket-planner start after a forced end", () => {
  const openMilestone = readAnswer({ title: INITIAL_NAME, state: "open" });

  // The entries of the folder and the bytes of its files.
  const folderState = (folder: string) => {
    const entries = treeSnapshot(folder);
    const files = entries.filter(({ type }) => type === "file");
    return { entries, bytes: files.map(({ path }) => readFileSync(join(folder, path))) };
  };

  it("makes run 2 with its own row and folder and changes nothing of run 1", async () => {
    const fixture = useTicketPlanner();
    await fixture.forceEnd(await fixture.seed());
    writeFileWithParents(join(fixture.runFolder, "drafts", "a.md"), "draft\n");
    writeFileWithParents(join(fixture.runFolder, "ticket-list.md"), "list\n");
    writeFileWithParents(
      join(fixture.runFolder, "questions", "question-states.md"),
      `${EMPTY_STATE_TABLE}| tp-1.1 | open |\n`,
    );
    const before = fixture.rows();
    const run1 = folderState(fixture.runFolder);
    const session = fixture.sessionAnswer({}, { run: 2, olderRuns: [1] });

    const { result, herdrCalls } = await runStartCommand(
      { gh: [openMilestone], herdr: [tabAnswer, session] },
      ...START,
    );

    expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
    const { roles, roleSessions } = fixture.rows();
    expect(roles.slice(0, -1)).toEqual(before.roles);
    expect(roleSessions.slice(0, -1)).toEqual(before.roleSessions);
    const newRole = roles.at(-1);
    expect(newRole).toMatchObject({ ticket_planner_run: 2, ended: 0, ticket_planner_no_milestone: 0 });
    expect(roleSessions.at(-1)).toMatchObject({ role_id: newRole?.id, tab_id: "w1:t2", pane_id: "w1:p2" });
    const run2Folder = join(fixture.ticketPlanner, "2");
    for (const folder of ["drafts", "questions", "proposals", "writer", "decisions"]) {
      expect(existsSync(join(run2Folder, folder)), folder).toBe(true);
    }
    expect(readFileSync(join(run2Folder, "questions", "question-states.md"), "utf8")).toBe(EMPTY_STATE_TABLE);
    expect(folderState(fixture.runFolder)).toEqual(run1);
    expect(readPromptFields(herdrCalls[1].at(-1) ?? "")).toMatchObject({
      run_folder: run2Folder,
      older_run_folders: fixture.runFolder,
    });
  });

  it("makes run 3 after two forced ends and gives the newest older run first", async () => {
    const fixture = useTicketPlanner();
    for (const runNumber of [1, 2]) await fixture.forceEnd(await fixture.seed({ runNumber }));
    const session = fixture.sessionAnswer({}, { run: 3, olderRuns: [2, 1] });

    const { result, herdrCalls } = await runStartCommand(
      { gh: [openMilestone], herdr: [tabAnswer, session] },
      ...START,
    );

    expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
    expect(fixture.rows().roles.at(-1)).toMatchObject({ ticket_planner_run: 3, ended: 0 });
    expect(readPromptFields(herdrCalls[1].at(-1) ?? "").older_run_folders).toBe(
      `${join(fixture.ticketPlanner, "2")}\n${join(fixture.ticketPlanner, "1")}`,
    );
  });

  it("uses the folder of a start whose tab did not open", async () => {
    const fixture = useTicketPlanner();
    await fixture.forceEnd(await fixture.seed());
    const before = fixture.rows();
    const run2Folder = join(fixture.ticketPlanner, "2");

    const first = await runStartCommand(
      { gh: [openMilestone], herdr: [{ args: tabAnswer.args, stderr: "no workspace", exitCode: 1 }] },
      ...START,
    );

    expect(first.result).toMatchObject({ code: 1, out: "" });
    expect(first.result.err).toContain("no workspace");
    expect(fixture.rows()).toEqual(before);
    expect(existsSync(run2Folder)).toBe(true);

    const draft = join(run2Folder, "drafts", "a.md");
    writeFileWithParents(draft, "draft\n");
    const session = fixture.sessionAnswer({}, { run: 2, olderRuns: [1] });
    const second = await runStartCommand({ gh: [openMilestone], herdr: [tabAnswer, session] }, ...START);

    expect(second.result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
    expect(fixture.rows().roles.at(-1)).toMatchObject({ ticket_planner_run: 2, ended: 0 });
    expect(readFileSync(draft, "utf8")).toBe("draft\n");
  });

  it("removes only the rows of run 2 when herdr refuses the agent name", async () => {
    const fixture = useTicketPlanner();
    await fixture.forceEnd(await fixture.seed());
    const before = fixture.rows();
    const session = fixture.sessionAnswer(sessionStartFailure("agent_name_taken"), { run: 2, olderRuns: [1] });

    const { result } = await runStartCommand({ gh: [openMilestone], herdr: [tabAnswer, session] }, ...START);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `Herdr start failed: agent_name_taken\nthe start failed\n${NEW_TAB_ID_LINES}${STILL_RUNS}`,
    });
    expect(fixture.rows()).toEqual(before);
  });

  const REQUEST_START = ["ticket-planner", "start", REQUEST_NAME, "--repo", REPO_KEY];

  // Names a ticket set planner and writes a draft into its run folder.
  const useNamedRequest = async () => {
    const fixture = useRequest();
    const { result } = await runName(REQUEST_NAME);
    expect(result.code).toBe(0);
    writeFileWithParents(join(fixture.runFolder, "drafts", "a.md"), "draft\n");
    return fixture;
  };

  it("makes run 2 after the forced end of a ticket set planner", async () => {
    const fixture = await useNamedRequest();
    const run1 = folderState(fixture.runFolder);
    const end = await runStartCommand(
      { herdr: [{ args: ["tab", "close", "w1:t2"] }] },
      ...["ticket-planner", "end", REQUEST_NAME, "--repo", REPO_KEY, "--force"],
    );
    expect(end.result.code).toBe(0);
    writeApprovedSpec(fixture.dataRoot, "codeguru42-tasker", REQUEST_SLUG);
    const before = fixture.rows();
    const ownName = "ticket-planner-fix-login";
    const session = sessionStartAnswer({
      agentName: ownName,
      sessionArgs: ["-n", ownName, ...SESSION_ID_ARGS, ...MODEL_ARGS],
      prompt: ANY_ARG,
    });

    const { result, herdrCalls } = await runStartCommand(
      { gh: [readAnswer({ title: REQUEST_NAME, state: "open" })], herdr: [newTabAnswer(ownName), session] },
      ...REQUEST_START,
    );

    expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
    const { roles } = fixture.rows();
    expect(roles.slice(0, -1)).toEqual(before.roles);
    expect(roles.at(-1)).toMatchObject({ ticket_planner_run: 2, ended: 0, ticket_planner_no_milestone: 0 });
    const run2Folder = join(fixture.nameFolder, "ticket-planner", "2");
    expect(existsSync(run2Folder)).toBe(true);
    expect(readPromptFields(herdrCalls[1].at(-1) ?? "")).toMatchObject({
      run_folder: run2Folder,
      older_run_folders: null,
    });
    expect(folderState(fixture.runFolder)).toEqual(run1);
  });

  it("stops after the normal end of a ticket set planner", async () => {
    const fixture = await useNamedRequest();
    const roleId = Number(fixture.rows().roles[0].id);
    await withPlannerStoreAt(fixture.dataRoot, (store) => store.endRole(roleId, "normal"));
    writeApprovedSpec(fixture.dataRoot, "codeguru42-tasker", REQUEST_SLUG);
    const before = fixture.rows();

    const { result, ghCalls, herdrCalls } = await runStartCommand({}, ...REQUEST_START);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `the ticket planner of the milestone ${REQUEST_SLUG} ended\n`,
    });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(fixture.rows()).toEqual(before);
    expect(existsSync(join(fixture.nameFolder, "ticket-planner", "2"))).toBe(false);
  });
});

const HANDOFF_NAME = "M36 — Ticket Planner";
const HANDOFF_SLUG = "m36-ticket-planner";
const HANDOFF_OWN_NAME = "ticket-planner-m36-ticket-planner";
const HANDOFF_PATH = join(sep, "handoffs", HANDOFF_FILE);
const OLD_SESSION = { tabId: "w1:t2", paneId: "w1:p3" };
const NEW_SESSION = { tabId: "w1:t5", paneId: "w1:p6" };
const NEW_SESSION_ID_LINES = "tab: w1:t5\npane: w1:p6\n";
const NEW_SESSION_STILL_RUNS = "The session can still run in pane w1:p6.\n";
const OLD_PANE = { HERDR_PANE_ID: OLD_SESSION.paneId };

const HANDOFF_START = ["ticket-planner", "start", HANDOFF_NAME, "--repo", REPO_KEY, "--handoff", HANDOFF_PATH];

// A data root for the handoff of a ticket planner. It has no approved spec.
function useHandoff(repoFields: Pick<FixtureOptions, "sessions"> & { remote?: string } = {}) {
  const { path, dataRoot } = useOneRepoConfig(REPO_KEY, { sessions: completeSessions(), ...repoFields });
  const milestone = join(dataRoot, "codeguru42-tasker", HANDOFF_SLUG);
  const dbPath = roleDatabasePath(dataRoot);

  return {
    path,
    dataRoot,
    dbPath,
    milestone,
    rows: () => roleDatabaseTables(dbPath),
    // Stores the ticket planner with its old session and gives the ID of its role.
    seedTicketPlanner: (
      fields: {
        milestoneSlug?: string;
        initialName?: string;
        runNumber?: number;
        noMilestone?: boolean;
        startValues?: StoredStartValues;
      } = {},
    ): Promise<number> =>
      withPlannerStoreAt(dataRoot, (store) =>
        store.insertTicketPlanner({
          repoKey: REPO_KEY,
          milestoneSlug: HANDOFF_SLUG,
          initialName: HANDOFF_NAME,
          runNumber: 1,
          noMilestone: false,
          ...OLD_SESSION,
          reportPaneId: null,
          ...fields,
        }),
      ),
    // Stores the spec planner with this number and gives it an initial name of its own.
    seedSpecPlanner: (number: number): Promise<void> =>
      withPlannerStoreAt(dataRoot, (store) =>
        store.insertSpecPlanner({
          repoKey: REPO_KEY,
          slug: HANDOFF_SLUG,
          initialName: `M36: "Ticket" Planner ${number}`,
          number,
          tabId: null,
          paneId: null,
          parentPaneId: null,
        }),
      ),
    // Ends the spec planner with the newest start.
    endSpecPlanner: (): Promise<void> =>
      withPlannerStoreAt(dataRoot, (store) => endNewestSpecPlanner(store, REPO_KEY, HANDOFF_SLUG)),
    // The answer of the start of the new session. fields holds the output of herdr.
    sessionAnswer: (
      fields: Omit<HerdrAnswer, "args"> = {},
      expected: ExpectedRuns & {
        reportPaneId?: string;
        handoffPath?: string;
        kind?: string;
        sessionArgs?: string[];
      } = {},
    ): HerdrAnswer =>
      sessionStartAnswer(
        {
          agentName: "ticket-planner-m36-ticket-p-1530",
          kind: expected.kind,
          paneId: NEW_SESSION.paneId,
          sessionArgs: ["-n", HANDOFF_OWN_NAME, ...SESSION_ID_ARGS, ...(expected.sessionArgs ?? MODEL_ARGS)],
          prompt: ticketPlannerPrompt({
            repoKey: REPO_KEY,
            initialName: HANDOFF_NAME,
            milestoneSlug: HANDOFF_SLUG,
            milestoneTitle: null,
            finalPath: join(milestone, "spec-planners", "final"),
            ...runFolders(milestone, expected),
            reportPaneId: expected.reportPaneId,
            sessionHandoffPath: expected.handoffPath ?? HANDOFF_PATH,
          }),
        },
        fields,
      ),
  };
}

describe("ticket-planner handoff", () => {
  const newTab = newTabAnswer(HANDOFF_OWN_NAME, NEW_SESSION);
  const OLD_SESSION_ID = "5d1c7a90-3f1e-4b57-8c55-2a6f7a0d9b11";
  const REPORT_PANE = "w1:p3";
  const NO_OPEN_TICKET_PLANNER = `the milestone ${HANDOFF_SLUG} has no open ticket planner\n`;

  type Entry = Record<string, unknown>;
  type HandoffFixture = ReturnType<typeof useHandoff>;

  // The keys and the values of ticket-planner in completeSessions(), with the given values on top.
  const entryWith = (fields: Entry, provider: "claude" | "pi" = "claude"): Entry => ({
    ...sessionRole("ticket-planner", provider),
    ...fields,
  });
  const subagentsOf = (entry: Entry) => entry.subagents as Record<string, Entry>;

  // Stored values that differ from the configured ones in the session and in one subagent.
  const STORED = entryWith({
    model: "opus",
    effort: "high",
    subagents: { ...subagentsOf(entryWith({})), write: { model: "opus", effort: "high" } },
  });
  const STORED_ARGS = ["--model", "opus", "--effort", "high"];
  const STORED_PI = entryWith({ config: { correctiveTurns: 2 } }, "pi");
  const PI_ARGS = ["--provider", "openrouter", "--model", "openrouter/auto", "--thinking", "xhigh"];
  // The options that change the session and each subagent of STORED_PI to claude.
  const TO_CLAUDE = [
    ...["--provider", "claude", "--model", "opus"],
    ...["--subagents", JSON.stringify(subagentsOf(entryWith({})))],
  ];

  const storedValues = ({ provider, model, effort, config = {}, subagents }: Entry): StoredStartValues =>
    ({ sessionId: OLD_SESSION_ID, provider, model, effort, config, subagents }) as StoredStartValues;

  const runFolderOf = (fixture: HandoffFixture, { slug = HANDOFF_SLUG, run = 1 } = {}) =>
    join(fixture.dataRoot, "codeguru42-tasker", slug, "ticket-planner", String(run));

  // Writes a handoff file in the run folder and gives its path.
  const writeHandoff = (fixture: HandoffFixture, name = "1.md", at: { slug?: string; run?: number } = {}): string => {
    const path = join(runFolderOf(fixture, at), "handoffs", name);
    writeFileWithParents(path, "# Handoff\n");
    return path;
  };

  // The answer of the start of the new session. fields holds the output of herdr.
  const sessionAnswer = (
    fields: Omit<HerdrAnswer, "args"> = {},
    expected: { ownName?: string; agentName?: string; kind?: string; launchArgs?: string[] } = {},
  ): HerdrAnswer =>
    sessionStartAnswer(
      {
        agentName: expected.agentName ?? "ticket-planner-m36-ticket-plan-1",
        kind: expected.kind,
        paneId: NEW_SESSION.paneId,
        sessionArgs: [
          ...["-n", expected.ownName ?? HANDOFF_OWN_NAME, ...SESSION_ID_ARGS],
          ...(expected.launchArgs ?? STORED_ARGS),
        ],
        prompt: ANY_ARG,
      },
      fields,
    );

  // Runs the handoff in the pane of the old session. No run changes the configuration file.
  const handOff = (
    fixture: HandoffFixture,
    file: string,
    {
      name = HANDOFF_NAME,
      options = [],
      herdr = [],
      env = OLD_PANE,
    }: { name?: string; options?: string[]; herdr?: HerdrAnswer[]; env?: NodeJS.ProcessEnv } = {},
  ) =>
    expectSameConfigFile(fixture.path, () =>
      runStartCommand({ herdr, env }, ...["ticket-planner", "handoff", name, file, "--repo", REPO_KEY, ...options]),
    );

  // Hands off with success. It compares the output and the herdr arguments, and gives the start call and the fields of
  // the prompt.
  const goodHandoff = async (
    fixture: HandoffFixture,
    file: string,
    {
      session = sessionAnswer(),
      tab = newTab,
      ...input
    }: { session?: HerdrAnswer; tab?: HerdrAnswer; name?: string; options?: string[] } = {},
  ) => {
    const { result, ghCalls, herdrCalls } = await handOff(fixture, file, { ...input, herdr: [tab, session] });

    expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
    expect(herdrCalls).toEqual([tab.args, expectedCall(session.args)]);
    expect(ghCalls).toEqual([]);
    return { call: herdrCalls[1], fields: readPromptFields(herdrCalls[1].at(-1) ?? "") };
  };

  // Makes sure that the handoff added one session with the values of the entry and changed no other row. It gives the
  // new row.
  const expectNewSession = (
    fixture: HandoffFixture,
    before: ReturnType<typeof roleDatabaseTables>,
    added: { roleId: number; entry: Entry; sessionId: string; reportPaneId?: string },
  ) => {
    const { roleSessions, ...others } = fixture.rows();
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
    fixture: HandoffFixture,
    run: () => ReturnType<typeof runStartCommand>,
  ): Promise<string> => {
    // A read with rows() makes a missing file.
    const sessionRows = () => (existsSync(fixture.dbPath) ? fixture.rows().roleSessions : []);
    const before = sessionRows();

    const { result, herdrCalls } = await run();

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(herdrCalls.filter(([group, action]) => group === "tab" && action === "create")).toEqual([]);
    expect(sessionRows()).toEqual(before);
    return result.err;
  };

  describe("the values of the new session", () => {
    it("are the stored values of the old session, and not the configured ones", async () => {
      const fixture = useHandoff();
      const roleId = await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      const before = fixture.rows();

      const { call, fields } = await goodHandoff(fixture, writeHandoff(fixture));

      const row = expectNewSession(fixture, before, { roleId, entry: STORED, sessionId: sessionIdOf(call) });
      expect(fields.subagent_overrides).toBe(row.subagents);
    });

    it("keep an override in a second handoff with no option", async () => {
      const fixture = useHandoff();
      const roleId = await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      const lowArgs = ["--model", "opus", "--effort", "low"];
      const entry = { ...STORED, effort: "low" };

      const first = await goodHandoff(fixture, writeHandoff(fixture), {
        session: sessionAnswer({}, { launchArgs: lowArgs }),
        options: ["--effort", "low"],
      });
      const before = fixture.rows();
      const second = await goodHandoff(fixture, writeHandoff(fixture, "2.md"), {
        session: sessionAnswer({}, { launchArgs: lowArgs, agentName: "ticket-planner-m36-ticket-plan-2" }),
      });

      const [firstId, secondId] = [first, second].map(({ call }) => sessionIdOf(call));
      expect(before.roleSessions.map(startValueColumns)).toEqual([
        storedStartValues(STORED, OLD_SESSION_ID),
        storedStartValues(entry, firstId),
      ]);
      expectNewSession(fixture, before, { roleId, entry, sessionId: secondId });
      expect(secondId).not.toBe(firstId);
    });

    it("have the value of --subagents on top of the stored subagents", async () => {
      const fixture = useHandoff();
      const roleId = await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      const before = fixture.rows();
      const subagents = { ...subagentsOf(STORED), write: { model: "opus", effort: "low" } };

      const { call, fields } = await goodHandoff(fixture, writeHandoff(fixture), {
        options: ["--subagents", '{"write": {"effort": "low"}}'],
      });

      const row = expectNewSession(fixture, before, {
        roleId,
        entry: { ...STORED, subagents },
        sessionId: sessionIdOf(call),
      });
      expect(JSON.parse(String(fields.subagent_overrides))).toEqual(subagents);
      expect(fields.subagent_overrides).toBe(row.subagents);
    });

    it("have the keys of --config on top of the stored config", async () => {
      const fixture = useHandoff();
      const roleId = await fixture.seedTicketPlanner({ startValues: storedValues(STORED_PI) });
      const before = fixture.rows();

      const { call } = await goodHandoff(fixture, writeHandoff(fixture), {
        session: sessionAnswer({}, { kind: "pi", launchArgs: PI_ARGS }),
        options: ["--config", '{"trustedExtensions": ["a"]}'],
      });

      expectNewSession(fixture, before, {
        roleId,
        entry: { ...STORED_PI, config: { correctiveTurns: 2, trustedExtensions: ["a"] } },
        sessionId: sessionIdOf(call),
      });
    });

    it("stop the command when the stored config does not fit a new provider", async () => {
      const fixture = useHandoff();
      await fixture.seedTicketPlanner({ startValues: storedValues(STORED_PI) });
      const file = writeHandoff(fixture);

      expect(await stoppedHandoff(fixture, () => handOff(fixture, file, { options: TO_CLAUDE }))).toBe(
        refusedStartValues(REPO_KEY, "ticket-planner", ["config.correctiveTurns: unrecognized key"]),
      );
    });

    it("have an empty config after a new provider with --config '{}'", async () => {
      const fixture = useHandoff();
      const roleId = await fixture.seedTicketPlanner({ startValues: storedValues(STORED_PI) });
      const before = fixture.rows();

      const { call } = await goodHandoff(fixture, writeHandoff(fixture), {
        session: sessionAnswer({}, { launchArgs: ["--model", "opus", "--effort", "xhigh"] }),
        options: [...TO_CLAUDE, "--config", "{}"],
      });

      const entry = entryWith({ model: "opus", config: {} });
      expectNewSession(fixture, before, { roleId, entry, sessionId: sessionIdOf(call) });
    });

    it("stop the command with one line for each model that does not fit a new provider", async () => {
      const fixture = useHandoff();
      await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      const file = writeHandoff(fixture);

      const err = await stoppedHandoff(fixture, () => handOff(fixture, file, { options: ["--provider", "pi"] }));

      const issue = (path: string, model = "claude-sonnet-5-5") =>
        `${path}model: is not a pi model in the form <provider>/<model-id>: ${model}`;
      const expected = refusedStartValues(REPO_KEY, "ticket-planner", [
        issue("", "opus"),
        issue("subagents.write.", "opus"),
        issue("subagents.issue-planner."),
        ...["issue-draft", "issue-review", "issue-post"].map((name) =>
          issue(`subagents.issue-planner.subagents.${name}.`),
        ),
        ...["opener", "reuse", "ticket-list", "ticket-list-review"].map((name) => issue(`subagents.${name}.`)),
      ]);
      expect(err.split("\n")[0]).toBe("the start values of the role ticket-planner are not valid:");
      expect(err.split("\n").sort()).toEqual(expected.split("\n").sort());
    });

    it.each<[string, Partial<StoredStartValues> | undefined]>([
      ["no stored value", undefined],
      ["no stored provider", { provider: null }],
      ["no stored model", { model: null }],
      ["no stored effort", { effort: null }],
      ["no stored config", { config: null }],
      ["no stored subagents", { subagents: null }],
    ])("are the configured values with the override on top after a session with %s", async (_name, missing) => {
      const configured = entryWith({ effort: "medium" });
      const fixture = useHandoff({ sessions: { ...completeSessions(), "ticket-planner": configured } });
      const roleId = await fixture.seedTicketPlanner(
        missing === undefined ? {} : { startValues: { ...storedValues(STORED), ...missing } },
      );
      const before = fixture.rows();

      const { call, fields } = await goodHandoff(fixture, writeHandoff(fixture), {
        session: sessionAnswer({}, { launchArgs: ["--model", "sonnet", "--effort", "high"] }),
        options: ["--effort", "high"],
      });

      const entry = { ...configured, effort: "high" };
      const row = expectNewSession(fixture, before, { roleId, entry, sessionId: sessionIdOf(call) });
      expect(fields.subagent_overrides).toBe(row.subagents);
    });

    it("stop the command when the loader refuses a stored value", async () => {
      const fixture = useHandoff();
      const subagents = { ...subagentsOf(STORED), "old-subagent": { model: "opus", effort: "low" } };
      await fixture.seedTicketPlanner({ startValues: storedValues({ ...STORED, subagents }) });
      const file = writeHandoff(fixture);

      expect(await stoppedHandoff(fixture, () => handOff(fixture, file))).toBe(
        refusedStartValues(REPO_KEY, "ticket-planner", ["subagents.old-subagent: unrecognized key"]),
      );
    });
  });

  describe("the entries of the configuration", () => {
    it.each(["ticket-planner", "question"])("stop the command without %s, also with stored values", async (role) => {
      const fixture = useHandoff({ sessions: { ...completeSessions(), [role]: undefined } });
      await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      const file = writeHandoff(fixture);

      expect(await stoppedHandoff(fixture, () => handOff(fixture, file))).toBe(missingEntries(REPO_KEY, [role]));
    });

    it("stop the command before it makes a role database", async () => {
      const fixture = useHandoff({ sessions: { ...completeSessions(), "ticket-planner": undefined } });
      const file = writeHandoff(fixture);

      expect(await stoppedHandoff(fixture, () => handOff(fixture, file))).toBe(
        missingEntries(REPO_KEY, ["ticket-planner"]),
      );
      expect(existsSync(fixture.dbPath)).toBe(false);
    });
  });

  describe("the arguments", () => {
    const useStored = async () => {
      const fixture = useHandoff();
      await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      return fixture;
    };
    const nameProblem = (value: string) =>
      `the name of the handoff file must be <number>.md, with a number from 1 and no leading zero: ${JSON.stringify(value)}\n`;

    it("stop the command for a missing file", async () => {
      const fixture = await useStored();
      const file = join(runFolderOf(fixture), "handoffs", "1.md");

      expect(await stoppedHandoff(fixture, () => handOff(fixture, relative(process.cwd(), file)))).toBe(
        `the handoff file ${file} does not exist\n`,
      );
    });

    it("stop the command for a folder with the name of a file", async () => {
      const fixture = await useStored();
      const file = join(runFolderOf(fixture), "handoffs", "1.md");
      mkdirSync(file, { recursive: true });

      expect(await stoppedHandoff(fixture, () => handOff(fixture, file))).toBe(
        `cannot read the handoff file ${file}: EISDIR\n`,
      );
    });

    it.each(["notes.md", "0.md", "01.md", "2026-12-25-1530-x.md"])("stop the command for the name %s", async (name) => {
      const fixture = await useStored();
      const file = writeHandoff(fixture, name);

      expect(await stoppedHandoff(fixture, () => handOff(fixture, file))).toBe(nameProblem(file));
    });

    it("give the problems of the file name and of --subagents in one run", async () => {
      const fixture = await useStored();
      const file = writeHandoff(fixture, "notes.md");

      const err = await stoppedHandoff(fixture, () => handOff(fixture, file, { options: ["--subagents", "x"] }));

      expect(err.startsWith(`${nameProblem(file)}--subagents is not valid JSON: `)).toBe(true);
      expect(err.trimEnd().split("\n")).toHaveLength(2);
    });

    it("stop the command with no file", async () => {
      const fixture = await useStored();

      const err = await stoppedHandoff(fixture, () =>
        runStartCommand({ env: OLD_PANE }, "ticket-planner", "handoff", HANDOFF_NAME, "--repo", REPO_KEY),
      );

      expect(err).toContain("missing required argument 'file'");
    });

    it.each<[string, { options?: string[]; env?: NodeJS.ProcessEnv }, RegExp]>([
      ["an unknown provider", { options: ["--provider", "codex"] }, /--provider.*Allowed choices are claude, pi\./],
      [
        "an unknown effort",
        { options: ["--effort", "huge"] },
        /--effort.*Allowed choices are low, medium, high, xhigh, max\./,
      ],
      ["a bad --report-to", { options: ["--report-to", "p3"] }, /^--report-to must be a workspace:pane ID: "p3"\n$/],
      ["an empty HERDR_PANE_ID", { env: { HERDR_PANE_ID: "" } }, /^HERDR_PANE_ID must be a workspace:pane ID: ""\n$/],
    ])("stop the command for %s", async (_name, input, error) => {
      const fixture = await useStored();
      const file = writeHandoff(fixture);

      expect(await stoppedHandoff(fixture, () => handOff(fixture, file, input))).toMatch(error);
    });
  });

  describe("the open roles of the milestone", () => {
    it("stop the command with no ticket planner", async () => {
      const fixture = useHandoff();
      const file = writeHandoff(fixture);

      expect(await stoppedHandoff(fixture, () => handOff(fixture, file))).toBe(NO_OPEN_TICKET_PLANNER);
    });

    it("stop the command with an ended ticket planner", async () => {
      const fixture = useHandoff();
      const roleId = await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      await withPlannerStoreAt(fixture.dataRoot, (store) => store.endRole(roleId, "forced"));
      const file = writeHandoff(fixture);

      expect(await stoppedHandoff(fixture, () => handOff(fixture, file))).toBe(NO_OPEN_TICKET_PLANNER);
    });

    it("stop the command with an open spec planner", async () => {
      const fixture = useHandoff();
      await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      await fixture.seedSpecPlanner(1);
      const file = writeHandoff(fixture);

      expect(await stoppedHandoff(fixture, () => handOff(fixture, file))).toBe(
        `the milestone ${HANDOFF_SLUG} has the open spec planner 1, so its ticket planner cannot hand off\n` +
          'initial name: "M36: \\"Ticket\\" Planner 1"\n',
      );
    });
  });

  describe("a failed start", () => {
    it("stores no row when the tab does not open", async () => {
      const fixture = useHandoff();
      await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      const before = fixture.rows();

      const { result, herdrCalls } = await handOff(fixture, writeHandoff(fixture), {
        herdr: [{ args: newTab.args, stderr: "no workspace", exitCode: 1 }],
      });

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toContain("no workspace");
      expect(herdrCalls).toEqual([newTab.args]);
      expect(fixture.rows()).toEqual(before);
    });

    it("starts no session when it cannot store the row", async () => {
      const fixture = useHandoff();
      await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      withRawDatabase(fixture.dbPath, (db) =>
        db.exec(
          "CREATE TRIGGER refuse BEFORE INSERT ON role_sessions BEGIN SELECT RAISE(ABORT, 'session refused'); END",
        ),
      );
      const before = fixture.rows();

      const { result, herdrCalls } = await handOff(fixture, writeHandoff(fixture), { herdr: [newTab] });

      expect(result).toEqual({ code: 1, out: "", err: `session refused\n${NEW_SESSION_ID_LINES}` });
      expect(herdrCalls).toEqual([newTab.args]);
      expect(fixture.rows()).toEqual(before);
    });

    it.each([
      { name: "agent_name_taken", answer: sessionStartFailure("agent_name_taken"), removed: true },
      { name: "timeout", answer: sessionStartFailure("timeout"), removed: false },
      { name: "agent_name_not_found", answer: sessionStartFailure("agent_name_not_found"), removed: false },
      { name: "herdr stopped", answer: { stderr: "herdr stopped", exitCode: 1 }, removed: false },
    ])("with the error $name removes the new row: $removed", async ({ name, answer, removed }) => {
      const fixture = useHandoff();
      const roleId = await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      const before = fixture.rows();

      const { result, herdrCalls } = await handOff(fixture, writeHandoff(fixture), {
        herdr: [newTab, sessionAnswer(answer)],
      });

      expect(result).toMatchObject({ code: 1, out: "" });
      expect(result.err).toContain(name);
      expect(result.err.endsWith(`\n${NEW_SESSION_ID_LINES}${NEW_SESSION_STILL_RUNS}`)).toBe(true);
      if (removed) {
        expect(fixture.rows()).toEqual(before);
      } else {
        expectNewSession(fixture, before, { roleId, entry: STORED, sessionId: sessionIdOf(herdrCalls[1]) });
      }
    });
  });

  describe("the prompt", () => {
    it("gives the data of run 2 after a forced end of run 1", async () => {
      const fixture = useHandoff();
      const oldRoleId = await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      await withPlannerStoreAt(fixture.dataRoot, (store) => store.endRole(oldRoleId, "forced"));
      const roleId = await fixture.seedTicketPlanner({
        runNumber: 2,
        startValues: { ...storedValues(STORED), sessionId: SESSION_ID },
      });
      const before = fixture.rows();
      const file = writeHandoff(fixture, "1.md", { run: 2 });

      const { call, fields } = await goodHandoff(fixture, file, { options: ["--report-to", REPORT_PANE] });

      expect(fields).toEqual({
        repo_key: REPO_KEY,
        initial_name: HANDOFF_NAME,
        own_name: HANDOFF_OWN_NAME,
        milestone_slug: HANDOFF_SLUG,
        final_path: join(fixture.milestone, "spec-planners", "final"),
        run_folder: runFolderOf(fixture, { run: 2 }),
        older_run_folders: runFolderOf(fixture, { run: 1 }),
        report_pane_id: REPORT_PANE,
        scripts_dir: herdrScriptsDir,
        session_handoff_path: file,
        subagent_overrides: JSON.stringify(STORED.subagents),
      });
      expect(call.at(-1)).toContain("This start is a start after a handoff.");
      expectNewSession(fixture, before, {
        roleId,
        entry: STORED,
        sessionId: sessionIdOf(call),
        reportPaneId: REPORT_PANE,
      });
    });

    it("gives no data of a milestone to a ticket set planner", async () => {
      const fixture = useHandoff();
      const ownName = "ticket-planner-fix-login";
      await fixture.seedTicketPlanner({
        milestoneSlug: REQUEST_SLUG,
        initialName: REQUEST_NAME,
        noMilestone: true,
        startValues: storedValues(STORED),
      });
      const file = writeHandoff(fixture, "1.md", { slug: REQUEST_SLUG });

      const { fields } = await goodHandoff(fixture, file, {
        name: REQUEST_NAME,
        tab: newTabAnswer(ownName, NEW_SESSION),
        session: sessionAnswer({}, { ownName, agentName: `${ownName}-1` }),
      });

      expect(fields).toEqual({
        repo_key: REPO_KEY,
        initial_name: REQUEST_NAME,
        own_name: ownName,
        milestone_slug: null,
        final_path: null,
        run_folder: runFolderOf(fixture, { slug: REQUEST_SLUG }),
        older_run_folders: null,
        report_pane_id: null,
        scripts_dir: herdrScriptsDir,
        session_handoff_path: file,
        subagent_overrides: JSON.stringify(STORED.subagents),
      });
    });

    it("gives the absolute path of a relative file and the stored initial name", async () => {
      const fixture = useHandoff();
      await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });
      const file = writeHandoff(fixture);

      const { fields } = await goodHandoff(fixture, relative(process.cwd(), file), { name: "m36: ticket planner" });

      expect(fields).toMatchObject({ session_handoff_path: file, initial_name: HANDOFF_NAME });
    });
  });

  it.each([
    ["2.md", "ticket-planner-m36-ticket-plan-2"],
    ["10.md", "ticket-planner-m36-ticket-pla-10"],
  ])("gives the file %s the herdr agent name %s", async (name, agentName) => {
    const fixture = useHandoff();
    await fixture.seedTicketPlanner({ startValues: storedValues(STORED) });

    await goodHandoff(fixture, writeHandoff(fixture, name), { session: sessionAnswer({}, { agentName }) });

    expect(agentName).toHaveLength(32);
  });
});

describe("ticket-planner start --handoff", () => {
  const newTab = newTabAnswer(HANDOFF_OWN_NAME, NEW_SESSION);

  // The rows after a start that stored the new session of the role.
  const withNewSession = (
    before: ReturnType<typeof roleDatabaseTables>,
    roleId: number,
    reportPaneId: string | null = null,
  ) => ({
    ...before,
    roleSessions: [
      ...before.roleSessions,
      {
        id: expect.any(Number) as number,
        role_id: roleId,
        tab_id: NEW_SESSION.tabId,
        pane_id: NEW_SESSION.paneId,
        report_pane_id: reportPaneId,
        started_at: expect.any(String) as string,
        // The model and the effort of ticket-planner in completeSessions().
        session_id: expect.stringMatching(UUID) as string,
        provider_session_id: null,
        provider: "claude",
        model: "sonnet",
        effort: "xhigh",
        subagents: expect.any(String) as string,
        config: "{}",
      },
    ],
  });

  it.each([
    { name: "the pane of --report-to", args: ["--report-to", "w1:p3"], reportPaneId: "w1:p3" },
    { name: "no report pane", args: [], reportPaneId: undefined },
  ])("starts a new session with $name, adds its row and changes no old row", async ({ args, reportPaneId }) => {
    const fixture = useHandoff();
    const roleId = await fixture.seedTicketPlanner();
    const before = fixture.rows();
    const session = fixture.sessionAnswer({}, { reportPaneId });

    const { result, ghCalls, herdrCalls } = await runStartCommand(
      { herdr: [newTab, session], env: OLD_PANE },
      ...HANDOFF_START,
      ...args,
    );

    expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
    expect(herdrCalls).toEqual([newTab.args, expectedCall(session.args)]);
    expect(ghCalls).toEqual([]);
    expect(readPromptFields(herdrCalls[1].at(-1) ?? "")).toMatchObject({
      milestone_title: null,
      report_pane_id: reportPaneId ?? null,
      session_handoff_path: HANDOFF_PATH,
    });
    expect(fixture.rows()).toEqual(withNewSession(before, roleId, reportPaneId));
    expect(existsSync(fixture.milestone)).toBe(false);
  });

  it.each([
    {
      name: "the configured values after a start with none",
      startOptions: [],
      handoffOptions: [],
      firstValues: {},
      secondValues: {},
    },
    {
      name: "the configured model after a start with --model",
      startOptions: ["--model", "opus"],
      handoffOptions: [],
      firstValues: { model: "opus" },
      secondValues: {},
    },
    {
      name: "the values of its own options",
      startOptions: [],
      handoffOptions: ["--model", "opus", "--effort", "low"],
      firstValues: {},
      secondValues: { model: "opus", effort: "low" },
    },
  ])("stores $name with a new session ID and does not change the old row", async (row) => {
    const fixture = useTicketPlanner();
    const configured = completeSessions()["ticket-planner"];
    const modelArgs = ({ model = "sonnet", effort = "xhigh" }: { model?: string; effort?: string }) => [
      ...["--model", model, "--effort", effort],
    ];
    const first = await runStartCommand(
      {
        gh: NEW_MILESTONE,
        herdr: [tabAnswer, fixture.sessionAnswer({}, { sessionArgs: modelArgs(row.firstValues) })],
      },
      ...START,
      ...row.startOptions,
    );
    expect(first.result).toMatchObject({ code: 0, err: "" });
    const before = fixture.rows();
    const session = sessionStartAnswer({
      agentName: ANY_ARG,
      paneId: NEW_SESSION.paneId,
      sessionArgs: ["-n", OWN_NAME, ...SESSION_ID_ARGS, ...modelArgs(row.secondValues)],
      prompt: ANY_ARG,
    });

    const second = await expectSameConfigFile(fixture.path, () =>
      runStartCommand(
        { herdr: [newTabAnswer(OWN_NAME, NEW_SESSION), session], env: { HERDR_PANE_ID: "w1:p2" } },
        ...START,
        ...["--handoff", join(sep, "handoffs", `2026-12-25-1530-${SLUG}-ticket-planner.md`)],
        ...row.handoffOptions,
      ),
    );

    expect(second.result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
    const { roleSessions } = fixture.rows();
    expect(roleSessions).toHaveLength(2);
    expect(roleSessions[0]).toEqual(before.roleSessions[0]);
    const [firstId, secondId] = [first, second].map(({ herdrCalls }) => sessionIdOf(herdrCalls[1]));
    expect(roleSessions.map(startValueColumns)).toEqual([
      storedStartValues({ ...configured, ...row.firstValues }, firstId),
      storedStartValues({ ...configured, ...row.secondValues }, secondId),
    ]);
    expect(secondId).not.toBe(firstId);
  });

  // Hands off the open run 2 after a forced end of run 1. It gives the fields of the start prompt.
  const handOffRun2 = async (fixture: ReturnType<typeof useHandoff>, run1: { noMilestone: boolean }) => {
    const roleId = await fixture.seedTicketPlanner({ runNumber: 1, ...run1 });
    await withPlannerStoreAt(fixture.dataRoot, (store) => store.endRole(roleId, "forced"));
    await fixture.seedTicketPlanner({ runNumber: 2 });
    const session = sessionStartAnswer({
      agentName: "ticket-planner-m36-ticket-p-1530",
      paneId: NEW_SESSION.paneId,
      sessionArgs: ["-n", HANDOFF_OWN_NAME, ...SESSION_ID_ARGS, ...MODEL_ARGS],
      prompt: ANY_ARG,
    });

    const { result, herdrCalls } = await runStartCommand({ herdr: [newTab, session], env: OLD_PANE }, ...HANDOFF_START);

    expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
    return readPromptFields(herdrCalls[1].at(-1) ?? "");
  };

  it("gives the folders of the open run and of its older run in the prompt", async () => {
    const fixture = useHandoff();

    expect(await handOffRun2(fixture, { noMilestone: false })).toMatchObject({
      run_folder: join(fixture.milestone, "ticket-planner", "2"),
      older_run_folders: join(fixture.milestone, "ticket-planner", "1"),
    });
  });

  it("leaves a run with no milestone out of the older runs in the prompt", async () => {
    const fixture = useHandoff();

    expect(await handOffRun2(fixture, { noMilestone: true })).toMatchObject({
      run_folder: join(fixture.milestone, "ticket-planner", "2"),
      older_run_folders: null,
    });
  });

  it("gives the absolute path of a relative file and the stored initial name", async () => {
    const fixture = useHandoff();
    await fixture.seedTicketPlanner();
    const session = fixture.sessionAnswer({}, { handoffPath: join(process.cwd(), "handoffs", HANDOFF_FILE) });

    const { result, herdrCalls } = await runStartCommand(
      { herdr: [newTab, session], env: OLD_PANE },
      ...["ticket-planner", "start", "m36: ticket planner", "--repo", REPO_KEY],
      ...["--handoff", join("handoffs", HANDOFF_FILE)],
    );

    expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
    expect(herdrCalls).toEqual([newTab.args, expectedCall(session.args)]);
  });

  describe("for a ticket set planner", () => {
    const REQUEST = { milestoneSlug: REQUEST_SLUG, initialName: REQUEST_NAME, noMilestone: true };
    const REQUEST_HANDOFF_FILE = "2026-12-25-1530-fix-login-ticket-planner.md";
    const tab = newTabAnswer("ticket-planner-fix-login", NEW_SESSION);
    const session = sessionStartAnswer({
      agentName: "ticket-planner-fix-login-1530",
      paneId: NEW_SESSION.paneId,
      sessionArgs: ["-n", "ticket-planner-fix-login", ...SESSION_ID_ARGS, ...MODEL_ARGS],
      prompt: ANY_ARG,
    });

    const nameFolder = (fixture: ReturnType<typeof useHandoff>) =>
      join(fixture.dataRoot, "codeguru42-tasker", REQUEST_SLUG);

    const handOff = (name: string, handoffPath: string, ...args: string[]) =>
      runStartCommand(
        { herdr: [tab, session], env: OLD_PANE },
        ...["ticket-planner", "start", name, "--repo", REPO_KEY, "--handoff", handoffPath, ...args],
      );

    it.each([
      { name: "the pane of --report-to", args: ["--report-to", "w1:p3"], reportPaneId: "w1:p3" },
      { name: "no report pane", args: [], reportPaneId: undefined },
    ])("gives the handoff prompt of a ticket set planner, with $name", async ({ args, reportPaneId }) => {
      const fixture = useHandoff();
      const roleId = await fixture.seedTicketPlanner(REQUEST);
      const before = fixture.rows();
      const handoffPath = join(sep, "handoffs", REQUEST_HANDOFF_FILE);

      const { result, ghCalls, herdrCalls } = await handOff(REQUEST_NAME, handoffPath, ...args);

      expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
      expect(herdrCalls).toHaveLength(2);
      const prompt = ticketPlannerNoMilestoneHandoffPrompt({
        repoKey: REPO_KEY,
        initialName: REQUEST_NAME,
        runFolder: join(nameFolder(fixture), "ticket-planner", "1"),
        reportPaneId,
        sessionHandoffPath: handoffPath,
      });
      // The start joins the lines of the prompt.
      expect(herdrCalls[1].at(-1)).toBe(prompt.replaceAll("\n", " "));
      expect(ghCalls).toEqual([]);
      expect(fixture.rows()).toEqual(withNewSession(before, roleId, reportPaneId));
      expect(existsSync(nameFolder(fixture))).toBe(false);
    });

    it("gives the stored name, the stored run and an absolute path", async () => {
      const fixture = useHandoff();
      await fixture.seedTicketPlanner({ ...REQUEST, runNumber: 2 });

      const { result, herdrCalls } = await handOff("fix login", join("handoffs", REQUEST_HANDOFF_FILE));

      expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
      expect(readPromptFields(herdrCalls[1].at(-1) ?? "")).toEqual({
        repo_key: REPO_KEY,
        initial_name: REQUEST_NAME,
        run_folder: join(nameFolder(fixture), "ticket-planner", "2"),
        report_pane_id: null,
        scripts_dir: herdrScriptsDir,
        session_handoff_path: join(process.cwd(), "handoffs", REQUEST_HANDOFF_FILE),
        subagent_overrides: null,
      });
    });
  });

  it("changes no file of the run folder and makes no other entry", async () => {
    const fixture = useHandoff();
    await fixture.seedTicketPlanner();
    const run = join(fixture.milestone, "ticket-planner", "1");
    const draft = join(run, "drafts", "a.md");
    const states = join(run, "questions", "question-states.md");
    const statesText = `${EMPTY_STATE_TABLE}| tp-1.1 | open |\n`;
    writeFileWithParents(draft, "draft\n");
    writeFileWithParents(states, statesText);
    const before = treeSnapshot(fixture.milestone);

    const { result } = await runStartCommand(
      { herdr: [newTab, fixture.sessionAnswer()], env: OLD_PANE },
      ...HANDOFF_START,
    );

    expect(result.code).toBe(0);
    expect(treeSnapshot(fixture.milestone)).toEqual(before);
    expect(readFileSync(draft, "utf8")).toBe("draft\n");
    expect(readFileSync(states, "utf8")).toBe(statesText);
  });

  it.each<[string, (fixture: ReturnType<typeof useHandoff>) => Promise<unknown>]>([
    ["no ticket planner", (fixture) => withPlannerStoreAt(fixture.dataRoot, () => undefined)],
    [
      "an ended ticket planner",
      async (fixture) => {
        await fixture.seedTicketPlanner();
        withRawDatabase(fixture.dbPath, (db) => db.exec("UPDATE roles SET ended = 1"));
      },
    ],
  ])("stops for a milestone with %s", async (_name, seed) => {
    const fixture = useHandoff();
    await seed(fixture);
    const before = fixture.rows();

    const { result, ghCalls, herdrCalls } = await runStartCommand({ env: OLD_PANE }, ...HANDOFF_START);

    expect(result).toEqual({ code: 1, out: "", err: `the milestone ${HANDOFF_SLUG} has no open ticket planner\n` });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(fixture.rows()).toEqual(before);
  });

  it.each([
    { name: "the newest one", endFirst: true, number: 2 },
    { name: "one behind a newer ended one", endFirst: false, number: 1 },
  ])("stops for an open spec planner that is $name", async ({ endFirst, number }) => {
    const fixture = useHandoff();
    await fixture.seedTicketPlanner();
    await fixture.seedSpecPlanner(1);
    if (endFirst) await fixture.endSpecPlanner();
    await fixture.seedSpecPlanner(2);
    if (!endFirst) await fixture.endSpecPlanner();
    const before = fixture.rows();

    const { result, ghCalls, herdrCalls } = await runStartCommand({ env: OLD_PANE }, ...HANDOFF_START);

    expect(result).toEqual({
      code: 1,
      out: "",
      err:
        `the milestone ${HANDOFF_SLUG} has the open spec planner ${number}, so its ticket planner cannot hand off\n` +
        `initial name: "M36: \\"Ticket\\" Planner ${number}"\n`,
    });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(fixture.rows()).toEqual(before);
  });

  it("starts a new session when all spec planners ended", async () => {
    const fixture = useHandoff();
    const roleId = await fixture.seedTicketPlanner();
    for (const number of [1, 2]) {
      await fixture.seedSpecPlanner(number);
      await fixture.endSpecPlanner();
    }
    const before = fixture.rows();

    const { result } = await runStartCommand(
      { herdr: [newTab, fixture.sessionAnswer()], env: OLD_PANE },
      ...HANDOFF_START,
    );

    expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
    expect(fixture.rows()).toEqual(withNewSession(before, roleId));
  });

  it("stores no row when the tab does not open", async () => {
    const fixture = useHandoff();
    await fixture.seedTicketPlanner();
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand(
      { herdr: [{ args: newTab.args, stderr: "no workspace", exitCode: 1 }], env: OLD_PANE },
      ...HANDOFF_START,
    );

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("no workspace");
    expect(herdrCalls).toEqual([newTab.args]);
    expect(fixture.rows()).toEqual(before);
  });

  it("removes only the new row when herdr refuses the agent name", async () => {
    const fixture = useHandoff();
    await fixture.seedTicketPlanner();
    const before = fixture.rows();

    const { result } = await runStartCommand(
      { herdr: [newTab, fixture.sessionAnswer(sessionStartFailure("agent_name_taken"))], env: OLD_PANE },
      ...HANDOFF_START,
    );

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `Herdr start failed: agent_name_taken\nthe start failed\n${NEW_SESSION_ID_LINES}${NEW_SESSION_STILL_RUNS}`,
    });
    expect(fixture.rows()).toEqual(before);
  });

  it.each([
    ["the code timeout", sessionStartFailure("timeout"), "Herdr start failed: timeout"],
    ["the code agent_name_not_found", sessionStartFailure("agent_name_not_found"), "agent_name_not_found"],
    ["no code", { stderr: "herdr stopped", exitCode: 1 }, "herdr stopped"],
  ])("keeps the new row after a start error with %s", async (_name, answer, err) => {
    const fixture = useHandoff();
    const roleId = await fixture.seedTicketPlanner();
    const before = fixture.rows();

    const { result } = await runStartCommand(
      { herdr: [newTab, fixture.sessionAnswer(answer)], env: OLD_PANE },
      ...HANDOFF_START,
    );

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain(err);
    expect(result.err.endsWith(`\n${NEW_SESSION_ID_LINES}${NEW_SESSION_STILL_RUNS}`)).toBe(true);
    expect(fixture.rows()).toEqual(withNewSession(before, roleId));
  });

  it("keeps a short own name whole before the time in the agent name", async () => {
    const fixture = useHandoff();
    await fixture.seedTicketPlanner({ milestoneSlug: "m1", initialName: "M1" });
    const tab = newTabAnswer("ticket-planner-m1", NEW_SESSION);
    const session = sessionStartAnswer({
      agentName: "ticket-planner-m1-1530",
      paneId: NEW_SESSION.paneId,
      sessionArgs: ["-n", "ticket-planner-m1", ...SESSION_ID_ARGS, ...MODEL_ARGS],
      prompt: ticketPlannerPrompt({
        repoKey: REPO_KEY,
        initialName: "M1",
        milestoneSlug: "m1",
        milestoneTitle: null,
        finalPath: join(fixture.dataRoot, "codeguru42-tasker", "m1", "spec-planners", "final"),
        ...runFolders(join(fixture.dataRoot, "codeguru42-tasker", "m1")),
        sessionHandoffPath: join(sep, "handoffs", "2026-12-25-1530-m1-ticket-planner.md"),
      }),
    });

    const { result, herdrCalls } = await runStartCommand(
      { herdr: [tab, session], env: OLD_PANE },
      ...["ticket-planner", "start", "M1", "--repo", REPO_KEY],
      ...["--handoff", join(sep, "handoffs", "2026-12-25-1530-m1-ticket-planner.md")],
    );

    expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
    expect(herdrCalls).toEqual([tab.args, expectedCall(session.args)]);
  });

  it("stops when the role database is no SQLite file", async () => {
    const fixture = useHandoff();
    writeFileWithParents(fixture.dbPath, "not sqlite");

    const { result, herdrCalls } = await runStartCommand({ env: OLD_PANE }, ...HANDOFF_START);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("file is not a database");
    expect(herdrCalls).toEqual([]);
  });

  it.each(["notes.md", "2026-12-25-m36.md"])("stops for the file name %s before it reads anything", async (file) => {
    const fixture = useHandoff();

    const { result, ghCalls, herdrCalls } = await runStartCommand(
      { env: OLD_PANE },
      ...["ticket-planner", "start", HANDOFF_NAME, "--repo", REPO_KEY, "--handoff", file],
    );

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `--handoff must name a file <date>-<time>-<role>.md, for example ${HANDOFF_FILE}: "${file}"\n`,
    });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(fixture.dbPath)).toBe(false);
  });

  it("prints the IDs of the open tab and starts no session when it cannot store the row", async () => {
    const fixture = useHandoff();
    await fixture.seedTicketPlanner();
    withRawDatabase(fixture.dbPath, (db) =>
      db.exec("CREATE TRIGGER refuse BEFORE INSERT ON role_sessions BEGIN SELECT RAISE(ABORT, 'session refused'); END"),
    );
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand({ herdr: [newTab], env: OLD_PANE }, ...HANDOFF_START);

    expect(result).toEqual({ code: 1, out: "", err: `session refused\n${NEW_SESSION_ID_LINES}` });
    expect(herdrCalls).toEqual([newTab.args]);
    expect(fixture.rows()).toEqual(before);
  });

  it("gives the start error and the removal error when it cannot remove the row", async () => {
    const fixture = useHandoff();
    const roleId = await fixture.seedTicketPlanner();
    withRawDatabase(fixture.dbPath, (db) =>
      db.exec("CREATE TRIGGER refuse BEFORE DELETE ON role_sessions BEGIN SELECT RAISE(ABORT, 'removal refused'); END"),
    );
    const before = fixture.rows();

    const { result } = await runStartCommand(
      { herdr: [newTab, fixture.sessionAnswer(sessionStartFailure("agent_name_taken"))], env: OLD_PANE },
      ...HANDOFF_START,
    );

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `Herdr start failed: agent_name_taken\nthe start failed\n${NEW_SESSION_ID_LINES}${NEW_SESSION_STILL_RUNS}cannot remove the new session from the role database: removal refused\n`,
    });
    expect(fixture.rows()).toEqual(withNewSession(before, roleId));
  });
});

describe("the session entry of a ticket planner", () => {
  const MISSING = missingEntries(REPO_KEY, ["ticket-planner"]);
  const withoutEntry = () => ({ ...completeSessions(), "ticket-planner": undefined });

  describe.each([
    { provider: "claude", other: "pi", args: MODEL_ARGS },
    {
      provider: "pi",
      other: "claude",
      args: ["--provider", "openrouter", "--model", "openrouter/auto", "--thinking", "xhigh"],
    },
  ] as const)("with the provider $provider", ({ provider, other, args }) => {
    const sessions = completeSessions({
      orchestrator: other,
      "ticket-planner": provider,
      "spec-planner": other,
      question: other,
    });
    const expected = { kind: provider, sessionArgs: [...args] };

    it("gives the provider, the model and the effort to a start with an initial name", async () => {
      const session = useTicketPlanner({ sessions }).sessionAnswer({}, expected);

      const { result, herdrCalls } = await runStartCommand(
        { gh: NEW_MILESTONE, herdr: [tabAnswer, session] },
        ...START,
      );

      expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
      expect(herdrCalls).toEqual([tabAnswer.args, expectedCall(session.args)]);
    });

    it("gives the provider, the model and the effort to a start with no initial name", async () => {
      useTicketPlanner({ spec: false, sessions });
      const answers = noNameAnswers(expected);

      const { result, herdrCalls } = await runStartCommand({ herdr: answers }, ...START_NO_NAME);

      expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
      expect(herdrCalls).toEqual(answers.map((answer) => expectedCall(answer.args)));
      const [label, ...otherNames] = startNames(herdrCalls);
      expect(label).toMatch(FIRST_NAME);
      expect(otherNames).toEqual([label, label]);
    });

    it("gives the provider, the model and the effort to a start with --handoff", async () => {
      const fixture = useHandoff({ sessions });
      await fixture.seedTicketPlanner();
      const newTab = newTabAnswer(HANDOFF_OWN_NAME, NEW_SESSION);
      const session = fixture.sessionAnswer({}, expected);

      const { result, herdrCalls } = await runStartCommand(
        { herdr: [newTab, session], env: OLD_PANE },
        ...HANDOFF_START,
      );

      expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
      expect(herdrCalls).toEqual([newTab.args, expectedCall(session.args)]);
    });

    it("decides the rename of the session by the provider of the start and not of the entry", async () => {
      useRequest({ sessions: completeSessions({ "ticket-planner": other }) });
      const startValues = JSON.stringify(startValuesOf(sessions["ticket-planner"]));

      const { result, herdrCalls } = await runName(REQUEST_NAME, { startValues });

      expect(result).toMatchObject({ code: 0, err: "" });
      const paneCalls = herdrCalls.filter(([group]) => group === "pane");
      expect(paneCalls).toEqual(
        provider === "claude"
          ? [
              ["pane", "send-text", "w1:p2", "/rename ticket-planner-fix-login"],
              ["pane", "send-keys", "w1:p2", "enter"],
            ]
          : [],
      );
    });
  });

  it.each([
    ["with an initial name", START],
    ["with no initial name", START_NO_NAME],
  ])("makes nothing in a start %s when the entry is missing", async (_name, argv) => {
    const fixture = useTicketPlanner({ sessions: withoutEntry() });

    const { result, ghCalls, herdrCalls } = await runStartCommand({}, ...argv);

    expect(result).toEqual({ code: 1, out: "", err: MISSING });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(fixture.ticketPlanner)).toBe(false);
    expect(existsSync(fixture.dbPath)).toBe(false);
  });

  it("changes nothing in a start with --handoff when the entry is missing", async () => {
    const fixture = useHandoff({ sessions: withoutEntry() });
    await fixture.seedTicketPlanner();
    const before = fixture.rows();

    const { result, ghCalls, herdrCalls } = await runStartCommand({ env: OLD_PANE }, ...HANDOFF_START);

    expect(result).toEqual({ code: 1, out: "", err: MISSING });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(fixture.milestone)).toBe(false);
    expect(fixture.rows()).toEqual(before);
  });

  it("gives no name when the entry is missing", async () => {
    const fixture = useRequest({ sessions: withoutEntry() });

    const { result, ghCalls, herdrCalls } = await runName(REQUEST_NAME);

    expect(result).toEqual({ code: 1, out: "", err: MISSING });
    expect([ghCalls, herdrCalls]).toEqual([[], []]);
    expect(existsSync(fixture.nameFolder)).toBe(false);
    expect(existsSync(fixture.dbPath)).toBe(false);
  });

  describe.each([
    ["question is missing", { ...completeSessions(), question: undefined }, ["question"]],
    ["the repo has no sessions", undefined, ["ticket-planner", "question"]],
  ] as [string, Record<string, unknown> | undefined, string[]][])("when %s", (_case, sessions, missing) => {
    it.each([
      ["with an initial name", START],
      ["with no initial name", START_NO_NAME],
    ])("names each missing entry and makes nothing in a start %s", async (_name, argv) => {
      const fixture = useTicketPlanner({ sessions });

      const { result, ghCalls, herdrCalls } = await runStartCommand({}, ...argv);

      expect(result).toEqual({ code: 1, out: "", err: missingEntries(REPO_KEY, missing) });
      expect([ghCalls, herdrCalls]).toEqual([[], []]);
      expect(existsSync(fixture.ticketPlanner)).toBe(false);
      expect(existsSync(fixture.dbPath)).toBe(false);
    });

    it("names each missing entry and changes nothing in a start with --handoff", async () => {
      const fixture = useHandoff({ sessions });
      await fixture.seedTicketPlanner();
      const before = fixture.rows();

      const { result, ghCalls, herdrCalls } = await runStartCommand({ env: OLD_PANE }, ...HANDOFF_START);

      expect(result).toEqual({ code: 1, out: "", err: missingEntries(REPO_KEY, missing) });
      expect([ghCalls, herdrCalls]).toEqual([[], []]);
      expect(existsSync(fixture.milestone)).toBe(false);
      expect(fixture.rows()).toEqual(before);
    });
  });

  it("starts when only the entry of orchestrator is missing", async () => {
    const fixture = useTicketPlanner({ sessions: { ...completeSessions(), orchestrator: undefined } });

    const { result } = await runStartCommand(
      { gh: NEW_MILESTONE, herdr: [tabAnswer, fixture.sessionAnswer()] },
      ...START,
    );

    expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
  });

  it("gives a name when only the entry of ticket-planner exists", async () => {
    const fixture = useRequest({ sessions: { "ticket-planner": completeSessions()["ticket-planner"] } });

    const { result } = await runName(REQUEST_NAME);

    expect(result).toMatchObject({ code: 0, err: "" });
    expect(existsSync(fixture.runFolder)).toBe(true);
  });
});

describe("ticket-planner close-tab", () => {
  const CLOSE_TAB = ["ticket-planner", "close-tab", HANDOFF_NAME, "--repo", REPO_KEY];
  const paneGet: HerdrAnswer = {
    args: ["pane", "get", OLD_SESSION.paneId],
    stdout: JSON.stringify({ result: { pane: { pane_id: OLD_SESSION.paneId, tab_id: OLD_SESSION.tabId } } }),
  };
  const tabGet: HerdrAnswer = {
    args: ["tab", "get", OLD_SESSION.tabId],
    stdout: JSON.stringify({ result: { tab: { pane_count: 1 } } }),
  };
  const tabClose: HerdrAnswer = { args: ["tab", "close", OLD_SESSION.tabId] };
  const NO_TICKET_PLANNER = `the milestone ${HANDOFF_SLUG} has no ticket planner\n`;

  // The data root after a handoff: the ticket planner has its old and its new session. sql changes the rows.
  async function useHandedOff(sql?: string, repoFields: Parameters<typeof useHandoff>[0] = {}) {
    const fixture = useHandoff(repoFields);
    const roleId = await fixture.seedTicketPlanner();
    await withPlannerStoreAt(fixture.dataRoot, (store) =>
      store.addRoleSession({ roleId, ...NEW_SESSION, reportPaneId: OLD_SESSION.paneId }),
    );
    if (sql !== undefined) withRawDatabase(fixture.dbPath, (db) => db.exec(sql));
    return fixture;
  }

  // Cases 11 and 15, and an old session with no stored tab.
  it.each([
    { name: "an open ticket planner", sql: undefined },
    { name: "an ended ticket planner", sql: "UPDATE roles SET ended = 1" },
    {
      name: "a ticket planner with no stored tab for it",
      sql: "UPDATE role_sessions SET tab_id = NULL WHERE pane_id = 'w1:p3'",
    },
  ])("closes the tab of the old session of $name and prints nothing", async ({ sql }) => {
    const fixture = await useHandedOff(sql);
    const before = fixture.rows();

    const { result, ghCalls, herdrCalls } = await runStartCommand(
      { herdr: [paneGet, tabGet, tabClose], env: OLD_PANE },
      ...CLOSE_TAB,
    );

    expect(result).toEqual({ code: 0, out: "", err: "" });
    expect(herdrCalls).toEqual([paneGet.args, tabGet.args, tabClose.args]);
    expect(ghCalls).toEqual([]);
    expect(fixture.rows()).toEqual(before);
  });

  it("closes the tab for a repo with no sessions, because it starts no session", async () => {
    await useHandedOff(undefined, { sessions: undefined });

    const { result, herdrCalls } = await runStartCommand(
      { herdr: [paneGet, tabGet, tabClose], env: OLD_PANE },
      ...CLOSE_TAB,
    );

    expect(result).toEqual({ code: 0, out: "", err: "" });
    expect(herdrCalls).toEqual([paneGet.args, tabGet.args, tabClose.args]);
  });

  it("closes the present tab of a pane that moved to another tab", async () => {
    const fixture = await useHandedOff();
    const before = fixture.rows();
    const movedPane = JSON.stringify({ result: { pane: { pane_id: OLD_SESSION.paneId, tab_id: "w1:t8" } } });

    const { result, herdrCalls } = await runStartCommand(
      {
        herdr: [
          { ...paneGet, stdout: movedPane },
          { ...tabGet, args: ["tab", "get", "w1:t8"] },
          { args: ["tab", "close", "w1:t8"] },
        ],
        env: OLD_PANE,
      },
      ...CLOSE_TAB,
    );

    expect(result).toEqual({ code: 0, out: "", err: "" });
    expect(herdrCalls).toEqual([paneGet.args, ["tab", "get", "w1:t8"], ["tab", "close", "w1:t8"]]);
    expect(fixture.rows()).toEqual(before);
  });

  it.each<[string, Omit<HerdrAnswer, "args">, string]>([
    ["cannot read the pane", { stderr: "no such pane", exitCode: 1 }, "no such pane"],
    [
      "gives no tab for the pane",
      { stdout: JSON.stringify({ result: { pane: { pane_id: OLD_SESSION.paneId } } }) },
      "result.pane.tab_id",
    ],
  ])("closes no tab when herdr %s", async (_name, answer, err) => {
    const fixture = await useHandedOff();
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand(
      { herdr: [{ ...answer, args: paneGet.args }], env: OLD_PANE },
      ...CLOSE_TAB,
    );

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain(err);
    expect(herdrCalls).toEqual([paneGet.args]);
    expect(fixture.rows()).toEqual(before);
  });

  // Cases 14 and 12, a pane of two sessions, and a ticket planner with no session row.
  it.each([
    {
      name: "a pane with no session",
      paneId: "w1:p9",
      sql: undefined,
      err: `the ticket planner of the milestone ${HANDOFF_SLUG} has no session in pane w1:p9\n`,
    },
    {
      name: "the pane of the newest session",
      paneId: NEW_SESSION.paneId,
      sql: undefined,
      err: "the session in pane w1:p6 is the newest session of the ticket planner, so its tab stays open\n",
    },
    {
      name: "a pane of an old session and the newest session",
      paneId: "w1:p3",
      sql: "UPDATE role_sessions SET pane_id = 'w1:p3'",
      err: "the session in pane w1:p3 is the newest session of the ticket planner, so its tab stays open\n",
    },
    {
      name: "a ticket planner with no session row",
      paneId: "w1:p3",
      sql: "DELETE FROM role_sessions",
      err: `the ticket planner of the milestone ${HANDOFF_SLUG} has no session in pane w1:p3\n`,
    },
  ])("stops with no herdr call for $name", async ({ paneId, sql, err }) => {
    const fixture = await useHandedOff(sql);
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand({ env: { HERDR_PANE_ID: paneId } }, ...CLOSE_TAB);

    expect(result).toEqual({ code: 1, out: "", err });
    expect(herdrCalls).toEqual([]);
    expect(fixture.rows()).toEqual(before);
  });

  // Case 13, and a failed or unreadable count.
  it.each<[string, Omit<HerdrAnswer, "args">, string]>([
    [
      "has two panes",
      { stdout: JSON.stringify({ result: { tab: { pane_count: 2 } } }) },
      "result.tab.pane_count equal to 1",
    ],
    ["has no readable pane count", { stdout: "[]" }, "check tab pane count"],
    ["is unknown to herdr", { stderr: "no such tab", exitCode: 1 }, "no such tab"],
  ])("does not close a tab that %s", async (_name, answer, err) => {
    const fixture = await useHandedOff();
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand(
      { herdr: [paneGet, { ...answer, args: tabGet.args }], env: OLD_PANE },
      ...CLOSE_TAB,
    );

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain(err);
    expect(herdrCalls).toEqual([paneGet.args, tabGet.args]);
    expect(fixture.rows()).toEqual(before);
  });

  it("gives the herdr error when the tab does not close", async () => {
    const fixture = await useHandedOff();
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand(
      { herdr: [paneGet, tabGet, { ...tabClose, stderr: "close refused", exitCode: 1 }], env: OLD_PANE },
      ...CLOSE_TAB,
    );

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("close refused");
    expect(herdrCalls).toEqual([paneGet.args, tabGet.args, tabClose.args]);
    expect(fixture.rows()).toEqual(before);
  });

  it("stops for a missing role database and does not make it", async () => {
    const fixture = useHandoff();

    const { result, herdrCalls } = await runStartCommand({ env: OLD_PANE }, ...CLOSE_TAB);

    expect(result).toEqual({ code: 1, out: "", err: NO_TICKET_PLANNER });
    expect(herdrCalls).toEqual([]);
    expect(existsSync(fixture.dbPath)).toBe(false);
  });

  it("stops for a milestone with no ticket planner", async () => {
    const fixture = useHandoff();
    await fixture.seedTicketPlanner({ milestoneSlug: "m1", initialName: "M1" });
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand({ env: OLD_PANE }, ...CLOSE_TAB);

    expect(result).toEqual({ code: 1, out: "", err: NO_TICKET_PLANNER });
    expect(herdrCalls).toEqual([]);
    expect(fixture.rows()).toEqual(before);
  });

  it("stops when the role database is no SQLite file", async () => {
    const fixture = useHandoff();
    writeFileWithParents(fixture.dbPath, "not sqlite");

    const { result, herdrCalls } = await runStartCommand({ env: OLD_PANE }, ...CLOSE_TAB);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("file is not a database");
    expect(herdrCalls).toEqual([]);
    expect(readFileSync(fixture.dbPath, "utf8")).toBe("not sqlite");
  });

  it("stops with no HERDR_PANE_ID", async () => {
    const fixture = await useHandedOff();
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand({ env: { HERDR_PANE_ID: undefined } }, ...CLOSE_TAB);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("HERDR_PANE_ID must be");
    expect(herdrCalls).toEqual([]);
    expect(fixture.rows()).toEqual(before);
  });
});

describe("ticket-planner end", () => {
  const END = ["ticket-planner", "end", HANDOFF_NAME, "--repo", REPO_KEY];
  const ENDED = `Ended ticket planner 1 for ${REPO_KEY} "${HANDOFF_NAME}".\n`;
  const CANNOT_END = `cannot end ticket planner 1 for ${REPO_KEY} "${HANDOFF_NAME}":\n`;

  const tabGet: HerdrAnswer = {
    args: ["tab", "get", OLD_SESSION.tabId],
    stdout: JSON.stringify({ result: { tab: { tab_id: OLD_SESSION.tabId, pane_count: 1 } } }),
  };
  const paneGet: HerdrAnswer = {
    args: ["pane", "get", OLD_SESSION.paneId],
    stdout: JSON.stringify({ result: { pane: { pane_id: OLD_SESSION.paneId, tab_id: OLD_SESSION.tabId } } }),
  };
  const tabClose: HerdrAnswer = { args: ["tab", "close", OLD_SESSION.tabId] };
  const closeRefused: HerdrAnswer = { ...tabClose, stderr: "close refused", exitCode: 1 };
  const tabNotFound = (args: readonly string[]): HerdrAnswer => ({
    args,
    stderr: herdrErrorJson("tab_not_found", "no such tab"),
    exitCode: 1,
  });
  const CHECKS = [tabGet, paneGet];
  const argsOf = (...answers: HerdrAnswer[]) => answers.map(({ args }) => args);

  // A ticket planner that can end: it has an orchestrator, no question and no proposal file.
  async function useEnd({
    orchestrator = true,
    remote,
    runNumber = 1,
  }: { orchestrator?: boolean; remote?: string; runNumber?: number } = {}) {
    const fixture = useHandoff(remote === undefined ? {} : { remote });
    await fixture.seedTicketPlanner({ runNumber });
    if (orchestrator) {
      await withPlannerStoreAt(fixture.dataRoot, (store) =>
        store.insertOrchestratorStart({
          repoKey: REPO_KEY,
          slug: HANDOFF_SLUG,
          initialName: HANDOFF_NAME,
          tabId: "w1:t7",
          paneId: "w1:p7",
          reportPaneId: OLD_SESSION.paneId,
        }),
      );
    }
    const runFolder = join(fixture.milestone, "ticket-planner", String(runNumber));
    const questionStates = join(runFolder, "questions", "question-states.md");
    const proposalStates = join(runFolder, "proposal-states.md");
    writeFileWithParents(questionStates, EMPTY_STATE_TABLE);
    mkdirSync(join(runFolder, "proposals"));
    return {
      ...fixture,
      questionStates,
      proposalStates,
      openQuestion: (id: string) => writeFileSync(questionStates, `${EMPTY_STATE_TABLE}| ${id} | open |\n`),
      addProposals: (...names: string[]) => {
        for (const name of names) writeFileSync(join(runFolder, "proposals", name), "text");
      },
      // Writes the files of the spec planner and the outside link to their folder.
      addOutsideProposals: (number: number, ...names: string[]) =>
        writeOutsideProposals(fixture.milestone, number, Object.fromEntries(names.map((name) => [name, "text"]))),
      writeProposalStates: (...rows: [file: string, state: string][]) => writeProposalStates(runFolder, ...rows),
    };
  }

  // The rows after an end of the ticket planner with this kind.
  const endedRows = (before: ReturnType<typeof roleDatabaseTables>, kind: "normal" | "forced") => ({
    ...before,
    roles: before.roles.map((role) =>
      role.role_type === "ticket-planner" ? { ...role, ended: 1, end_kind: kind } : role,
    ),
  });

  // Case 1. The fake herdr reads the row while it closes the tab.
  it("stores the end before it closes the tab and prints the stored initial name", async () => {
    const fixture = await useEnd();
    const before = fixture.rows();
    const seen = join(useTempDir("tasker-end-"), "row.json");
    const script = `const db = new (require("node:sqlite").DatabaseSync)(process.argv[1], { readOnly: true });
      const sql = "SELECT ended, end_kind AS kind FROM roles WHERE role_type = 'ticket-planner'";
      require("node:fs").writeFileSync(process.argv[2], JSON.stringify(db.prepare(sql).all()));`.replaceAll("\n", " ");
    const runFirst = [process.execPath, "-e", script, fixture.dbPath, seen].map(shellQuote).join(" ");

    const { result, herdrCalls, ghCalls } = await runStartCommand(
      { herdr: [...CHECKS, { ...tabClose, runFirst }] },
      ...["ticket-planner", "end", "m36: ticket planner", "--repo", REPO_KEY],
    );

    expect(result).toEqual({ code: 0, out: ENDED, err: "" });
    expect(herdrCalls).toEqual(argsOf(...CHECKS, tabClose));
    expect(ghCalls).toEqual([]);
    expect(JSON.parse(readFileSync(seen, "utf8"))).toEqual([{ ended: 1, kind: "normal" }]);
    expect(fixture.rows()).toEqual(endedRows(before, "normal"));
  });

  // Case 2
  it("lists each problem in one run, changes no row and closes no tab", async () => {
    const fixture = await useEnd({ orchestrator: false });
    fixture.addProposals("4.md");
    fixture.openQuestion("tp-1.4");
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand({ herdr: CHECKS }, ...END);

    expect(result).toEqual({
      code: 1,
      out: "",
      err:
        CANNOT_END +
        "- these proposal files wait: proposals/4.md\n" +
        "- these questions are open: tp-1.4\n" +
        `- no orchestrator started for the milestone ${HANDOFF_SLUG}\n`,
    });
    expect(herdrCalls).toEqual(argsOf(...CHECKS));
    expect(fixture.rows()).toEqual(before);
  });

  it("lists only the proposal file without a done state and ends after its drop", async () => {
    const fixture = await useEnd();
    fixture.addProposals("1.md", "2.md");
    fixture.addOutsideProposals(2, "5.md", "7.md");
    const states: [string, string][] = [
      ["proposals/1.md", "in spec"],
      ["proposals/2.md", "ended"],
      ["../outside-spec/2/5.md", "posted"],
    ];
    fixture.writeProposalStates(...states);

    const first = await runStartCommand({ herdr: CHECKS }, ...END);
    fixture.writeProposalStates(...states, ["../outside-spec/2/7.md", "dropped"]);
    const second = await runStartCommand({ herdr: [...CHECKS, tabClose] }, ...END);

    expect(first.result).toEqual({
      code: 1,
      out: "",
      err: `${CANNOT_END}- these proposal files wait: ../outside-spec/2/7.md\n`,
    });
    expect(second.result).toEqual({ code: 0, out: ENDED, err: "" });
  });

  // Case 4
  it("keeps a tab with another pane open, and --force closes it with no check", async () => {
    const fixture = await useEnd();
    const before = fixture.rows();
    const twoPanes = { ...tabGet, stdout: JSON.stringify({ result: { tab: { pane_count: 2 } } }) };

    const first = await runStartCommand({ herdr: [twoPanes, paneGet] }, ...END);
    const rowsAfterFirst = fixture.rows();
    const second = await runStartCommand({ herdr: [tabClose] }, ...END, "--force");

    expect(first.result).toEqual({ code: 1, out: "", err: `${CANNOT_END}- the tab w1:t2 has 1 other pane\n` });
    expect(first.herdrCalls).toEqual(argsOf(...CHECKS));
    expect(rowsAfterFirst).toEqual(before);
    expect(second.result).toEqual({ code: 0, out: ENDED, err: "" });
    expect(second.herdrCalls).toEqual(argsOf(tabClose));
    expect(fixture.rows()).toEqual(endedRows(before, "forced"));
  });

  // Case 5
  it("lists the open spec planner with its number and its initial name", async () => {
    const fixture = await useEnd();
    await fixture.seedSpecPlanner(2);

    const { result, herdrCalls } = await runStartCommand({ herdr: CHECKS }, ...END);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `${CANNOT_END}- spec planner 2 is open, initial name: "M36: \\"Ticket\\" Planner 2"\n`,
    });
    expect(herdrCalls).toEqual(argsOf(...CHECKS));
  });

  // Case 6
  it("lists a missing question state file as a failed read", async () => {
    const fixture = await useEnd();
    rmSync(fixture.questionStates);

    const { result } = await runStartCommand({ herdr: CHECKS }, ...END);

    expect(result).toEqual({ code: 1, out: "", err: `${CANNOT_END}- cannot read ${fixture.questionStates}: ENOENT\n` });
  });

  it("lists a failed herdr read together with the other problems", async () => {
    const fixture = await useEnd();
    fixture.openQuestion("tp-1.4");
    const before = fixture.rows();
    const failedGet = { args: tabGet.args, stderr: herdrErrorJson("server_stopped", "no server"), exitCode: 1 };

    const { result, herdrCalls } = await runStartCommand({ herdr: [failedGet] }, ...END);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err.split("\n")).toEqual([
      CANNOT_END.trimEnd(),
      "- these questions are open: tp-1.4",
      expect.stringMatching(/^- .*server_stopped.*no server$/),
      "",
    ]);
    expect(herdrCalls).toEqual(argsOf(tabGet));
    expect(fixture.rows()).toEqual(before);
  });

  it("checks the run folder of the stored run number", async () => {
    const fixture = await useEnd({ runNumber: 2 });
    fixture.addProposals("4.md");
    // The folder of run 1 has no open work.
    const firstRun = join(fixture.milestone, "ticket-planner", "1");
    writeFileWithParents(join(firstRun, "questions", "question-states.md"), EMPTY_STATE_TABLE);
    mkdirSync(join(firstRun, "proposals"));
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand({ herdr: CHECKS }, ...END);

    expect(result).toEqual({
      code: 1,
      out: "",
      err:
        `cannot end ticket planner 2 for ${REPO_KEY} "${HANDOFF_NAME}":\n` +
        "- these proposal files wait: proposals/4.md\n",
    });
    expect(herdrCalls).toEqual(argsOf(...CHECKS));
    expect(fixture.rows()).toEqual(before);
  });

  // Case 7
  it("ends with no proposal state file and no proposal file", async () => {
    const fixture = await useEnd();
    expect(existsSync(fixture.proposalStates)).toBe(false);

    const { result } = await runStartCommand({ herdr: [...CHECKS, tabClose] }, ...END);

    expect(result).toEqual({ code: 0, out: ENDED, err: "" });
  });

  // Case 8
  it("removes the end mark when the tab does not close, and a later run ends the ticket planner", async () => {
    const fixture = await useEnd();
    const before = fixture.rows();

    const first = await runStartCommand({ herdr: [...CHECKS, closeRefused, tabGet] }, ...END);
    const rowsAfterFirst = fixture.rows();
    const second = await runStartCommand({ herdr: [...CHECKS, tabClose] }, ...END);

    expect(first.result).toMatchObject({ code: 1, out: "" });
    expect(first.result.err).toMatch(/^cannot close the tab w1:t2: .*close refused\n$/);
    expect(first.herdrCalls).toEqual(argsOf(...CHECKS, tabClose, tabGet));
    expect(rowsAfterFirst).toEqual(before);
    expect(second.result).toEqual({ code: 0, out: ENDED, err: "" });
    expect(fixture.rows()).toEqual(endedRows(before, "normal"));
  });

  it("gives a second line when it cannot remove the end mark", async () => {
    const fixture = await useEnd();
    const before = fixture.rows();
    withRawDatabase(fixture.dbPath, (db) =>
      db.exec(
        "CREATE TRIGGER refuse_reopen BEFORE UPDATE ON roles WHEN NEW.ended = 0 BEGIN SELECT RAISE(ABORT, 'reopen refused'); END",
      ),
    );

    const { result } = await runStartCommand({ herdr: [...CHECKS, closeRefused, tabGet] }, ...END);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err.split("\n")).toEqual([
      expect.stringMatching(/^cannot close the tab w1:t2: .*close refused$/),
      "cannot remove the end mark from the role database: reopen refused",
      "",
    ]);
    expect(fixture.rows()).toEqual(endedRows(before, "normal"));
  });

  // Case 9
  it("ends when the tab is gone", async () => {
    const fixture = await useEnd();
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand(
      { herdr: [tabNotFound(tabGet.args), tabNotFound(tabClose.args), tabNotFound(tabGet.args)] },
      ...END,
    );

    expect(result).toEqual({ code: 0, out: ENDED, err: "" });
    expect(herdrCalls).toEqual(argsOf(tabGet, tabClose, tabGet));
    expect(fixture.rows()).toEqual(endedRows(before, "normal"));
  });

  // Case 10
  it("keeps the first end in later runs with --force, also after a failed close", async () => {
    const fixture = await useEnd();
    await runStartCommand({ herdr: [...CHECKS, tabClose] }, ...END);
    const before = fixture.rows();
    expect(before.roles[0]).toMatchObject({ ended: 1, end_kind: "normal" });

    const failed = await runStartCommand({ herdr: [closeRefused, tabGet] }, ...END, "--force");
    const rowsAfterFailed = fixture.rows();
    const closed = await runStartCommand({ herdr: [tabClose] }, ...END, "--force");

    expect(failed.result).toMatchObject({ code: 1, out: "" });
    expect(rowsAfterFailed).toEqual(before);
    expect(closed.result).toEqual({ code: 0, out: ENDED, err: "" });
    expect(closed.herdrCalls).toEqual(argsOf(tabClose));
    expect(fixture.rows()).toEqual(before);
  });

  // Case 11
  it("does the checks again in a second run", async () => {
    const fixture = await useEnd();
    const first = await runStartCommand({ herdr: [...CHECKS, tabClose] }, ...END);
    const before = fixture.rows();
    fixture.openQuestion("tp-1.9");

    const second = await runStartCommand({ herdr: CHECKS }, ...END);

    expect(first.result.code).toBe(0);
    expect(second.result).toEqual({ code: 1, out: "", err: `${CANNOT_END}- these questions are open: tp-1.9\n` });
    expect(fixture.rows()).toEqual(before);
  });

  // Case 12
  it("ends the rows of a start that failed with a timeout with --force", async () => {
    const fixture = useTicketPlanner();
    const start = await runStartCommand(
      { gh: NEW_MILESTONE, herdr: [tabAnswer, fixture.sessionAnswer(sessionStartFailure("timeout"))] },
      ...START,
    );
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand(
      { herdr: [tabClose] },
      ...["ticket-planner", "end", INITIAL_NAME, "--repo", REPO_KEY, "--force"],
    );

    expect(start.result.code).toBe(1);
    expect(before.roles).toHaveLength(1);
    expect(result).toEqual({ code: 0, out: `Ended ticket planner 1 for ${REPO_KEY} "${INITIAL_NAME}".\n`, err: "" });
    expect(herdrCalls).toEqual(argsOf(tabClose));
    expect(fixture.rows()).toEqual(endedRows(before, "forced"));
  });

  // Case 13
  it.each<[string, NodeJS.ProcessEnv]>([
    ["another tab", { HERDR_PANE_ID: "w9:p9", HERDR_TAB_ID: "w9:t9" }],
    ["a terminal outside herdr", { HERDR_PANE_ID: undefined, HERDR_TAB_ID: undefined }],
  ])("closes the stored tab from %s", async (_name, env) => {
    await useEnd();

    const { result, herdrCalls } = await runStartCommand({ herdr: [...CHECKS, tabClose], env }, ...END);

    expect(result).toEqual({ code: 0, out: ENDED, err: "" });
    expect(herdrCalls).toEqual(argsOf(...CHECKS, tabClose));
  });

  // Case 14
  it.each([[[]], [["--force"]]])(
    "stops for a missing role database and does not make it, options %j",
    async (options) => {
      const fixture = useHandoff();

      const { result, herdrCalls } = await runStartCommand({}, ...END, ...options);

      expect(result).toEqual({ code: 1, out: "", err: `the milestone ${HANDOFF_SLUG} has no ticket planner\n` });
      expect(herdrCalls).toEqual([]);
      expect(existsSync(fixture.dbPath)).toBe(false);
    },
  );

  it.each([[[]], [["--force"]]])("stops for a milestone with no ticket planner, options %j", async (options) => {
    const fixture = useHandoff();
    await fixture.seedTicketPlanner({ milestoneSlug: "m1", initialName: "M1" });
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand({}, ...END, ...options);

    expect(result).toEqual({ code: 1, out: "", err: `the milestone ${HANDOFF_SLUG} has no ticket planner\n` });
    expect(herdrCalls).toEqual([]);
    expect(fixture.rows()).toEqual(before);
  });

  it.each([[[]], [["--force"]]])("stops for a ticket planner with no stored tab, options %j", async (options) => {
    const fixture = await useEnd();
    withRawDatabase(fixture.dbPath, (db) => db.exec("UPDATE role_sessions SET tab_id = NULL"));
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand({}, ...END, ...options);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `the role database has no tab for the ticket planner of the milestone ${HANDOFF_SLUG}\n`,
    });
    expect(herdrCalls).toEqual([]);
    expect(fixture.rows()).toEqual(before);
  });

  // Case 15
  it("stops with no initial name", async () => {
    const fixture = await useEnd();
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand({}, "ticket-planner", "end", "--repo", REPO_KEY);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("missing required argument 'initial name'");
    expect(herdrCalls).toEqual([]);
    expect(fixture.rows()).toEqual(before);
  });

  // Case 17
  it("ends when a signal stops herdr after it closed the tab", async () => {
    const fixture = await useEnd();
    const before = fixture.rows();

    const { result, herdrCalls } = await runStartCommand(
      { herdr: [...CHECKS, { ...tabClose, killWith: "TERM" }, tabNotFound(tabGet.args)] },
      ...END,
    );

    expect(result).toEqual({ code: 0, out: ENDED, err: "" });
    expect(herdrCalls).toEqual(argsOf(...CHECKS, tabClose, tabGet));
    expect(fixture.rows()).toEqual(endedRows(before, "normal"));
  });

  it("finds the repo from the URL of origin", async () => {
    const origin = await makeGitOrigin();
    onTestFinished(() => origin.remove());
    const folder = process.cwd();
    onTestFinished(() => process.chdir(folder));
    await useEnd({ remote: origin.path });
    const herdr = fakeHerdrInTemp([...CHECKS, tabClose]);
    useProcessEnv({ PATH: pathWithFirst(herdr.env.PATH, process.env) });
    process.chdir(join(origin.dir, "work"));

    const result = await runCommand(commands, "ticket-planner", "end", HANDOFF_NAME);

    expect(result).toEqual({ code: 0, out: ENDED, err: "" });
    expect(herdr.calls()).toEqual(argsOf(...CHECKS, tabClose));
  });

  it("names the command in the help of the group and its options in its own help", async () => {
    const group = await runCommand(commands, "ticket-planner", "--help");
    const own = await runCommand(commands, "ticket-planner", "end", "--help");

    expect(group.out).toMatch(/^ {2}end \[options\] <initial name>/m);
    expect(own.code).toBe(0);
    expect(own.out).toContain("ticket-planner end [options] <initial name>");
    expect(own.out).toContain("--repo <key>");
    expect(own.out).toContain("--force");
  });

  it("names no milestone in its own help", async () => {
    const { code, out } = await runCommand(commands, "ticket-planner", "end", "--help");

    expect(code).toBe(0);
    expect(out).toContain("End a ticket planner and close its tab");
    expect(out).not.toMatch(/milestone/i);
  });
});
