import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { commands } from "../../src/commands/index.js";
import { roleDatabasePath } from "../../src/store/layout.js";
import { runCommand } from "../helpers/cli.js";
import { useDataRootConfig } from "../helpers/config.js";
import { fakeGh, ghTokenAnswer, githubMilestoneCreateAnswer, githubMilestonesAnswer } from "../helpers/fake-gh.js";
import { fakeHerdrInTemp, type HerdrAnswer } from "../helpers/herdr.js";
import { writeApprovedSpec } from "../helpers/planner-store.js";
import { firstSpecPlannerPrompt, ticketPlannerPrompt } from "../helpers/prompt-templates.js";
import { roleDatabaseTables } from "../helpers/store.js";
import { useProcessEnv, useTempDir } from "../helpers/temp.js";

interface StartCommandCase {
  name: string;
  // The whole command line of a start in a new tab.
  argv: string[];
  // The label of the new tab.
  label: string;
  agentName: string;
  // The arguments before the prompt.
  sessionArgs: string[];
  // The filled start prompt.
  prompt: (dataRoot: string) => string;
  // Makes the state that the command needs, and gives the environment for it.
  setup?: (dataRoot: string) => NodeJS.ProcessEnv;
  // Whether the stored start stays when herdr refuses the agent name.
  staysAfterNameTaken: boolean;
}

// A later start command adds its own row.
const startCommands: StartCommandCase[] = [
  {
    name: "spec-planner start",
    argv: ["spec-planner", "start", "M32 — Initial Planner", "--repo", "tasker", "--new-tab", "--report-to", "w11:p20"],
    label: "spec-planner-m32-initial-planner",
    agentName: "spec-planner-m32-initial-planner",
    sessionArgs: ["-n", "spec-planner-m32-initial-planner"],
    prompt: (dataRoot) =>
      firstSpecPlannerPrompt({
        repoKey: "tasker",
        initialName: "M32 — Initial Planner",
        milestoneSlug: "m32-initial-planner",
        folder: join(dataRoot, "tasker", "m32-initial-planner", "spec-planners", "1"),
        tab: "w1:t2",
        reportPaneId: "w11:p20",
      }),
    staysAfterNameTaken: true,
  },
  {
    name: "ticket-planner start",
    argv: ["ticket-planner", "start", "M32 — Initial Planner", "--repo", "tasker", "--report-to", "w11:p20"],
    label: "ticket-planner-m32-initial-planner",
    agentName: "ticket-planner-m32-initial-plann",
    sessionArgs: ["-n", "ticket-planner-m32-initial-planner"],
    prompt: (dataRoot) =>
      ticketPlannerPrompt({
        repoKey: "tasker",
        initialName: "M32 — Initial Planner",
        milestoneSlug: "m32-initial-planner",
        milestoneTitle: "M32 — Initial Planner",
        finalPath: join(dataRoot, "tasker", "m32-initial-planner", "spec-planners", "final"),
        reportPaneId: "w11:p20",
      }),
    setup: (dataRoot) => {
      writeApprovedSpec(dataRoot, "tasker", "m32-initial-planner");
      const gh = fakeGh(useTempDir("tasker-start-commands-gh-"), {}, [
        ghTokenAnswer("codeguru42", "gho_main"),
        githubMilestonesAnswer({ project: "tasker", milestones: [] }),
        githubMilestoneCreateAnswer({ project: "tasker", title: "M32 — Initial Planner" }),
      ]);
      return { TASKER_GH_BIN: gh.env.TASKER_GH_BIN };
    },
    staysAfterNameTaken: false,
  },
];

const ID_LINES = "tab: w1:t2\npane: w1:p2\n";
const ERROR_END = `${ID_LINES}The session can still run in pane w1:p2.\n`;

