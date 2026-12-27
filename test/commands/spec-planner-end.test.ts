import { existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { RegisterCommand } from "../../src/cli.js";
import { specPlanner } from "../../src/commands/spec-planner.js";
import { milestonePlannerLayout, outsideSpecLinkLayout, roleDatabasePath } from "../../src/store/layout.js";
import { shellQuote } from "../../src/shell-quote.js";
import { runCommand } from "../helpers/cli.js";
import { useOneRepoConfig } from "../helpers/config.js";
import { failureOf } from "../helpers/errors.js";
import { realCommandPath } from "../helpers/fake-commands.js";
import { fakeHerdrInTemp, type HerdrAnswer, herdrErrorJson } from "../helpers/herdr.js";
import { endNewestSpecPlanner, withPlannerStoreAt } from "../helpers/planner-store.js";
import { writeQuestion } from "../helpers/question-files.js";
import { runStartCommand } from "../helpers/start-commands.js";
import { roleDatabaseTables, withRawDatabase } from "../helpers/store.js";
import { useProcessEnv, useTempDir, writeFileWithParents } from "../helpers/temp.js";

const REPO_KEY = "codeguru42/tasker";
const REPO_FOLDER = "codeguru42-tasker";
const INITIAL_NAME = "M32 — Initial Planner";
const SLUG = "m32-initial-planner";
const END = ["spec-planner", "end", INITIAL_NAME, "--repo", REPO_KEY];
const ENDED_LINE = `Ended spec planner 1 for ${REPO_KEY} "${INITIAL_NAME}".\n`;

const OPEN = { ended: 0, end_kind: null };
const ENDED = { ended: 1, end_kind: "normal" };
const FORCED = { ended: 1, end_kind: "forced" };

const TAB_CLOSE = ["tab", "close", "w1:t2"];
const TAB_GET = ["tab", "get", "w1:t2"];
const CLOSE_REFUSED = { stderr: herdrErrorJson("close_refused", "the close was refused"), exitCode: 1 };
const tabWithPanes = (count: number): HerdrAnswer => ({
  args: TAB_GET,
  stdout: JSON.stringify({ result: { tab: { tab_id: "w1:t2", pane_count: count } } }),
});
const TAB_FOUND = tabWithPanes(1);
const PANE_GET = ["pane", "get", "w1:p2"];
const paneInTab = (tabId: string): HerdrAnswer => ({
  args: PANE_GET,
  stdout: JSON.stringify({ result: { pane: { pane_id: "w1:p2", tab_id: tabId } } }),
});
// The answers of the pane check when the tab holds only the stored pane.
const PANE_READS = [TAB_FOUND, paneInTab("w1:t2")];
const TAB_NOT_FOUND: HerdrAnswer = {
  args: TAB_GET,
  stdout: herdrErrorJson("tab_not_found", "tab w1:t2 not found"),
  exitCode: 1,
};

// The herdr answers of a run with --force. close holds the output of the close.
function forceAnswers(close: Omit<HerdrAnswer, "args"> = {}): HerdrAnswer[] {
  return [{ ...close, args: TAB_CLOSE }];
}

// The herdr answers of a run with no --force that comes to the tab close. close holds the output of the close.
function endAnswers(close: Omit<HerdrAnswer, "args"> = {}): HerdrAnswer[] {
  return [...PANE_READS, ...forceAnswers(close)];
}

// The stderr text of a run with these failed checks.
function failedChecks(...items: string[]): string {
  return ["spec planner 1 cannot end:", ...items.map((item) => `- ${item}`), ""].join("\n");
}

// Runs the end command one time in tab w1:t1. herdr must get exactly the calls of the answers.
async function runEnd(herdr: readonly HerdrAnswer[], ...options: string[]) {
  const { result, herdrCalls } = await runStartCommand({ herdr }, ...END, ...options);
  expect(herdrCalls).toEqual(herdr.map(({ args }) => args));
  return result;
}

// The paths that the end command reads for the spec planner with the number.
function handoffPaths(dataRoot: string, number: number) {
  const { root, finalSpec, finalHandoff, questionStates } = milestonePlannerLayout(
    dataRoot,
    REPO_FOLDER,
    INITIAL_NAME,
    number,
  ).specPlanner;
  return {
    root,
    finalSpec,
    finalHandoff,
    questionStates,
    link: outsideSpecLinkLayout(dataRoot, REPO_FOLDER, SLUG, number),
  };
}

// Approves the spec of the newest spec planner, which has the number, and writes the files and the link of its handoff.
async function completeHandoff(dataRoot: string, number: number): Promise<void> {
  await withPlannerStoreAt(dataRoot, (store) => store.approveSpec(REPO_KEY, SLUG));
  const { root, finalSpec, finalHandoff, link } = handoffPaths(dataRoot, number);
  writeFileWithParents(finalSpec, "# Spec\n");
  writeFileWithParents(finalHandoff, "# Handoff\n");
  writeQuestion(root, `sp-${number}.1`, "# Question\n");
  mkdirSync(link.folder, { recursive: true });
  symlinkSync(link.relativeTarget, link.linkPath, "dir");
}

function startTicketPlanner(dataRoot: string, runNumber: number): Promise<number> {
  return withPlannerStoreAt(dataRoot, (store) =>
    store.insertTicketPlanner({
      repoKey: REPO_KEY,
      milestoneSlug: SLUG,
      initialName: INITIAL_NAME,
      runNumber,
      tabId: "w1:t3",
      paneId: "w1:p3",
      reportPaneId: "w1:p2",
    }),
  );
}

// Spec planner 1 with only its row: it is open in tabId and pane w1:p2. It has no approval, no file and no ticket planner.
async function useStartedSpecPlanner(fields: { tabId?: string | null; paneId?: string | null } = {}) {
  const { dataRoot } = useOneRepoConfig(REPO_KEY);
  await withPlannerStoreAt(dataRoot, (store) =>
    store.insertSpecPlanner({
      repoKey: REPO_KEY,
      slug: SLUG,
      initialName: INITIAL_NAME,
      number: 1,
      tabId: "w1:t2",
      paneId: "w1:p2",
      parentPaneId: "w1:p1",
      ...fields,
    }),
  );
  const dbPath = roleDatabasePath(dataRoot);
  return {
    dataRoot,
    dbPath,
    paths: handoffPaths(dataRoot, 1),
    role: () => roleDatabaseTables(dbPath).roles[0],
    // Ends the spec planner with the kind normal and closes no tab.
    endInStore: () => withPlannerStoreAt(dataRoot, (store) => endNewestSpecPlanner(store, REPO_KEY, SLUG)),
  };
}

// The spec planner of useStartedSpecPlanner() with a complete handoff. The ticket planner is open.
async function useSpecPlanner(fields: { tabId?: string | null; paneId?: string | null } = {}) {
  const fixture = await useStartedSpecPlanner(fields);
  await completeHandoff(fixture.dataRoot, 1);
  await startTicketPlanner(fixture.dataRoot, 1);
  return fixture;
}

describe("spec-planner end --force", () => {
  it("is in the help of the command", async () => {
    const { code, out } = await runCommand(specPlanner, "spec-planner", "end", "--help");

    expect(code).toBe(0);
    expect(out).toContain("--force");
  });

  it("ends a spec planner with no handoff, closes its tab and makes no file", async () => {
    const { dataRoot, role } = await useStartedSpecPlanner();

    expect(await runEnd(forceAnswers(), "--force")).toEqual({ code: 0, out: ENDED_LINE, err: "" });

    expect(role()).toMatchObject(FORCED);
    // This is the folder of the proposal link and of each other file of the milestone.
    expect(existsSync(join(dataRoot, REPO_FOLDER))).toBe(false);
  });

  it("reads no pane before the close, so it also closes a tab with two panes", async () => {
    const { role } = await useSpecPlanner();

    const { result, herdrCalls } = await runStartCommand({ herdr: forceAnswers() }, ...END, "--force");

    expect(result).toEqual({ code: 0, out: ENDED_LINE, err: "" });
    expect(herdrCalls).toEqual([["tab", "close", "w1:t2"]]);
    expect(role()).toMatchObject(FORCED);
  });

  it("closes the open tab of an ended spec planner and keeps the kind of the first end", async () => {
    const { role, endInStore } = await useStartedSpecPlanner();
    await endInStore();

    expect(await runEnd(forceAnswers(), "--force")).toEqual({ code: 0, out: ENDED_LINE, err: "" });

    expect(role()).toMatchObject(ENDED);
  });

  it("keeps the earlier end when the tab of an ended spec planner stays open", async () => {
    const { role, endInStore } = await useStartedSpecPlanner();
    await endInStore();

    const result = await runEnd([...forceAnswers(CLOSE_REFUSED), TAB_FOUND], "--force");

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("spec planner 1 stays ended");
    expect(role()).toMatchObject(ENDED);
  });

  it("opens the spec planner again with no kind when its tab stays open", async () => {
    const { role } = await useStartedSpecPlanner();

    const result = await runEnd([...forceAnswers(CLOSE_REFUSED), TAB_FOUND], "--force");

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("spec planner 1 is open again");
    expect(role()).toMatchObject(OPEN);
  });
});

describe("the checks of spec-planner end", () => {
  const NO_TICKET_PLANNER = "no ticket planner started for the milestone";
  const DELETE_TICKET_PLANNER = `DELETE FROM role_sessions WHERE role_id = 2;
    DELETE FROM roles WHERE role_type = 'ticket-planner'`;
  const endTicketPlanner = (kind: string) =>
    `UPDATE roles SET ended = 1, end_kind = '${kind}' WHERE role_type = 'ticket-planner'`;

  // Runs the end command with only the pane reads, so a close call fails the test.
  async function expectFailedChecks(...items: string[]): Promise<void> {
    expect(await runEnd(PANE_READS)).toEqual({ code: 1, out: "", err: failedChecks(...items) });
  }

  it("lists an open question, a missing handoff note and a missing link, and changes nothing", async () => {
    const { paths, role } = await useSpecPlanner();
    writeQuestion(paths.root, "sp-1.2", "# Question\n", "open");
    rmSync(paths.finalHandoff);
    rmSync(paths.link.linkPath);

    await expectFailedChecks(
      `question sp-1.2 is open in ${paths.questionStates}`,
      `${paths.finalHandoff} does not exist`,
      `${paths.link.linkPath} does not exist`,
    );

    expect(role()).toMatchObject(OPEN);
  });

  it("lists a missing approval and a missing spec", async () => {
    const { dbPath, paths, role } = await useSpecPlanner();
    withRawDatabase(dbPath, (db) => db.exec("DELETE FROM spec_planner_approvals"));
    rmSync(paths.finalSpec);

    await expectFailedChecks("the spec has no approval", `${paths.finalSpec} does not exist`);

    expect(role()).toMatchObject(OPEN);
  });

  it.each([
    ["no ticket planner", DELETE_TICKET_PLANNER],
    ["only a ticket planner with a forced end", endTicketPlanner("forced")],
  ])("lists the ticket planner for a milestone with %s", async (_name, sql) => {
    const { dbPath, role } = await useSpecPlanner();
    withRawDatabase(dbPath, (db) => db.exec(sql));

    await expectFailedChecks(NO_TICKET_PLANNER);

    expect(role()).toMatchObject(OPEN);
  });

  it("passes for a ticket planner with a normal end", async () => {
    const { dbPath } = await useSpecPlanner();
    withRawDatabase(dbPath, (db) => db.exec(endTicketPlanner("normal")));

    expect(await runEnd(endAnswers())).toEqual({ code: 0, out: ENDED_LINE, err: "" });
  });

  it("passes for an open ticket planner after one with a forced end", async () => {
    const { dataRoot, dbPath } = await useSpecPlanner();
    withRawDatabase(dbPath, (db) => db.exec(endTicketPlanner("forced")));
    await startTicketPlanner(dataRoot, 2);

    expect(await runEnd(endAnswers())).toEqual({ code: 0, out: ENDED_LINE, err: "" });
  });

  it("checks an ended spec planner too and keeps its end", async () => {
    const { paths, role, endInStore } = await useSpecPlanner();
    await endInStore();
    rmSync(paths.finalHandoff);

    await expectFailedChecks(`${paths.finalHandoff} does not exist`);

    expect(role()).toMatchObject(ENDED);
  });

  it("lists a missing state file as a failed read", async () => {
    const { paths } = await useSpecPlanner();
    rmSync(paths.questionStates);

    await expectFailedChecks(`cannot read ${paths.questionStates}: the file does not exist`);
  });

  it.each(["questionStates", "finalHandoff"] as const)(
    "lists a folder at the path %s as a failed read",
    async (key) => {
      const { paths } = await useSpecPlanner();
      rmSync(paths[key]);
      mkdirSync(paths[key]);

      await expectFailedChecks(`cannot read ${paths[key]}: EISDIR`);
    },
  );

  it("lists the other pane of a tab with two panes", async () => {
    const { role } = await useSpecPlanner();

    const result = await runEnd([tabWithPanes(2), paneInTab("w1:t2")]);

    expect(result).toEqual({ code: 1, out: "", err: failedChecks("tab w1:t2 has 1 other pane") });
    expect(role()).toMatchObject(OPEN);
  });

  it("lists the number of the other panes", async () => {
    await useSpecPlanner();

    const result = await runEnd([tabWithPanes(3), paneInTab("w1:t2")]);

    expect(result.err).toBe(failedChecks("tab w1:t2 has 2 other panes"));
  });

  it("passes the pane check for a tab that is gone", async () => {
    const { role } = await useSpecPlanner();

    const result = await runEnd([TAB_NOT_FOUND, ...forceAnswers(CLOSE_REFUSED), TAB_NOT_FOUND]);

    expect(result).toEqual({ code: 0, out: ENDED_LINE, err: "" });
    expect(role()).toMatchObject(ENDED);
  });

  it.each<[string, HerdrAnswer]>([
    ["is gone", { args: PANE_GET, stdout: herdrErrorJson("pane_not_found", "pane w1:p2 not found"), exitCode: 1 }],
    ["is in another tab", paneInTab("w1:t8")],
  ])("counts each pane of the tab when the stored pane %s", async (_name, paneRead) => {
    const { role } = await useSpecPlanner();

    const result = await runEnd([TAB_FOUND, paneRead]);

    expect(result).toEqual({ code: 1, out: "", err: failedChecks("tab w1:t2 has 1 other pane") });
    expect(role()).toMatchObject(OPEN);
  });

  it("counts each pane of the tab when no pane is stored", async () => {
    await useSpecPlanner({ paneId: null });

    const result = await runEnd([TAB_FOUND]);

    expect(result).toEqual({ code: 1, out: "", err: failedChecks("tab w1:t2 has 1 other pane") });
  });

  it.each<[string, HerdrAnswer[], string]>([
    [
      "the tab",
      [{ args: TAB_GET, stderr: "no answer\nfrom herdr", exitCode: 1 }],
      "count tab panes: herdr tab get w1:t2 failed (unknown): no answer\\nfrom herdr",
    ],
    [
      "the pane",
      [TAB_FOUND, { args: PANE_GET, stderr: herdrErrorJson("read_refused", "the read was refused"), exitCode: 1 }],
      "read tab of pane: herdr pane get w1:p2 failed (read_refused): the read was refused",
    ],
  ])("lists a failed read of %s on one line next to the other failed checks", async (_name, answers, error) => {
    const { paths, role } = await useSpecPlanner();
    rmSync(paths.finalHandoff);

    const result = await runEnd(answers);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: failedChecks(`cannot read the panes of tab w1:t2: ${error}`, `${paths.finalHandoff} does not exist`),
    });
    expect(role()).toMatchObject(OPEN);
  });

  it("lists a missing herdr as a failed read next to the other failed checks", async () => {
    const { paths, role } = await useSpecPlanner();
    rmSync(paths.finalHandoff);

    const { result } = await runStartCommand({ env: { PATH: useTempDir("tasker-no-herdr-") } }, ...END);

    expect(result).toEqual({
      code: 1,
      out: "",
      err: failedChecks(
        "cannot read the panes of tab w1:t2: count tab panes: herdr tab get w1:t2 failed (unknown): " +
          "herdr is not installed: herdr was not found on PATH",
        `${paths.finalHandoff} does not exist`,
      ),
    });
    expect(role()).toMatchObject(OPEN);
  });

  it("uses the newest start of the milestone for each check and for the printed line", async () => {
    const { dataRoot, dbPath, endInStore } = await useSpecPlanner();
    await endInStore();
    // This name gives the same slug, so the first name also finds the second spec planner.
    const secondName = "M32: Initial Planner";
    await withPlannerStoreAt(dataRoot, (store) =>
      store.insertSpecPlanner({
        repoKey: REPO_KEY,
        slug: SLUG,
        initialName: secondName,
        number: 2,
        tabId: "w1:t2",
        paneId: "w1:p2",
        parentPaneId: null,
      }),
    );
    const paths = handoffPaths(dataRoot, 2);
    const failed = await runEnd(PANE_READS);
    expect(failed.err).toBe(
      failedChecks(
        `cannot read ${paths.questionStates}: the file does not exist`,
        "the spec has no approval",
        `${paths.finalSpec} does not exist`,
        `${paths.finalHandoff} does not exist`,
        `${paths.link.linkPath} does not exist`,
      ).replace("spec planner 1", "spec planner 2"),
    );
    await completeHandoff(dataRoot, 2);

    const result = await runEnd(endAnswers());

    expect(result).toEqual({ code: 0, out: `Ended spec planner 2 for ${REPO_KEY} "${secondName}".\n`, err: "" });
    expect(roleDatabaseTables(dbPath).roles).toMatchObject([
      { spec_planner_number: 1, ...ENDED },
      { role_type: "ticket-planner", ...OPEN },
      { spec_planner_number: 2, ...ENDED },
    ]);
  });
});

