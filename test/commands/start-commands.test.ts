import { existsSync } from "node:fs";
import { join, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { commands } from "../../src/commands/index.js";
import { roleDatabasePath } from "../../src/store/layout.js";
import { runCommand } from "../helpers/cli.js";
import { completeSessions, expectSameConfigFile, missingEntries, useOneRepoConfig } from "../helpers/config.js";
import {
  fakeGh,
  type FakeGhAnswer,
  ghTokenAnswer,
  githubMilestoneCreateAnswer,
  githubMilestonesAnswer,
} from "../helpers/fake-gh.js";
import {
  ANY_ARG,
  expectedCall,
  fakeHerdrInTemp,
  type HerdrAnswer,
  herdrErrorJson,
  NEW_TAB_ID_LINES,
  newTabAnswer,
  SESSION_ID_ARGS,
  sessionIdOf,
  sessionStartAnswer,
  UUID,
} from "../helpers/herdr.js";
import { withPlannerStoreAt, writeApprovedSpec } from "../helpers/planner-store.js";
import { readPromptFields } from "../helpers/prompt-blocks.js";
import {
  firstSpecPlannerPrompt,
  orchestratorMilestonePrompt,
  orchestratorSetPrompt,
  ticketPlannerPrompt,
} from "../helpers/prompt-templates.js";
import { runStartCommand } from "../helpers/start-commands.js";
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
  setup?: (dataRoot: string) => NodeJS.ProcessEnv | Promise<NodeJS.ProcessEnv>;
  // The session rows that setup stores, in their order.
  earlierSessions?: { tab_id: string; pane_id: string }[];
  // What happens to the rows of the start when the session does not start. With "none", the command stores no row and
  // makes no role database.
  rows: "stay" | "removed after agent_name_taken" | "none";
}

// The environment for a fake gh that gives a token and the answers.
function useGhEnv(...answers: FakeGhAnswer[]): NodeJS.ProcessEnv {
  const gh = fakeGh(useTempDir("tasker-start-commands-gh-"), {}, [ghTokenAnswer("codeguru42", "gho_main"), ...answers]);
  return { TASKER_GH_BIN: gh.env.TASKER_GH_BIN };
}

const HANDOFF_PATH = join(sep, "handoffs", "2026-12-25-1530-m32-initial-planner-ticket-planner.md");

