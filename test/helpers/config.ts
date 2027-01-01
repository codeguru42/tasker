import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, onTestFinished } from "vitest";
import { type PiConfig, PiConfigSchema } from "../../src/assistant/pi/config.js";
import type { AssistantRole } from "../../src/assistant/provider.js";
import { loadConfig } from "../../src/config/load.js";
import { type Config, parseConfig, type SessionRole } from "../../src/config/schema.js";
import { IssueKeyError } from "../../src/issue-key/ref.js";
import { resolveIssueKey } from "../../src/issue-key/resolve.js";
import { makeTempDir, useProcessEnv, useTempHome } from "./temp.js";

// A new object for each call, so a test can change it freely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function validConfig(): Record<string, any> {
  return {
    dataRoot: "/data/tasker",
    limits: { bootstrapTimeoutMin: 10, verifyTimeoutMin: 20 },
    repos: {
      tasker: {
        remote: "git@github.com:codeguru42/tasker.git",
        issueTracker: { provider: "github", account: "codeguru42" },
        assistant: {
          plan: { provider: "claude", model: "opus", effort: "high" },
          execute: { provider: "claude", model: "sonnet", effort: "medium" },
          review: { provider: "claude", model: "opus", effort: "high" },
        },
        verify: { commands: ["npm run check"] },
      },
    },
  };
}

// Writes the value that build gives for a new temp dir as JSON to config.json in that dir.
// The caller removes dir.
function writeConfigFile(build: (dir: string) => unknown): { dir: string; path: string } {
  const dir = makeTempDir("tasker-config-");
  const path = join(dir, "config.json");
  writeFileSync(path, JSON.stringify(build(dir)));
  return { dir, path };
}

// Writes raw as JSON to config.json in a new temp dir. The caller removes dir.
export function writeTempConfig(raw: unknown): { dir: string; path: string } {
  return writeConfigFile(() => raw);
}

// The repo fields of a repo whose plan and review roles get different models (plan sonnet, review opus), so a test can
// tell from the model of a run which role ran. A new object for each call, so a test can change it freely.
export function splitRoleModelsRepo() {
  return {
    assistant: {
      plan: { provider: "claude", model: "sonnet", effort: "low" },
      execute: { provider: "claude", model: "sonnet", effort: "medium" },
      review: { provider: "claude", model: "opus", effort: "high" },
    },
  };
}

// Writes raw as config.json in a new temp dir, with dataRoot set to <dir>/data. The caller removes dir.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function writeDataRootConfig(raw: Record<string, any> = validConfig()): {
  dir: string;
  path: string;
  dataRoot: string;
} {
  const written = writeConfigFile((dir) => ({ ...raw, dataRoot: join(dir, "data") }));
  return { ...written, dataRoot: join(written.dir, "data") };
}

// Gives the result of run. It makes sure that run does not change the text of the configuration file at path.
export async function expectSameConfigFile<T>(path: string, run: () => Promise<T>): Promise<T> {
  const before = readFileSync(path, "utf8");
  const result = await run();
  expect(readFileSync(path, "utf8")).toBe(before);
  return result;
}

// The repos codeguru42/tasker and codeguru42/other, and the repo fork. The project of fork
// is the same as the project of codeguru42/tasker, so one issue key matches two repos.
export function threeRepoConfig() {
  const raw = validConfig();
  const base = raw.repos.tasker;
  raw.repos["codeguru42/tasker"] = base;
  raw.repos["codeguru42/other"] = { ...base, remote: "git@github.com:codeguru42/other.git" };
  raw.repos.fork = {
    ...base,
    remote: "git@github.com:someone/tasker.git",
    issueTracker: { ...base.issueTracker, project: "codeguru42/tasker" },
  };
  delete raw.repos.tasker;
  return raw;
}

// Writes the text that build gives as config.json in a new temp dir, and points TASKER_CONFIG at it.
// build gets the data root <dir>/data. Call it inside a test. After the test, it restores the env and removes the folder.
export function useConfigFile(build: (dataRoot: string) => string): {
  dir: string;
  path: string;
  dataRoot: string;
} {
  const dir = makeTempDir("tasker-config-");
  onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const path = join(dir, "config.json");
  const dataRoot = join(dir, "data");
  writeFileSync(path, build(dataRoot));
  useProcessEnv({ TASKER_CONFIG: path });
  return { dir, path, dataRoot };
}

// Copies configPath to the default configuration path under a temporary HOME and returns that HOME.
export function useDefaultConfigHome(configPath: string): string {
  const { HOME } = useTempHome();
  const configPathInHome = join(HOME, ".config", "tasker", "config.json");
  mkdirSync(join(HOME, ".config", "tasker"), { recursive: true });
  copyFileSync(configPath, configPathInHome);
  return HOME;
}

