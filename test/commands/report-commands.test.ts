import { describe, expect, it } from "vitest";
import { commands } from "../../src/commands/index.js";
import { runCommand } from "../helpers/cli.js";
import { treeSnapshot, useProcessEnv, useTempHome } from "../helpers/temp.js";

function report(role: string, ...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  return runCommand(commands, role, "report", ...argv);
}

const LANDING = "[#12](https://github.com/codeguru42/tasker/issues/12) (the help text) landed.";
const REASON = "The landing count is 3, and the count of a suggestion is 12.";
const NOT_YET = ["--handoff", "not yet", "--reason", REASON];
const NOT_YET_LINE = `Handoff recommendation: not yet. ${REASON}\n`;
const ORCHESTRATOR_ARGS = ["--topic", "Landing", "--id", "orchestrator-m31-57"];
const COMMON_OPTIONS = ["--action <text>", "--fact <text>", "--question <id>", "--handoff <recommendation>"];
const REPEATED = "given more than once; give it one time";
const FULL_REPORT = [
  ...["--action", LANDING, "--action", "The wait for CI started."],
  ...["--fact", "`gh pr view` failed: no network."],
  ...["--question", "or-1.7", "--question", "or-1.58"],
  ...NOT_YET,
];

describe.each([
  {
    role: "orchestrator",
    extra: ORCHESTRATOR_ARGS,
    head: "Report: Landing (orchestrator-m31-57)\n\n",
    options: ["--topic <text>", "--id <report id>"],
    missing: "--topic needs a value\n--id needs a value\n",
  },
  { role: "spec-planner", extra: [], head: "", options: [], missing: "" },
  { role: "ticket-planner", extra: [], head: "", options: [], missing: "" },
])("tasker $role report", ({ role, extra, head, options, missing }) => {
  it("prints the actions, the facts, the question ids and the recommendation", async () => {
    expect(await report(role, ...extra, ...FULL_REPORT)).toEqual({
      code: 0,
      out: `${head}${LANDING}

The wait for CI started.

\`gh pr view\` failed: no network.

Open questions:
1. or-1.7
2. or-1.58

${NOT_YET_LINE}`,
      err: "",
    });
  });

  it("prints no list and no heading with no question id", async () => {
    expect(await report(role, ...extra, "--action", LANDING, ...NOT_YET)).toEqual({
      code: 0,
      out: `${head}${LANDING}\n\n${NOT_YET_LINE}`,
      err: "",
    });
  });

  it("prints a report with only a question id and the recommendation", async () => {
    expect(await report(role, ...extra, "--question", "or-1.7", ...NOT_YET)).toEqual({
      code: 0,
      out: `${head}Open questions:\n1. or-1.7\n\n${NOT_YET_LINE}`,
      err: "",
    });
  });

  it.each([
    ["with special characters and a line end", "`code` $HOME \"double\" 'single'\nnext line"],
    ["that starts with -", "- not an option"],
  ])("prints a value %s unchanged", async (_label, value) => {
    expect(await report(role, ...extra, "--action", value, ...NOT_YET)).toEqual({
      code: 0,
      out: `${head}${value}\n\n${NOT_YET_LINE}`,
      err: "",
    });
  });

  it('prints the recommendation "hand off now"', async () => {
    const argv = ["--action", LANDING, "--handoff", "hand off now", "--reason", "The landing count is 12."];

    expect(await report(role, ...extra, ...argv)).toEqual({
      code: 0,
      out: `${head}${LANDING}\n\nHandoff recommendation: hand off now. The landing count is 12.\n`,
      err: "",
    });
  });

  it("prints no report with no recommendation", async () => {
    expect(await report(role, ...extra, "--action", LANDING, "--reason", REASON)).toEqual({
      code: 1,
      out: "",
      err: '--handoff needs a value: "hand off now" or "not yet"\n',
    });
  });

  it("names each missing value in one run", async () => {
    expect(await report(role)).toEqual({
      code: 1,
      out: "",
      err: `${missing}one of --action, --fact and --question needs a value
--handoff needs a value: "hand off now" or "not yet"
--reason needs a value
`,
    });
  });

  it.each([
    ["--action", ""],
    ["--action", " \n"],
    ["--fact", ""],
    ["--fact", " \n"],
    ["--question", ""],
    ["--question", " \n"],
  ])("refuses %s with the empty value %j", async (option, value) => {
    expect(await report(role, ...extra, "--action", LANDING, option, value, ...NOT_YET)).toEqual({
      code: 1,
      out: "",
      err: `${option} has an empty value\n`,
    });
  });

  it("refuses an empty reason", async () => {
    expect(await report(role, ...extra, "--action", LANDING, "--handoff", "not yet", "--reason", "")).toEqual({
      code: 1,
      out: "",
      err: "--reason needs a value\n",
    });
  });

  it("refuses another recommendation", async () => {
    expect(await report(role, ...extra, "--action", LANDING, "--handoff", "maybe", "--reason", REASON)).toEqual({
      code: 1,
      out: "",
      err: '--handoff must be "hand off now" or "not yet": "maybe"\n',
    });
  });

  it.each([
    ["--handoff", "hand off now"],
    ["--handoff", "not yet"],
    ["--handoff", "maybe"],
    ["--reason", "The count of a suggestion is 12."],
    ["--reason", ""],
  ])("refuses a second %s with the value %j", async (option, value) => {
    expect(await report(role, ...extra, "--action", LANDING, ...NOT_YET, option, value)).toEqual({
      code: 1,
      out: "",
      err: `${option} ${REPEATED}\n`,
    });
  });

  it("names each repeated option in one run", async () => {
    const again = ["--reason", REASON, "--handoff", "not yet"];

    expect(await report(role, ...extra, "--action", LANDING, ...NOT_YET, ...again)).toEqual({
      code: 1,
      out: "",
      err: `--handoff ${REPEATED}\n--reason ${REPEATED}\n`,
    });
  });

  it("names each option in its help", async () => {
    const { code, out } = await report(role, "--help");

    expect(code).toBe(0);
    for (const option of [...options, ...COMMON_OPTIONS, "--reason <text>"]) expect(out).toContain(option);
  });

  it("shows no default in its help", async () => {
    const { code, out } = await report(role, "--help");

    expect(code).toBe(0);
    expect(out).not.toContain("(default");
  });

  it("stands in the help of its group", async () => {
    const { code, out } = await runCommand(commands, role, "--help");

    expect(code).toBe(0);
    expect(out).toMatch(/^ +report\b/m);
  });

  it("needs no configuration file and writes no file", async () => {
    const home = useTempHome();
    useProcessEnv({ ...home, TASKER_CONFIG: undefined });

    expect(await report(role, ...extra, "--action", LANDING, ...NOT_YET)).toEqual({
      code: 0,
      out: `${head}${LANDING}\n\n${NOT_YET_LINE}`,
      err: "",
    });
    expect(treeSnapshot(home.HOME)).toEqual([]);
  });
});

