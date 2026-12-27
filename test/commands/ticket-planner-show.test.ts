import { existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { commands } from "../../src/commands/index.js";
import { roleDatabasePath } from "../../src/store/layout.js";
import { runCommand } from "../helpers/cli.js";
import { useOneRepoConfig } from "../helpers/config.js";
import { makeGitOrigin } from "../helpers/git.js";
import { withPlannerStoreAt } from "../helpers/planner-store.js";
import { writeOutsideProposals, writeProposalStates } from "../helpers/proposal-files.js";
import { makeOldPlannerDatabase, roleDatabaseTables, withRawDatabase } from "../helpers/store.js";
import { treeSnapshot, useProcessEnv, writeFileWithParents } from "../helpers/temp.js";

const REPO_KEY = "codeguru42/tasker";
const INITIAL_NAME = "M36 — Ticket Planner";
const SLUG = "m36-ticket-planner";
const NO_TICKET_PLANNER = `the milestone ${SLUG} has no ticket planner\n`;

// The commands that only read a ticket planner. Each error test runs for each of them.
const READ_COMMANDS = ["show", "show-proposals"];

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
        const id = store.insertTicketPlanner({
          repoKey: REPO_KEY,
          milestoneSlug,
          initialName,
          runNumber,
          noMilestone: false,
          ...first,
        });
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

describe("ticket-planner show-proposals", () => {
  const NO_STATE = "no recorded state";

  // An open ticket planner of run 1 with an empty proposals/ folder.
  async function useProposals() {
    const fixture = useMilestone();
    const roleId = await fixture.seed();
    const ticketPlanner = join(fixture.milestone, "ticket-planner");
    const runFolder = join(ticketPlanner, "1");
    mkdirSync(join(runFolder, "proposals"), { recursive: true });
    return {
      ...fixture,
      roleId,
      ticketPlanner,
      runFolder,
      // Writes an own proposal file of the run and gives its path.
      addOwn: (name: string, content: string, runNumber = 1): string => {
        const path = join(ticketPlanner, String(runNumber), "proposals", name);
        writeFileWithParents(path, content);
        return path;
      },
      // The path of an outside proposal through its link.
      outsidePath: (number: number, name: string) => join(ticketPlanner, "outside-spec", String(number), name),
      // Makes a link with this number to a folder that does not exist, and gives the path of the link.
      addBrokenLink: (number: number): string => {
        const links = join(ticketPlanner, "outside-spec");
        mkdirSync(links, { recursive: true });
        symlinkSync(join(fixture.milestone, "missing"), join(links, String(number)));
        return join(links, String(number));
      },
    };
  }

  // The four files of case 4, with no state file.
  async function useFourFiles() {
    const fixture = await useProposals();
    const workRecord = fixture.addOwn("1.md", "The work record\n");
    const paneProposal = fixture.addOwn("2.md", "The pane proposal\n");
    writeOutsideProposals(fixture.milestone, 1, { "4.md": "The first outside proposal\n" });
    writeOutsideProposals(fixture.milestone, 2, { "7.md": "The second outside proposal\n" });
    return {
      ...fixture,
      output: (states: [string, string, string, string]) =>
        text(
          `proposal file 1 of 4: ${workRecord}`,
          `state: ${states[0]}`,
          "",
          "The work record",
          "",
          `proposal file 2 of 4: ${paneProposal}`,
          `state: ${states[1]}`,
          "",
          "The pane proposal",
          "",
          `proposal file 3 of 4: ${fixture.outsidePath(1, "4.md")}`,
          `state: ${states[2]}`,
          "",
          "The first outside proposal",
          "",
          `proposal file 4 of 4: ${fixture.outsidePath(2, "7.md")}`,
          `state: ${states[3]}`,
          "",
          "The second outside proposal",
        ),
    };
  }

  const runShowProposals = () => runRead("show-proposals", INITIAL_NAME, "--repo", REPO_KEY);

  // Case 4
  it("prints each own file and each outside proposal with its path, its state and its text", async () => {
    const fixture = await useFourFiles();
    writeProposalStates(fixture.runFolder, ["proposals/2.md", "ended"], ["../outside-spec/1/4.md", "posted"]);

    expect(await readUnchanged(fixture, "show-proposals")).toBe(
      fixture.output([NO_STATE, "ended", "posted", NO_STATE]),
    );
  });

  it("prints the files and the outside links in the order of their numbers", async () => {
    const fixture = await useProposals();
    const own = ["1.md", "2.md", "10.md", "notes.txt"].map((name) => fixture.addOwn(name, "text\n"));
    writeOutsideProposals(fixture.milestone, 2, { "7.md": "text\n" });
    writeOutsideProposals(fixture.milestone, 10, { "4.md": "text\n" });
    const paths = [...own, fixture.outsidePath(2, "7.md"), fixture.outsidePath(10, "4.md")];

    expect(await readUnchanged(fixture, "show-proposals")).toBe(
      paths
        .map((path, index) => text(`proposal file ${index + 1} of 6: ${path}`, `state: ${NO_STATE}`, "", "text"))
        .join("\n"),
    );
  });

  // Case 5
  it("prints no recorded state for each file when the state file is missing", async () => {
    const fixture = await useFourFiles();

    expect(await readUnchanged(fixture, "show-proposals")).toBe(
      fixture.output([NO_STATE, NO_STATE, NO_STATE, NO_STATE]),
    );
  });

  // Case 6
  it.each(["an empty", "no"])("says that no proposal file exists with %s proposals folder", async (folder) => {
    const fixture = await useProposals();
    if (folder === "no") rmSync(join(fixture.runFolder, "proposals"), { recursive: true });

    expect(await readUnchanged(fixture, "show-proposals")).toBe(
      'ticket planner 1 for codeguru42/tasker "M36 — Ticket Planner" has no proposal file\n',
    );
  });

  // Case 3
  it("prints only the files of the open run, also after the open run ends", async () => {
    const fixture = await useProposals();
    fixture.addOwn("1.md", "The file of run 1\n");
    await fixture.end(fixture.roleId, "forced");
    const secondRun = await fixture.seed({ runNumber: 2, sessions: [SECOND_SESSION] });
    const path = fixture.addOwn("3.md", "The file of run 2\n", 2);
    const output = text(`proposal file 1 of 1: ${path}`, `state: ${NO_STATE}`, "", "The file of run 2");

    expect(await readUnchanged(fixture, "show-proposals")).toBe(output);

    await fixture.end(secondRun, "normal");

    expect(await readUnchanged(fixture, "show-proposals")).toBe(output);
  });

  it("prints the path and the state of an empty file", async () => {
    const fixture = await useProposals();
    const path = fixture.addOwn("1.md", "");
    writeProposalStates(fixture.runFolder, ["proposals/1.md", "ended"]);

    expect(await readUnchanged(fixture, "show-proposals")).toBe(`proposal file 1 of 1: ${path}\nstate: ended\n\n\n`);
  });

  it("stops for a broken outside link and prints no file", async () => {
    const fixture = await useProposals();
    fixture.addOwn("1.md", "text\n");
    const link = fixture.addBrokenLink(3);

    expect(await runShowProposals()).toEqual({ code: 1, out: "", err: `cannot read ${link}: ENOENT\n` });
  });

  it("gives only the read error of the state file when it cannot be read", async () => {
    const fixture = await useProposals();
    fixture.addOwn("1.md", "text\n");
    fixture.addBrokenLink(3);
    const states = join(fixture.runFolder, "proposal-states.md");
    mkdirSync(states);

    expect(await runShowProposals()).toEqual({ code: 1, out: "", err: `cannot read ${states}: EISDIR\n` });
  });

  it("gives each failed read in one run", async () => {
    const fixture = await useProposals();
    fixture.addOwn("1.md", "text\n");
    const brokenFile = join(fixture.runFolder, "proposals", "2.md");
    symlinkSync(join(fixture.milestone, "missing.md"), brokenFile);
    const link = fixture.addBrokenLink(3);

    const { code, out, err } = await runShowProposals();

    expect({ code, out }).toEqual({ code: 1, out: "" });
    expect(err.trimEnd().split("\n").sort()).toEqual(
      [`cannot read ${brokenFile}: ENOENT`, `cannot read ${link}: ENOENT`].sort(),
    );
  });

  it("changes nothing in the text except a missing final line end", async () => {
    const fixture = await useProposals();
    const path = fixture.addOwn("1.md", "# Größe\r\n\r\n  zwei → drei  ");

    expect(await readUnchanged(fixture, "show-proposals")).toBe(
      `proposal file 1 of 1: ${path}\nstate: ${NO_STATE}\n\n# Größe\r\n\r\n  zwei → drei  \n`,
    );
  });

  it("prints each state of a file, an empty state and a file with any name, and skips a folder", async () => {
    const fixture = await useProposals();
    const first = fixture.addOwn("1.md", "one\n");
    const second = fixture.addOwn("2.md", "two\n");
    const notes = fixture.addOwn("notes.txt", "notes\n");
    mkdirSync(join(fixture.runFolder, "proposals", "old"));
    writeProposalStates(
      fixture.runFolder,
      ["proposals/1.md", "waiting"],
      ["proposals/2.md", ""],
      ["proposals/1.md", "ended"],
    );

    expect(await readUnchanged(fixture, "show-proposals")).toBe(
      text(
        `proposal file 1 of 3: ${first}`,
        "state: waiting, ended",
        "",
        "one",
        "",
        `proposal file 2 of 3: ${second}`,
        "state: (empty)",
        "",
        "two",
        "",
        `proposal file 3 of 3: ${notes}`,
        `state: ${NO_STATE}`,
        "",
        "notes",
      ),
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

  it.each([
    ["show", "Print the data of a ticket planner"],
    ["show-proposals", "Print the proposal files of a ticket planner, each with its state"],
  ])("%s names no milestone in its own help", async (command, description) => {
    const { code, out } = await runRead(command, "--help");

    expect(code).toBe(0);
    expect(out.replace(/\s+/g, " ")).toContain(description);
    expect(out).not.toMatch(/milestone/i);
  });
});
