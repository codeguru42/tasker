import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { commands } from "../../src/commands/index.js";
import type { Milestone } from "../../src/issues/milestone.js";
import { roleDatabasePath } from "../../src/store/layout.js";
import { runCommand } from "../helpers/cli.js";
import { useOneRepoConfig } from "../helpers/config.js";
import { failedGhAnswer, githubMilestoneCreateAnswer, githubMilestonesAnswer } from "../helpers/fake-gh.js";
import {
  type HerdrAnswer,
  herdrScriptsDir,
  NEW_TAB_ID_LINES,
  newTabAnswer,
  sessionStartAnswer,
  sessionStartFailure,
} from "../helpers/herdr.js";
import { openPlannerStoreAt, withPlannerStoreAt, writeApprovedSpec } from "../helpers/planner-store.js";
import { readPromptFields } from "../helpers/prompt-blocks.js";
import { ticketPlannerPrompt } from "../helpers/prompt-templates.js";
import { EMPTY_STATE_TABLE } from "../helpers/question-files.js";
import { runStartCommand } from "../helpers/start-commands.js";
import { makeOldPlannerDatabase, roleDatabaseTables, withRawDatabase } from "../helpers/store.js";
import { treeSnapshot, writeFileWithParents } from "../helpers/temp.js";

const REPO_KEY = "codeguru42/tasker";
const INITIAL_NAME = "M32 — Initial Planner";
const SLUG = "m32-initial-planner";
const OWN_NAME = "ticket-planner-m32-initial-planner";
const AGENT_NAME = "ticket-planner-m32-initial-plann";
const STILL_RUNS = "The session can still run in pane w1:p2.\n";
const OPEN_ERROR = `the milestone ${SLUG} already has an open ticket planner in tab w1:t2\n`;

// The command line of the start. A test adds its other options.
const START = ["ticket-planner", "start", INITIAL_NAME, "--repo", REPO_KEY];
const readAnswer = (...milestones: Milestone[]) => githubMilestonesAnswer({ project: REPO_KEY, milestones });
const createAnswer = githubMilestoneCreateAnswer({ project: REPO_KEY, title: INITIAL_NAME });
// The answers of a tracker that has no milestone and makes one.
const NEW_MILESTONE = [readAnswer(), createAnswer];

const tabAnswer = newTabAnswer(OWN_NAME);

interface FixtureOptions {
  sessions?: { kind: "claude" | "pi"; models: Record<string, { model: string; effort: string }> };
  issueTracker?: Record<string, unknown>;
  // false makes no approved spec.
  spec?: boolean;
}

