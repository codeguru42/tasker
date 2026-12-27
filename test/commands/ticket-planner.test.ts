import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { commands } from "../../src/commands/index.js";
import type { Milestone } from "../../src/issues/milestone.js";
import { roleDatabasePath } from "../../src/store/layout.js";
import { runCommand } from "../helpers/cli.js";
import { useDataRootConfig, validConfig } from "../helpers/config.js";
import {
  fakeGh,
  type FakeGhAnswer,
  ghTokenAnswer,
  githubMilestoneCreateAnswer,
  githubMilestonesAnswer,
} from "../helpers/fake-gh.js";
import { fakeHerdrInTemp, type HerdrAnswer, herdrErrorJson, herdrScriptsDir } from "../helpers/herdr.js";
import { openPlannerStoreAt, writeApprovedSpec } from "../helpers/planner-store.js";
import { readPromptFields } from "../helpers/prompt-blocks.js";
import { ticketPlannerPrompt } from "../helpers/prompt-templates.js";
import { EMPTY_STATE_TABLE } from "../helpers/question-files.js";
import { makeOldPlannerDatabase, roleDatabaseTables, withRawDatabase } from "../helpers/store.js";
import { useProcessEnv, useTempDir, writeFileWithParents } from "../helpers/temp.js";

const REPO_KEY = "codeguru42/tasker";
const INITIAL_NAME = "M32 — Initial Planner";
const SLUG = "m32-initial-planner";
const OWN_NAME = "ticket-planner-m32-initial-planner";
const AGENT_NAME = "ticket-planner-m32-initial-plann";
const ID_LINES = "tab: w1:t2\npane: w1:p2\n";
const STILL_RUNS = "The session can still run in pane w1:p2.\n";
const OPEN_ERROR = `the milestone ${SLUG} already has an open ticket planner in tab w1:t2\n`;

const token = ghTokenAnswer("codeguru42", "gho_main");
const readAnswer = (...milestones: Milestone[]) => githubMilestonesAnswer({ project: REPO_KEY, milestones });
const createAnswer = githubMilestoneCreateAnswer({ project: REPO_KEY, title: INITIAL_NAME });
const failed = (answer: FakeGhAnswer, stderr: string): FakeGhAnswer => ({ args: answer.args, stderr, exitCode: 1 });
// The answers of a tracker that has no milestone and makes one.
const NEW_MILESTONE = [readAnswer(), createAnswer];

const herdrError = (code: string) => ({
  stderr: herdrErrorJson(code, "the start failed"),
  exitCode: 1,
});

const tabAnswer: HerdrAnswer = {
  args: ["tab", "create", "--workspace", "w1", "--cwd", process.cwd(), "--label", OWN_NAME, "--no-focus"],
  stdout: JSON.stringify({ result: { tab: { tab_id: "w1:t2" }, root_pane: { pane_id: "w1:p2" } } }),
};

interface FixtureOptions {
  sessions?: { kind: "claude" | "pi"; models: Record<string, { model: string; effort: string }> };
  issueTracker?: Record<string, unknown>;
  // false makes no approved spec.
  spec?: boolean;
}

