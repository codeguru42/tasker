import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { commands } from "../../src/commands/index.js";
import { openPlannerStore } from "../../src/store/planner-store.js";
import { runCommand } from "../helpers/cli.js";
import { useConfigFile, validConfig } from "../helpers/config.js";
import { useProcessEnv } from "../helpers/temp.js";

const runPlanSpec = (...args: string[]) => runCommand(commands, "plan-spec", ...args);

describe("plan-spec start", () => {
  it("lists start in group help", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });

    const result = await runPlanSpec("--help");

    expect(result.code).toBe(0);
    expect(result.out).toContain("Usage: tasker plan-spec");
    expect(result.out).toContain("start");
  });

  it("lists the start options in child help", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });

    const result = await runPlanSpec("start", "--help");

    expect(result.code).toBe(0);
    expect(result.out).toContain("--repo");
    expect(result.out).toContain("--report-to");
  });

  it.each(["w11", "w11:", ":pG", "w11:pG:x", "w11: pG"])("rejects malformed --report-to value %j", async (reportTo) => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20" });
    const config = validConfig();
    useConfigFile((dataRoot) => JSON.stringify({ ...config, dataRoot }));

    const result = await runPlanSpec("start", "M32 — Initial Planner", "--repo", "tasker", "--report-to", reportTo);

    expect(result.code).toBe(1);
    expect(result.err).toContain(`--report-to`);
    expect(result.err).toContain(reportTo);
  });

  it("requires a valid current pane before it creates the data root", async () => {
    useProcessEnv({ HERDR_PANE_ID: undefined });
    const config = validConfig();
    const fixture = useConfigFile((dataRoot) => JSON.stringify({ ...config, dataRoot }));

    const result = await runPlanSpec("start", "M32 — Initial Planner", "--repo", "tasker");

    expect(result.code).toBe(1);
    expect(result.err).toContain("HERDR_PANE_ID");
    expect(existsSync(fixture.dataRoot)).toBe(false);
  });

  it("keeps a start record when the terminal program cannot start, then reuses its number", async () => {
    useProcessEnv({ HERDR_PANE_ID: "w11:p20", PATH: "" });
    const config = validConfig();
    const fixture = useConfigFile((dataRoot) => JSON.stringify({ ...config, dataRoot }));
    const run = () => runPlanSpec("start", "M32 — Initial Planner", "--repo", "tasker");

    const first = await run();
    const afterFirst = openPlannerStore(fixture.dataRoot);
    const firstRecord = afterFirst.findSpecPlanner("tasker", "M32 — Initial Planner");
    afterFirst.close();
    const second = await run();
    const afterSecond = openPlannerStore(fixture.dataRoot);
    const secondRecord = afterSecond.findSpecPlanner("tasker", "M32 — Initial Planner");
    afterSecond.close();

    expect(first.code).toBe(1);
    expect(firstRecord).toMatchObject({ number: 1, tabId: null, paneId: null });
    expect(second.code).toBe(1);
    expect(secondRecord).toMatchObject({ number: 1, tabId: null, paneId: null });
  });
});
