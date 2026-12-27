import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  collectProblems,
  markAndCloseTab,
  openSpecPlannerProblems,
  orchestratorProblems,
  otherPaneProblems,
} from "../../src/commands/role-end.js";
import type { PlannerStore } from "../../src/store/planner-store.js";
import { failureOf } from "../helpers/errors.js";
import { fakeHerdrInTemp, type HerdrAnswer, herdrErrorJson } from "../helpers/herdr.js";
import { openPlannerStoreAt } from "../helpers/planner-store.js";
import { useProcessEnv, useTempDir } from "../helpers/temp.js";

const REPO = "codeguru42/tasker";
const SLUG = "m36-ticket-planner";
const GET_TAB = ["tab", "get", "w1:t2"];
const GET_PANE = ["pane", "get", "w1:p3"];
const CLOSE_TAB = ["tab", "close", "w1:t2"];

function orchestratorProblemsOf(store: PlannerStore): unknown {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds orchestratorProblems.
  return orchestratorProblems(store, REPO, SLUG);
}

function openSpecPlannerProblemsOf(store: PlannerStore): unknown {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds openSpecPlannerProblems.
  return openSpecPlannerProblems(store, REPO, SLUG);
}

async function otherPaneProblemsOf(paneId: string | null): Promise<unknown> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds otherPaneProblems.
  return (await otherPaneProblems("w1:t2", paneId)) as unknown;
}

async function collect(checks: (() => string[] | Promise<string[]>)[]): Promise<unknown> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds collectProblems.
  return (await collectProblems(checks)) as unknown;
}

async function markAndClose(mark: () => boolean, unmark: () => void): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds markAndCloseTab.
  await markAndCloseTab({ tabId: "w1:t2", mark, unmark });
}

async function useStore(): Promise<PlannerStore> {
  const store = await openPlannerStoreAt(useTempDir("tasker-role-end-"));
  onTestFinished(() => store.close());
  return store;
}

function useHerdr(answers: HerdrAnswer[]) {
  const herdr = fakeHerdrInTemp(answers);
  useProcessEnv({ PATH: herdr.env.PATH });
  return herdr;
}

const tabWithPanes = (paneCount: number): HerdrAnswer => ({
  args: GET_TAB,
  stdout: JSON.stringify({ result: { tab: { tab_id: "w1:t2", pane_count: paneCount } } }),
});
const paneInTab = (tabId: string): HerdrAnswer => ({
  args: GET_PANE,
  stdout: JSON.stringify({ result: { pane: { pane_id: "w1:p3", tab_id: tabId } } }),
});
const failed = (args: string[], code: string, message: string): HerdrAnswer => ({
  args,
  stderr: herdrErrorJson(code, message),
  exitCode: 1,
});

describe("orchestratorProblems", () => {
  const start = (store: PlannerStore, slug: string) =>
    store.insertOrchestratorStart({
      repoKey: REPO,
      slug,
      initialName: "M36 — Ticket Planner",
      tabId: "w1:t7",
      paneId: "w1:p7",
      reportPaneId: null,
    });

  it("gives no line when an orchestrator of the milestone started", async () => {
    const store = await useStore();
    start(store, SLUG);

    expect(orchestratorProblemsOf(store)).toEqual([]);
  });

  it("gives one line when only another milestone has an orchestrator", async () => {
    const store = await useStore();
    start(store, "m35-other");

    expect(orchestratorProblemsOf(store)).toEqual(["no orchestrator started for the milestone m36-ticket-planner"]);
  });
});

describe("openSpecPlannerProblems", () => {
  const start = (store: PlannerStore, number: number, initialName: string) =>
    store.insertSpecPlanner({
      repoKey: REPO,
      slug: SLUG,
      initialName,
      number,
      tabId: null,
      paneId: null,
      parentPaneId: null,
    });

  it("gives no line when each spec planner ended", async () => {
    const store = await useStore();
    start(store, 1, "M36: Ticket Planner");
    store.endSpecPlanner(REPO, SLUG);

    expect(openSpecPlannerProblemsOf(store)).toEqual([]);
  });

  it("gives the number and the quoted initial name of the open spec planner", async () => {
    const store = await useStore();
    start(store, 1, "M36: Ticket Planner");
    store.endSpecPlanner(REPO, SLUG);
    start(store, 2, 'M36: "Ticket" Planner 2');

    expect(openSpecPlannerProblemsOf(store)).toEqual([
      'spec planner 2 is open, initial name: "M36: \\"Ticket\\" Planner 2"',
    ]);
  });
});