function useTicketPlanner({ spec = true, ...repoFields }: FixtureOptions = {}) {
  const { dataRoot } = useOneRepoConfig(REPO_KEY, repoFields);
  const milestone = join(dataRoot, "codeguru42-tasker", SLUG);
  const finalPath = join(milestone, "spec-planners", "final");
  if (spec) writeApprovedSpec(dataRoot, "codeguru42-tasker", SLUG);
  const dbPath = roleDatabasePath(dataRoot);

  // The answer of the session start. fields holds the output of herdr.
  const sessionAnswer = (
    fields: Omit<HerdrAnswer, "args"> = {},
    expected: { title?: string; reportPaneId?: string; kind?: string; sessionArgs?: string[] } = {},
  ): HerdrAnswer =>
    sessionStartAnswer(
      {
        agentName: AGENT_NAME,
        kind: expected.kind,
        sessionArgs: ["-n", OWN_NAME, ...(expected.sessionArgs ?? [])],
        prompt: ticketPlannerPrompt({
          repoKey: REPO_KEY,
          initialName: INITIAL_NAME,
          milestoneSlug: SLUG,
          milestoneTitle: expected.title ?? INITIAL_NAME,
          finalPath,
          reportPaneId: expected.reportPaneId,
        }),
      },
      fields,
    );

  return {
    dataRoot,
    dbPath,
    finalPath,
    ticketPlanner: join(milestone, "ticket-planner"),
    runFolder: join(milestone, "ticket-planner", "1"),
    sessionAnswer,
    rows: () => roleDatabaseTables(dbPath),
    // Stores a ticket planner in tab w1:t2 and gives the ID of its role.
    seed: (): Promise<number> =>
      withPlannerStoreAt(dataRoot, (store) =>
        store.insertTicketPlanner({
          repoKey: REPO_KEY,
          milestoneSlug: SLUG,
          initialName: INITIAL_NAME,
          runNumber: 1,
          tabId: "w1:t2",
          paneId: "w1:p2",
          reportPaneId: null,
        }),
      ),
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
    expect(herdrCalls).toEqual([tabAnswer.args, session.args]);
    const { roles, roleSessions } = fixture.rows();
    expect(roles).toMatchObject([
      {
        role_type: "ticket-planner",
        repo_key: REPO_KEY,
        milestone_slug: SLUG,
        initial_name: INITIAL_NAME,
        spec_planner_number: null,
        ticket_planner_run: 1,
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

  // Case 3
  it.each([
    {
      kind: "claude" as const,
      model: { model: "opus", effort: "high" },
      sessionArgs: ["--model", "opus", "--effort", "high"],
    },
    {
      kind: "pi" as const,
      model: { model: "openai-codex/gpt-5", effort: "high" },
      sessionArgs: ["--provider", "openai-codex", "--model", "openai-codex/gpt-5", "--thinking", "high"],
    },
  ])("starts a $kind session with its names and the planner model", async ({ kind, model, sessionArgs }) => {
    const other = { model: kind === "pi" ? "openai-codex/other" : "sonnet", effort: "low" };
    const fixture = useTicketPlanner({ sessions: { kind, models: { planner: model, "spec-planner": other } } });
    const session = fixture.sessionAnswer({}, { kind, sessionArgs });

    const { result, herdrCalls } = await runStartCommand({ gh: NEW_MILESTONE, herdr: [tabAnswer, session] }, ...START);

    expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
    expect(herdrCalls).toEqual([tabAnswer.args, session.args]);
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
    expect(out).toContain("<initial name>");
    expect(out).toContain("--repo <key>");
    expect(out).toContain("--report-to <pane-id>");
    expect(out).toContain("--handoff <file>");
    expect(out).not.toContain("--new-tab");
    expect(out).not.toContain("--no-session");
  });
});

const HANDOFF_NAME = "M36 — Ticket Planner";
const HANDOFF_SLUG = "m36-ticket-planner";
const HANDOFF_OWN_NAME = "ticket-planner-m36-ticket-planner";
const HANDOFF_FILE = "2026-12-25-1530-m36-ticket-planner-ticket-planner.md";
const HANDOFF_PATH = join(sep, "handoffs", HANDOFF_FILE);
const OLD_SESSION = { tabId: "w1:t2", paneId: "w1:p3" };
const NEW_SESSION = { tabId: "w1:t5", paneId: "w1:p6" };
const NEW_SESSION_ID_LINES = "tab: w1:t5\npane: w1:p6\n";
const NEW_SESSION_STILL_RUNS = "The session can still run in pane w1:p6.\n";
const OLD_PANE = { HERDR_PANE_ID: OLD_SESSION.paneId };

const HANDOFF_START = ["ticket-planner", "start", HANDOFF_NAME, "--repo", REPO_KEY, "--handoff", HANDOFF_PATH];

// A data root for the handoff of a ticket planner. It has no approved spec.
function useHandoff(repoFields: Pick<FixtureOptions, "sessions"> = {}) {
  const { dataRoot } = useOneRepoConfig(REPO_KEY, repoFields);
  const milestone = join(dataRoot, "codeguru42-tasker", HANDOFF_SLUG);
  const dbPath = roleDatabasePath(dataRoot);

  return {
    dataRoot,
    dbPath,
    milestone,
    rows: () => roleDatabaseTables(dbPath),
    // Stores the ticket planner with its old session and gives the ID of its role.
    seedTicketPlanner: (fields: { milestoneSlug?: string; initialName?: string } = {}): Promise<number> =>
      withPlannerStoreAt(dataRoot, (store) =>
        store.insertTicketPlanner({
          repoKey: REPO_KEY,
          milestoneSlug: HANDOFF_SLUG,
          initialName: HANDOFF_NAME,
          runNumber: 1,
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
      withPlannerStoreAt(dataRoot, (store) => store.endSpecPlanner(REPO_KEY, HANDOFF_SLUG)),
    // The answer of the start of the new session. fields holds the output of herdr.
    sessionAnswer: (
      fields: Omit<HerdrAnswer, "args"> = {},
      expected: { reportPaneId?: string; handoffPath?: string; kind?: string; sessionArgs?: string[] } = {},
    ): HerdrAnswer =>
      sessionStartAnswer(
        {
          agentName: "ticket-planner-m36-ticket-p-1530",
          kind: expected.kind,
          paneId: NEW_SESSION.paneId,
          sessionArgs: ["-n", HANDOFF_OWN_NAME, ...(expected.sessionArgs ?? [])],
          prompt: ticketPlannerPrompt({
            repoKey: REPO_KEY,
            initialName: HANDOFF_NAME,
            milestoneSlug: HANDOFF_SLUG,
            milestoneTitle: null,
            finalPath: join(milestone, "spec-planners", "final"),
            reportPaneId: expected.reportPaneId,
            sessionHandoffPath: expected.handoffPath ?? HANDOFF_PATH,
          }),
        },
        fields,
      ),
  };
}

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
    expect(herdrCalls).toEqual([newTab.args, session.args]);
    expect(ghCalls).toEqual([]);
    expect(readPromptFields(herdrCalls[1].at(-1) ?? "")).toMatchObject({
      milestone_title: null,
      report_pane_id: reportPaneId ?? null,
      session_handoff_path: HANDOFF_PATH,
    });
    expect(fixture.rows()).toEqual(withNewSession(before, roleId, reportPaneId));
    expect(existsSync(fixture.milestone)).toBe(false);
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
    expect(herdrCalls).toEqual([newTab.args, session.args]);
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
      sessionArgs: ["-n", "ticket-planner-m1"],
      prompt: ticketPlannerPrompt({
        repoKey: REPO_KEY,
        initialName: "M1",
        milestoneSlug: "m1",
        milestoneTitle: null,
        finalPath: join(fixture.dataRoot, "codeguru42-tasker", "m1", "spec-planners", "final"),
        sessionHandoffPath: join(sep, "handoffs", "2026-12-25-1530-m1-ticket-planner.md"),
      }),
    });

    const { result, herdrCalls } = await runStartCommand(
      { herdr: [tab, session], env: OLD_PANE },
      ...["ticket-planner", "start", "M1", "--repo", REPO_KEY],
      ...["--handoff", join(sep, "handoffs", "2026-12-25-1530-m1-ticket-planner.md")],
    );

    expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
    expect(herdrCalls).toEqual([tab.args, session.args]);
  });

  it("starts a pi session with the planner model", async () => {
    const fixture = useHandoff({
      sessions: { kind: "pi", models: { planner: { model: "openai-codex/gpt-5", effort: "high" } } },
    });
    await fixture.seedTicketPlanner();
    const session = fixture.sessionAnswer(
      {},
      {
        kind: "pi",
        sessionArgs: ["--provider", "openai-codex", "--model", "openai-codex/gpt-5", "--thinking", "high"],
      },
    );

    const { result, herdrCalls } = await runStartCommand({ herdr: [newTab, session], env: OLD_PANE }, ...HANDOFF_START);

    expect(result).toEqual({ code: 0, out: NEW_SESSION_ID_LINES, err: "" });
    expect(herdrCalls).toEqual([newTab.args, session.args]);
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
  async function useHandedOff(sql?: string) {
    const fixture = useHandoff();
    const roleId = await fixture.seedTicketPlanner();
    await withPlannerStoreAt(fixture.dataRoot, (store) =>
      store.addTicketPlannerSession({ roleId, ...NEW_SESSION, reportPaneId: OLD_SESSION.paneId }),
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
