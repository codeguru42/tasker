import { mkdirSync } from "node:fs";
import type { Io } from "../cli.js";
import { upstreamOf } from "../assistant/models.js";
import type { Config } from "../config/schema.js";
import { createMissingFile } from "../create-missing-file.js";
import { errorMessage } from "../error-message.js";
import { HerdrCommandError } from "../herdr/command.js";
import type { PlannerFolders } from "../store/layout.js";
import { createVcsProvider } from "../vcs/provider.js";
import { fail, orFailAsync, repoKeyOrFail } from "./shared.js";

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

export async function resolvePlannerRepo(io: Io, config: Config, explicitRepo?: string): Promise<string> {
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

function launchArgs(kind: "claude" | "pi", model: string, effort: string): string[] {
  if (kind === "claude") return ["--model", model, "--effort", effort];
  const upstream = upstreamOf(model);
  if (upstream === undefined) throw new Error(`invalid pi model: ${model}`);
  return ["--provider", upstream, "--model", model, "--thinking", effort];
}

// The arguments that give the session its own name, its model and its effort. The start prompt is not one of them.
export function sessionArgs(
  ownName: string,
  kind: "claude" | "pi",
  model: { model: string; effort: string } | undefined,
): string[] {
  const args = ["-n", ownName];
  if (model !== undefined) args.push(...launchArgs(kind, model.model, model.effort));
  return args;
}

// The herdr agent name of a session: the first 32 characters of its own name.
export function herdrAgentName(ownName: string): string {
  return ownName.slice(0, 32);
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

// Makes the missing folders of a planner and its missing state file. Each file that exists keeps its bytes.
export function makePlannerFolders(folders: PlannerFolders): void {
  for (const folder of [folders.drafts, folders.questions, folders.proposals, folders.writer, folders.decisions]) {
    mkdirSync(folder, { recursive: true });
  }
  createMissingFile(folders.questionStates, EMPTY_QUESTION_STATES);
}