// Writes raw with a temporary data root with useConfigFile(). Call it inside a test.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useDataRootConfig(raw: Record<string, any> = validConfig()): {
  dir: string;
  path: string;
  dataRoot: string;
} {
  return useConfigFile((dataRoot) => JSON.stringify({ ...raw, dataRoot }));
}

// Writes validConfig() with useDataRootConfig(). Its one repo has the key repoKey, and fields go on top of the repo. Call
// it inside a test.
export function useOneRepoConfig(
  repoKey: string,
  fields: Record<string, unknown> = {},
): { dir: string; path: string; dataRoot: string } {
  const raw = validConfig();
  raw.repos = { [repoKey]: { ...raw.repos.tasker, ...fields } };
  return useDataRootConfig(raw);
}

// Writes threeRepoConfig() with useDataRootConfig(). Call it inside a test.
export function useThreeRepoDataRoot(): { dir: string; path: string; dataRoot: string } {
  return useDataRootConfig(threeRepoConfig());
}

// The issueTracker keys of each repo, by repo key.
export type Trackers = Record<string, Record<string, unknown>>;

// A parsed configuration with one repo for each entry of trackers. Each repo copies the
// repo of validConfig(). Its issueTracker is the issueTracker of validConfig() (which has
// the account that a github tracker needs) with the keys of the entry on top. A jira entry
// uses only its own keys, because a jira tracker refuses the account.
export function configWithTrackers(trackers: Trackers): Config {
  const raw = validConfig();
  const base = raw.repos.tasker;
  raw.repos = Object.fromEntries(
    Object.entries(trackers).map(([key, issueTracker]) => [
      key,
      {
        ...base,
        issueTracker: issueTracker.provider === "jira" ? issueTracker : { ...base.issueTracker, ...issueTracker },
      },
    ]),
  );
  return parseConfig(raw, {}, "/home/test");
}

// Returns a new configuration in which one role of one repo has the provider pi. The role keeps its effort. piConfig
// gives the keys of config that differ from their defaults.
export function withPiRole(
  config: Config,
  repoKey: string,
  role: AssistantRole,
  piConfig: Partial<PiConfig> = {},
): Config {
  const repo = config.repos[repoKey];
  const piRole = {
    provider: "pi" as const,
    model: "openrouter/auto",
    effort: repo.assistant[role].effort,
    config: PiConfigSchema.parse(piConfig),
  };
  return {
    ...config,
    repos: { ...config.repos, [repoKey]: { ...repo, assistant: { ...repo.assistant, [role]: piRole } } },
  };
}

// The raw assistant entry of a repo whose three roles have three providers. No role has the key config. A new object for
// each call, so a test can change it freely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mixedAssistant(): Record<string, any> {
  return {
    plan: { provider: "claude", model: "opus", effort: "high" },
    execute: { provider: "pi", model: "openrouter/auto", effort: "medium" },
    review: { provider: "codex", model: "gpt-5", effort: "high" },
  };
}

// The entry of mixedAssistant() after the loader filled in the defaults of config.
export function mixedAssistantWithDefaults() {
  const { plan, execute, review } = mixedAssistant();
  return {
    plan: { ...plan, config: {} },
    execute: { ...execute, config: { trustedExtensions: [], correctiveTurns: 1 } },
    review: { ...review, config: {} },
  };
}

// Returns a new configuration with a new assistant entry for one repo. assistant is the raw entry, and the loader
// parses it.
export function withAssistant(config: Config, repoKey: string, assistant: unknown): Config {
  const raw = validConfig();
  raw.repos.tasker.assistant = assistant;
  const parsed = parseConfig(raw, {}, "/home/test").repos.tasker.assistant;
  return { ...config, repos: { ...config.repos, [repoKey]: { ...config.repos[repoKey], assistant: parsed } } };
}

export type SessionProvider = "claude" | "pi" | "codex";

// The model and the effort of each session role. No two roles share a model or an effort, so a test finds a read of the
// wrong role.
const SESSION_ROLE_MODELS: Record<SessionRole, Record<SessionProvider, string> & { effort: string }> = {
  orchestrator: { claude: "opus", pi: "openai-codex/gpt-5", codex: "gpt-5", effort: "high" },
  "ticket-planner": { claude: "sonnet", pi: "openrouter/auto", codex: "gpt-5-codex", effort: "xhigh" },
  "spec-planner": { claude: "haiku", pi: "openai-codex/gpt-5-codex", codex: "gpt-5.1", effort: "max" },
  question: { claude: "claude-opus-5-5", pi: "openrouter/openai/gpt-5", codex: "gpt-5.1-codex", effort: "low" },
};

// The model of each subagent in an entry of a session role.
const SUBAGENT_MODELS: Record<SessionProvider, string> = {
  claude: "claude-sonnet-5-5",
  pi: "openrouter/anthropic/claude-sonnet-5",
  codex: "gpt-5-mini",
};

