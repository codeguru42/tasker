import { randomUUID } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve, sep } from "node:path";
import { CommanderError } from "commander";
import type { Io, RegisterCommand } from "../cli.js";
import { openHerdrTab, startHerdrSession } from "../herdr/tabs.js";
import { registerReport } from "./role-report.js";
import {
  herdrAgentName,
  makeRoleFolders,
  nameCommand,
  resolveRoleStart,
  sessionArgs,
  tabStartErrorText,
  type RoleStartOptions,
} from "./role-start.js";
import { endSpec, type EndOptions } from "./spec-planner-end.js";
import {
  showHandoff,
  type ShowHandoffOptions,
  showSpec,
  type ShowSpecOptions,
  writeWorkingSpec,
  type WriteSpecOptions,
} from "./spec-planner-files.js";
import { exactNewestSpecPlannerOrFail } from "./spec-planner-newest.js";
import { fail, orFailAsync } from "./shared.js";
import {
  addStartOverrideOptions,
  startChangeOrFail,
  type StartOverrideFlags,
  startValuesOrFail,
  subagentOverrides,
} from "./start-values.js";
import { errorMessage } from "../error-message.js";
import { shellQuote } from "../shell-quote.js";
import { packagePath } from "../package-path.js";
import { fillTemplate } from "../prompts/template.js";
import { readPromptTemplate } from "../prompts/template-file.js";
import { runTerminalChild } from "../process/run-child.js";
import { approvedSpecLinkLayout, milestonePlannerLayout } from "../store/layout.js";
import {
  openPlannerStore,
  type PlannerStore,
  type SpecPlannerRecord,
  type StoredStartValues,
  ticketPlannerStarted,
} from "../store/planner-store.js";

interface StartOptions extends RoleStartOptions, StartOverrideFlags {
  newTab?: boolean;
  session?: boolean;
  points?: string;
}

interface ApproveOptions {
  repo?: string;
}

// The ID of the herdr tab that this command runs in, or null when herdr gives none.
function ownTabId(): string | null {
  const tabId = process.env.HERDR_TAB_ID;
  return tabId?.trim() ? tabId : null;
}

function approvedFilesOrFail(io: Io, path: string): { name: string; bytes: Buffer }[] {
  try {
    // Only a missing link means that the milestone has no approved spec. A broken link is an error.
    if (lstatSync(path, { throwIfNoEntry: false }) === undefined) return [];
    return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
      return entry.isFile() ? [{ name: entry.name, bytes: readFileSync(join(path, entry.name)) }] : [];
    });
  } catch (error) {
    fail(io, `cannot read approved spec at ${path}: ${errorMessage(error)}`);
  }
}

// If the newest spec planner of the milestone is open, this function fails. The error gives its stored initial name.
// The user can give another spelling that no spec planner has. The end command does not find such a name.
function noOpenSpecPlannerOrFail(io: Io, newest: SpecPlannerRecord | undefined): void {
  if (newest === undefined || newest.ended) return;
  const { repoKey, slug, initialName, tabId } = newest;
  const tab = tabId === null ? ", but its tab is not known" : ` in tab ${tabId}`;
  const endCommand = `tasker spec-planner end --force --repo ${shellQuote(repoKey)} -- ${shellQuote(initialName)}`;
  fail(
    io,
    [
      `the milestone ${slug} already has an open spec planner${tab}`,
      `initial name: ${JSON.stringify(initialName)}`,
      "The command below closes the stored tab and abandons the spec. If the handoff is complete, run it without --force.",
      `If no session continues its work, end it before a new start: ${endCommand}`,
    ].join("\n"),
  );
}