// Runs the start command with a fake herdr. The start of the session gives startAnswer. The fake also has an answer for
// a read of the new pane, so a test can show that the command reads no pane.
async function runStart(row: StartCommandCase, startAnswer: Omit<HerdrAnswer, "args">) {
  const { dataRoot } = useDataRootConfig();
  const tabArgs = ["tab", "create", "--workspace", "w1", "--cwd", process.cwd(), "--label", row.label, "--no-focus"];
  const startArgs = [
    "agent",
    "start",
    row.agentName,
    "--kind",
    "claude",
    "--pane",
    "w1:p2",
    "--",
    ...row.sessionArgs,
    row.prompt(dataRoot).replaceAll("\n", " "),
  ];
  const herdr = fakeHerdrInTemp([
    {
      args: tabArgs,
      stdout: JSON.stringify({ result: { tab: { tab_id: "w1:t2" }, root_pane: { pane_id: "w1:p2" } } }),
    },
    { ...startAnswer, args: startArgs },
    { args: ["pane", "read", "w1:p2"], stdout: "SCREEN-TEXT" },
  ]);
  const env = row.setup?.(dataRoot);
  useProcessEnv({ ...env, HERDR_PANE_ID: "w1:p1", HERDR_TAB_ID: "w1:t1", PATH: herdr.env.PATH });
  const result = await runCommand(commands, ...row.argv);
  return { result, dataRoot, calls: herdr.calls(), startCalls: [tabArgs, startArgs] };
}

function expectNoPaneRead(
  { result, dataRoot, calls, startCalls }: Awaited<ReturnType<typeof runStart>>,
  { stored }: { stored: boolean },
) {
  expect(result.err).not.toContain("SCREEN-TEXT");
  expect(calls).toEqual(startCalls);
  expect(roleDatabaseTables(roleDatabasePath(dataRoot)).roleSessions).toMatchObject(
    stored ? [{ tab_id: "w1:t2", pane_id: "w1:p2" }] : [],
  );
}

function jsonError(code: string, message: string): string {
  return JSON.stringify({ error: { code, message } });
}

describe.each(startCommands)("$name in a new tab", (row) => {
  it("prints the IDs of the new tab after a good start", async () => {
    const { result, calls, startCalls } = await runStart(row, {});

    expect(result).toEqual({ code: 0, out: ID_LINES, err: "" });
    expect(calls).toEqual(startCalls);
  });

  it.each([
    {
      name: "the code timeout",
      answer: { stderr: jsonError("timeout", "the agent did not start") },
      code: "timeout",
      message: "the agent did not start",
    },
    {
      name: "the code agent_name_not_found",
      answer: { stderr: jsonError("agent_name_not_found", "unknown agent") },
      code: "agent_name_not_found",
      message: "unknown agent",
    },
    {
      name: "the code agent_name_taken",
      answer: { stderr: jsonError("agent_name_taken", "the name is in use") },
      code: "agent_name_taken",
      message: "the name is in use",
    },
    {
      name: "the plain timeout text",
      answer: { stdout: "timed out waiting for agent startup" },
      code: "timeout",
      message: "timed out waiting for agent startup",
    },
  ])("prints the start error and the IDs for $name", async ({ answer, code, message }) => {
    const start = await runStart(row, { ...answer, exitCode: 1 });

    expect(start.result).toEqual({
      code: 1,
      out: "",
      err: `Herdr start failed: ${code}\n${message}\n${ERROR_END}`,
    });
    expectNoPaneRead(start, { stored: code !== "agent_name_taken" || row.staysAfterNameTaken });
  });

  it("prints the start error and the IDs for an error with no code", async () => {
    const start = await runStart(row, { stderr: "herdr stopped", exitCode: 1 });

    expect(start.result).toMatchObject({ code: 1, out: "" });
    expect(start.result.err).toContain("herdr stopped");
    expect(start.result.err.endsWith(`\n${ERROR_END}`)).toBe(true);
    expectNoPaneRead(start, { stored: true });
  });
});
