import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { roleDatabasePath } from "../../src/store/layout.js";
import { completeSessions, sessionRole, useOneRepoConfig } from "./config.js";
import { ANY_ARG, codexArgs, newTabAnswer } from "./herdr.js";
import { withPlannerStoreAt } from "./planner-store.js";
import {
  entryWith,
  handoffNameProblem,
  NEW_SESSION,
  OLD_SESSION,
  OLD_SESSION_ID,
  roleHandoff,
  storedValues,
  writeHandoffFile,
} from "./role-handoff.js";
import { roleDatabaseTables } from "./store.js";
import { useTempDir } from "./temp.js";

describe("entryWith", () => {
  it.each(["claude", "pi", "codex"] as const)("puts the fields on top of the %s entry of the role", (provider) => {
    const entry = entryWith("orchestrator", { effort: "low" }, provider);

    expect(entry).toEqual({ ...sessionRole("orchestrator", provider), effort: "low" });
  });

  it("gives the claude entry with no provider", () => {
    expect(entryWith("ticket-planner", {})).toEqual(sessionRole("ticket-planner", "claude"));
  });
});

describe("storedValues", () => {
  it("gives the values of the entry with the ID of the old session and an empty config", () => {
    const { provider, model, effort, subagents } = sessionRole("orchestrator");

    expect(storedValues(sessionRole("orchestrator"))).toEqual({
      sessionId: OLD_SESSION_ID,
      provider,
      model,
      effort,
      subagents,
      config: {},
    });
  });

  it("keeps the config of the entry", () => {
    const config = { correctiveTurns: 2 };

    expect(storedValues(entryWith("orchestrator", { config }, "pi")).config).toEqual(config);
  });
});

describe("writeHandoffFile", () => {
  it.each([
    [undefined, "1.md"],
    ["2.md", "2.md"],
  ])("writes the file for the name %j in handoffs/ and gives its path", (name, expected) => {
    const folder = useTempDir("tasker-role-handoff-");

    const path = writeHandoffFile(folder, name);

    expect(path).toBe(join(folder, "handoffs", expected));
    expect(readFileSync(path, "utf8")).toBe("# Handoff\n");
  });
});

describe("handoffNameProblem", () => {
  it("gives the form of the name and the value as JSON", () => {
    expect(handoffNameProblem('/data/"a".md')).toBe(
      'the name of the handoff file must be <number>.md, with a number from 1 and no leading zero: "/data/\\"a\\".md"\n',
    );
  });
});

describe("sessionAnswer", () => {
  const { sessionAnswer } = roleHandoff({
    role: "ticket-planner",
    repoKey: "codeguru42/tasker",
    initialName: "M1",
    ownName: "ticket-planner-m1",
    agentName: "ticket-planner-m1-1",
    launchArgs: ["--model", "opus"],
  });
  const startOf = (kind: string) => ["agent", "start", "ticket-planner-m1-1", "--kind", kind, "--pane", "w1:p6", "--"];

  it("expects the own name and a session ID for claude", () => {
    expect(sessionAnswer().args).toEqual([
      ...startOf("claude"),
      ...["-n", "ticket-planner-m1", "--session-id", ANY_ARG, "--model", "opus", ANY_ARG],
    ]);
  });

  it("expects no own name and no session ID for codex", () => {
    const launchArgs = codexArgs("gpt-5", "high");

    expect(sessionAnswer({}, { kind: "codex", launchArgs }).args).toEqual([
      ...startOf("codex"),
      ...launchArgs,
      ANY_ARG,
    ]);
  });
});

describe("stoppedHandoff", () => {
  const ownName = "ticket-planner-m1";
  const steps = roleHandoff({
    role: "ticket-planner",
    repoKey: "codeguru42/tasker",
    initialName: "M1",
    ownName,
    agentName: `${ownName}-1`,
    launchArgs: [],
  });

  // A data root with one open ticket planner.
  async function useOldSession() {
    const { path, dataRoot } = useOneRepoConfig("codeguru42/tasker", { sessions: completeSessions() });
    await withPlannerStoreAt(dataRoot, (store) =>
      store.insertTicketPlanner({
        repoKey: "codeguru42/tasker",
        milestoneSlug: "m1",
        initialName: "M1",
        runNumber: 1,
        noMilestone: false,
        ...OLD_SESSION,
        reportPaneId: null,
      }),
    );
    const dbPath = roleDatabasePath(dataRoot);
    return { path, dbPath, rows: () => roleDatabaseTables(dbPath), folder: useTempDir("tasker-role-handoff-") };
  }

  it("gives the error text of a command that opens no tab", async () => {
    const fixture = await useOldSession();
    const file = writeHandoffFile(fixture.folder, "notes.md");

    expect(await steps.stoppedHandoff(fixture, () => steps.handOff(fixture, file))).toBe(handoffNameProblem(file));
  });

  it("fails for a command that opens a tab", async () => {
    const fixture = await useOldSession();
    const file = writeHandoffFile(fixture.folder);
    // The tab opens, and the answer has no IDs. So the command stops with exit 1, no output and no new row.
    const tab = { ...newTabAnswer(ownName, NEW_SESSION), stdout: "{}" };

    await expect(steps.stoppedHandoff(fixture, () => steps.handOff(fixture, file, { herdr: [tab] }))).rejects.toThrow(
      /to deeply equal \[\]/,
    );
  });
});
