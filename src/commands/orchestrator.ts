import { randomUUID } from "node:crypto";
import type { Io, RegisterCommand } from "../cli.js";
import { milestoneFirstWord } from "../issue-key/path-slug.js";
import { projectOf } from "../issue-key/resolve.js";
import { findMilestone, matchingMilestones, milestoneListText } from "../issues/milestone.js";
import { issueProviderFor } from "../issues/provider.js";
import { packagePath } from "../package-path.js";
import { fillTemplate } from "../prompts/template.js";
import { readPromptTemplate } from "../prompts/template-file.js";
import { orchestratorLayout } from "../store/layout.js";
import { openPlannerStore, type Orchestrator } from "../store/planner-store.js";
import { handoffFile, handOffRole } from "./role-handoff.js";
import { registerReport } from "./role-report.js";
import {
  makeRoleFolders,
  resolveRoleStart,
  type RoleStart,
  type RoleStartOptions,
  sessionArgs,
  startEntryOrFail,
  startSessionInNewTab,
} from "./role-start.js";
import { fail, orFail, orFailAsync } from "./shared.js";
import {
  addStartOverrideOptions,
  HANDOFF_KEEPS_NOTE,
  startChangeOrFail,
  type StartOverrideFlags,
  startValuesOrFail,
  subagentOverrides,
} from "./start-values.js";

type HandoffOptions = RoleStartOptions & StartOverrideFlags;

interface StartOptions extends HandoffOptions {
  issues?: string[];
}

const ownNameOf = (word: string): string => `orchestrator-${word}`;

// The keys as "A", "A and B" or "A, B and C".
function keyListText(keys: readonly string[]): string {
  if (keys.length < 2) return keys.join("");
  return `${keys.slice(0, -1).join(", ")} and ${keys[keys.length - 1]}`;
}

// The exact title of the open milestone of the start. The command makes no milestone.
async function milestoneTitleOrFail(io: Io, start: RoleStart, initialName: string): Promise<string> {
  const { config, repoKey, repo, slug } = start;
  const title = await orFailAsync(io, () =>
    findMilestone(issueProviderFor(config, repoKey), projectOf(repoKey, repo.issueTracker), initialName, process.env),
  );
  return title ?? fail(io, `no milestone has the slug ${slug}`);
}

async function startOrchestrator(io: Io, initialName: string, options: StartOptions): Promise<void> {
  const change = startChangeOrFail(io, options);
  const start = await resolveRoleStart(io, initialName, options);
  const { config, repoKey, slug, repoFolder, currentPane, reportPaneId } = start;
  const values = startValuesOrFail(io, start, "orchestrator", change);
  const { issues } = options;

  const store = await orFailAsync(io, () => openPlannerStore(config, process.env));
  try {
    // Only a failed read matters here: a bad role database stops the command before a call of the issue tracker. The
    // command has no guard for a second start, so it does not use the row.
    orFail(io, () => store.findOrchestrator(repoKey, slug));

    const templateName = issues === undefined ? "orchestrator-milestone" : "orchestrator-set";
    const template = orFail(io, () => readPromptTemplate(packagePath(`prompt-templates/start/${templateName}.md`)));
    let word = slug;
    let scope: Record<string, string>;
    if (issues === undefined) {
      const title = await milestoneTitleOrFail(io, start, initialName);
      word = milestoneFirstWord(title);
      scope = { MILESTONE: title };
    } else {
      scope = { ISSUE_KEYS: keyListText(issues) };
    }
    const ownName = ownNameOf(word);
    const sessionId = randomUUID();
    const args = orFail(io, () => sessionArgs(ownName, values, sessionId));
    const layout = orFail(io, () => orchestratorLayout(config.dataRoot, repoFolder, slug));
    const prompt = orFail(io, () =>
      fillTemplate(`start/${templateName}`, template.body, {
        SLUG: word,
        ...scope,
        ORCHESTRATOR_FOLDER: layout.root,
        SCRIPTS_DIR: packagePath("herdr-scripts"),
        REPORT_PANE_ID: reportPaneId,
        SUBAGENT_OVERRIDES: subagentOverrides(change),
      }),
    );

    orFail(io, () => makeRoleFolders(layout));
    await startSessionInNewTab(io, {
      workspaceId: currentPane.workspaceId,
      ownName,
      kind: values.provider,
      args,
      prepare: ({ tabId, paneId }) => {
        const sessionRowId = store.insertOrchestratorStart({
          repoKey,
          slug,
          initialName,
          ownName,
          tabId,
          paneId,
          reportPaneId,
          startValues: { sessionId, ...values },
        });
        return {
          prompt,
          rows: {
            remove: () => store.removeOrchestratorStart(sessionRowId),
            removalError: "cannot remove the start of the orchestrator from the role database",
          },
        };
      },
    });
  } finally {
    store.close();
  }
}