describe("the options of one role", () => {
  it.each([
    ["with no value", []],
    ["with an empty value", ["--topic", "", "--id", " "]],
  ])("names --topic and --id of an orchestrator %s", async (_label, argv) => {
    expect(await report("orchestrator", ...argv, "--action", LANDING, ...NOT_YET)).toEqual({
      code: 1,
      out: "",
      err: "--topic needs a value\n--id needs a value\n",
    });
  });

  it.each([
    ["--topic", "Another landing"],
    ["--topic", ""],
    ["--id", "orchestrator-m31-58"],
    ["--id", " "],
  ])("refuses a second %s of an orchestrator with the value %j", async (option, value) => {
    const argv = [...ORCHESTRATOR_ARGS, "--action", LANDING, ...NOT_YET, option, value];

    expect(await report("orchestrator", ...argv)).toEqual({ code: 1, out: "", err: `${option} ${REPEATED}\n` });
  });

  it("names repeated options and other problems in the order of the options", async () => {
    const common = ["--action", "", "--handoff", "maybe", "--reason", REASON, "--reason", ""];

    expect(await report("orchestrator", ...ORCHESTRATOR_ARGS, ...ORCHESTRATOR_ARGS, ...common)).toEqual({
      code: 1,
      out: "",
      err: `--topic ${REPEATED}
--id ${REPEATED}
--action has an empty value
--handoff must be "hand off now" or "not yet": "maybe"
--reason ${REPEATED}
`,
    });
  });

  // The unknown option comes last, so the error names it only when the command knows each other option.
  it.each(["spec-planner", "ticket-planner"])("refuses --topic for a %s", async (role) => {
    const { code, out, err } = await report(role, "--action", LANDING, ...NOT_YET, "--topic", "Landing");

    expect(code).toBe(1);
    expect(out).toBe("");
    expect(err).toContain("unknown option '--topic'");
  });

  it.each(["spec-planner", "ticket-planner"])(
    "gives the text of an orchestrator without its first line for a %s",
    async (role) => {
      const orchestrator = await report("orchestrator", ...ORCHESTRATOR_ARGS, ...FULL_REPORT);
      const planner = await report(role, ...FULL_REPORT);

      expect(planner.code).toBe(0);
      expect(planner.out).toBe(orchestrator.out.split("\n").slice(2).join("\n"));
    },
  );
});
