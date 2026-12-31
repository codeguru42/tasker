import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  symlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { commands } from "../../src/commands/index.js";
import { runCommand } from "../helpers/cli.js";
import { completeSessions, useOneRepoConfig } from "../helpers/config.js";
import { useMissingFile, useProcessEnv, useTempDir, useTempFile, writeFileWithParents } from "../helpers/temp.js";

const REPO_KEY = "codeguru42/tasker";
const INITIAL_NAME = "M32 — Initial Planner";
const NO_SPEC_PLANNER = `no spec planner exists for repo ${REPO_KEY} and initial name ${JSON.stringify(INITIAL_NAME)}\n`;

// A text with a CRLF line end, spaces, a character outside ASCII and no final line end.
const oddText = (name: string) => `# ${name}\r\n\n  Ä \nno final line end`;

const printed = (out: string) => ({ code: 0, out, err: "" });
const failed = (err: string) => ({ code: 1, out: "", err });

// The milestone of INITIAL_NAME with no spec planner. The real commands change its state.
function useMilestone() {
  const { dataRoot } = useOneRepoConfig(REPO_KEY, { sessions: completeSessions() });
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
    finalHandoff: (number: number) => join(specPlanners, String(number), "final", "handoff.md"),
    approvedLink: join(specPlanners, "final"),
    // The paths of the approved spec and of its handoff note behind the link.
    approvedSpec: join(specPlanners, "final", "spec.md"),
    approvedHandoff: join(specPlanners, "final", "handoff.md"),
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

describe("spec-planner write", () => {
  const useInput = (text: string) => useTempFile("tasker-spec-planner-write-", "draft.md", text);
  const wrote = (number: number) =>
    printed(`Wrote the working spec of spec planner ${number} for ${REPO_KEY} ${JSON.stringify(INITIAL_NAME)}.\n`);

  it("makes a missing working spec with the exact text of the file", async () => {
    const { start, workingSpec, run } = useMilestone();
    await start();
    expect(existsSync(workingSpec(1))).toBe(false);

    expect(await run("write", "--file", useInput(oddText("New")))).toEqual(wrote(1));
    expect(await run("show-spec", "--working")).toEqual(printed(oddText("New")));
  });

  it("replaces the working spec and changes no other file", async () => {
    const { start, approveText, workingSpec, finalHandoff, approvedLink, run } = useMilestone();
    await start();
    await approveText(1, "approved\n");
    writeFileWithParents(finalHandoff(1), "handoff\n");
    writeFileWithParents(workingSpec(1), "old\n");
    const others = async () => ({
      approved: await run("show-spec"),
      handoff: readFileSync(finalHandoff(1)),
      link: readlinkSync(approvedLink),
    });
    const before = await others();
    expect(before.approved).toEqual(printed("approved\n"));

    expect(await run("write", "--file", useInput("new\n"))).toEqual(wrote(1));

    expect(readFileSync(workingSpec(1), "utf8")).toBe("new\n");
    expect(await others()).toEqual(before);
    expect(readdirSync(dirname(workingSpec(1)))).toEqual(["spec.md"]);
  });

  it("keeps the old working spec when the folder permits no write", async () => {
    const { start, workingSpec, run } = useMilestone();
    await start();
    writeFileWithParents(workingSpec(1), "old\n");
    const folder = dirname(workingSpec(1));
    chmodSync(folder, 0o555);
    onTestFinished(() => chmodSync(folder, 0o755));

    const result = await run("write", "--file", useInput("new\n"));

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain(`cannot write the working spec at ${workingSpec(1)}: `);
    expect(readFileSync(workingSpec(1), "utf8")).toBe("old\n");
    expect(readdirSync(folder)).toEqual(["spec.md"]);
  });

  it("leaves no temporary file when the rename fails", async () => {
    const { start, workingSpec, run } = useMilestone();
    await start();
    mkdirSync(workingSpec(1), { recursive: true });

    const result = await run("write", "--file", useInput("new\n"));

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain(`cannot write the working spec at ${workingSpec(1)}: `);
    expect(readdirSync(dirname(workingSpec(1)))).toEqual(["spec.md"]);
  });

  it("replaces a link to the approved spec and keeps the approved spec", async () => {
    const { start, approveText, finalSpec, workingSpec, run } = useMilestone();
    await start();
    await approveText(1, "approved\n");
    symlinkSync("../final/spec.md", workingSpec(1));

    expect(await run("write", "--file", useInput("new\n"))).toEqual(wrote(1));

    expect(lstatSync(workingSpec(1)).isFile()).toBe(true);
    expect(readFileSync(workingSpec(1), "utf8")).toBe("new\n");
    expect(readFileSync(finalSpec(1), "utf8")).toBe("approved\n");
  });

  it("keeps the old working spec when it cannot read the input file", async () => {
    const { start, workingSpec, run } = useMilestone();
    await start();
    writeFileWithParents(workingSpec(1), "old\n");
    const missing = useMissingFile("tasker-spec-planner-write-", "draft.md");
    const folder = useTempDir("tasker-spec-planner-write-");

    expect(await run("write", "--file", missing)).toEqual(failed(`the file of --file does not exist: ${missing}\n`));
    expect(await run("write", "--file", folder)).toEqual(
      failed(`cannot read the file of --file at ${folder}: EISDIR\n`),
    );
    expect(readFileSync(workingSpec(1), "utf8")).toBe("old\n");
  });

  it("needs --file", async () => {
    const { start, run } = useMilestone();
    await start();

    const result = await run("write");

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("--file <path>");
  });

  it("fails with no spec planner and makes no data root", async () => {
    const { dataRoot, run } = useMilestone();

    expect(await run("write", "--file", useInput("new\n"))).toEqual(failed(NO_SPEC_PLANNER));
    expect(existsSync(dataRoot)).toBe(false);
  });

  it("changes only the working spec of the newest spec planner", async () => {
    const { start, end, workingSpec, run } = useMilestone();
    await start();
    writeFileWithParents(workingSpec(1), "working 1\n");
    await end();
    await start();

    expect(await run("write", "--file", useInput("working 2\n"))).toEqual(wrote(2));

    expect(readFileSync(workingSpec(1), "utf8")).toBe("working 1\n");
    expect(readFileSync(workingSpec(2), "utf8")).toBe("working 2\n");
  });

  it("does not change the output of show-handoff", async () => {
    const { start, approveText, finalHandoff, run } = useMilestone();
    await start();
    await approveText(1, "approved\n");
    writeFileWithParents(finalHandoff(1), "handoff\n");
    expect(await run("show-handoff")).toEqual(printed("handoff\n"));

    expect(await run("write", "--file", useInput("new\n"))).toEqual(wrote(1));

    expect(await run("show-handoff")).toEqual(printed("handoff\n"));
  });
});

describe("spec-planner show-handoff", () => {
  const noHandoff = (path: string) => failed(`the milestone m32-initial-planner has no handoff note at ${path}\n`);

  it("prints the exact text of the handoff note", async () => {
    const { start, approveText, finalHandoff, run } = useMilestone();
    await start();
    await approveText(1, "approved\n");
    writeFileWithParents(finalHandoff(1), oddText("Handoff"));

    expect(await run("show-handoff")).toEqual(printed(oddText("Handoff")));
  });

  it("fails when the approved spec has no handoff note", async () => {
    const { start, approveText, approvedHandoff, run } = useMilestone();
    await start();
    await approveText(1, "approved\n");

    expect(await run("show-handoff")).toEqual(noHandoff(approvedHandoff));
  });

  it("fails when the milestone has no approval", async () => {
    const { start, finalHandoff, approvedHandoff, run } = useMilestone();
    await start();
    writeFileWithParents(finalHandoff(1), "handoff\n");

    expect(await run("show-handoff")).toEqual(noHandoff(approvedHandoff));
  });

  it("prints the earlier note only until the approval of the next spec planner", async () => {
    const { start, end, approveText, finalHandoff, approvedHandoff, run } = useMilestone();
    await start();
    await approveText(1, "approved 1\n");
    writeFileWithParents(finalHandoff(1), "handoff 1\n");
    await end();
    await start();
    expect(await run("show-handoff")).toEqual(printed("handoff 1\n"));

    await approveText(2, "approved 2\n");
    expect(await run("show-handoff")).toEqual(noHandoff(approvedHandoff));
  });

  it("fails with the error code when the path of the handoff note is a folder", async () => {
    const { start, approveText, finalHandoff, approvedHandoff, run } = useMilestone();
    await start();
    await approveText(1, "approved\n");
    mkdirSync(finalHandoff(1));

    expect(await run("show-handoff")).toEqual(failed(`cannot read the handoff note at ${approvedHandoff}: EISDIR\n`));
  });

  it("fails with no spec planner and makes no data root", async () => {
    const { dataRoot, run } = useMilestone();

    expect(await run("show-handoff")).toEqual(failed(NO_SPEC_PLANNER));
    expect(existsSync(dataRoot)).toBe(false);
  });
});