describe("otherPaneProblems", () => {
  it("gives no line when the own pane is the only pane of the tab", async () => {
    const herdr = useHerdr([tabWithPanes(1), paneInTab("w1:t2")]);

    expect(await otherPaneProblemsOf("w1:p3")).toEqual([]);
    expect(herdr.calls()).toEqual([GET_TAB, GET_PANE]);
  });

  it.each([
    [2, "the tab w1:t2 has 1 other pane"],
    [3, "the tab w1:t2 has 2 other panes"],
  ])("counts the other panes of a tab with %i panes", async (paneCount, line) => {
    useHerdr([tabWithPanes(paneCount), paneInTab("w1:t2")]);

    expect(await otherPaneProblemsOf("w1:p3")).toEqual([line]);
  });

  it("gives no line and reads no pane when the tab is gone", async () => {
    const herdr = useHerdr([failed(GET_TAB, "tab_not_found", "no such tab")]);

    expect(await otherPaneProblemsOf("w1:p3")).toEqual([]);
    expect(herdr.calls()).toEqual([GET_TAB]);
  });

  it.each<[string, HerdrAnswer]>([
    ["is in another tab", paneInTab("w1:t8")],
    ["is gone", failed(GET_PANE, "pane_not_found", "no such pane")],
  ])("counts each pane of the tab when the own pane %s", async (_name, answer) => {
    useHerdr([tabWithPanes(1), answer]);

    expect(await otherPaneProblemsOf("w1:p3")).toEqual(["the tab w1:t2 has 1 other pane"]);
  });

  it("counts each pane of the tab when the own pane has no ID", async () => {
    const herdr = useHerdr([tabWithPanes(2)]);

    expect(await otherPaneProblemsOf(null)).toEqual(["the tab w1:t2 has 2 other panes"]);
    expect(herdr.calls()).toEqual([GET_TAB]);
  });

  it.each<[string, HerdrAnswer[]]>([
    ["tab", [failed(GET_TAB, "server_stopped", "no server")]],
    ["pane", [tabWithPanes(1), failed(GET_PANE, "server_stopped", "no server")]],
  ])("rejects with another herdr error for the %s", async (_name, answers) => {
    useHerdr(answers);

    await expect(otherPaneProblemsOf("w1:p3")).rejects.toMatchObject({ code: "server_stopped" });
  });
});

describe("collectProblems", () => {
  it("runs each check and gives all problems in the order of the checks", async () => {
    const problems = await collect([
      () => Promise.resolve(["first", "second"]),
      () => [],
      () => {
        throw new Error("third\nline");
      },
      () => Promise.reject(new Error("fourth")),
      () => ["fifth"],
    ]);

    expect(problems).toEqual(["first", "second", "third\\nline", "fourth", "fifth"]);
  });
});

describe("markAndCloseTab", () => {
  const closeFailed = failed(CLOSE_TAB, "close_failed", "cannot close it");

  it("writes the mark before the close and keeps it", async () => {
    const herdr = useHerdr([{ args: CLOSE_TAB }]);
    const callsAtMark: string[][][] = [];
    const unmark = vi.fn();

    await markAndClose(() => {
      callsAtMark.push(herdr.calls());
      return true;
    }, unmark);

    expect(callsAtMark).toEqual([[]]);
    expect(herdr.calls()).toEqual([CLOSE_TAB]);
    expect(unmark).not.toHaveBeenCalled();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("after a failed close with the mark result %j, removes the mark %i times", async (marked, times) => {
    useHerdr([closeFailed, tabWithPanes(1)]);
    const unmark = vi.fn();

    const error = await failureOf(
      markAndClose(() => marked, unmark),
      Error,
    );

    expect(error.message).toMatch(/^cannot close the tab w1:t2: .*cannot close it$/);
    expect(unmark).toHaveBeenCalledTimes(times);
  });

  it("adds a line when it cannot remove the mark", async () => {
    useHerdr([closeFailed, tabWithPanes(1)]);

    const error = await failureOf(
      markAndClose(
        () => true,
        () => {
          throw new Error("database is locked");
        },
      ),
      Error,
    );

    expect(error.message.split("\n")).toEqual([
      expect.stringMatching(/^cannot close the tab w1:t2: .*cannot close it$/),
      "cannot remove the end mark from the role database: database is locked",
    ]);
  });

  it("closes no tab when it cannot write the mark", async () => {
    const herdr = useHerdr([]);
    const unmark = vi.fn();

    await expect(
      markAndClose(() => {
        throw new Error("database is locked");
      }, unmark),
    ).rejects.toThrow("database is locked");

    expect(herdr.calls()).toEqual([]);
    expect(unmark).not.toHaveBeenCalled();
  });
});
