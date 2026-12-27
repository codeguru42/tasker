import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { commands } from "../../src/commands/index.js";
import { roleDatabasePath } from "../../src/store/layout.js";
import { runCommand } from "../helpers/cli.js";
import { useOneRepoConfig } from "../helpers/config.js";
import { makeGitOrigin } from "../helpers/git.js";
import { withPlannerStoreAt } from "../helpers/planner-store.js";
import { makeOldPlannerDatabase, roleDatabaseTables, withRawDatabase } from "../helpers/store.js";
import { treeSnapshot, useProcessEnv, writeFileWithParents } from "../helpers/temp.js";

const REPO_KEY = "codeguru42/tasker";
const INITIAL_NAME = "M36 — Ticket Planner";
const SLUG = "m36-ticket-planner";
const NO_TICKET_PLANNER = `the milestone ${SLUG} has no ticket planner\n`;

// The commands that only read a ticket planner. Each error test runs for each of them.
const READ_COMMANDS = ["show"];

interface Session {
  tabId: string;
  paneId: string;
  reportPaneId: string | null;
  startedAt: string;
}

const FIRST_SESSION: Session = {
  tabId: "w1:t2",
  paneId: "w1:p3",
  reportPaneId: null,
  startedAt: "2026-12-25T15:30:00.000Z",
};
const SECOND_SESSION: Session = {
  tabId: "w1:t5",
  paneId: "w1:p6",
  reportPaneId: "w1:p3",
  startedAt: "2026-12-26T09:00:00.000Z",
};

// A configuration with one repo and an empty milestone folder. No herdr pane is set, because the commands need none.
function useMilestone(repoFields: Record<string, unknown> = {}) {
  const { dataRoot } = useOneRepoConfig(REPO_KEY, repoFields);
  useProcessEnv({ HERDR_PANE_ID: undefined });
  const milestone = join(dataRoot, "codeguru42-tasker", SLUG);
  mkdirSync(milestone, { recursive: true });
  const dbPath = roleDatabasePath(dataRoot);

  return {
    dataRoot,
    milestone,
    dbPath,
    // Stores a ticket planner with its sessions, each with its fixed start time. It gives the ID of the role.
    seed: async ({
      runNumber = 1,
      milestoneSlug = SLUG,
      initialName = INITIAL_NAME,
      sessions: [first, ...later] = [FIRST_SESSION],
    }: {
      runNumber?: number;
      milestoneSlug?: string;
      initialName?: string;
      sessions?: [Session, ...Session[]];
    } = {}): Promise<number> => {
      const roleId = await withPlannerStoreAt(dataRoot, (store) => {
        const id = store.insertTicketPlanner({ repoKey: REPO_KEY, milestoneSlug, initialName, runNumber, ...first });
        for (const session of later) store.addTicketPlannerSession({ roleId: id, ...session });
        return id;
      });
      withRawDatabase(dbPath, (db) => {
        const setStart = db.prepare("UPDATE role_sessions SET started_at = ? WHERE role_id = ? AND pane_id = ?");
        for (const { startedAt, paneId } of [first, ...later]) setStart.run(startedAt, roleId, paneId);
      });
      return roleId;
    },
    end: (roleId: number, kind: "normal" | "forced") =>
      withPlannerStoreAt(dataRoot, (store) => store.endRole(roleId, kind)),
  };
}

const runRead = (command: string, ...args: string[]) => runCommand(commands, "ticket-planner", command, ...args);

// Runs a command that succeeds and gives its stdout. The run changes no row of the role database and no entry of the
// milestone folder.
async function readUnchanged(
  { dbPath, milestone }: { dbPath: string; milestone: string },
  command: string,
  initialName = INITIAL_NAME,
): Promise<string> {
  const before = { rows: roleDatabaseTables(dbPath), files: treeSnapshot(milestone) };

  const { code, out, err } = await runRead(command, initialName, "--repo", REPO_KEY);

  expect({ code, err }).toEqual({ code: 0, err: "" });
  expect({ rows: roleDatabaseTables(dbPath), files: treeSnapshot(milestone) }).toEqual(before);
  return out;
}

