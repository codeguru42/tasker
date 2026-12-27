import { describe, expect, it } from "vitest";
import { useDataRootConfig } from "./config.js";
import { runStartCommand } from "./start-commands.js";

describe("runStartCommand", () => {
  it("runs the command line with the environment and gives its result and no call", async () => {
    useDataRootConfig();

    const { result, herdrCalls, ghCalls } = await runStartCommand(
      { env: { HERDR_PANE_ID: undefined } },
      "ticket-planner",
      "start",
      "M32 — Initial Planner",
      "--repo",
      "tasker",
    );

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("HERDR_PANE_ID must be");
    expect([herdrCalls, ghCalls]).toEqual([[], []]);
  });
});
