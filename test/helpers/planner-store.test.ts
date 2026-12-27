import { existsSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { roleDatabasePath } from "../../src/store/layout.js";
import type { PlannerStore } from "../../src/store/planner-store.js";
import {
  configWithDataRoot,
  endNewestSpecPlanner,
  openExistingPlannerStoreAt,
  openPlannerStoreAt,
  withPlannerStoreAt,
  writeApprovedSpec,
} from "./planner-store.js";
import { writeQuestion } from "./question-files.js";
import { roleDatabaseTables } from "./store.js";
import { useProcessEnv, useTempDir, writeFileWithParents } from "./temp.js";

describe("configWithDataRoot", () => {
  it("gives the data root and no repo by default", () => {
    const config = configWithDataRoot("/data");

    expect(config.dataRoot).toBe("/data");
    expect(config.repos).toEqual({});
  });

  it("gives one repo for one tracker entry", () => {
    const config = configWithDataRoot("/data", { "octo/app": { provider: "github", project: "octo/app" } });

    expect(config.dataRoot).toBe("/data");
    expect(Object.keys(config.repos)).toEqual(["octo/app"]);
    expect(config.repos["octo/app"].issueTracker).toMatchObject({ provider: "github", project: "octo/app" });
  });
});

describe("openPlannerStoreAt", () => {
  it("makes the role database in the data root", async () => {
    const root = useTempDir("tasker-planner-helper-");

    (await openPlannerStoreAt(root)).close();

    expect(existsSync(roleDatabasePath(root))).toBe(true);
  });

  it("moves an input file from the folder in TASKER_OLD_TEMP_DIR", async () => {
    const root = useTempDir("tasker-planner-helper-");
    const temp = useTempDir("tasker-old-temp-");
    useProcessEnv({ TASKER_OLD_TEMP_DIR: temp });
    const input = join(temp, "m36-a", "drafts", "body.md");
    writeFileWithParents(input, "body\n");
    const planner = join(root, "octo-app", "m36-a", "spec-planners", "1");
    writeQuestion(planner, "sp-1.1", `gh issue comment 7 --body-file ${input}\n`);

    (await openPlannerStoreAt(root)).close();

    expect(existsSync(input)).toBe(false);
    expect(readFileSync(join(planner, "writer", "body.md"), "utf8")).toBe("body\n");
  });
});

describe("withPlannerStoreAt", () => {
  const expectClosed = (store: PlannerStore | undefined): void =>
    expect(() => store?.findTicketPlanner("R", "s")).toThrow("statement has been finalized");

  it("gives the result of run and closes the store", async () => {
    let opened: PlannerStore | undefined;

    const result = await withPlannerStoreAt(useTempDir("tasker-planner-helper-"), (store) => {
      opened = store;
      return store.nextSpecPlannerNumber("R", "s");
    });

    expect(result).toBe(1);
    expectClosed(opened);
  });

  it("closes the store after an error of run and gives the error", async () => {
    let opened: PlannerStore | undefined;

    const run = withPlannerStoreAt(useTempDir("tasker-planner-helper-"), (store) => {
      opened = store;
      throw new Error("run failed");
    });

    await expect(run).rejects.toThrow("run failed");
    expectClosed(opened);
  });
});

describe("openExistingPlannerStoreAt", () => {
  it("gives undefined and makes no file for an empty data root", async () => {
    const root = useTempDir("tasker-planner-helper-");

    expect(await openExistingPlannerStoreAt(root)).toBeUndefined();

    expect(readdirSync(root)).toEqual([]);
  });
});

describe("endNewestSpecPlanner", () => {
  const start = (store: PlannerStore, number: number): void =>
    store.insertSpecPlanner({
      repoKey: "R",
      slug: "s",
      initialName: "Spec Work",
      number,
      tabId: null,
      paneId: null,
      parentPaneId: null,
    });

  it.each([
    { name: "normal by default", kind: undefined, stored: "normal" },
    { name: "the given kind", kind: "forced" as const, stored: "forced" },
  ])("ends only the newest start with $name", async ({ kind, stored }) => {
    const root = useTempDir("tasker-planner-helper-");

    await withPlannerStoreAt(root, (store) => {
      start(store, 1);
      start(store, 2);
      endNewestSpecPlanner(store, "R", "s", kind);
    });

    expect(roleDatabaseTables(roleDatabasePath(root)).roles).toMatchObject([
      { spec_planner_number: 1, ended: 0, end_kind: null },
      { spec_planner_number: 2, ended: 1, end_kind: stored },
    ]);
  });

  it("throws when the milestone has no spec planner", async () => {
    const run = withPlannerStoreAt(useTempDir("tasker-planner-helper-"), (store) =>
      endNewestSpecPlanner(store, "R", "s"),
    );

    await expect(run).rejects.toThrow("repo R and slug s have no spec planner");
  });
});

describe("writeApprovedSpec", () => {
  it("writes the spec and a relative link to its folder", () => {
    const root = useTempDir("tasker-planner-helper-");
    const specPlanners = join(root, "octo-app", "m1-start", "spec-planners");

    const link = writeApprovedSpec(root, "octo-app", "m1-start");

    expect(link).toBe(join(specPlanners, "final"));
    expect(readlinkSync(link)).toBe(join("1", "final"));
    expect(readFileSync(join(specPlanners, "1", "final", "spec.md"), "utf8")).toBe("# Spec\n");
    expect(readFileSync(join(link, "spec.md"), "utf8")).toBe("# Spec\n");
  });
});
