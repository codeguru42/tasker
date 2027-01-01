import { randomInt, randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { codexThreadId, nameCodexThread } from "../assistant/codex/app-server.js";
import type { Io, RegisterCommand } from "../cli.js";
import type { SessionRoleChange } from "../config/edit.js";
import { hasErrnoCode } from "../errno.js";
import { errorMessage } from "../error-message.js";
import { sendHerdrPaneMessage } from "../herdr/question-panes.js";
import { closeHerdrTabWithOnePane, herdrTabOfPane, renameHerdrAgent, renameHerdrTab } from "../herdr/tabs.js";
import { milestoneSlug } from "../issue-key/path-slug.js";
import { projectOf } from "../issue-key/resolve.js";
import { findOrMakeMilestone, matchingMilestones, milestoneListText } from "../issues/milestone.js";
import { issueProviderFor } from "../issues/provider.js";
import { packagePath } from "../package-path.js";
import { makeParentFolders } from "../parent-folders.js";
import { fillTemplate } from "../prompts/template.js";
import { readPromptTemplate } from "../prompts/template-file.js";
import { approvedSpecLinkPath, milestoneDir, outsideSpecLinksDir, ticketPlannerRunLayout } from "../store/layout.js";
import { proposalProblems, questionProblems } from "../store/open-work.js";
import {
  openExistingPlannerStore,
  openPlannerStore,
  ticketPlannerStarted,
  type PlannerStore,
  type TicketPlanner,
} from "../store/planner-store.js";
import {
  collectProblems,
  markAndCloseTab,
  openSpecPlannerProblems,
  orchestratorProblems,
  otherPaneProblems,
} from "./role-end.js";
import { registerHandoff } from "./role-handoff.js";
import { registerReport } from "./role-report.js";
import {
  herdrAgentName,
  makeRoleFolders,
  nameCommand,
  resolveRepoStart,
  resolveRoleStart,
  resolveRoleTarget,
  sessionArgs,
  sessionEntriesOrFail,
  startSessionInNewTab,
  type NewTabStart,
  type RoleStart,
  type RoleStartOptions,
} from "./role-start.js";
import { fail, formatFields, oneLine, orFail, orFailAsync } from "./shared.js";
import { readApprovedSpecOrFail } from "./spec-planner-files.js";
import {
  addStartOverrideOptions,
  fittingStartValuesOrFail,
  HANDOFF_KEEPS_NOTE,
  parseStartValuesOption,
  type SessionStartValues,
  startChangeOrFail,
  type StartOverrideFlags,
  type StartValues,
  startValuesArgument,
  startValuesOrFail,
  subagentOverrides,
} from "./start-values.js";
import { ticketPlannerName, ticketPlannerOrFail, withTicketPlanner } from "./ticket-planner-lookup.js";
import { showProposals, showTicketPlanner } from "./ticket-planner-show.js";

// The run of a ticket set planner. It is always 1, because the command stops when the name folder exists.
const RUN = 1;

interface SessionStartOptions extends RoleStartOptions, StartOverrideFlags {}

// Stops the command when a ticket planner has the slug. One with a forced end does not count, so the start makes a new
// run.
function noTicketPlannerOrFail(io: Io, store: PlannerStore, repoKey: string, slug: string): void {
  const found = orFail(io, () => store.findTicketPlanner(repoKey, slug));
  if (found === undefined || !ticketPlannerStarted(found)) return;
  if (found.ended) fail(io, `the ticket planner of the milestone ${slug} ended`);
  const open = `the milestone ${slug} already has an open ticket planner`;
  if (found.tabId === null) fail(io, `${open}, but the role database has no tab for it`);
  fail(io, `${open} in tab ${found.tabId}`);
}

// The own name of the ticket planner with the slug.
function ticketPlannerOwnName(slug: string): string {
  return `ticket-planner-${slug}`;
}

// The parts of a session start that each start with a name shares. It makes nothing.
function namedSession(
  io: Io,
  { slug, currentPane }: RoleStart,
  values: StartValues,
  sessionId: string,
): Pick<NewTabStart, "workspaceId" | "ownName" | "kind" | "args"> {
  const ownName = ticketPlannerOwnName(slug);
  const args = orFail(io, () => sessionArgs(ownName, values, sessionId));
  return { workspaceId: currentPane.workspaceId, ownName, kind: values.provider, args };
}

// The run folder of one run of the ticket planner.
function runFolderPath({ config, slug, repoFolder }: RoleStart, run: number): string {
  return ticketPlannerRunLayout(config.dataRoot, repoFolder, slug, run).root;
}

// The run folder and the run folders of the older runs of a milestone planner, as a start prompt gives them.
function runFolderFields(
  io: Io,
  store: PlannerStore,
  start: RoleStart,
  run: number,
): { RUN_FOLDER: string; OLDER_RUN_FOLDERS: string | null } {
  const older = orFail(io, () => store.ticketPlannerRunsBefore(start.repoKey, start.slug, run)).map((olderRun) =>
    runFolderPath(start, olderRun),
  );
  return { RUN_FOLDER: runFolderPath(start, run), OLDER_RUN_FOLDERS: older.length === 0 ? null : older.join("\n") };
}

// Gives the fill function of the start prompt of a milestone planner. It reads the template at once.
function milestonePrompt(
  io: Io,
  store: PlannerStore,
  start: RoleStart,
  run: number,
  change: SessionRoleChange,
): (values: { initialName: string; milestoneTitle: string; nameCommand: string | null }) => string {
  const template = orFail(io, () => readPromptTemplate(packagePath("prompt-templates/start/ticket-planner.md")));
  const { config, repoKey, slug, repoFolder, reportPaneId } = start;
  const folders = runFolderFields(io, store, start, run);
  return ({ initialName, milestoneTitle, nameCommand }) =>
    fillTemplate("start/ticket-planner", template.body, {
      REPO_KEY: repoKey,
      INITIAL_NAME: initialName,
      MILESTONE_SLUG: slug,
      MILESTONE_TITLE: milestoneTitle,
      FINAL_PATH: approvedSpecLinkPath(config.dataRoot, repoFolder, slug),
      ...folders,
      REPORT_PANE_ID: reportPaneId,
      SCRIPTS_DIR: packagePath("herdr-scripts"),
      SUBAGENT_OVERRIDES: subagentOverrides(change),
      NAME_COMMAND: nameCommand,
    });
}

async function startTicketPlanner(io: Io, initialName: string, options: SessionStartOptions): Promise<void> {
  const change = startChangeOrFail(io, options);
  const start = await resolveRoleStart(io, initialName, options);
  const { config, repoKey, repo, slug, repoFolder, reportPaneId } = start;
  const values = startValuesOrFail(io, start, "ticket-planner", change);

  const store = await orFailAsync(io, () => openPlannerStore(config, process.env));
  try {
    readApprovedSpecOrFail(io, { dataRoot: config.dataRoot, repoFolder, slug });
    noTicketPlannerOrFail(io, store, repoKey, slug);

    // These steps can fail and make nothing, so they come before the milestone.
    const run = orFail(io, () => store.nextTicketPlannerRun(repoKey, slug));
    const prompt = milestonePrompt(io, store, start, run, change);
    const sessionId = randomUUID();
    const session = namedSession(io, start, values, sessionId);

    const title = await orFailAsync(io, () =>
      findOrMakeMilestone(
        issueProviderFor(config, repoKey),
        projectOf(repoKey, repo.issueTracker),
        initialName,
        process.env,
      ),
    );
    orFail(io, () => makeRoleFolders(ticketPlannerRunLayout(config.dataRoot, repoFolder, slug, run)));
    await startSessionInNewTab(io, {
      ...session,
      prepare: (tab) => {
        const text = prompt({
          initialName,
          milestoneTitle: title,
          nameCommand: nameCommand(values.provider, session.ownName, sessionId),
        });
        const roleId = store.insertTicketPlanner({
          repoKey,
          milestoneSlug: slug,
          initialName,
          runNumber: run,
          noMilestone: false,
          tabId: tab.tabId,
          paneId: tab.paneId,
          reportPaneId,
          startValues: { sessionId, ...values },
        });
        return {
          prompt: text,
          rows: {
            remove: () => store.removeTicketPlanner(roleId),
            removalError: "cannot remove the ticket planner from the role database",
          },
        };
      },
    });
  } finally {
    store.close();
  }
}

const FIRST_NAME_CHARACTERS = "abcdefghijklmnopqrstuvwxyz0123456789";

// A random name with at most 32 characters, so the herdr agent name is the same name.
function firstName(): string {
  const id = Array.from({ length: 6 }, () => FIRST_NAME_CHARACTERS[randomInt(FIRST_NAME_CHARACTERS.length)]);
  return `ticket-planner-set-${id.join("")}`;
}

// Starts a ticket set planner for one request. It opens no role database, sends no request to the issue tracker and
// makes no folder.
async function startWithNoMilestone(io: Io, options: SessionStartOptions): Promise<void> {
  const change = startChangeOrFail(io, options);
  const start = await resolveRepoStart(io, options);
  const { repoKey, currentPane, reportPaneId } = start;
  const values = startValuesOrFail(io, start, "ticket-planner", change);
  const template = orFail(io, () =>
    readPromptTemplate(packagePath("prompt-templates/start/ticket-planner-no-milestone.md")),
  );
  const ownName = firstName();
  const sessionId = randomUUID();
  const args = orFail(io, () => sessionArgs(ownName, values, sessionId));
  await startSessionInNewTab(io, {
    workspaceId: currentPane.workspaceId,
    ownName,
    kind: values.provider,
    args,
    prepare: () => ({
      prompt: fillTemplate("start/ticket-planner-no-milestone", template.body, {
        REPO_KEY: repoKey,
        OWN_NAME: ownName,
        REPORT_PANE_ID: reportPaneId,
        SCRIPTS_DIR: packagePath("herdr-scripts"),
        START_VALUES: startValuesArgument(values, sessionId),
        SUBAGENT_OVERRIDES: subagentOverrides(change),
        // No row has the session ID before tasker ticket-planner name runs, so the command gets no session ID.
        NAME_COMMAND: nameCommand(values.provider, ownName),
      }),
    }),
  });
}

// The tab and the pane of this session, the values of its start and the Codex ID of a codex session. The error gives each
// problem of the name, of the environment and of the form of --start-values.
function nameInputOrFail(
  io: Io,
  name: string,
  startValuesText: string,
): { tabId: string; paneId: string; startValues: SessionStartValues; codexId: string | undefined } {
  const problems: string[] = [];
  try {
    milestoneSlug(name);
  } catch (error) {
    problems.push(errorMessage(error));
  }
  const { HERDR_TAB_ID: tabId = "", HERDR_PANE_ID: paneId = "" } = process.env;
  if (tabId.trim() === "") problems.push("HERDR_TAB_ID is missing or blank");
  if (paneId.trim() === "") problems.push("HERDR_PANE_ID is missing or blank");
  const parsed = parseStartValuesOption(startValuesText);
  if ("problems" in parsed) fail(io, [...problems, ...parsed.problems].join("\n"));
  const startValues = parsed.values;
  const codexId = startValues.provider === "codex" ? codexThreadId(process.env) : undefined;
  if (startValues.provider === "codex" && codexId === undefined) problems.push("CODEX_THREAD_ID is missing or blank");
  if (problems.length > 0) fail(io, problems.join("\n"));
  return { tabId, paneId, startValues, codexId };
}

// Makes the name folder. An entry at the path is an error, so only one of two commands at the same time gets the name.
function makeNameFolderOrFail(io: Io, path: string): void {
  const failed = (error: unknown) => fail(io, `cannot make the folder ${path}: ${errorMessage(error)}`);
  try {
    makeParentFolders(path);
  } catch (error) {
    failed(error);
  }
  try {
    mkdirSync(path);
  } catch (error) {
    if (hasErrnoCode(error, ["EEXIST"])) fail(io, `the folder ${path} exists`);
    failed(error);
  }
}

// The error of store(). It first removes the folder that this run made, so that a second run can use the name.
function storeOrRemoveFolder(io: Io, folder: string, store: () => void): void {
  try {
    store();
  } catch (error) {
    const lines = [errorMessage(error)];
    try {
      rmSync(folder, { recursive: true });
    } catch (removalError) {
      lines.push(`cannot remove the folder ${folder}: ${errorMessage(removalError)}`);
    }
    fail(io, lines.join("\n"));
  }
}

interface SessionRename {
  paneId: string;
  finalName: string;
  // Only a codex session has it.
  codexId: string | undefined;
}

function renameClaudeSession({ paneId, finalName }: SessionRename): Promise<void> {
  return sendHerdrPaneMessage({ paneId, text: `/rename ${finalName}` });
}

async function renameCodexSession({ finalName, codexId }: SessionRename): Promise<void> {
  try {
    if (codexId === undefined) throw new Error("the session has no Codex ID");
    await nameCodexThread({ threadId: codexId, name: finalName, env: process.env });
  } catch (error) {
    throw new Error(`name the Codex session: ${errorMessage(error)}`, { cause: error });
  }
}

// The rename of a running session of each kind. tasker does not rename a pi session.
const SESSION_RENAMES: Record<NewTabStart["kind"], ((session: SessionRename) => Promise<void>) | undefined> = {
  claude: renameClaudeSession,
  pi: undefined,
  codex: renameCodexSession,
};

// Renames the tab, the herdr agent and the session, one after the other. It gives one line for each failed rename.
async function renameProblems(
  session: SessionRename & { kind: NewTabStart["kind"]; tabId: string },
): Promise<string[]> {
  const { kind, tabId, paneId, finalName, codexId } = session;
  const renames = [
    () => renameHerdrTab({ tabId, label: finalName }),
    () => renameHerdrAgent({ paneId, agentName: herdrAgentName(finalName) }),
    () => SESSION_RENAMES[kind]?.({ paneId, finalName, codexId }),
  ];
  const problems: string[] = [];
  for (const rename of renames) {
    try {
      await rename();
    } catch (error) {
      problems.push(oneLine(errorMessage(error)));
    }
  }
  return problems;
}

interface NameOptions {
  repo?: string;
  startValues: string;
}

// Gives a ticket set planner its name: makes its run folder, stores it with the session of this pane and renames the
// session.
async function nameTicketPlanner(io: Io, name: string, options: NameOptions): Promise<void> {
  const { tabId, paneId, startValues, codexId } = nameInputOrFail(io, name, options.startValues);
  const target = await resolveRoleTarget(io, name, { repo: options.repo });
  const { config, repoKey, slug, repoFolder } = target;
  sessionEntriesOrFail(io, target, ["ticket-planner"]);
  fittingStartValuesOrFail(io, target, "ticket-planner", startValues);
  const layout = orFail(io, () => ticketPlannerRunLayout(config.dataRoot, repoFolder, slug, RUN));

  const store = await orFailAsync(io, () => openPlannerStore(config, process.env));
  try {
    const storedName = orFail(io, () => store.initialNameOfSession(startValues.sessionId));
    if (storedName !== undefined) fail(io, `this session already has a name: ${JSON.stringify(storedName)}`);

    const milestones = await orFailAsync(io, () =>
      matchingMilestones(
        issueProviderFor(config, repoKey),
        projectOf(repoKey, target.repo.issueTracker),
        name,
        process.env,
      ),
    );
    if (milestones.length > 0) {
      fail(io, `a milestone already has the slug ${slug}: ${milestoneListText(milestones)}`);
    }

    const nameFolder = milestoneDir(config.dataRoot, repoFolder, slug);
    makeNameFolderOrFail(io, nameFolder);
    storeOrRemoveFolder(io, nameFolder, () => {
      makeRoleFolders(layout);
      store.insertTicketPlanner({
        repoKey,
        milestoneSlug: slug,
        initialName: name,
        runNumber: RUN,
        noMilestone: true,
        tabId,
        paneId,
        reportPaneId: null,
        startValues,
        providerSessionId: codexId,
      });
    });
  } finally {
    store.close();
  }

  // The renames come after the store closes. A failed rename does not change the stored name.
  const finalName = ticketPlannerOwnName(slug);
  const problems = await renameProblems({ kind: startValues.provider, tabId, paneId, finalName, codexId });
  const fields = formatFields([
    ["name", finalName],
    ["folder", layout.root],
  ]);
  if (problems.length > 0) {
    fail(io, `${problems.join("\n")}\n${fields}The name is stored. Do not run the command again.`);
  }
  io.stdout(fields);
}

// The open ticket planner of the slug. An open spec planner of the slug stops the command.
function handoffRoleOrFail(io: Io, store: PlannerStore, { repoKey, slug }: RoleStart): TicketPlanner {
  const found = orFail(io, () => store.findTicketPlanner(repoKey, slug));
  if (found === undefined || found.ended) fail(io, `the milestone ${slug} has no open ticket planner`);
  const specPlanner = orFail(io, () => store.findOpenSpecPlanner(repoKey, slug));
  if (specPlanner !== undefined) {
    fail(
      io,
      `the milestone ${slug} has the open spec planner ${specPlanner.number}, so its ticket planner cannot hand off\n` +
        `initial name: ${JSON.stringify(specPlanner.initialName)}`,
    );
  }
  return found;
}

// The placeholders of the start prompt after a handoff that only a ticket planner has. A ticket set planner has no data
// of a milestone.
function handoffFields(
  io: Io,
  store: PlannerStore,
  start: RoleStart,
  { initialName, runNumber, noMilestone }: TicketPlanner,
): Record<string, string | null> {
  if (noMilestone) {
    return {
      INITIAL_NAME: initialName,
      MILESTONE_SLUG: null,
      FINAL_PATH: null,
      RUN_FOLDER: runFolderPath(start, runNumber),
      OLDER_RUN_FOLDERS: null,
    };
  }
  const { config, slug, repoFolder } = start;
  return {
    INITIAL_NAME: initialName,
    MILESTONE_SLUG: slug,
    FINAL_PATH: approvedSpecLinkPath(config.dataRoot, repoFolder, slug),
    ...runFolderFields(io, store, start, runNumber),
  };
}

// Stops the command when the pane holds no old session of the ticket planner.
function oldSessionOrFail(
  io: Io,
  existingStore: PlannerStore | undefined,
  { repoKey, slug, currentPane: { paneId } }: RoleStart,
): void {
  const { store, found } = ticketPlannerOrFail(io, existingStore, { repoKey, slug });
  if (found.paneId === paneId) {
    fail(io, `the session in pane ${paneId} is the newest session of the ticket planner, so its tab stays open`);
  }
  if (!orFail(io, () => store.hasTicketPlannerSession(found.roleId, paneId))) {
    fail(io, `the ticket planner of the milestone ${slug} has no session in pane ${paneId}`);
  }
}

// Closes the tab of the old session in the present pane. It changes no row.
async function closeOldTab(io: Io, initialName: string, { repo }: { repo?: string }): Promise<void> {
  const start = await resolveRoleStart(io, initialName, { repo });
  const store = await orFailAsync(io, () => openExistingPlannerStore(start.config, process.env));
  try {
    oldSessionOrFail(io, store, start);
  } finally {
    // herdr ends this command when the tab closes, so the store closes first.
    store?.close();
  }
  await orFailAsync(io, async () => closeHerdrTabWithOnePane(await herdrTabOfPane(start.currentPane.paneId)));
}

interface TicketPlannerEndOptions {
  repo?: string;
  force?: boolean;
}

// Marks the ticket planner as ended and closes the tab of its newest session. Without force, it first makes sure that no
// work is open. A second run does all steps again, but the first end stays in the role database.
async function endTicketPlanner(
  io: Io,
  initialName: string,
  { repo, force = false }: TicketPlannerEndOptions,
): Promise<void> {
  await withTicketPlanner(io, initialName, { repo }, async ({ target, store, found }) => {
    const { config, repoKey, slug, repoFolder } = target;
    const { roleId, tabId, paneId } = found;
    if (tabId === null) fail(io, `the role database has no tab for the ticket planner of the milestone ${slug}`);
    const name = ticketPlannerName(found);

    if (!force) {
      const { proposals, proposalStates, questionStates } = ticketPlannerRunLayout(
        config.dataRoot,
        repoFolder,
        slug,
        found.runNumber,
      );
      const outsideSpecLinks = outsideSpecLinksDir(config.dataRoot, repoFolder, slug);
      const problems = await collectProblems([
        () => proposalProblems({ proposals, proposalStates, outsideSpecLinks }),
        () => questionProblems(questionStates),
        () => orchestratorProblems(store, repoKey, slug),
        () => otherPaneProblems(tabId, paneId),
        () => openSpecPlannerProblems(store, repoKey, slug),
      ]);
      if (problems.length > 0) fail(io, [`cannot end ${name}:`, ...problems.map((line) => `- ${line}`)].join("\n"));
    }

    // The store stays open during the close, because a failed close removes the mark again. The mark is committed before
    // the close, so it also stays when the closed tab stops this command.
    await orFailAsync(io, () =>
      markAndCloseTab({
        tabId,
        mark: () => store.endRole(roleId, force ? "forced" : "normal"),
        unmark: () => store.reopenRole(roleId),
      }),
    );
    io.stdout(`Ended ${name}.\n`);
  });
}

export const ticketPlanner: RegisterCommand = (program, io) => {
  const group = program
    .command("ticket-planner")
    .description(
      "Start, name or hand off a ticket planner, close the old tab after its handoff, end it, or print its data, its proposal files or its report",
    );
  const startCommand = group
    .command("start")
    .description(
      "Start a ticket planner in a new herdr tab, for a milestone with an approved spec or, with no initial name, for one request",
    )
    .argument("[initial name]", "The initial name of the planned work. Without it, the ticket planner has no milestone")
    .option("--repo <key>", "Use the repo with this key")
    .option("--report-to <pane-id>", "Send the ack to this herdr pane");
  addStartOverrideOptions(startCommand, { note: HANDOFF_KEEPS_NOTE }).action(
    async (initialName: string | undefined, options: SessionStartOptions) =>
      initialName === undefined ? startWithNoMilestone(io, options) : startTicketPlanner(io, initialName, options),
  );
  // The handoff starts a new session of the open ticket planner with the stored start values. It sends no request to the
  // issue tracker and makes no folder.
  registerHandoff(group, io, {
    role: "ticket-planner",
    description: "Start a new session of an open ticket planner in a new herdr tab, with its stored start values",
    initialNameDescription: "The initial name of the planned work",
    openRole: (store, start) => {
      const found = handoffRoleOrFail(io, store, start);
      return {
        roleId: found.roleId,
        ownName: ticketPlannerOwnName(start.slug),
        template: "start/ticket-planner-handoff",
        fields: handoffFields(io, store, start, found),
      };
    },
  });
  group
    .command("name")
    .description("Name the ticket planner of this pane, make its run folder and store it")
    .argument("<name>", "The name of the request")
    .option("--repo <key>", "Use the repo with this key")
    .requiredOption(
      "--start-values <json>",
      "The values with which this session started, as a JSON object. The start prompt of the session gives them",
    )
    .action(async (name: string, options: NameOptions) => nameTicketPlanner(io, name, options));
  group
    .command("close-tab")
    .description("Close the tab of the old session of a ticket planner after a handoff")
    .argument("<initial name>", "The initial name of the planned work")
    .option("--repo <key>", "Use the repo with this key")
    .action(async (initialName: string, options: { repo?: string }) => closeOldTab(io, initialName, options));
  group
    .command("end")
    .description("End a ticket planner and close its tab")
    .argument("<initial name>", "The initial name of the planned work")
    .option("--repo <key>", "Use the repo with this key")
    .option("--force", "Skip all checks for open work")
    .action(async (initialName: string, options: TicketPlannerEndOptions) =>
      endTicketPlanner(io, initialName, options),
    );
  group
    .command("show")
    .description("Print the data of a ticket planner")
    .argument("<initial name>", "The initial name of the planned work")
    .option("--repo <key>", "Use the repo with this key")
    .action(async (initialName: string, options: { repo?: string }) => showTicketPlanner(io, initialName, options));
  group
    .command("show-proposals")
    .description("Print the proposal files of a ticket planner, each with its state")
    .argument("<initial name>", "The initial name of the planned work")
    .option("--repo <key>", "Use the repo with this key")
    .action(async (initialName: string, options: { repo?: string }) => showProposals(io, initialName, options));
  registerReport(group, io, { description: "Print the report of a ticket planner", requiredOptions: [] });
};