// A later start command adds its own row.
const startCommands: StartCommandCase[] = [
  {
    name: "spec-planner start",
    argv: ["spec-planner", "start", "M32 — Initial Planner", "--repo", "tasker", "--new-tab", "--report-to", "w11:p20"],
    label: "spec-planner-m32-initial-planner",
    agentName: "spec-planner-m32-initial-planner",
    sessionArgs: ["-n", "spec-planner-m32-initial-planner", ...SESSION_ID_ARGS, "--model", "haiku", "--effort", "max"],
    prompt: (dataRoot) =>
      firstSpecPlannerPrompt({
        repoKey: "tasker",
        initialName: "M32 — Initial Planner",
        milestoneSlug: "m32-initial-planner",
        folder: join(dataRoot, "tasker", "m32-initial-planner", "spec-planners", "1"),
        tab: "w1:t2",
        reportPaneId: "w11:p20",
      }),
    rows: "stay",
  },
  {
    name: "ticket-planner start",
    argv: ["ticket-planner", "start", "M32 — Initial Planner", "--repo", "tasker", "--report-to", "w11:p20"],
    label: "ticket-planner-m32-initial-planner",
    agentName: "ticket-planner-m32-initial-plann",
    sessionArgs: [
      "-n",
      "ticket-planner-m32-initial-planner",
      ...SESSION_ID_ARGS,
      "--model",
      "sonnet",
      "--effort",
      "xhigh",
    ],
    prompt: (dataRoot) =>
      ticketPlannerPrompt({
        repoKey: "tasker",
        initialName: "M32 — Initial Planner",
        milestoneSlug: "m32-initial-planner",
        milestoneTitle: "M32 — Initial Planner",
        finalPath: join(dataRoot, "tasker", "m32-initial-planner", "spec-planners", "final"),
        runFolder: join(dataRoot, "tasker", "m32-initial-planner", "ticket-planner", "1"),
        reportPaneId: "w11:p20",
      }),
    setup: (dataRoot) => {
      writeApprovedSpec(dataRoot, "tasker", "m32-initial-planner");
      return useGhEnv(
        githubMilestonesAnswer({ project: "tasker", milestones: [] }),
        githubMilestoneCreateAnswer({ project: "tasker", title: "M32 — Initial Planner" }),
      );
    },
    rows: "removed after agent_name_taken",
  },
  // Case 10
  {
    name: "ticket-planner start --handoff",
    argv: [
      ...["ticket-planner", "start", "M32 — Initial Planner", "--repo", "tasker", "--report-to", "w11:p20"],
      ...["--handoff", HANDOFF_PATH],
    ],
    label: "ticket-planner-m32-initial-planner",
    agentName: "ticket-planner-m32-initial--1530",
    sessionArgs: [
      "-n",
      "ticket-planner-m32-initial-planner",
      ...SESSION_ID_ARGS,
      "--model",
      "sonnet",
      "--effort",
      "xhigh",
    ],
    prompt: (dataRoot) =>
      ticketPlannerPrompt({
        repoKey: "tasker",
        initialName: "M32 — Initial Planner",
        milestoneSlug: "m32-initial-planner",
        milestoneTitle: null,
        finalPath: join(dataRoot, "tasker", "m32-initial-planner", "spec-planners", "final"),
        runFolder: join(dataRoot, "tasker", "m32-initial-planner", "ticket-planner", "1"),
        reportPaneId: "w11:p20",
        sessionHandoffPath: HANDOFF_PATH,
      }),
    setup: async (dataRoot) => {
      await withPlannerStoreAt(dataRoot, (store) =>
        store.insertTicketPlanner({
          repoKey: "tasker",
          milestoneSlug: "m32-initial-planner",
          initialName: "M32 — Initial Planner",
          runNumber: 1,
          noMilestone: false,
          tabId: "w1:t9",
          paneId: "w1:p9",
          reportPaneId: null,
        }),
      );
      return {};
    },
    earlierSessions: [{ tab_id: "w1:t9", pane_id: "w1:p9" }],
    rows: "removed after agent_name_taken",
  },
  {
    name: "ticket-planner start with no initial name",
    argv: ["ticket-planner", "start", "--repo", "tasker", "--report-to", "w11:p20"],
    label: ANY_ARG,
    agentName: ANY_ARG,
    sessionArgs: ["-n", ANY_ARG, ...SESSION_ID_ARGS, "--model", "sonnet", "--effort", "xhigh"],
    // The prompt holds the random session ID.
    prompt: () => ANY_ARG,
    rows: "none",
  },
  {
    name: "orchestrator start for a milestone",
    argv: ["orchestrator", "start", "M31 — Orchestrator", "--repo", "tasker", "--report-to", "w11:p20"],
    label: "orchestrator-m31",
    agentName: "orchestrator-m31",
    sessionArgs: ["-n", "orchestrator-m31", ...SESSION_ID_ARGS, "--model", "opus", "--effort", "high"],
    prompt: (dataRoot) =>
      orchestratorMilestonePrompt({
        slug: "m31",
        milestoneTitle: "M31 — Orchestrator",
        folder: join(dataRoot, "tasker", "m31-orchestrator", "orchestrator"),
        reportPaneId: "w11:p20",
      }),
    setup: () =>
      useGhEnv(
        githubMilestonesAnswer({ project: "tasker", milestones: [{ title: "M31 — Orchestrator", state: "open" }] }),
      ),
    rows: "removed after agent_name_taken",
  },
  {
    name: "orchestrator start for a ticket set",
    argv: [
      ...["orchestrator", "start", "Docs fix", "--repo", "tasker", "--report-to", "w11:p20"],
      ...["--issues", "tasker#756", "tasker#522"],
    ],
    label: "orchestrator-docs-fix",
    agentName: "orchestrator-docs-fix",
    sessionArgs: ["-n", "orchestrator-docs-fix", ...SESSION_ID_ARGS, "--model", "opus", "--effort", "high"],
    prompt: (dataRoot) =>
      orchestratorSetPrompt({
        slug: "docs-fix",
        issueKeys: "tasker#756 and tasker#522",
        folder: join(dataRoot, "tasker", "docs-fix", "orchestrator"),
        reportPaneId: "w11:p20",
      }),
    rows: "removed after agent_name_taken",
  },
];

