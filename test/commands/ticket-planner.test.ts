import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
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
import { openPlannerStoreAt, writeApprovedSpec } from "../helpers/planner-store.js";
import { readPromptFields } from "../helpers/prompt-blocks.js";
import { ticketPlannerPrompt } from "../helpers/prompt-templates.js";
import { EMPTY_STATE_TABLE } from "../helpers/question-files.js";
import { runStartCommand } from "../helpers/start-commands.js";
import { makeOldPlannerDatabase, roleDatabaseTables, withRawDatabase } from "../helpers/store.js";
import { writeFileWithParents } from "../helpers/temp.js";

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
    seed: async (): Promise<number> => {
      const store = await openPlannerStoreAt(dataRoot);
      try {
        return store.insertTicketPlanner({
          repoKey: REPO_KEY,
          milestoneSlug: SLUG,
          initialName: INITIAL_NAME,
          runNumber: 1,
          tabId: "w1:t2",
          paneId: "w1:p2",
          reportPaneId: null,
        });
      } finally {
        store.close();
      }
    },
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

  it("names its two options in the help and no option of a start in the present terminal", async () => {
    const { code, out } = await runCommand(commands, "ticket-planner", "start", "--help");

    expect(code).toBe(0);
    expect(out).toContain("<initial name>");
    expect(out).toContain("--repo <key>");
    expect(out).toContain("--report-to <pane-id>");
    expect(out).not.toContain("--new-tab");
    expect(out).not.toContain("--no-session");
  });
});
