import { ASSISTANT_ROLES, type ASSISTANT_PROVIDER_IDS, type Config, type RepoConfig } from "../config/schema.js";
import type { ReviewRange } from "../vcs/provider.js";
import { groupById } from "../config/repo-groups.js";
import type { Check } from "../doctor/check.js";
import { createClaudeCodeProvider } from "./claude-code/provider.js";
import { createCodexProvider } from "./codex/provider.js";
import { createPiProvider } from "./pi/provider.js";

// The id of an assistant: the value of assistant.<role>.provider and of sessions.<role>.provider. The type does not
// come from RepoConfig, because the schema uses it, and the schema type would then be circular.
export type AssistantProviderId = (typeof ASSISTANT_PROVIDER_IDS)[number];
export type AssistantRole = (typeof ASSISTANT_ROLES)[number];
export type Effort = RepoConfig["assistant"]["plan"]["effort"];

// The result of the check of an answer. Each problem has the form "<path>: <message>".
export type AnswerCheck = { ok: true } | { ok: false; problems: string[] };

export interface SandboxLimits {
  allowWrite: string[];
  denyRead: string[];
  // The subset of paths (relative to cwd) that the version control tracks, from one call.
  // The caller builds it from vcs.assistantSurface(ctx).trackedPaths.
  trackedPaths: (paths: readonly string[]) => Promise<string[]>;
  // The absolute path of the folder that the workspaces of the clone share.
  // The caller fills it from vcs.assistantSurface(ctx).sharedFolder(cwd).
  sharedFolder: string;
}

// What the provider removed after a sandboxed run: relative paths, sorted, or the error. For pi it holds only the error of a failed removal of the temp folder of the start.
export type SandboxCleanup = { removed: string[] } | { error: string };

export interface OverageStop {
  approvedResetsAt?: number;
}

// One parsed event of the stream of the assistant.
export type AssistantEvent = Record<string, unknown>;

export interface PermissionDenial {
  tool: string;
  input: unknown;
}

export interface RunInput {
  // The role of the run in the configuration of the repo.
  role: AssistantRole;
  // Tasker makes the session id before the run. A provider never makes one.
  sessionId: string;
  // Whether the run continues the session. A continued run can also need providerSessionId and usageTotal.
  resume: boolean;
  // The values that a provider gives for a session. A provider with no such value ignores all four.
  // The id that the provider gave in an earlier run, for a continued run.
  providerSessionId?: string;
  // The last usage total that the provider gave for the session, for a continued run.
  usageTotal?: TokenUsage;
  // Called with the id that the provider gives for the session. The provider drops a throw.
  onProviderSessionId?: (id: string) => void;
  // Called with each new usage total that the provider gives for the session. The provider drops a throw.
  onUsageTotal?: (total: TokenUsage) => void;
  // Goes to stdin, never to argv.
  prompt: string;
  // Set only for an automated review. It pins the repository evidence to two commit objects.
  reviewRange?: ReviewRange;
  // Set only for a refine run. It is the captured range that the run can read with no shell. Only the pi provider
  // uses it. It changes no network, tool list or sandbox of the other providers.
  readRange?: ReviewRange;
  cwd: string;
  // The provider removes from env what its child must not see.
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
  // Belongs to tasker.
  sessionDir: string;
  jsonSchema?: Record<string, unknown>;
  // The check that the caller runs on the answer after the run. A provider with no corrective turns ignores it.
  checkAnswer?: (output: unknown) => AnswerCheck;
  // The most corrective turns that a provider starts in one run. A provider with no corrective turns ignores it.
  correctiveTurns: number;
  // Whether the edit tools can change files of the worktree.
  access: "read-only" | "workspace-write";
  // Each entry is the leading words of a shell command that the assistant must not run, for example "git push".
  deniedCommands: readonly string[];
  // Each entry is an absolute path that the edit tools must not change. An entry that ends in /** covers each path under it.
  deniedEditPaths: readonly string[];
  // Extension keys that this session trusts.
  trustedExtensions: readonly string[];
  // No fallback to a shell with no sandbox. The network stays open.
  sandbox?: SandboxLimits;
  model: string;
  effort: Effort;
  // Set only under overagePolicy: "decline".
  overageStop?: OverageStop;
  onEvent?: (event: AssistantEvent) => void;
  onSpawn?: (pid: number) => void;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
}

// "unavailable" when the provider has no usage data. Never zeros in that case.
export type Usage = TokenUsage | "unavailable";

interface OutcomeBase {
  sessionId: string;
  events: AssistantEvent[];
  permissionDenials: PermissionDenial[];
  usage: Usage;
  transcriptPath?: string;
  reportedModel?: string;
  // Only a sandboxed run that got to the spawn step sets it. For pi, it holds only the error of the removal of the temp folder of the start.
  sandboxCleanup?: SandboxCleanup;
}

