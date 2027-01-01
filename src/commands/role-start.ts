import { mkdirSync } from "node:fs";
import type { Io } from "../cli.js";
import { upstreamOf } from "../assistant/models.js";
import type { AssistantProviderId } from "../assistant/provider.js";
import { loadConfigFile } from "../config/load.js";
import type { Config, SessionRole } from "../config/schema.js";
import { createMissingFile } from "../create-missing-file.js";
import { errorMessage } from "../error-message.js";
import { HerdrCommandError, provesNoSession } from "../herdr/command.js";
import { openHerdrTab, startHerdrSession, type HerdrTab } from "../herdr/tabs.js";
import { milestoneSlug, repoSlug } from "../issue-key/path-slug.js";
import { shellQuote } from "../shell-quote.js";
import type { RoleFolders } from "../store/layout.js";
import { createVcsProvider } from "../vcs/provider.js";
import { fail, orFail, orFailAsync, repoKeyOrFail } from "./shared.js";

const EMPTY_QUESTION_STATES = "| Question ID | State |\n| --- | --- |\n";

export interface ReportPane {
  workspaceId: string;
  paneId: string;
}

export function paneIdOrFail(io: Io, option: string, raw: string | undefined): ReportPane {
  const parts = raw?.split(":");
  if (raw === undefined || /\s/.test(raw) || parts?.length !== 2 || !parts[0] || !parts[1]) {
    fail(io, `${option} must be a workspace:pane ID: ${JSON.stringify(raw)}`);
  }
  return { workspaceId: parts[0], paneId: raw };
}

export async function resolveRoleRepo(io: Io, config: Config, explicitRepo?: string): Promise<string> {
  if (explicitRepo !== undefined) {
    repoKeyOrFail(io, config, explicitRepo);
    return explicitRepo;
  }

  const repos = Object.entries(config.repos);
  if (repos.length === 0) fail(io, "no configured repo matches the URL of origin; pass --repo <key>");
  const remote = await orFailAsync(
    io,
    () => createVcsProvider(repos[0][1]).workspaceRemoteUrl({ path: process.cwd(), env: process.env }),
    () => "cannot read the URL of origin; pass --repo <key>",
  );
  const matches = repos.filter(([, repo]) => repo.remote === remote);
  if (matches.length === 0) fail(io, "no configured repo matches the URL of origin; pass --repo <key>");
  if (matches.length > 1) {
    fail(
      io,
      `more than one configured repo matches the URL of origin: ${matches
        .map(([key]) => key)
        .join(", ")}; pass --repo <key>`,
    );
  }
  return matches[0][0];
}

export interface RoleStartOptions {
  repo?: string;
  reportTo?: string;
}

export interface RepoTarget {
  config: Config;
  repoKey: string;
  repo: Config["repos"][string];
  // The configuration file. config holds its parsed text.
  file: { path: string; text: string };
}

// The repo and the milestone of a role.
export interface RoleTarget extends RepoTarget {
  slug: string;
  repoFolder: string;
}

export interface StartPanes {
  currentPane: ReportPane;
  reportPaneId: string | null;
}

export interface RoleStart extends RoleTarget, StartPanes {}

async function resolveRepoTarget(io: Io, { repo }: Pick<RoleStartOptions, "repo">): Promise<RepoTarget> {
  const { config, ...file } = orFail(io, () => loadConfigFile());
  const repoKey = await resolveRoleRepo(io, config, repo);
  return { config, repoKey, repo: config.repos[repoKey], file };
}

// Reads the configuration and finds the repo and the milestone of the role. It reads no HERDR_PANE_ID, so a command
// that calls only this function works from any terminal.
export async function resolveRoleTarget(
  io: Io,
  initialName: string,
  options: Pick<RoleStartOptions, "repo">,
): Promise<RoleTarget> {
  const target = await resolveRepoTarget(io, options);
  const slug = orFail(io, () => milestoneSlug(initialName));
  const repoFolder = orFail(io, () => repoSlug(target.repoKey));
  return { ...target, slug, repoFolder };
}

