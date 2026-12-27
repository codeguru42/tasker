import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { commands } from "../../src/commands/index.js";
import { runCommand } from "../helpers/cli.js";
import { useOneRepoConfig } from "../helpers/config.js";
import { useProcessEnv, writeFileWithParents } from "../helpers/temp.js";

const REPO_KEY = "codeguru42/tasker";
const INITIAL_NAME = "M32 — Initial Planner";
const NO_SPEC_PLANNER = `no spec planner exists for repo ${REPO_KEY} and initial name ${JSON.stringify(INITIAL_NAME)}\n`;

// A text with a CRLF line end, spaces, a character outside ASCII and no final line end.
const oddText = (name: string) => `# ${name}\r\n\n  Ä \nno final line end`;

const printed = (out: string) => ({ code: 0, out, err: "" });
const failed = (err: string) => ({ code: 1, out: "", err });

// The milestone of INITIAL_NAME with no spec planner. The real commands change its state.
function useMilestone() {
  const { dataRoot } = useOneRepoConfig(REPO_KEY);
  // With no tab ID, the end command calls no herdr command.
  useProcessEnv({ HERDR_PANE_ID: "w1:p1", HERDR_TAB_ID: undefined });
  const specPlanners = join(dataRoot, "codeguru42-tasker", "m32-initial-planner", "spec-planners");
  const runFor = (initialName: string, command: string, ...options: string[]) =>
    runCommand(commands, "spec-planner", command, initialName, "--repo", REPO_KEY, ...options);
  const run = (command: string, ...options: string[]) => runFor(INITIAL_NAME, command, ...options);
  const finalSpec = (number: number) => join(specPlanners, String(number), "final", "spec.md");
  const workingSpec = (number: number) => join(specPlanners, String(number), "spec", "spec.md");
  const start = async (initialName = INITIAL_NAME) =>
    expect(await runFor(initialName, "start", "--no-session")).toMatchObject({ code: 0, err: "" });
  const end = async (initialName = INITIAL_NAME) =>
    expect(await runFor(initialName, "end", "--force")).toMatchObject({ code: 0, err: "" });
  const approve = async () => expect(await run("approve")).toMatchObject({ code: 0, err: "" });
  return {
    dataRoot,
    runFor,
    run,
    finalSpec,
    workingSpec,
    // The path of the approved spec behind the link.
    approvedSpec: join(specPlanners, "final", "spec.md"),
    start,
    end,
    approve,
    approveText: async (number: number, text: string) => {
      writeFileWithParents(finalSpec(number), text);
      await approve();
    },
  };
}

describe("spec-planner show-spec", () => {
  it("prints the exact text of the approved spec, and of the working spec with --working", async () => {
    const { start, approveText, workingSpec, run } = useMilestone();
    await start();
    await approveText(1, oddText("Approved"));
    writeFileWithParents(workingSpec(1), oddText("Working"));

    expect(await run("show-spec")).toEqual(printed(oddText("Approved")));
    expect(await run("show-spec", "--working")).toEqual(printed(oddText("Working")));
  });

  it("prints the approved spec of an ended spec planner and the working spec of the newest one", async () => {
    const { start, end, approveText, workingSpec, run } = useMilestone();
    await start();
    await approveText(1, "approved 1\n");
    await end();
    await start();
    writeFileWithParents(workingSpec(2), "working 2\n");

    expect(await run("show-spec")).toEqual(printed("approved 1\n"));
    expect(await run("show-spec", "--working")).toEqual(printed("working 2\n"));
  });

  it("prints the spec of the last approved spec planner", async () => {
    const { start, end, approveText, run } = useMilestone();
    await start();
    await approveText(1, "approved 1\n");
    await end();
    await start();
    await approveText(2, "approved 2\n");

    expect(await run("show-spec")).toEqual(printed("approved 2\n"));
  });

  it("does not print the working spec in place of a missing approved spec", async () => {
    const { start, workingSpec, approvedSpec, run } = useMilestone();
    await start();
    writeFileWithParents(workingSpec(1), "working\n");

    expect(await run("show-spec")).toEqual(
      failed(`the milestone m32-initial-planner has no approved spec at ${approvedSpec}\n`),
    );
    expect(await run("show-spec", "--working")).toEqual(printed("working\n"));
  });

  it("does not print the approved spec in place of a missing working spec", async () => {
    const { start, approveText, workingSpec, run } = useMilestone();
    const noWorkingSpec = failed(
      `spec planner 1 of the milestone m32-initial-planner has no working spec at ${workingSpec(1)}\n`,
    );
    await start();
    expect(await run("show-spec", "--working")).toEqual(noWorkingSpec);

    await approveText(1, "approved\n");
    expect(await run("show-spec", "--working")).toEqual(noWorkingSpec);
  });

  it("fails with the error code when the path of a spec is a folder", async () => {
    const { start, approve, finalSpec, workingSpec, approvedSpec, run } = useMilestone();
    await start();
    mkdirSync(finalSpec(1), { recursive: true });
    mkdirSync(workingSpec(1), { recursive: true });
    await approve();

    expect(await run("show-spec")).toEqual(failed(`cannot read the approved spec at ${approvedSpec}: EISDIR\n`));
    expect(await run("show-spec", "--working")).toEqual(
      failed(`cannot read the working spec at ${workingSpec(1)}: EISDIR\n`),
    );
  });

  it.each([[[]], [["--working"]]])("fails with no spec planner and makes no data root for %j", async (options) => {
    const { dataRoot, run } = useMilestone();

    expect(await run("show-spec", ...options)).toEqual(failed(NO_SPEC_PLANNER));
    expect(existsSync(dataRoot)).toBe(false);
  });

  it("rejects an older spelling of the initial name", async () => {
    const { start, end, runFor } = useMilestone();
    await start("Spec Work");
    await end("Spec Work");
    await start("Spec-Work");

    expect(await runFor("Spec Work", "show-spec")).toEqual(
      failed(`repo ${REPO_KEY} milestone slug spec-work has current initial name "Spec-Work", requested "Spec Work"\n`),
    );
  });
});
