import { mkdirSync, symlinkSync } from "node:fs";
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

const TAB_CLOSE = ["tab", "close", "w1:t2"];
const TAB_GET = ["tab", "get", "w1:t2"];
const CLOSE_REFUSED = { stderr: herdrErrorJson("close_refused", "the close was refused"), exitCode: 1 };
const TAB_FOUND: HerdrAnswer = {
  args: TAB_GET,
  stdout: JSON.stringify({ result: { tab: { tab_id: "w1:t2", pane_count: 1 } } }),
};
const TAB_NOT_FOUND: HerdrAnswer = {
  args: TAB_GET,
  stdout: herdrErrorJson("tab_not_found", "tab w1:t2 not found"),
  exitCode: 1,
};

// The herdr answers of a run that comes to the tab close. close holds the output of the close.
function endAnswers(close: Omit<HerdrAnswer, "args"> = {}): HerdrAnswer[] {
  return [{ ...close, args: TAB_CLOSE }];
}

// Runs the end command one time in tab w1:t1. herdr must get exactly the calls of the answers.
async function runEnd(herdr: readonly HerdrAnswer[], ...options: string[]) {
  const { result, herdrCalls } = await runStartCommand({ herdr }, ...END, ...options);
  expect(herdrCalls).toEqual(herdr.map(({ args }) => args));
  return result;
}

// Spec planner 1 with a complete handoff: it is open in tabId and pane w1:p2, and the ticket planner is open.
async function useSpecPlanner({ tabId = "w1:t2" }: { tabId?: string | null } = {}) {
  const { dataRoot } = useOneRepoConfig(REPO_KEY);
  await withPlannerStoreAt(dataRoot, (store) => {
    store.insertSpecPlanner({
      repoKey: REPO_KEY,
      slug: SLUG,
      initialName: INITIAL_NAME,
      number: 1,
      tabId,
      paneId: "w1:p2",
      parentPaneId: "w1:p1",
    });
    store.approveSpec(REPO_KEY, SLUG);
    store.insertTicketPlanner({
      repoKey: REPO_KEY,
      milestoneSlug: SLUG,
      initialName: INITIAL_NAME,
      runNumber: 1,
      tabId: "w1:t3",
      paneId: "w1:p3",
      reportPaneId: "w1:p2",
    });
  });
  const layout = milestonePlannerLayout(dataRoot, REPO_FOLDER, INITIAL_NAME, 1).specPlanner;
  writeFileWithParents(layout.finalSpec, "# Spec\n");
  writeFileWithParents(layout.finalHandoff, "# Handoff\n");
  writeQuestion(layout.root, "sp-1.1", "# Question\n");
  const link = outsideSpecLinkLayout(dataRoot, REPO_FOLDER, SLUG, 1);
  mkdirSync(link.folder, { recursive: true });
  symlinkSync(link.relativeTarget, link.linkPath, "dir");

  const dbPath = roleDatabasePath(dataRoot);
  return {
    dbPath,
    role: () => roleDatabaseTables(dbPath).roles[0],
    // Ends the spec planner with the kind normal and closes no tab.
    endInStore: () => withPlannerStoreAt(dataRoot, (store) => endNewestSpecPlanner(store, REPO_KEY, SLUG)),
  };
}

describe("spec-planner end", () => {
  it("marks the end and then closes the tab from another tab", async () => {
    const { dbPath, role } = await useSpecPlanner();
    const copy = useTempDir("tasker-role-database-copy-");
    const runFirst = `${shellQuote(realCommandPath("cp"))} ${shellQuote(dbPath)}* ${shellQuote(copy)}`;

    const { result, herdrCalls } = await runStartCommand({ herdr: endAnswers({ runFirst }) }, ...END);

    expect(result).toEqual({ code: 0, out: ENDED_LINE, err: "" });
    expect(herdrCalls).toEqual([["tab", "close", "w1:t2"]]);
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