// Only this function reads HERDR_PANE_ID and --report-to for the start commands and for ticket-planner close-tab. The
// errors of resolveTarget come after a bad --report-to and before a bad HERDR_PANE_ID.
async function withStartPanes<T>(
  io: Io,
  { reportTo }: Pick<RoleStartOptions, "reportTo">,
  resolveTarget: () => Promise<T>,
): Promise<T & StartPanes> {
  if (reportTo !== undefined) paneIdOrFail(io, "--report-to", reportTo);
  const target = await resolveTarget();
  const currentPane = paneIdOrFail(io, "HERDR_PANE_ID", process.env.HERDR_PANE_ID);
  return { ...target, currentPane, reportPaneId: reportTo ?? null };
}

// The first steps of each start command with an initial name and of ticket-planner close-tab, which has no --report-to.
export async function resolveRoleStart(io: Io, initialName: string, options: RoleStartOptions): Promise<RoleStart> {
  return withStartPanes(io, options, () => resolveRoleTarget(io, initialName, options));
}

// The first steps of a start command with no initial name.
export async function resolveRepoStart(io: Io, options: RoleStartOptions): Promise<RepoTarget & StartPanes> {
  return withStartPanes(io, options, () => resolveRepoTarget(io, options));
}

// The values of an entry of repos.<key>.sessions that a start uses.
export interface SessionEntry {
  provider: AssistantProviderId;
  model: string;
  effort: string;
}

// The entries of the session roles. It stops the command with one line for each missing entry.
export function sessionEntriesOrFail<R extends SessionRole>(
  io: Io,
  { repoKey, repo }: Pick<RepoTarget, "repoKey" | "repo">,
  roles: readonly R[],
): Record<R, SessionEntry> {
  const entries = roles.map((role): [R, SessionEntry | undefined] => [role, repo.sessions?.[role]]);
  const missing = entries.filter(([, entry]) => entry === undefined);
  if (missing.length > 0) {
    fail(
      io,
      missing
        .map(([role]) => `repos.${repoKey}.sessions.${role} is missing: add this entry to the configuration file`)
        .join("\n"),
    );
  }
  return Object.fromEntries(entries) as Record<R, SessionEntry>;
}

// The entry of the role of a start. Each start also needs question, because each of its sessions starts question
// sessions.
export function startEntryOrFail(
  io: Io,
  target: Pick<RepoTarget, "repoKey" | "repo">,
  role: Exclude<SessionRole, "question">,
): SessionEntry {
  return sessionEntriesOrFail(io, target, [role, "question"])[role];
}

interface SessionArgsInput {
  ownName: string;
  sessionId: string;
  model: string;
  effort: string;
}

function claudeArgs({ ownName, sessionId, model, effort }: SessionArgsInput): string[] {
  return ["-n", ownName, "--session-id", sessionId, "--model", model, "--effort", effort];
}

function piArgs({ ownName, sessionId, model, effort }: SessionArgsInput): string[] {
  const upstream = upstreamOf(model);
  if (upstream === undefined) throw new Error(`invalid pi model: ${model}`);
  return ["-n", ownName, "--session-id", sessionId, "--provider", upstream, "--model", model, "--thinking", effort];
}

// Codex has no flag for the own name or the session ID.
function codexArgs({ model, effort }: SessionArgsInput): string[] {
  return ["--approve-for-me", "--model", model, "-c", `model_reasoning_effort=${effort}`];
}

const SESSION_ARGS: Record<AssistantProviderId, (input: SessionArgsInput) => string[]> = {
  claude: claudeArgs,
  pi: piArgs,
  codex: codexArgs,
};

// The arguments that give the session its model and its effort. A claude or pi session also gets its own name and its
// session ID. The start prompt is not one of the arguments.
export function sessionArgs(ownName: string, { provider, model, effort }: SessionEntry, sessionId: string): string[] {
  return SESSION_ARGS[provider]({ ownName, sessionId, model, effort });
}