// The entry of a session role in the raw configuration, with each required key and without config. A new object for each
// call, so a test can change it freely.
export function sessionRole(role: SessionRole, provider: SessionProvider = "claude"): Record<string, unknown> {
  const subagent = () => ({ model: SUBAGENT_MODELS[provider], effort: "medium" });
  const issuePlanner = () => ({
    ...subagent(),
    subagents: { "issue-draft": subagent(), "issue-review": subagent(), "issue-post": subagent() },
  });
  const shared = () => ({ write: subagent(), opener: subagent(), reuse: subagent() });
  const ownKeys: Record<SessionRole, Record<string, unknown>> = {
    orchestrator: {
      maxTaskSubagents: 2,
      maxPlannerSubagents: 4,
      subagents: { "issue-planner": issuePlanner(), ...shared(), task: subagent() },
    },
    "ticket-planner": {
      maxPlannerSubagents: 5,
      subagents: {
        "issue-planner": issuePlanner(),
        ...shared(),
        "ticket-list": subagent(),
        "ticket-list-review": subagent(),
      },
    },
    "spec-planner": { subagents: shared() },
    question: {},
  };
  const { [provider]: model, effort } = SESSION_ROLE_MODELS[role];
  return { provider, model, effort, ...ownKeys[role] };
}

// The raw entry sessions with all four session roles. providers gives the provider of a role, and the default is claude.
export function completeSessions(
  providers: Partial<Record<SessionRole, SessionProvider>> = {},
): Record<SessionRole, Record<string, unknown>> {
  return {
    orchestrator: sessionRole("orchestrator", providers.orchestrator),
    "ticket-planner": sessionRole("ticket-planner", providers["ticket-planner"]),
    "spec-planner": sessionRole("spec-planner", providers["spec-planner"]),
    question: sessionRole("question", providers.question),
  };
}

// The error text of a start for the missing entries of these session roles, one line each.
export function missingEntries(repoKey: string, roles: readonly string[]): string {
  return roles
    .map((role) => `repos.${repoKey}.sessions.${role} is missing: add this entry to the configuration file\n`)
    .join("");
}

// The error text of a start whose values the loader refuses. Each issue starts with its path below the entry of the role.
export function refusedStartValues(repoKey: string, role: SessionRole, issues: readonly string[]): string {
  const lines = issues.map((issue) => `  - repos.${repoKey}.sessions.${role}.${issue}\n`);
  return `the start values of the role ${role} are not valid:\n${lines.join("")}`;
}

// Raw session roles after the loader filled in the defaults of config. The keys have the order of the output.
export function sessionsWithDefaults(
  sessions: Record<string, Record<string, unknown>>,
): Record<string, Record<string, unknown>> {
  return Object.fromEntries(
    Object.entries(sessions).map(([role, { provider, model, effort, ...ownKeys }]) => [
      role,
      {
        provider,
        model,
        effort,
        config: provider === "pi" ? { trustedExtensions: [], correctiveTurns: 1 } : {},
        ...ownKeys,
      },
    ]),
  );
}

// The loader error for a missing or unknown provider of an assistant role in the repo tasker.
export function providerIssue(role: string): string {
  return `repos.tasker.assistant.${role}.provider: Invalid option: expected one of "claude"|"pi"|"codex"`;
}

// A raw assistant entry in the old layout, with one provider for all roles. A new object for each call, so a test can
// change it freely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function oldAssistantLayout(): Record<string, any> {
  return {
    provider: "pi",
    models: {
      plan: { model: "openrouter/auto", effort: "high" },
      execute: { model: "openrouter/auto", effort: "medium" },
      review: { model: "openrouter/auto", effort: "high" },
    },
    trustedExtensions: ["builtin:codemode"],
    correctiveTurns: 2,
    account: "me",
  };
}

// The loader errors for oldAssistantLayout() in the repo tasker.
export const OLD_LAYOUT_ISSUES: readonly string[] = [
  "repos.tasker.assistant.plan: Invalid input: expected object, received undefined",
  "repos.tasker.assistant.execute: Invalid input: expected object, received undefined",
  "repos.tasker.assistant.review: Invalid input: expected object, received undefined",
  "repos.tasker.assistant.provider: unrecognized key",
  "repos.tasker.assistant.models: unrecognized key",
  "repos.tasker.assistant.trustedExtensions: unrecognized key",
  "repos.tasker.assistant.correctiveTurns: unrecognized key",
  "repos.tasker.assistant.account: unrecognized key",
];

// The message of the IssueKeyError that resolveIssueKey() throws for key with the
// configuration at configPath. It fails the test when the key resolves.
export function issueKeyErrorMessage(key: string, configPath: string): string {
  try {
    resolveIssueKey(key, loadConfig({ TASKER_CONFIG: configPath }));
  } catch (error) {
    if (!(error instanceof IssueKeyError)) throw error;
    return error.message;
  }
  return expect.fail(`the issue key ${key} resolves`);
}