const ERROR_END = `${NEW_TAB_ID_LINES}The session can still run in pane w1:p2.\n`;

// Runs the start command with a fake herdr. The start of the session gives startAnswer. The fake also has an answer for
// a read of the new pane, so a test can show that the command reads no pane.
async function runStart(row: StartCommandCase, startAnswer: Omit<HerdrAnswer, "args">, options: string[] = []) {
  const { dataRoot } = useOneRepoConfig("tasker", { sessions: completeSessions() });
  const { label, agentName, sessionArgs } = row;
  const tabAnswer = newTabAnswer(label);
  // An option can change the prompt.
  const prompt = options.length === 0 ? row.prompt(dataRoot) : ANY_ARG;
  const sessionAnswer = sessionStartAnswer({ agentName, sessionArgs, prompt }, startAnswer);
  const herdr = fakeHerdrInTemp([tabAnswer, sessionAnswer, { args: ["pane", "read", "w1:p2"], stdout: "SCREEN-TEXT" }]);
  const env = await row.setup?.(dataRoot);
  useProcessEnv({ ...env, HERDR_PANE_ID: "w1:p1", HERDR_TAB_ID: "w1:t1", PATH: herdr.env.PATH });
  const result = await runCommand(commands, ...row.argv, ...options);
  return {
    result,
    dataRoot,
    rows: row.rows,
    earlierSessions: row.earlierSessions ?? [],
    calls: herdr.calls(),
    startCalls: [tabAnswer, sessionAnswer].map(({ args }) => expectedCall(args)),
  };
}

function expectNoPaneRead(
  { result, dataRoot, rows, earlierSessions, calls, startCalls }: Awaited<ReturnType<typeof runStart>>,
  { nameTaken }: { nameTaken: boolean },
) {
  expect(result.err).not.toContain("SCREEN-TEXT");
  expect(calls).toEqual(startCalls);
  const dbPath = roleDatabasePath(dataRoot);
  if (rows === "none") {
    // A read with roleDatabaseTables() makes the file.
    expect(existsSync(dbPath)).toBe(false);
    return;
  }
  const stored = rows === "stay" || !nameTaken;
  expect(roleDatabaseTables(dbPath).roleSessions).toMatchObject([
    ...earlierSessions,
    ...(stored ? [{ tab_id: "w1:t2", pane_id: "w1:p2" }] : []),
  ]);
}