const text = (...lines: string[]) => lines.map((line) => `${line}\n`).join("");

// The first lines of show, which are the same in each test.
const HEAD = ["repo: codeguru42/tasker", "milestone slug: m36-ticket-planner", "initial name: M36 — Ticket Planner"];

// The lines of FIRST_SESSION when it is the only session.
const ONLY_SESSION = [
  "session 1 (current):",
  "  tab: w1:t2",
  "  pane: w1:p3",
  "  report pane: none",
  "  started: 2026-12-25T15:30:00.000Z",
];

describe("ticket-planner show", () => {
  // Case 1
  it("prints the data of an open ticket planner and marks its current session", async () => {
    const fixture = useMilestone();
    await fixture.seed({ sessions: [FIRST_SESSION, SECOND_SESSION] });

    expect(await readUnchanged(fixture, "show")).toBe(
      text(
        ...HEAD,
        "run number: 1",
        "state: open",
        "session 1:",
        "  tab: w1:t2",
        "  pane: w1:p3",
        "  report pane: none",
        "  started: 2026-12-25T15:30:00.000Z",
        "session 2 (current):",
        "  tab: w1:t5",
        "  pane: w1:p6",
        "  report pane: w1:p3",
        "  started: 2026-12-26T09:00:00.000Z",
      ),
    );
  });

  // Case 2
  it.each(["forced", "normal"] as const)("prints the kind of a %s end", async (kind) => {
    const fixture = useMilestone();
    await fixture.end(await fixture.seed(), kind);

    expect(await readUnchanged(fixture, "show")).toBe(
      text(...HEAD, "run number: 1", "state: ended", `kind of end: ${kind}`, ...ONLY_SESSION),
    );
  });

  // Case 3
  it("prints the open run and not the ended one, also after the open run ends", async () => {
    const fixture = useMilestone();
    await fixture.end(await fixture.seed(), "forced");
    const secondRun = await fixture.seed({ runNumber: 2, sessions: [SECOND_SESSION] });
    const session = [
      "session 1 (current):",
      "  tab: w1:t5",
      "  pane: w1:p6",
      "  report pane: w1:p3",
      "  started: 2026-12-26T09:00:00.000Z",
    ];

    expect(await readUnchanged(fixture, "show")).toBe(text(...HEAD, "run number: 2", "state: open", ...session));

    await fixture.end(secondRun, "normal");

    expect(await readUnchanged(fixture, "show")).toBe(
      text(...HEAD, "run number: 2", "state: ended", "kind of end: normal", ...session),
    );
  });

  it("prints none for each value that the role database does not have", async () => {
    const fixture = useMilestone();
    await fixture.seed();
    withRawDatabase(fixture.dbPath, (db) =>
      db.exec(`UPDATE roles SET ended = 1, end_kind = NULL;
        UPDATE role_sessions SET tab_id = NULL, pane_id = NULL, started_at = NULL;`),
    );
    const ended = [...HEAD, "run number: 1", "state: ended", "kind of end: none"];

    expect(await readUnchanged(fixture, "show")).toBe(
      text(...ended, "session 1 (current):", "  tab: none", "  pane: none", "  report pane: none", "  started: none"),
    );

    withRawDatabase(fixture.dbPath, (db) => db.exec("DELETE FROM role_sessions"));

    expect(await readUnchanged(fixture, "show")).toBe(text(...ended, "sessions: none"));
  });

  it("finds the ticket planner by the slug of the name and prints the stored initial name", async () => {
    const fixture = useMilestone();
    await fixture.seed();

    expect(await readUnchanged(fixture, "show", "m36: ticket planner")).toBe(
      text(...HEAD, "run number: 1", "state: open", ...ONLY_SESSION),
    );
  });
});

