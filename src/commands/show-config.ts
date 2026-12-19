import type { RegisterCommand } from "../cli.js";
import { configWithUnsetKeys } from "../config/show-schema.js";
import type { RepoConfig } from "../config/schema.js";
import { loadConfigOrFail, printJson, repoKeyOrFail } from "./shared.js";

const MASK = "***";

function maskTracker<T extends { apiToken?: string; email?: string }>(tracker: T): T {
  return {
    ...tracker,
    ...(tracker.apiToken === undefined ? {} : { apiToken: MASK }),
    ...(tracker.email === undefined ? {} : { email: MASK }),
  };
}

function maskRepo(repo: RepoConfig): RepoConfig {
  return { ...repo, issueTracker: maskTracker(repo.issueTracker) };
}

export const showConfig: RegisterCommand = (program, io) => {
  program
    .command("show-config")
    .description("Print the configuration as JSON, with the defaults filled in")
    .option("--repo <key>", "Print only the repo with this key")
    .option("--all", "Also print each optional key that has no default and that the file does not set, as null")
    .action((options: { repo?: string; all?: boolean }) => {
      const config = loadConfigOrFail(io);
      const key = options.repo;
      if (key !== undefined) repoKeyOrFail(io, config, key);
      const masked = {
        ...config,
        trackers: Object.fromEntries(Object.entries(config.trackers).map(([name, t]) => [name, maskTracker(t)])),
        repos: Object.fromEntries(Object.entries(config.repos).map(([name, r]) => [name, maskRepo(r)])),
      };
      // The mask runs first, so that a null of --all does not print as ***.
      const shown: { repos: Record<string, unknown> } = options.all ? configWithUnsetKeys(masked) : masked;
      printJson(io, key === undefined ? shown : shown.repos[key]);
    });
};