// The command with which a session gives itself its own name, or null if the start gives the name. A start with no stored
// session has no session ID.
export function nameCommand(provider: AssistantProviderId, ownName: string, sessionId?: string): string | null {
  if (provider !== "codex") return null;
  const command = `tasker name-codex-session ${shellQuote(ownName)}`;
  return sessionId === undefined ? command : `${command} --session-id ${shellQuote(sessionId)}`;
}

// The herdr agent name of a session: the start of its own name and then the suffix, with at most 32 characters.
export function herdrAgentName(ownName: string, suffix = ""): string {
  return ownName.slice(0, 32 - suffix.length) + suffix;
}

// The text of an error of the session start in a new tab.
function startErrorText(error: unknown): string {
  if (error instanceof HerdrCommandError && error.details !== undefined) {
    return `Herdr start failed: ${error.details.code}\n${error.details.message}`;
  }
  return errorMessage(error);
}

// The text of a failed session start in a new tab. It gives the tab, because the session can run after some errors.
export function tabStartErrorText(error: unknown, tab: { tabId: string; paneId: string }): string {
  return `${startErrorText(error)}\ntab: ${tab.tabId}\npane: ${tab.paneId}\nThe session can still run in pane ${tab.paneId}.`;
}

// The rows that a start stored.
interface StartRows {
  remove: () => void;
  // The start of the error line for a failed removal.
  removalError: string;
}

export interface NewTabStart {
  workspaceId: string;
  ownName: string;
  // The end of the herdr agent name. A handoff needs it, because the old session still has the agent name without it.
  agentNameSuffix?: string;
  kind: AssistantProviderId;
  args: string[];
  // Gives the prompt and stores the rows of the start, if it has rows. It runs after the tab opens and before the session
  // starts, so that a stop of tasker leaves no session whose row is missing.
  prepare: (tab: HerdrTab) => { prompt: string; rows?: StartRows };
}

// The text of a failed session start. It first removes the rows of the start when no session runs. After each other
// error a session can run, so the rows stay.
function failedStartText(rows: StartRows | undefined, error: unknown, tab: HerdrTab): string {
  const text = tabStartErrorText(error, tab);
  if (rows === undefined || !provesNoSession(error)) return text;
  try {
    rows.remove();
    return text;
  } catch (removalError) {
    return `${text}\n${rows.removalError}: ${errorMessage(removalError)}`;
  }
}

// Opens a tab, prepares the start and starts the session in the tab. It prints the IDs of the tab and the pane.
export async function startSessionInNewTab(io: Io, start: NewTabStart): Promise<void> {
  const { workspaceId, ownName, agentNameSuffix, kind, args } = start;
  const tab = await orFailAsync(io, () => openHerdrTab({ workspaceId, cwd: process.cwd(), label: ownName }));
  const ids = `tab: ${tab.tabId}\npane: ${tab.paneId}`;

  let prepared: ReturnType<NewTabStart["prepare"]>;
  try {
    prepared = start.prepare(tab);
  } catch (error) {
    fail(io, `${errorMessage(error)}\n${ids}`);
  }

  const { prompt, rows } = prepared;
  await orFailAsync(
    io,
    () =>
      startHerdrSession({
        agentName: herdrAgentName(ownName, agentNameSuffix),
        kind,
        paneId: tab.paneId,
        args,
        prompt,
      }),
    (error) => failedStartText(rows, error, tab),
  );
  io.stdout(`${ids}\n`);
}

// Makes the missing folders of a role and its missing question state file. Each file that exists keeps its bytes.
export function makeRoleFolders(folders: RoleFolders): void {
  for (const folder of [folders.drafts, folders.questions, folders.proposals, folders.writer, folders.decisions]) {
    mkdirSync(folder, { recursive: true });
  }
  createMissingFile(folders.questionStates, EMPTY_QUESTION_STATES);
}
