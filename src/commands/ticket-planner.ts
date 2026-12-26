import type { Io, RegisterCommand } from "../cli.js";
import { errorMessage } from "../error-message.js";
import { provesNoSession } from "../herdr/command.js";
import { openHerdrTab, startHerdrSession } from "../herdr/tabs.js";
import { milestoneSlug, repoSlug } from "../issue-key/path-slug.js";
import { projectOf } from "../issue-key/resolve.js";
import { findOrMakeMilestone } from "../issues/milestone.js";
import { issueProviderFor } from "../issues/provider.js";
import { packagePath } from "../package-path.js";
import { fillTemplate } from "../prompts/template.js";
import { readPromptTemplate } from "../prompts/template-file.js";
import { approvedSpecLinkPath, approvedSpecPath, ticketPlannerRunLayout } from "../store/layout.js";
import { openPlannerStore, type PlannerStore } from "../store/planner-store.js";
import {
  herdrAgentName,
  makePlannerFolders,
  paneIdOrFail,
  resolvePlannerRepo,
  sessionArgs,
  tabStartErrorText,
} from "./planner-start.js";
import { fail, loadConfigOrFail, orFail, orFailAsync, readFileOrFail } from "./shared.js";

// A milestone has one run of its ticket planner.
const RUN = 1;

interface StartOptions {
  repo?: string;
  reportTo?: string;
}

// Stops the command when the milestone has a ticket planner, also an ended one.
function noTicketPlannerOrFail(io: Io, store: PlannerStore, repoKey: string, slug: string): void {
  const found = orFail(io, () => store.findTicketPlanner(repoKey, slug));
  if (found === undefined) return;
  if (found.ended) fail(io, `the ticket planner of the milestone ${slug} ended`);
  const open = `the milestone ${slug} already has an open ticket planner`;
  if (found.tabId === null) fail(io, `${open}, but the role database has no tab for it`);
  fail(io, `${open} in tab ${found.tabId}`);
}

// The text of a failed session start. It first removes the rows of the ticket planner when no session runs. After each
// other error a session can run, so the rows stay.
function startErrorText(
  store: PlannerStore,
  roleId: number,
  error: unknown,
  tab: { tabId: string; paneId: string },
): string {
  const text = tabStartErrorText(error, tab);
  if (!provesNoSession(error)) return text;
  try {
    store.removeTicketPlanner(roleId);
    return text;
  } catch (removalError) {
    return `${text}\ncannot remove the ticket planner from the role database: ${errorMessage(removalError)}`;
  }
}

async function startTicketPlanner(io: Io, initialName: string, options: StartOptions): Promise<void> {
  if (options.reportTo !== undefined) paneIdOrFail(io, "--report-to", options.reportTo);
  const reportPaneId = options.reportTo ?? null;
  const config = loadConfigOrFail(io);
  const repoKey = await resolvePlannerRepo(io, config, options.repo);
  const slug = orFail(io, () => milestoneSlug(initialName));
  const repoFolder = orFail(io, () => repoSlug(repoKey));
  const { workspaceId } = paneIdOrFail(io, "HERDR_PANE_ID", process.env.HERDR_PANE_ID);
  const repo = config.repos[repoKey];

  const store = await orFailAsync(io, () => openPlannerStore(config, process.env));
  try {
    const specPath = approvedSpecPath(config.dataRoot, repoFolder, slug);
    readFileOrFail(io, specPath, {
      missing: `the milestone ${slug} has no approved spec at ${specPath}`,
      unreadable: `cannot read the approved spec at ${specPath}`,
    });
    noTicketPlannerOrFail(io, store, repoKey, slug);

    // These steps can fail and make nothing, so they come before the milestone.
    const template = orFail(io, () => readPromptTemplate(packagePath("prompt-templates/start/ticket-planner.md")));
    const ownName = `ticket-planner-${slug}`;
    const { kind, models } = repo.sessions;
    const args = orFail(io, () => sessionArgs(ownName, kind, models.planner));

    const title = await orFailAsync(io, () =>
      findOrMakeMilestone(
        issueProviderFor(config, repoKey),
        projectOf(repoKey, repo.issueTracker),
        initialName,
        process.env,
      ),
    );
    orFail(io, () => makePlannerFolders(ticketPlannerRunLayout(config.dataRoot, repoFolder, slug, RUN)));
    const tab = await orFailAsync(io, () => openHerdrTab({ workspaceId, cwd: process.cwd(), label: ownName }));
    const ids = `tab: ${tab.tabId}\npane: ${tab.paneId}`;

    let prompt: string;
    let roleId: number;
    try {
      prompt = fillTemplate("start/ticket-planner", template.body, {
        REPO_KEY: repoKey,
        INITIAL_NAME: initialName,
        MILESTONE_SLUG: slug,
        MILESTONE_TITLE: title,
        FINAL_PATH: approvedSpecLinkPath(config.dataRoot, repoFolder, slug),
        REPORT_PANE_ID: reportPaneId,
        SCRIPTS_DIR: packagePath("herdr-scripts"),
      });
      // The rows come before the session start, so that a stop of tasker leaves no session that no row names.
      roleId = store.insertTicketPlanner({
        repoKey,
        milestoneSlug: slug,
        initialName,
        runNumber: RUN,
        tabId: tab.tabId,
        paneId: tab.paneId,
        reportPaneId,
      });
    } catch (error) {
      fail(io, `${errorMessage(error)}\n${ids}`);
    }

    await orFailAsync(
      io,
      () => startHerdrSession({ agentName: herdrAgentName(ownName), kind, paneId: tab.paneId, args, prompt }),
      (error) => startErrorText(store, roleId, error, tab),
    );
    io.stdout(`${ids}\n`);
  } finally {
    store.close();
  }
}

export const ticketPlanner: RegisterCommand = (program, io) => {
  const group = program.command("ticket-planner").description("Start the ticket planner of a milestone");
  group
    .command("start")
    .description("Start the ticket planner of a milestone with an approved spec in a new herdr tab")
    .argument("<initial name>", "The initial name of the planned work")
    .option("--repo <key>", "Use the repo with this key")
    .option("--report-to <pane-id>", "Send the ack to this herdr pane")
    .action(async (initialName: string, options: StartOptions) => startTicketPlanner(io, initialName, options));
};