// The own name of the newest session. An older row has none. Then a matching milestone gives the name, also a closed one,
// because it can close before the handoff. With no match, the name slug gives the name.
async function ownNameOrFail(io: Io, start: RoleStart, found: Orchestrator): Promise<string> {
  if (found.ownName !== null) return found.ownName;
  const { config, repoKey, repo, slug } = start;
  const provider = issueProviderFor(config, repoKey);
  // A Jira tracker has no milestones, so each orchestrator of the repo has a ticket set.
  if (provider.id === "jira") return ownNameOf(slug);
  const matches = await orFailAsync(io, () =>
    matchingMilestones(provider, projectOf(repoKey, repo.issueTracker), found.initialName, process.env),
  );
  const words = new Set(matches.map(({ title }) => milestoneFirstWord(title)));
  if (words.size > 1) fail(io, `more than one milestone has the slug ${slug}: ${milestoneListText(matches)}`);
  const [word = slug] = words;
  return ownNameOf(word);
}

// Starts a new session of an open orchestrator with its stored start values. It makes no folder and no milestone.
async function handOffOrchestrator(io: Io, initialName: string, file: string, options: HandoffOptions): Promise<void> {
  const handoff = handoffFile(file);
  if ("problem" in handoff) {
    // This call always stops the command. It adds the problems of the options.
    startChangeOrFail(io, options, { problems: [handoff.problem] });
    return;
  }
  const change = startChangeOrFail(io, options);
  const start = await resolveRoleStart(io, initialName, options);
  // The role database does not exist after a stop for a missing entry, so this check comes before the store opens.
  startEntryOrFail(io, start, "orchestrator");
  const { config, repoKey, slug, repoFolder } = start;

  const store = await orFailAsync(io, () => openPlannerStore(config, process.env));
  try {
    const found =
      orFail(io, () => store.findOrchestrator(repoKey, slug)) ??
      fail(io, `no open orchestrator has the name slug ${slug}`);
    const ownName = await ownNameOrFail(io, start, found);
    const layout = orFail(io, () => orchestratorLayout(config.dataRoot, repoFolder, slug));
    await handOffRole(io, store, start, {
      role: "orchestrator",
      roleId: found.roleId,
      ownName,
      file: handoff.file,
      change,
      template: "handoff/orchestrator",
      fields: { INITIAL_NAME: found.initialName, ORCHESTRATOR_FOLDER: layout.root },
    });
  } finally {
    store.close();
  }
}

export const orchestrator: RegisterCommand = (program, io) => {
  const group = program.command("orchestrator").description("Start or hand off an orchestrator, or print its report");
  const startCommand = group
    .command("start")
    .description("Start an orchestrator for a milestone or for a ticket set in a new herdr tab")
    .argument("<initial name>", "The initial name of the milestone or of the ticket set")
    .option("--issues <key...>", "Start for a ticket set with these issue keys")
    .option("--repo <key>", "Use the repo with this key")
    .option("--report-to <pane-id>", "Send the ack to this herdr pane");
  addStartOverrideOptions(startCommand, { note: HANDOFF_KEEPS_NOTE }).action(
    async (initialName: string, options: StartOptions) => startOrchestrator(io, initialName, options),
  );
  const handoffCommand = group
    .command("handoff")
    .description("Start a new session of an open orchestrator in a new herdr tab, with its stored start values")
    .argument("<initial name>", "The initial name of the milestone or of the ticket set")
    .argument("<file>", "The handoff file of the old session, with the name <number>.md")
    .option("--repo <key>", "Use the repo with this key")
    .option("--report-to <pane-id>", "Send the ack to this herdr pane");
  addStartOverrideOptions(handoffCommand, { note: HANDOFF_KEEPS_NOTE }).action(
    async (initialName: string, file: string, options: HandoffOptions) =>
      handOffOrchestrator(io, initialName, file, options),
  );
  registerReport(group, io, {
    description: "Print the report of an orchestrator",
    requiredOptions: [
      { flags: "--topic <text>", description: "The topic of the report. Give it one time", placeholder: "TOPIC" },
      { flags: "--id <report id>", description: "The id of the report. Give it one time", placeholder: "REPORT_ID" },
    ],
  });
};