describe("spec-planner end", () => {
  it("marks the end and then closes the tab from another tab", async () => {
    const { dbPath, role } = await useSpecPlanner();
    const copy = useTempDir("tasker-role-database-copy-");
    const runFirst = `${shellQuote(realCommandPath("cp"))} ${shellQuote(dbPath)}* ${shellQuote(copy)}`;

    const { result, herdrCalls } = await runStartCommand({ herdr: endAnswers({ runFirst }) }, ...END);

    expect(result).toEqual({ code: 0, out: ENDED_LINE, err: "" });
    expect(herdrCalls).toEqual([
      ["tab", "get", "w1:t2"],
      ["pane", "get", "w1:p2"],
      ["tab", "close", "w1:t2"],
    ]);
    expect(roleDatabaseTables(join(copy, "roles.db")).roles[0]).toMatchObject(ENDED);
    expect(role()).toMatchObject(ENDED);
  });

  it("opens the spec planner again when the tab stays open, and a second run ends it", async () => {
    const { role } = await useSpecPlanner();

    const failed = await runEnd([...endAnswers(CLOSE_REFUSED), TAB_FOUND]);

    expect(failed).toMatchObject({ code: 1, out: "" });
    expect(failed.err).toContain("cannot close the tab w1:t2 of spec planner 1: ");
    expect(failed.err).toContain("the close was refused");
    expect(failed.err).toContain("spec planner 1 is open again");
    expect(role()).toMatchObject(OPEN);

    expect(await runEnd(endAnswers())).toEqual({ code: 0, out: ENDED_LINE, err: "" });
    expect(role()).toMatchObject(ENDED);
  });

  it("gives both errors when the close and the read of the tab fail", async () => {
    const { role } = await useSpecPlanner();
    const readRefused = { args: TAB_GET, stderr: herdrErrorJson("read_refused", "the read was refused"), exitCode: 1 };

    const result = await runEnd([...endAnswers(CLOSE_REFUSED), readRefused]);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("the close was refused");
    expect(result.err).toContain("the read was refused");
    expect(role()).toMatchObject(OPEN);
  });

  it("gives both errors when it can neither close the tab nor remove the mark", async () => {
    const { dbPath, role } = await useSpecPlanner();
    withRawDatabase(dbPath, (db) =>
      db.exec(`CREATE TRIGGER refuse_reopen BEFORE UPDATE ON roles WHEN NEW.ended = 0
        BEGIN SELECT RAISE(ABORT, 'reopen refused'); END`),
    );

    const result = await runEnd([...endAnswers(CLOSE_REFUSED), TAB_FOUND]);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("the close was refused");
    expect(result.err).toContain("spec planner 1 stays ended, because tasker cannot open it again: reopen refused");
    expect(role()).toMatchObject(ENDED);
  });

  it.each<[string, Omit<HerdrAnswer, "args">]>([
    ["fails", CLOSE_REFUSED],
    ["stops by a signal", { killWith: "TERM" }],
  ])("ends the spec planner when the close %s and the tab is gone", async (_name, close) => {
    const { role } = await useSpecPlanner();

    const result = await runEnd([...endAnswers(close), TAB_NOT_FOUND]);

    expect(result).toEqual({ code: 0, out: ENDED_LINE, err: "" });
    expect(role()).toMatchObject(ENDED);
  });

  it("calls no herdr for a spec planner with no stored tab", async () => {
    const { role } = await useSpecPlanner({ tabId: null });

    expect(await runEnd([])).toEqual({ code: 0, out: ENDED_LINE, err: "" });

    expect(role()).toMatchObject(ENDED);
  });

  it("closes the open tab of an ended spec planner", async () => {
    const { role, endInStore } = await useSpecPlanner();
    await endInStore();

    expect(await runEnd(endAnswers())).toEqual({ code: 0, out: ENDED_LINE, err: "" });

    expect(role()).toMatchObject(ENDED);
  });

  it("keeps the earlier end when the tab of an ended spec planner stays open", async () => {
    const { role, endInStore } = await useSpecPlanner();
    await endInStore();

    const result = await runEnd([...endAnswers(CLOSE_REFUSED), TAB_FOUND]);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("cannot close the tab w1:t2 of spec planner 1: ");
    expect(result.err).toContain("spec planner 1 stays ended");
    expect(role()).toMatchObject(ENDED);
  });

  it("keeps the end when the print of the success line fails after the close", async () => {
    const { role } = await useSpecPlanner();
    const answers = endAnswers();
    const herdr = fakeHerdrInTemp(answers);
    useProcessEnv({ HERDR_PANE_ID: "w1:p1", HERDR_TAB_ID: "w1:t1", PATH: herdr.env.PATH });
    const closedStdout: RegisterCommand = (program, io) =>
      specPlanner(program, {
        ...io,
        stdout: () => {
          throw new Error("stdout is closed");
        },
      });

    const error = await failureOf(runCommand(closedStdout, ...END), Error);

    expect(error.message).toBe("stdout is closed");
    expect(herdr.calls()).toEqual(answers.map(({ args }) => args));
    expect(role()).toMatchObject(ENDED);
  });
});