export type RunOutcome =
  | (OutcomeBase & { kind: "success"; structuredOutput?: unknown })
  | (OutcomeBase & { kind: "failure"; exitCode: number | null; signal: NodeJS.Signals | null; reason: string })
  | (OutcomeBase & { kind: "timeout" })
  | (OutcomeBase & { kind: "quota"; resetsAt?: number; cause: "rate_limit" | "overage" })
  | (OutcomeBase & { kind: "interrupted"; signal: NodeJS.Signals });

// A run that passed quotaApprovalThreshold. resetsAt is the end of the quota window, in Unix seconds.
export interface QuotaApprovalWarning {
  utilization: number;
  resetsAt?: number;
}

export interface ModelChoice {
  model: string;
  effort: Effort;
}

// The provider of a session, with the model and the effort of that session.
export interface SelectedAssistant extends ModelChoice {
  provider: AssistantProvider;
}

// What a session recorded when it started.
export interface RecordedSession extends ModelChoice {
  provider: AssistantProviderId;
  trustedExtensions: string[];
}

// A session that a command continues: what it recorded when it started, and the first model that its provider reported.
export interface ContinuedSession extends RecordedSession {
  reportedModel?: string;
}

/**
 * An assistant: the coding-agent program that tasker starts in the worktree of a task, to plan,
 * to execute and to review. A command gets a provider from createAssistantProvider() or
 * createSessionProvider() and never imports a provider module.
 *
 * Refuse, never drop: a provider that cannot enforce a limit of a run (access, deniedCommands,
 * deniedEditPaths or sandbox) gives a "failure" outcome before the spawn. It never runs with
 * less confinement than tasker asked for. One exception: for codex, the provider writes no rule
 * for deniedCommands and does not refuse a run because the list is not empty. The sandbox is the only limit, and it
 * does not block every entry (for example git push over https stays open).
 */
export interface AssistantProvider {
  readonly id: AssistantProviderId;
  // Starts or continues one session. It never throws for a failed run.
  run(input: RunInput): Promise<RunOutcome>;
  // tasker doctor calls it once with the model of each role that uses the provider. A model can come more than once.
  // [] is permitted, and it gives no check.
  doctorChecks(models: readonly string[]): Check[];
  // Checks for a continued session that runs on a recorded model, not on the configured model.
  modelChecks(model: string): Check[];
  // The model that a continued session runs on. A provider that does not run a continued session on a reported model gives session.model.
  continuedModel(session: { model: string; reportedModel?: string }): string;
  // The checks beyond modelChecks() for a continued session that runs on a model other than its recorded model. [] is permitted.
  reportedModelChecks(recordedModel: string, model: string): Check[];
  // Whether the run passed quotaApprovalThreshold. Only the provider can read its own stream.
  detectQuotaApprovalWarning(outcome: RunOutcome, threshold: number): QuotaApprovalWarning | undefined;
  // Whether the event is a quota event that tasker records for the repo. Only the provider can read its own stream.
  isQuotaEvent(event: AssistantEvent): boolean;
  // Whether the warning is for a quota window that the user already approved.
  shouldSuppressQuotaApprovalPause(warning: QuotaApprovalWarning, approvedResetsAt: number | undefined): boolean;
}

// The one switch on the provider id.
function providerFor(id: AssistantProviderId): AssistantProvider {
  switch (id) {
    case "claude":
      return createClaudeCodeProvider();
    case "codex":
      return createCodexProvider();
    case "pi":
      return createPiProvider();
  }
}

// The only place that picks the provider of a new session. It reads the provider, the
// model and the effort of assistant.<role>.
export function createAssistantProvider(repo: Pick<RepoConfig, "assistant">, role: AssistantRole): SelectedAssistant {
  const { provider, model, effort } = repo.assistant[role];
  return { provider: providerFor(provider), model, effort };
}

// Picks the provider of a continued session from what the session recorded when it started.
// A continued session keeps its provider and effort, also after the configuration changed. Its provider picks its model.
export function createSessionProvider(recorded: ContinuedSession): SelectedAssistant {
  const { provider, effort } = recorded;
  const selected = providerFor(provider);
  return { provider: selected, model: selected.continuedModel(recorded), effort };
}

// The doctor checks of the assistant providers that the configuration uses. It groups the roles of
// all repos by provider id with groupById(), and calls doctorChecks() once for each id with the models of
// its roles. A configuration with no repo gives [].
export function assistantDoctorChecks(config: Config): Check[] {
  const roles = Object.values(config.repos).flatMap(({ assistant }) => ASSISTANT_ROLES.map((role) => assistant[role]));
  return groupById(roles, ({ provider }) => provider).flatMap(([id, group]) =>
    providerFor(id).doctorChecks(group.map(({ model }) => model)),
  );
}