function useTicketPlanner(options: FixtureOptions = {}) {
  const config = validConfig();
  config.repos[REPO_KEY] = {
    ...config.repos.tasker,
    ...(options.sessions && { sessions: options.sessions }),
    ...(options.issueTracker && { issueTracker: options.issueTracker }),
  };
  delete config.repos.tasker;
  const { dataRoot } = useDataRootConfig(config);
  const milestone = join(dataRoot, "codeguru42-tasker", SLUG);
  const finalPath = join(milestone, "spec-planners", "final");
  if (options.spec !== false) writeApprovedSpec(dataRoot, "codeguru42-tasker", SLUG);
  const dbPath = roleDatabasePath(dataRoot);

  // The answer of the session start. fields holds the output of herdr.
  const sessionAnswer = (
    fields: Omit<HerdrAnswer, "args"> = {},
    expected: { title?: string; reportPaneId?: string; kind?: string; sessionArgs?: string[] } = {},
  ): HerdrAnswer => ({
    ...fields,
    args: [
      "agent",
      "start",
      AGENT_NAME,
      "--kind",
      expected.kind ?? "claude",
      "--pane",
      "w1:p2",
      "--",
      "-n",
      OWN_NAME,
      ...(expected.sessionArgs ?? []),
      ticketPlannerPrompt({
        repoKey: REPO_KEY,
        initialName: INITIAL_NAME,
        milestoneSlug: SLUG,
        milestoneTitle: expected.title ?? INITIAL_NAME,
        finalPath,
        reportPaneId: expected.reportPaneId,
      }).replaceAll("\n", " "),
    ],
  });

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
    // Runs the start one time. The calls are only the calls of this run. The token call of gh runs once for each
    // process, so ghCalls leaves it out.
    start: async (
      answers: { gh?: FakeGhAnswer[]; herdr?: HerdrAnswer[]; env?: NodeJS.ProcessEnv } = {},
      ...args: string[]
    ) => {
      const gh = fakeGh(useTempDir("tasker-ticket-planner-gh-"), {}, [token, ...(answers.gh ?? [])]);
      const herdr = fakeHerdrInTemp(answers.herdr ?? []);
      useProcessEnv({
        HERDR_PANE_ID: "w1:p1",
        HERDR_TAB_ID: "w1:t1",
        PATH: herdr.env.PATH,
        TASKER_GH_BIN: gh.env.TASKER_GH_BIN,
        ...answers.env,
      });
      const result = await runCommand(commands, "ticket-planner", "start", INITIAL_NAME, "--repo", REPO_KEY, ...args);
      return {
        result,
        herdrCalls: herdr.calls(),
        ghCalls: gh
          .calls()
          .map((call) => call.args)
          .filter(([subcommand]) => subcommand !== "auth"),
      };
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

    const { result, ghCalls, herdrCalls } = await fixture.start({ gh: NEW_MILESTONE, herdr: [tabAnswer, session] });

    expect(result).toEqual({ code: 0, out: ID_LINES, err: "" });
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

    const { result, herdrCalls } = await fixture.start(
      { gh: NEW_MILESTONE, herdr: [tabAnswer, fixture.sessionAnswer({}, { reportPaneId })] },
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

    const { result, herdrCalls } = await fixture.start({ gh: NEW_MILESTONE, herdr: [tabAnswer, session] });

    expect(result).toEqual({ code: 0, out: ID_LINES, err: "" });
    expect(herdrCalls).toEqual([tabAnswer.args, session.args]);
  });

  // Case 4
  it("stops when the milestone has no approved spec", async () => {
    const fixture = useTicketPlanner({ spec: false });

    const { result, ghCalls, herdrCalls } = await fixture.start();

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

    const { result, ghCalls, herdrCalls } = await fixture.start();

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

    const { result, ghCalls, herdrCalls } = await fixture.start();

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

      const { result, ghCalls, herdrCalls } = await fixture.start({
        gh: [read],
        herdr: [tabAnswer, fixture.sessionAnswer({}, { title })],
      });

      expect(result).toEqual({ code: 0, out: ID_LINES, err: "" });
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
    { name: "a failed search", gh: [failed(readAnswer(), "HTTP 500\n")], err: "HTTP 500" },
    { name: "a failed make", gh: [readAnswer(), failed(createAnswer, "HTTP 422\n")], err: "HTTP 422" },
  ])("stops with no row and no tab for $name", async ({ gh, err }) => {
    const fixture = useTicketPlanner();

    const { result, ghCalls, herdrCalls } = await fixture.start({ gh });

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

    const { result } = await fixture.start({ gh: NEW_MILESTONE, herdr: [tabAnswer, fixture.sessionAnswer()] });

    expect(result.code).toBe(0);
    expect(readFileSync(draft, "utf8")).toBe("draft\n");
    expect(readFileSync(states, "utf8")).toBe(statesText);
  });

  // Case 12
  it("stores no row when the tab does not open, and a second start uses the milestone", async () => {
    const fixture = useTicketPlanner();

    const first = await fixture.start({
      gh: NEW_MILESTONE,
      herdr: [{ args: tabAnswer.args, stderr: "no workspace", exitCode: 1 }],
    });

    expect(first.result).toMatchObject({ code: 1, out: "" });
    expect(first.result.err).toContain("no workspace");
    expect(first.result.err).not.toContain("The session can still run");
    expectNoRow(fixture);

    const read = readAnswer({ title: INITIAL_NAME, state: "open" });
    const second = await fixture.start({ gh: [read], herdr: [tabAnswer, fixture.sessionAnswer()] });

    expect(second.result).toEqual({ code: 0, out: ID_LINES, err: "" });
    expect(second.ghCalls).toEqual([read.args]);
    expect(fixture.rows().roles).toMatchObject([{ ticket_planner_run: 1 }]);
  });

  it("prints the IDs of the open tab and starts no session when it cannot store the rows", async () => {
    const fixture = useTicketPlanner();
    (await openPlannerStoreAt(fixture.dataRoot)).close();
    withRawDatabase(fixture.dbPath, (db) =>
      db.exec("CREATE TRIGGER refuse BEFORE INSERT ON role_sessions BEGIN SELECT RAISE(ABORT, 'session refused'); END"),
    );

    const { result, herdrCalls } = await fixture.start({ gh: NEW_MILESTONE, herdr: [tabAnswer] });

    expect(result).toEqual({ code: 1, out: "", err: `session refused\n${ID_LINES}` });
    expect(herdrCalls).toEqual([tabAnswer.args]);
    expectNoRow(fixture);
  });

  // Case 13
  it.each([
    ["the code timeout", herdrError("timeout")],
    ["the code agent_name_not_found", herdrError("agent_name_not_found")],
    ["no code", { stderr: "herdr stopped", exitCode: 1 }],
  ])("keeps the rows after a start error with %s, and a second start stops", async (_name, answer) => {
    const fixture = useTicketPlanner();

    const first = await fixture.start({ gh: NEW_MILESTONE, herdr: [tabAnswer, fixture.sessionAnswer(answer)] });

    expect(first.result).toMatchObject({ code: 1, out: "" });
    expect(first.result.err.endsWith(`\n${ID_LINES}${STILL_RUNS}`)).toBe(true);
    const rows = fixture.rows();
    expect(rows.roles).toMatchObject([{ ticket_planner_run: 1, ended: 0 }]);
    expect(rows.roleSessions).toMatchObject([{ tab_id: "w1:t2", pane_id: "w1:p2" }]);

    const second = await fixture.start();

    expect(second.result).toEqual({ code: 1, out: "", err: OPEN_ERROR });
    expect([second.ghCalls, second.herdrCalls]).toEqual([[], []]);
    expect(fixture.rows()).toEqual(rows);
  });

  // Case 14
  it("removes the rows when herdr refuses the agent name", async () => {
    const fixture = useTicketPlanner();

    const { result } = await fixture.start({
      gh: NEW_MILESTONE,
      herdr: [tabAnswer, fixture.sessionAnswer(herdrError("agent_name_taken"))],
    });

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `Herdr start failed: agent_name_taken\nthe start failed\n${ID_LINES}${STILL_RUNS}`,
    });
    expectNoRow(fixture);
  });

  it("gives the start error and the removal error when it cannot remove the rows", async () => {
    const fixture = useTicketPlanner();
    (await openPlannerStoreAt(fixture.dataRoot)).close();
    withRawDatabase(fixture.dbPath, (db) =>
      db.exec("CREATE TRIGGER refuse BEFORE DELETE ON roles BEGIN SELECT RAISE(ABORT, 'removal refused'); END"),
    );

    const { result } = await fixture.start({
      gh: NEW_MILESTONE,
      herdr: [tabAnswer, fixture.sessionAnswer(herdrError("agent_name_taken"))],
    });

    expect(result).toEqual({
      code: 1,
      out: "",
      err: `Herdr start failed: agent_name_taken\nthe start failed\n${ID_LINES}${STILL_RUNS}cannot remove the ticket planner from the role database: removal refused\n`,
    });
    expect(fixture.rows().roles).toHaveLength(1);
  });

  // Case 15
  it.each([
    ["a good start", {}, 0],
    ["a start error", herdrError("timeout"), 1],
  ])("reads no pane after %s", async (_name, answer, code) => {
    const fixture = useTicketPlanner();

    const { result, herdrCalls } = await fixture.start({
      gh: NEW_MILESTONE,
      herdr: [tabAnswer, fixture.sessionAnswer(answer), { args: ["pane", "read", "w1:p2"], stdout: "SCREEN-TEXT" }],
    });

    expect(result.code).toBe(code);
    expect(result.err).not.toContain("SCREEN-TEXT");
    expect(herdrCalls.map(([group, verb]) => `${group} ${verb}`)).toEqual(["tab create", "agent start"]);
  });

  it.each([
    { name: "a bad --report-to", args: ["--report-to", "p20"], env: {}, err: "--report-to must be" },
    { name: "no HERDR_PANE_ID", args: [], env: { HERDR_PANE_ID: undefined }, err: "HERDR_PANE_ID must be" },
  ])("stops for $name before the role database opens", async ({ args, env, err }) => {
    const fixture = useTicketPlanner();

    const { result, ghCalls, herdrCalls } = await fixture.start({ env }, ...args);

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

    const { result } = await fixture.start();

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("has no approved spec");
    expect(existsSync(oldPath)).toBe(false);
    expect(fixture.rows().roles).toMatchObject([{ role_type: "spec-planner", milestone_slug: SLUG }]);
  });

  it("stops with no row for a Jira repo", async () => {
    const fixture = useTicketPlanner({ issueTracker: { provider: "jira", project: "TEST" } });

    const { result, ghCalls, herdrCalls } = await fixture.start();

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