async function startSpec(io: Io, initialName: string, options: StartOptions): Promise<void> {
  const change = startChangeOrFail(io, options, { noSession: options.session === false });
  const start = await resolveRoleStart(io, initialName, options);
  const { config, repoKey, slug, repoFolder, currentPane, reportPaneId } = start;
  const values = startValuesOrFail(io, start, "spec-planner", change);
  let store: PlannerStore | undefined = await orFailAsync(io, () => openPlannerStore(config, process.env));
  try {
    const newest = store.newestSpecPlanner(repoKey, slug);
    noOpenSpecPlannerOrFail(io, newest);
    const number = store.nextSpecPlannerNumber(repoKey, slug);
    const followUp = ticketPlannerStarted(store.findTicketPlanner(repoKey, slug));
    const layout = milestonePlannerLayout(config.dataRoot, repoFolder, initialName, number);
    const fullName = `spec-planner-${slug}`;
    const approvedFiles = newest !== undefined ? approvedFilesOrFail(io, layout.specPlanners.approvedSpecLink) : [];
    const templatePath = packagePath("prompt-templates/start/spec-planner.md");
    const template = readPromptTemplate(templatePath);
    makeRoleFolders(layout.specPlanner);
    for (const folder of [layout.specPlanner.spec, layout.specPlanner.final]) mkdirSync(folder, { recursive: true });
    for (const file of approvedFiles) writeFileSync(join(layout.specPlanner.spec, file.name), file.bytes);

    let tab: Awaited<ReturnType<typeof openHerdrTab>> | undefined;
    if (options.session !== false && options.newTab) {
      tab = await openHerdrTab({ workspaceId: currentPane.workspaceId, cwd: process.cwd(), label: fullName });
    }
    const sessionId = options.session === false ? null : randomUUID();
    const prompt = fillTemplate("start/spec-planner", template.body, {
      REPO_KEY: repoKey,
      INITIAL_NAME: initialName,
      MILESTONE_SLUG: slug,
      SPEC_PLANNER_NUMBER: number,
      SPEC_PLANNER_FOLDER: `${layout.specPlanner.root}${sep}`,
      FOLLOW_UP_SPEC_PLANNER: followUp,
      // This field gives only a tab that the start made. The end command closes the stored tab, also when it is null here.
      TAB: tab?.tabId ?? null,
      REPORT_PANE_ID: reportPaneId,
      SCRIPTS_DIR: packagePath("herdr-scripts"),
      POINTS_PATH: options.points === undefined ? null : resolve(options.points),
      SUBAGENT_OVERRIDES: subagentOverrides(change),
      NAME_COMMAND: sessionId === null ? null : nameCommand(values.provider, fullName, sessionId),
    });

    let launch: { kind: typeof values.provider; args: string[] } | undefined;
    // With --no-session, the current session goes on with its own values, and only the subagents use the entry.
    let startValues: StoredStartValues = {
      sessionId: null,
      provider: null,
      model: null,
      effort: null,
      config: null,
      subagents: values.subagents,
    };
    if (sessionId !== null) {
      const args = sessionArgs(fullName, values, sessionId);
      if (tab === undefined) args.push(prompt);
      launch = { kind: values.provider, args };
      startValues = { sessionId, ...values };
    }
    const { tabId, paneId } = tab ?? { tabId: ownTabId(), paneId: currentPane.paneId };
    store.insertSpecPlanner({
      repoKey,
      slug,
      initialName,
      number,
      tabId,
      paneId,
      parentPaneId: reportPaneId,
      startValues,
    });
    store.close();
    store = undefined;
    if (launch === undefined) {
      io.stdout(prompt);
      return;
    }
    if (tab !== undefined) {
      await orFailAsync(
        io,
        () =>
          startHerdrSession({
            agentName: herdrAgentName(fullName),
            kind: launch.kind,
            paneId: tab.paneId,
            args: launch.args,
            prompt,
          }),
        (error) => tabStartErrorText(error, tab),
      );
      io.stdout(`tab: ${tab.tabId}\npane: ${tab.paneId}\n`);
      return;
    }
    const result = await runTerminalChild(launch.kind, launch.args, {
      cwd: process.cwd(),
      env: process.env,
    });
    if (result.signal !== null) fail(io, `spec planner stopped by signal ${result.signal}`);
    if (result.code !== 0) {
      const code = result.code ?? 1;
      io.stderr(`spec planner exited with code ${code}\n`);
      throw new CommanderError(code, "tasker.child", `spec planner exited with code ${code}`);
    }
  } catch (error) {
    if (error instanceof CommanderError) throw error;
    fail(io, errorMessage(error));
  } finally {
    store?.close();
  }
}

