import type { Io, RegisterCommand } from "../cli.js";
import { projectOf } from "../issue-key/resolve.js";
import { findOrMakeMilestone } from "../issues/milestone.js";
import { issueProviderFor } from "../issues/provider.js";
import { packagePath } from "../package-path.js";
import { fillTemplate } from "../prompts/template.js";
import { readPromptTemplate } from "../prompts/template-file.js";
import { approvedSpecLinkPath, approvedSpecPath, ticketPlannerRunLayout } from "../store/layout.js";
import { openPlannerStore, type PlannerStore } from "../store/planner-store.js";
import { registerReport } from "./role-report.js";
import {
  makeRoleFolders,
  resolveRoleStart,
  sessionArgs,
  startSessionInNewTab,
  type RoleStartOptions,
} from "./role-start.js";
import { fail, orFail, orFailAsync, readFileOrFail } from "./shared.js";

// A milestone has one run of its ticket planner.
const RUN = 1;

// Stops the command when the milestone has a ticket planner, also an ended one.
function noTicketPlannerOrFail(io: Io, store: PlannerStore, repoKey: string, slug: string): void {
  const found = orFail(io, () => store.findTicketPlanner(repoKey, slug));
  if (found === undefined) return;
  if (found.ended) fail(io, `the ticket planner of the milestone ${slug} ended`);
  const open = `the milestone ${slug} already has an open ticket planner`;
  if (found.tabId === null) fail(io, `${open}, but the role database has no tab for it`);
  fail(io, `${open} in tab ${found.tabId}`);
}

async function startTicketPlanner(io: Io, initialName: string, options: RoleStartOptions): Promise<void> {
  const { config, repoKey, repo, slug, repoFolder, currentPane, reportPaneId } = await resolveRoleStart(
    io,
    initialName,
    options,
  );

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
    orFail(io, () => makeRoleFolders(ticketPlannerRunLayout(config.dataRoot, repoFolder, slug, RUN)));
    await startSessionInNewTab(io, {
      workspaceId: currentPane.workspaceId,
      ownName,
      kind,
      args,
      prepare: (tab) => {
        const prompt = fillTemplate("start/ticket-planner", template.body, {
          REPO_KEY: repoKey,
          INITIAL_NAME: initialName,
          MILESTONE_SLUG: slug,
          MILESTONE_TITLE: title,
          FINAL_PATH: approvedSpecLinkPath(config.dataRoot, repoFolder, slug),
          REPORT_PANE_ID: reportPaneId,
          SCRIPTS_DIR: packagePath("herdr-scripts"),
          SESSION_HANDOFF_PATH: null,
        });
        const rowId = store.insertTicketPlanner({
          repoKey,
          milestoneSlug: slug,
          initialName,
          runNumber: RUN,
          tabId: tab.tabId,
          paneId: tab.paneId,
          reportPaneId,
        });
        return { prompt, rowId };
      },
      removeRows: (roleId) => store.removeTicketPlanner(roleId),
      removalError: "cannot remove the ticket planner from the role database",
    });
  } finally {
    store.close();
  }
}

export const ticketPlanner: RegisterCommand = (program, io) => {
  const group = program
    .command("ticket-planner")
    .description("Start the ticket planner of a milestone, or print its report");
  group
    .command("start")
    .description("Start the ticket planner of a milestone with an approved spec in a new herdr tab")
    .argument("<initial name>", "The initial name of the planned work")
    .option("--repo <key>", "Use the repo with this key")
    .option("--report-to <pane-id>", "Send the ack to this herdr pane")
    .action(async (initialName: string, options: RoleStartOptions) => startTicketPlanner(io, initialName, options));
  registerReport(group, io, { description: "Print the report of a ticket planner", requiredOptions: [] });
};
