import { expect, it } from "vitest";
import { startValuesOrFail } from "../../src/commands/start-values.js";
import { loadConfigFile } from "../../src/config/load.js";
import { roleDatabasePath } from "../../src/store/layout.js";
import { captureIo } from "../helpers/cli.js";
import { completeSessions, sessionRole, useOneRepoConfig } from "../helpers/config.js";
import { withPlannerStoreAt } from "../helpers/planner-store.js";
import { roleDatabaseTables } from "../helpers/store.js";

// No command hands off an orchestrator yet. This test shows that the parts of a handoff also fit its role.
it("the stored start values of an orchestrator are the base of its new session", async () => {
  const repoKey = "codeguru42/tasker";
  const configured = { ...sessionRole("orchestrator"), model: "sonnet", effort: "medium" };
  const { dataRoot } = useOneRepoConfig(repoKey, { sessions: { ...completeSessions(), orchestrator: configured } });
  const subagents = {
    ...(configured as unknown as { subagents: Record<string, unknown> }).subagents,
    task: { model: "opus", effort: "high" },
  };
  const values = { provider: "claude", model: "opus", effort: "high", config: {}, subagents };
  await withPlannerStoreAt(dataRoot, (store) =>
    store.insertOrchestratorStart({
      repoKey,
      slug: "m31-orchestrator",
      initialName: "M31 — Orchestrator",
      tabId: "w1:t1",
      paneId: "w1:p1",
      reportPaneId: null,
      startValues: { sessionId: "5d1c7a90-3f1e-4b57-8c55-2a6f7a0d9b11", ...values },
    }),
  );
  const roleId = Number(roleDatabaseTables(roleDatabasePath(dataRoot)).roles[0].id);

  const stored = await withPlannerStoreAt(dataRoot, (store) => store.newestStartValues(roleId));
  const { config, ...file } = loadConfigFile();
  const target = { repoKey, repo: config.repos[repoKey], file };

  expect(startValuesOrFail(captureIo(), target, "orchestrator", { effort: "low" }, stored)).toEqual({
    ...values,
    effort: "low",
  });
});
