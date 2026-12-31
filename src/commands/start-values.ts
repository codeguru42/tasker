import type { Io } from "../cli.js";
import type { SessionRole } from "../config/schema.js";
import { type RepoTarget, type SessionEntry, startEntryOrFail } from "./role-start.js";

// The values that a start gives its session and stores.
export interface StartValues extends SessionEntry {
  config: Record<string, unknown>; // as in the configuration file, with no default. {} if the entry has none
  subagents: Record<string, unknown>; // complete entries of both levels
}

// The start values of the role. They come from the text of the configuration file, because the parsed configuration
// holds the defaults of config.
export function startValuesOrFail(
  io: Io,
  target: Pick<RepoTarget, "repoKey" | "repo" | "file">,
  role: Exclude<SessionRole, "question">,
): StartValues {
  startEntryOrFail(io, target, role);
  // The loader accepted this text, and the entry exists.
  const raw = JSON.parse(target.file.text) as {
    repos: Record<string, { sessions: Record<string, Omit<StartValues, "config"> & Partial<StartValues>> }>;
  };
  const { provider, model, effort, config = {}, subagents } = raw.repos[target.repoKey].sessions[role];
  return { provider, model, effort, config, subagents };
}