describe("the errors of the commands that read a ticket planner", () => {
  // Case 7
  it.each(READ_COMMANDS)("%s stops for a milestone with no ticket planner", async (command) => {
    const fixture = useMilestone();
    await fixture.seed({ milestoneSlug: "m1", initialName: "M1" });
    const before = roleDatabaseTables(fixture.dbPath);

    const result = await runRead(command, INITIAL_NAME, "--repo", REPO_KEY);

    expect(result).toEqual({ code: 1, out: "", err: NO_TICKET_PLANNER });
    expect(roleDatabaseTables(fixture.dbPath)).toEqual(before);
  });

  it.each(READ_COMMANDS)("%s stops with no database and makes none", async (command) => {
    const fixture = useMilestone();

    const result = await runRead(command, INITIAL_NAME, "--repo", REPO_KEY);

    expect(result).toEqual({ code: 1, out: "", err: NO_TICKET_PLANNER });
    expect(existsSync(fixture.dbPath)).toBe(false);
    expect(existsSync(join(fixture.dataRoot, "planner.db"))).toBe(false);
  });

  // Case 8
  it.each(READ_COMMANDS)("%s stops with no initial name", async (command) => {
    const fixture = useMilestone();
    await fixture.seed();

    const result = await runRead(command, "--repo", REPO_KEY);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("missing required argument 'initial name'");
  });

  it.each(READ_COMMANDS)("%s stops for a name with no letter and no digit", async (command) => {
    useMilestone();

    const result = await runRead(command, "—", "--repo", REPO_KEY);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain('cannot make a path slug from "—"');
  });

  it.each(READ_COMMANDS)("%s stops when the role database is no SQLite file", async (command) => {
    const fixture = useMilestone();
    writeFileWithParents(fixture.dbPath, "not sqlite");

    const result = await runRead(command, INITIAL_NAME, "--repo", REPO_KEY);

    expect(result).toMatchObject({ code: 1, out: "" });
    expect(result.err).toContain("file is not a database");
  });

  // The error of the lookup names the milestone, so it proves that the command found the repo.
  it.each(READ_COMMANDS)("%s finds the repo from the URL of origin", async (command) => {
    const origin = await makeGitOrigin();
    onTestFinished(() => origin.remove());
    const folder = process.cwd();
    onTestFinished(() => process.chdir(folder));
    const fixture = useMilestone({ remote: origin.path });
    process.chdir(join(origin.dir, "work"));

    expect(await runRead(command, INITIAL_NAME)).toEqual({ code: 1, out: "", err: NO_TICKET_PLANNER });

    await fixture.seed();

    expect(await runRead(command, INITIAL_NAME)).toMatchObject({ code: 0, err: "" });
  });

  it.each(READ_COMMANDS)("%s changes an old planner.db to roles.db before the lookup", async (command) => {
    const fixture = useMilestone();
    const oldPath = makeOldPlannerDatabase(fixture.dataRoot, 1);

    const result = await runRead(command, INITIAL_NAME, "--repo", REPO_KEY);

    expect(result).toEqual({ code: 1, out: "", err: NO_TICKET_PLANNER });
    expect(existsSync(oldPath)).toBe(false);
    expect(existsSync(fixture.dbPath)).toBe(true);
  });

  it.each(READ_COMMANDS)("%s stands in the help of the group and names --repo in its own help", async (command) => {
    const group = await runCommand(commands, "ticket-planner", "--help");
    const own = await runRead(command, "--help");

    expect(group.out).toMatch(new RegExp(`^ {2}${command} \\[options\\] <initial name>`, "m"));
    expect(own.code).toBe(0);
    expect(own.out).toContain(`ticket-planner ${command} [options] <initial name>`);
    expect(own.out).toContain("--repo <key>");
  });
});
