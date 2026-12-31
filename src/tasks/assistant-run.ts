import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { type PiConfig, PiConfigSchema } from "../assistant/pi/config.js";
import { claudeConfigDir, codexHome, piAgentDirs } from "../assistant/config-folders.js";
import {
  type AssistantEvent,
  type AssistantProvider,
  type AssistantRole,
  createAssistantProvider,
  createSessionProvider,
  type ContinuedSession,
  type RecordedSession,
  type RunInput,
  type RunOutcome,
  type SandboxLimits,
} from "../assistant/provider.js";
import { isSet, resolveConfigPath } from "../config/path.js";
import type { Config } from "../config/schema.js";
import { taskSessionsDir } from "../store/layout.js";
import type { Task, TaskStore } from "../store/store.js";
import { type AssistantSurface, type ReviewRange, vcsForRepo } from "../vcs/provider.js";

export type AssistantSessionRequest =
  { resume: false } | { resume: true; sessionId: string; recorded: ContinuedSession };

// The input that both entry points take.
export interface TaskRunRequest {
  config: Config;
  // Holds the run marker of the task and the values that a provider gives for a session.
  store: TaskStore;
  // The worktreePath of the task must be set.
  task: Task;
  session: AssistantSessionRequest;
  // The env of tasker, passed on unchanged.
  env: NodeJS.ProcessEnv;
  // The end of the approved quota window, in Unix seconds. Under overagePolicy "decline", the overage stop uses it.
  // Under "ask", the result step uses it through the prepared run.
  approvedResetsAt?: number;
}

export interface PlanModeRunRequest extends TaskRunRequest {
  role: "plan" | "review";
}

interface StartInput {
  prompt: string;
  reviewRange?: ReviewRange;
  readRange?: ReviewRange;
  jsonSchema?: Record<string, unknown>;
  checkAnswer?: RunInput["checkAnswer"];
  onEvent?: (event: AssistantEvent) => void;
  onSpawn?: (at: string) => void;
}

export interface ExecuteStartInput extends StartInput {
  // Replaces the execute deadline for this start. The caller gives the remaining time of the one deadline of all turns.
  timeoutMs?: number;
}

export interface PreparedExecuteRun {
  sessionId: string;
  session: RecordedSession;
  // The provider of the run. The result step asks it about a quota warning.
  provider: AssistantProvider;
  // The approved quota window of the request, for the result step.
  approvedResetsAt?: number;
  // The commit text for the prompt of the run. It holds the {{BASE_REF}} placeholder.
  executeCommitText: string;
  start(input: ExecuteStartInput): Promise<RunOutcome>;
}

export interface PreparedPlanModeRun {
  sessionId: string;
  session: RecordedSession;
  // The provider of the run. The result step asks it about a quota warning.
  provider: AssistantProvider;
  // The approved quota window of the request, for the result step.
  approvedResetsAt?: number;
  start(input: StartInput): Promise<RunOutcome>;
}

// The limits that each entry point gives its role.
interface RoleLimits {
  access: RunInput["access"];
  deniedCommands: readonly string[];
  deniedEditPaths: readonly string[];
  timeoutMs: number;
  sandbox?: SandboxLimits;
}

interface CommonRun {
  worktree: string;
  surface: AssistantSurface;
  sessionId: string;
  session: RecordedSession;
  // Whether the first run of this prepared run continues a session (--resume) or starts one (--session-id).
  resume: boolean;
  provider: AssistantProvider;
  approvedResetsAt?: number;
  run(limits: RoleLimits, input: StartInput, resume: boolean): Promise<RunOutcome>;
}

// The assistant surface of one configured repo.
function assistantSurfaceOf(config: Config, repoKey: string, env: NodeJS.ProcessEnv): AssistantSurface {
  const { vcs, ctx } = vcsForRepo(config, repoKey, env);
  return vcs.assistantSurface(ctx);
}

