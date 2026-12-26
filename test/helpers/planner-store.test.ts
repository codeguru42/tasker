import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { roleDatabasePath } from "../../src/store/layout.js";
import { configWithDataRoot, openExistingPlannerStoreAt, openPlannerStoreAt } from "./planner-store.js";
import { useTempDir } from "./temp.js";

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
});

describe("openExistingPlannerStoreAt", () => {
  it("gives undefined and makes no file for an empty data root", async () => {
    const root = useTempDir("tasker-planner-helper-");

    expect(await openExistingPlannerStoreAt(root)).toBeUndefined();

    expect(readdirSync(root)).toEqual([]);
  });
});