describe.each(startCommands)("$name in a new tab", (row) => {
  it("prints the IDs of the new tab after a good start", async () => {
    const { result, calls, startCalls } = await runStart(row, {});

    expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
    expect(calls).toEqual(startCalls);
  });

  it.each([
    { name: "null without --subagents", options: [], field: null },
    { name: "an empty object", options: ["--subagents", "{}"], field: "{}" },
    {
      name: "only the given values",
      options: ["--subagents", '{"write": {"effort": "high"}}'],
      field: '{"write":{"effort":"high"}}',
    },
  ])("gives $name to the prompt as the subagent overrides", async ({ options, field }) => {
    const { result, calls } = await runStart(row, {}, options);

    expect(result).toEqual({ code: 0, out: NEW_TAB_ID_LINES, err: "" });
    expect(readPromptFields(calls[1].at(-1) ?? "")).toHaveProperty("subagent_overrides", field);
  });

  it("gives each start its own UUID as the session ID", async () => {
    const ids: string[] = [];
    for (let start = 0; start < 2; start += 1) {
      const { calls } = await runStart(row, {});
      ids.push(sessionIdOf(calls[1]));
    }

    for (const id of ids) expect(id).toMatch(UUID);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it.each([
    {
      name: "the code timeout",
      answer: { stderr: herdrErrorJson("timeout", "the agent did not start") },
      code: "timeout",
      message: "the agent did not start",
    },
    {
      name: "the code agent_name_not_found",
      answer: { stderr: herdrErrorJson("agent_name_not_found", "unknown agent") },
      code: "agent_name_not_found",
      message: "unknown agent",
    },
    {
      name: "the code agent_name_taken",
      answer: { stderr: herdrErrorJson("agent_name_taken", "the name is in use") },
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
    expectNoPaneRead(start, { nameTaken: code === "agent_name_taken" });
  });

  it("prints the start error and the IDs for an error with no code", async () => {
    const start = await runStart(row, { stderr: "herdr stopped", exitCode: 1 });

    expect(start.result).toMatchObject({ code: 1, out: "" });
    expect(start.result.err).toContain("herdr stopped");
    expect(start.result.err.endsWith(`\n${ERROR_END}`)).toBe(true);
    expectNoPaneRead(start, { nameTaken: false });
  });
});

it.each(["orchestrator", "spec-planner", "ticket-planner"])(
  "names no option for the session ID in the help of %s start",
  async (group) => {
    const { code, out } = await runCommand(commands, group, "start", "--help");

    expect(code).toBe(0);
    expect(out).not.toContain("--session-id");
  },
);

describe("the override options of a start", () => {
  const ONE_START_NOTE = "Applies only to this start and does not change the configuration file";
  const HANDOFF_KEEPS_NOTE = "A later handoff keeps the value. The option does not change the configuration file";
  const OVERRIDE_FLAGS = [
    "--provider <provider>",
    "--model <model>",
    "--effort <effort>",
    "--config <json>",
    "--subagents <json>",
  ];

  // The help text of each override option of the command of the group, in one line each.
  async function overrideHelp(group: string, command = "start"): Promise<Record<string, string>> {
    const { code, out } = await runCommand(commands, group, command, "--help");
    expect(code).toBe(0);
    const entries = out.split(/\n {2}(?=-)/).map((entry) => entry.replace(/\s+/g, " ").trim());
    return Object.fromEntries(
      OVERRIDE_FLAGS.map((flags) => [flags, entries.find((entry) => entry.startsWith(flags)) ?? ""]),
    );
  }

  it.each([
    { group: "orchestrator", command: "start", note: ONE_START_NOTE, otherNote: HANDOFF_KEEPS_NOTE },
    { group: "spec-planner", command: "start", note: ONE_START_NOTE, otherNote: HANDOFF_KEEPS_NOTE },
    { group: "ticket-planner", command: "start", note: HANDOFF_KEEPS_NOTE, otherNote: ONE_START_NOTE },
    { group: "ticket-planner", command: "handoff", note: HANDOFF_KEEPS_NOTE, otherNote: ONE_START_NOTE },
  ])("say in the help of $group $command: $note", async ({ group, command, note, otherNote }) => {
    const help = await overrideHelp(group, command);

    for (const flags of OVERRIDE_FLAGS) {
      expect(help[flags], flags).toContain(note);
      expect(help[flags], flags).not.toContain(otherNote);
    }
  });

  it.each([
    ["orchestrator", "start"],
    ["spec-planner", "start"],
    ["ticket-planner", "start"],
    ["ticket-planner", "handoff"],
  ])("say in the help of %s %s that --config has no effect on the session yet", async (group, command) => {
    const help = await overrideHelp(group, command);

    expect(help["--config <json>"]).toContain(
      "tasker tests and stores the config, but it has no effect on the session yet",
    );
  });

  it("say in the help of spec-planner start which of them --no-session refuses", async () => {
    const help = await overrideHelp("spec-planner");

    const refused = OVERRIDE_FLAGS.filter((flags) => help[flags].includes("--no-session refuses this option"));
    expect(refused).toEqual(OVERRIDE_FLAGS.slice(0, 4));
  });

  const SUBAGENTS = ["--subagents", "{}"];
  const EACH_OPTION = ["--provider", "claude", "--model", "opus", "--effort", "low", "--config", "{}", ...SUBAGENTS];
  const SPEC_PLANNER_START = ["spec-planner", "start", "M32 — Initial Planner", "--repo", "tasker"];

  // accepted holds each override option that the form accepts.
  const forms: { name: string; argv: string[]; accepted: string[] }[] = [
    ...startCommands.map(({ name, argv }) => ({ name: `${name} in a new tab`, argv, accepted: EACH_OPTION })),
    { name: "spec-planner start in the current terminal", argv: SPEC_PLANNER_START, accepted: EACH_OPTION },
    {
      name: "spec-planner start with --no-session",
      argv: [...SPEC_PLANNER_START, "--no-session"],
      accepted: SUBAGENTS,
    },
  ];

  describe.each(forms)("$name", ({ argv, accepted }) => {
    const role = argv[0] as "orchestrator" | "spec-planner" | "ticket-planner";

    // Runs a start that stops, and gives its error text. The start makes nothing and sends no request.
    async function stoppedStart(options: string[], sessions: Record<string, unknown> = completeSessions()) {
      const { path, dataRoot } = useOneRepoConfig("tasker", { sessions });
      // An array option such as --issues takes each value up to the next option.
      const { result, ghCalls, herdrCalls } = await expectSameConfigFile(path, () =>
        runStartCommand({}, ...argv, ...options),
      );
      expect(result).toMatchObject({ code: 1, out: "" });
      expect([ghCalls, herdrCalls]).toEqual([[], []]);
      expect(existsSync(dataRoot)).toBe(false);
      return result.err;
    }

    it("stops for a provider that no session role has", async () => {
      expect(await stoppedStart(["--provider", "codex"])).toMatch(/--provider.*Allowed choices are claude, pi\./);
    });

    it("stops for an unknown effort", async () => {
      expect(await stoppedStart(["--effort", "huge"])).toMatch(
        /--effort.*Allowed choices are low, medium, high, xhigh, max\./,
      );
    });

    it("stops for --subagents with bad JSON", async () => {
      expect(await stoppedStart(["--subagents", "x"])).toMatch(/^--subagents is not valid JSON: .*\n$/);
    });

    it("gives the problem of --config and the problem of --subagents in one run", async () => {
      const err = await stoppedStart(["--config", "[]", "--subagents", "x"]);

      // --no-session also refuses --config, and that line comes first.
      const [subagents, config] = err.trimEnd().split("\n").reverse();
      expect(config).toBe("--config must be a JSON object");
      expect(subagents).toMatch(/^--subagents is not valid JSON: /);
    });

    it("stops for --config that holds no object", async () => {
      expect((await stoppedStart(["--config", "[]"])).trimEnd().split("\n").at(-1)).toBe(
        "--config must be a JSON object",
      );
    });

    it.each([[role], ["question"]])("stops for the missing entry %s, also with each option", async (missing) => {
      const sessions = { ...completeSessions(), [missing]: undefined };

      expect(await stoppedStart([], sessions)).toBe(missingEntries("tasker", [missing]));
      expect(await stoppedStart(accepted, sessions)).toBe(missingEntries("tasker", [missing]));
    });
  });
});