// The one home of the steps that both entry points share. Neither entry point repeats one of them.
function prepareCommonRun(req: TaskRunRequest, role: AssistantRole): CommonRun {
  const { config, store, task, env, session: request } = req;
  const worktree = task.worktreePath;
  if (worktree === null) throw new Error(`task ${task.id} has no worktree`);
  // A continued session keeps the provider and effort that it recorded, also after the configuration changed.
  // Its provider picks the model of the run. The session keeps the recorded model.
  const resume = request.resume;
  const selected = request.resume
    ? createSessionProvider(request.recorded)
    : createAssistantProvider(config.repos[task.repoKey], role);
  const sessionId = request.resume ? request.sessionId : randomUUID();
  // A role with another provider has no pi key. A continued pi session of that role then gets the defaults: no more
  // trusted extensions and one corrective turn. The other providers ignore both values.
  const configured = config.repos[task.repoKey].assistant[role];
  const piConfig: PiConfig = configured.provider === "pi" ? configured.config : PiConfigSchema.parse({});
  const configuredExtensions = piConfig.trustedExtensions;
  const sessionTrustedExtensions = request.resume ? request.recorded.trustedExtensions : [...configuredExtensions];
  const trustedExtensions: readonly string[] = request.resume
    ? [...new Set([...request.recorded.trustedExtensions, ...configuredExtensions])]
    : configuredExtensions;
  return {
    worktree,
    surface: assistantSurfaceOf(config, task.repoKey, env),
    sessionId,
    session: {
      provider: selected.provider.id,
      model: request.resume ? request.recorded.model : selected.model,
      effort: selected.effort,
      trustedExtensions: sessionTrustedExtensions,
    },
    resume,
    provider: selected.provider,
    approvedResetsAt: req.approvedResetsAt,
    async run(limits, input, resume) {
      const sessionDir = taskSessionsDir(config.dataRoot, task);
      mkdirSync(sessionDir, { recursive: true });
      const outcome = await selected.provider.run({
        ...limits,
        role,
        cwd: worktree,
        // The child-env filter of the provider is the one home of the env rule. Nothing is removed here.
        env,
        prompt: input.prompt,
        reviewRange: input.reviewRange,
        readRange: input.readRange,
        jsonSchema: input.jsonSchema,
        checkAnswer: input.checkAnswer,
        correctiveTurns: piConfig.correctiveTurns,
        sessionId,
        resume,
        providerSessionId: store.providerSessionId(task.id, sessionId),
        usageTotal: store.sessionUsageTotal(task.id, sessionId),
        onProviderSessionId: (id) => store.setProviderSessionId(task.id, sessionId, id),
        onUsageTotal: (total) => store.setSessionUsageTotal(task.id, sessionId, total),
        model: selected.model,
        effort: selected.effort,
        trustedExtensions,
        sessionDir,
        // Under "ask", the caller handles paid usage, so the run has no overage stop.
        overageStop:
          config.repos[task.repoKey].overagePolicy === "decline"
            ? { approvedResetsAt: req.approvedResetsAt }
            : undefined,
        onSpawn: (pid) => {
          input.onSpawn?.(new Date().toISOString());
          store.setRunChildPid(task.id, pid);
        },
        // The record is written while the run is live, so a reader sees a fresh reset time during a long run.
        // The transcript comes first, because the provider drops a listener error and a throw skips the rest.
        onEvent: (event) => {
          input.onEvent?.(event);
          if (selected.provider.isQuotaEvent(event)) {
            store.recordQuotaEvent(task.repoKey, selected.provider.id, event);
          }
        },
      });
      if (outcome.reportedModel !== undefined) {
        try {
          store.setSessionReportedModel(task.id, sessionId, outcome.reportedModel);
        } catch {
          // A failed write does not stop the run.
        }
      }
      return outcome;
    },
  };
}

// The denied commands of the shell of the plan and review roles that do not come from the version control.
// herdr holds the sessions of the user. A session that can send input to the pane of another session
// can approve the permission prompts of that session.
const PLAN_MODE_DENIED_COMMANDS: readonly string[] = ["herdr"];

// The one home of the sandbox of a task run: its role write paths, the shared version control folder,
// and the read deny list of each configured repo.
async function taskSandbox(req: TaskRunRequest, common: CommonRun, review = false): Promise<SandboxLimits> {
  const { surface, worktree } = common;
  const sharedFolder = await surface.sharedFolder(worktree);
  return {
    // Reviews never write repository data, so they do not need the execute write-path lookup.
    allowWrite: review ? [] : await surface.sandboxWritePaths(worktree),
    denyRead: sandboxReadDenyPaths({
      env: req.env,
      // The shared steps already built the surface of the task repo, so only the other repos get a new one.
      repos: Object.keys(req.config.repos).map((key) =>
        key === req.task.repoKey ? surface : assistantSurfaceOf(req.config, key, req.env),
      ),
    }),
    trackedPaths: (paths) => surface.trackedPaths(worktree, paths),
    sharedFolder,
  };
}

// Prepares the run of the assistant of a task in the plan or review role. The roles share one entry
// point, but review also gives the provider the pinned range and uses no repository write paths.
// The caller must move the task into a spawning state before start().
// The caller must record sessionId and session before start().
export async function prepareTaskPlanModeRun(req: PlanModeRunRequest): Promise<PreparedPlanModeRun> {
  const common = prepareCommonRun(req, req.role);
  const limits: RoleLimits = {
    access: "read-only",
    deniedCommands: [...common.surface.deniedCommands, ...PLAN_MODE_DENIED_COMMANDS],
    deniedEditPaths: [],
    timeoutMs: req.config.limits.planTimeoutMin * 60_000,
    sandbox: await taskSandbox(req, common, req.role === "review"),
  };
  return {
    sessionId: common.sessionId,
    session: common.session,
    provider: common.provider,
    approvedResetsAt: common.approvedResetsAt,
    start: (input) => common.run(limits, input, common.resume),
  };
}