async function approveSpec(io: Io, initialName: string, options: ApproveOptions): Promise<void> {
  const { dataRoot, repoFolder, newest } = await exactNewestSpecPlannerOrFail(
    io,
    initialName,
    options,
    (store, { repoKey, slug }) => store.approveSpec(repoKey, slug),
  );
  const approvedLink = approvedSpecLinkLayout(dataRoot, repoFolder, newest.slug, newest.number);
  try {
    symlinkSync(approvedLink.relativeTarget, approvedLink.tempPath, "dir");
    try {
      renameSync(approvedLink.tempPath, approvedLink.linkPath);
    } catch (error) {
      try {
        unlinkSync(approvedLink.tempPath);
      } catch (cleanupError) {
        throw new Error(`${errorMessage(error)}; cannot remove temporary link: ${errorMessage(cleanupError)}`, {
          cause: cleanupError,
        });
      }
      throw error;
    }
  } catch (error) {
    fail(io, `cannot update approved spec link at ${approvedLink.linkPath}: ${errorMessage(error)}`);
  }
  io.stdout(`approved spec: ${approvedLink.linkPath}\n`);
}

export const specPlanner: RegisterCommand = (program, io) => {
  const group = program
    .command("spec-planner")
    .description("Start, approve or end a spec planner, read and write its files, or print its report");
  const startCommand = group
    .command("start")
    .description("Start a new spec planner for an initial name")
    .argument("<initial name>", "The initial name of the planned work")
    .option("--repo <key>", "Use the repo with this key")
    .option("--report-to <pane-id>", "Send the ack and the reports to this herdr pane")
    .option("--points <file>", "Give the spec planner this file with the points to add to the spec")
    .option("--new-tab", "Start the spec planner in a new herdr tab")
    .option("--no-session", "Print the start prompt without starting a session");
  addStartOverrideOptions(startCommand, { sessionNote: "--no-session refuses this option" }).action(
    async (initialName: string, options: StartOptions) => startSpec(io, initialName, options),
  );
  group
    .command("approve")
    .description("Record approval for a running spec planner")
    .argument("<initial name>", "The exact initial name of the spec planner")
    .option("--repo <key>", "Use the repo with this key")
    .action(async (initialName: string, options: ApproveOptions) => approveSpec(io, initialName, options));
  group
    .command("end")
    .description("Check the handoff of a spec planner, record the end of its work and close its tab")
    .argument("<initial name>", "The initial name of the planned work")
    .option("--repo <key>", "Use the repo with this key")
    .option("--force", "Skip the checks and close the tab with each pane in it")
    .action(async (initialName: string, options: EndOptions) => endSpec(io, initialName, options));
  group
    .command("show-spec")
    .description("Print the approved spec of a milestone")
    .argument("<milestone>", "The exact initial name of the spec planner")
    .option("--repo <key>", "Use the repo with this key")
    .option("--working", "Print the working spec of the newest spec planner")
    .action(async (initialName: string, options: ShowSpecOptions) => showSpec(io, initialName, options));
  group
    .command("write")
    .description("Replace the working spec of the newest spec planner")
    .argument("<milestone>", "The exact initial name of the spec planner")
    .requiredOption("--file <path>", "Read the new text from this file")
    .option("--repo <key>", "Use the repo with this key")
    .action(async (initialName: string, options: WriteSpecOptions) => writeWorkingSpec(io, initialName, options));
  group
    .command("show-handoff")
    .description("Print the handoff note of the approved spec of a milestone")
    .argument("<milestone>", "The exact initial name of the spec planner")
    .option("--repo <key>", "Use the repo with this key")
    .action(async (initialName: string, options: ShowHandoffOptions) => showHandoff(io, initialName, options));
  registerReport(group, io, { description: "Print the report of a spec planner", requiredOptions: [] });
};