// Prepares the run of the assistant of a task in the execute role. This role does steps that the plan
// and review roles do not do: the denied edit paths and the commit text.
// The caller must move the task into a spawning state before start().
// The caller must record sessionId and session before start().
// The caller must replace {{BASE_REF}} in executeCommitText before it puts the text in the prompt.
// The caller gives timeoutMs to each start as the remaining time of one deadline for all turns.
export async function prepareTaskExecuteRun(req: TaskRunRequest): Promise<PreparedExecuteRun> {
  const common = prepareCommonRun(req, "execute");
  const { surface, worktree: wt } = common;
  const sandbox = await taskSandbox(req, common);
  const clone = sandbox.sharedFolder;
  // One prepared run serves every turn of a session. The first start of a new session starts it.
  // Each later start continues it.
  let resume = common.resume;
  const limits: RoleLimits = {
    access: "workspace-write",
    deniedCommands: surface.deniedCommands,
    deniedEditPaths: [`${wt}/.git`, `${wt}/.git/**`, `${clone}/**`],
    timeoutMs: req.config.limits.executeTimeoutMin * 60_000,
    sandbox,
  };
  return {
    sessionId: common.sessionId,
    session: common.session,
    provider: common.provider,
    approvedResetsAt: common.approvedResetsAt,
    executeCommitText: surface.executeCommitText,
    start: (input) => {
      const outcome = common.run({ ...limits, timeoutMs: input.timeoutMs ?? limits.timeoutMs }, input, resume);
      resume = true;
      return outcome;
    },
  };
}

// The paths that one configured repo gives for the read deny list. AssistantSurface has both fields.
export interface RepoReadDenyPaths {
  denyReadPaths: readonly string[];
  publishTokensPath: string;
}

// The one home of the read deny list of the sandboxed shell of each role. No other code builds a part of it.
// The list covers every configured repo, because with the key of any repo the shell can push to that repo.
// Each entry goes in only when the variables that it needs are set. Every value comes from env, never from
// the home folder of the host. A path that does not exist still goes in the list.
export function sandboxReadDenyPaths(o: { env: NodeJS.ProcessEnv; repos: readonly RepoReadDenyPaths[] }): string[] {
  const { env, repos } = o;
  const home = isSet(env.HOME) ? env.HOME : undefined;
  const absolute = (paths: readonly string[]) => paths.map((path) => resolve(path));
  const fromEnv: string[] = [];
  if (home) fromEnv.push(join(home, ".ssh"));
  if (isSet(env.GH_CONFIG_DIR)) fromEnv.push(env.GH_CONFIG_DIR);
  else if (isSet(env.XDG_CONFIG_HOME)) fromEnv.push(join(env.XDG_CONFIG_HOME, "gh"));
  else if (home) fromEnv.push(join(home, ".config", "gh"));
  if (home) fromEnv.push(join(home, ".git-credentials"), join(home, ".netrc"), join(home, ".config", "acli"));
  const claudeDir = claudeConfigDir(env);
  if (claudeDir !== undefined) fromEnv.push(join(claudeDir, ".credentials.json"));
  const codexDir = codexHome(env);
  if (codexDir !== undefined) fromEnv.push(join(codexDir, "auth.json"));
  const piFolders = piAgentDirs(env).filter(isAbsolute);
  const piPaths = absolute(
    piFolders.flatMap((folder) => [
      join(folder, "auth.json"),
      join(folder, "mcp-auth.json"),
      join(folder, "models.json"),
    ]),
  );
  fromEnv.push(...new Set(piPaths));
  // resolveConfigPath() reads its homedir argument only when TASKER_CONFIG and XDG_CONFIG_HOME are
  // unset, and the default of that argument is the home folder of the host. So the entry goes in
  // only when the env names the file or a folder for it, and the call never passes undefined.
  const configFile =
    isSet(env.TASKER_CONFIG) || isSet(env.XDG_CONFIG_HOME) || home !== undefined
      ? [resolveConfigPath(env, home ?? "")]
      : [];
  // The shell runs in the worktree, so a relative path from the env would name a different file there.
  return [
    ...repos.flatMap((repo) => repo.denyReadPaths),
    ...absolute(fromEnv),
    ...repos.map((repo) => repo.publishTokensPath),
    ...absolute(configFile),
  ];
}
