import { isAbsolute } from "node:path";
import { z } from "zod";
import { ALLOWED_ENV_NAMES } from "./allowed-env-names.js";
import { vcsConfigSchema } from "../vcs/config-schema.js";
import { LOCAL_PREFIX } from "../vcs/local-branch.js";
import { expandPath } from "./expand.js";
import { isObject } from "../object.js";
import { errorMessage } from "../error-message.js";
import { problemLines } from "../problem-lines.js";
import { modelIssue } from "../assistant/models.js";
import { PiConfigSchema } from "../assistant/pi/config.js";
import type { AssistantProviderId } from "../assistant/provider.js";
import { formatIssues } from "../zod-issues.js";
import { asciiFold } from "../ascii-fold.js";
import { JIRA_PROJECT, SITE_LABEL } from "../issue-key/short-ref.js";

const positive = z.number().positive();

const LimitsSchema = z.strictObject({
  bootstrapTimeoutMin: positive.describe("Minutes that the bootstrap phase can run."),
  verifyTimeoutMin: positive.describe("Minutes that the verify phase can run."),
  planTimeoutMin: positive.default(30).describe("Minutes that the plan phase or a review run can run."),
  executeTimeoutMin: positive.default(90).describe("Minutes that the execute phase can run."),
});

const nonEmpty = z.string().min(1);

const EnvNameSchema = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "must be an environment variable name")
  .refine((name) => !name.startsWith("TASKER_"), {
    message: "must not start with TASKER_: a TASKER_ variable is tasker's own and is never handed to a phase",
  })
  .refine((name) => !ALLOWED_ENV_NAMES.includes(name), {
    message: "must not be a name every phase already receives (such as HOME); remove it from env",
  });

const VerifySchema = z.strictObject({
  commands: z
    .array(nonEmpty)
    .min(1)
    .describe("Commands that tasker runs for verification, in order. The list cannot be empty."),
  env: z
    .array(EnvNameSchema)
    .default([])
    .describe(
      "Environment variable names that tasker passes to verify commands. Names must match `^[A-Za-z_][A-Za-z0-9_]*$`, must not start with `TASKER_`, and must not name variables every phase already receives, such as `HOME`.",
    ),
});

const BootstrapSchema = z.strictObject({
  commands: z.array(z.string()).default([]).describe("Commands that tasker runs during bootstrap, in order."),
  env: z
    .array(EnvNameSchema)
    .default([])
    .describe(
      "Environment variable names that tasker passes to bootstrap commands. Names must match `^[A-Za-z_][A-Za-z0-9_]*$`, must not start with `TASKER_`, and must not name variables every phase already receives, such as `HOME`.",
    ),
});

const ForgeSchema = z.strictObject({
  provider: z.literal("github").describe("The kind of forge."),
  account: nonEmpty.describe("The account to use."),
  mergeMethod: z.enum(["merge", "squash", "rebase"]).default("merge").describe("How to merge a pull request."),
  draftPr: z.boolean().default(false).describe("Whether tasker creates a pull request as a draft."),
});

const BoardSchema = z.strictObject({
  owner: nonEmpty.describe("The account or organization that owns the board."),
  number: z.number().int().positive().describe("The number of the GitHub Projects board."),
  field: nonEmpty.default("Status").describe("The single-select field that holds the board status."),
  inProgress: nonEmpty.optional().describe("The board option that tasker selects at start."),
  done: nonEmpty.optional().describe("The board option that tasker selects at finish."),
  abort: nonEmpty.optional().describe("The board option that tasker selects at abort."),
});

export const VCS_PROVIDER_IDS = ["git"] as const; // the vcs.provider enum
export type VcsProviderId = (typeof VCS_PROVIDER_IDS)[number];

function vcsBranch<P extends VcsProviderId>(provider: P) {
  return z.strictObject({
    provider: z.literal(provider).describe('The kind of version control. "git" is the only permitted value.').meta({
      effectiveDefault: "git",
      required: false,
    }),
    config: vcsConfigSchema(provider)
      .default({})
      .describe("The configuration of the provider.")
      .meta({ effectiveDefault: {} }),
  });
}

// The preprocess only fills in the default provider on a copy. It never adds an issue and never changes raw.
const VcsSchema = z.preprocess(
  (value) => (isObject(value) && value.provider === undefined ? { ...value, provider: "git" } : value),
  z.discriminatedUnion("provider", [vcsBranch("git")]),
);

const nonEmptyList = z.array(nonEmpty).min(1);

const MatchSchema = z
  .strictObject({
    labels: nonEmptyList.optional().describe("Labels that an issue must have to match."),
    components: nonEmptyList.optional().describe("Components that an issue must have to match."),
  })
  .superRefine((match, ctx) => {
    if (match.labels === undefined && match.components === undefined) {
      ctx.addIssue({ code: "custom", message: "must name labels or components" });
    }
  });

const IssueTrackerSchema = z.strictObject({
  provider: z
    .enum(["github", "jira"])
    .describe(
      "The kind of tracker. A provider is required without `tracker`, and it must be absent when `tracker` is set.",
    )
    .meta({ required: false }),
  project: nonEmpty
    .optional()
    .describe(
      "The project of the tracker. If it is absent, tasker uses the repo key. For Jira, a set project must be a Jira project key such as PROJ. If the repo key is not a Jira project key, Jira requires a project.",
    ),
  match: MatchSchema.optional().describe(
    "Issue fields that tasker uses to match an issue to this repo. Set `labels` or `components`.",
  ),
  site: nonEmpty
    .transform(asciiFold)
    .optional()
    .describe(
      "The site of the tracker. ASCII uppercase letters fold to lowercase. Jira requires a bare host name with a dot, such as example.atlassian.net.",
    ),
  board: BoardSchema.optional().describe("The GitHub Projects board that tasker updates."),
  tracker: nonEmpty.optional().describe("The name of an entry under trackers."),
  account: nonEmpty
    .optional()
    .describe("The account that tasker uses for the tracker. GitHub requires it, and Jira refuses it.")
    .meta({ provider: "github" }),
  baseBranchFieldName: nonEmpty
    .optional()
    .describe("For Jira, the custom field that holds an issue's base branch.")
    .meta({ provider: "jira" }),
  apiToken: nonEmpty
    .optional()
    .describe("For Jira, the API token used to look up the base branch field id.")
    .meta({ provider: "jira" }),
  email: nonEmpty
    .optional()
    .describe("For Jira, the email address of the API token account.")
    .meta({ provider: "jira" }),
  updateOnStart: z
    .boolean()
    .default(false)
    .describe("Whether tasker assigns the issue and marks it in progress at start."),
  assignee: nonEmpty.default("@me").describe("The account that tasker assigns the issue to. GitHub refuses commas."),
  inProgressLabel: nonEmpty
    .optional()
    .describe(
      "For GitHub, the label that tasker adds and checks for at start. GitHub refuses commas, and Jira refuses this field.",
    )
    .meta({ provider: "github" }),
  inProgressStatus: nonEmpty
    .optional()
    .describe("For Jira, the status that tasker moves the issue to at start.")
    .meta({ provider: "jira" }),
  updateOnFinish: z
    .boolean()
    .default(false)
    .describe("Whether tasker marks the issue done after it removes the worktree and branch."),
  doneLabel: nonEmpty
    .optional()
    .describe(
      "For GitHub, the label that tasker adds when it finishes the issue. GitHub refuses commas, and Jira refuses this field.",
    )
    .meta({ provider: "github" }),
  doneStatus: nonEmpty
    .optional()
    .describe(
      "For Jira, the status that tasker moves the issue to when it finishes. The configuration loads without this key. If `updateOnFinish` is true and this key is missing, doctor warns, and the done write of `tasker task finish` fails and only warns.",
    )
    .meta({ provider: "jira" }),
  abortStatus: nonEmpty
    .optional()
    .describe("For Jira, the status that tasker moves the issue to when it aborts. GitHub refuses this field.")
    .meta({ provider: "jira" }),
  reviewStatus: nonEmpty
    .optional()
    .describe(
      "For Jira, the status that tasker task open-pr moves the issue to after it records the PR. GitHub refuses this field.",
    )
    .meta({ provider: "jira" }),
  reviewLabel: nonEmpty
    .optional()
    .describe(
      "For GitHub, the label that tasker task open-pr adds after it records the PR. GitHub refuses commas, and Jira refuses this field.",
    )
    .meta({ provider: "github" }),
});

const TrackerDefinitionSchema = IssueTrackerSchema.omit({ project: true, tracker: true, match: true })
  .extend({
    provider: z.enum(["github", "jira"]).describe("The kind of tracker.").meta({ required: true }),
  })
  .strict()
  .describe("A named issue tracker definition that repos share.");

// The ids of the assistant providers, in the order of the error for an unknown provider.
export const ASSISTANT_PROVIDER_IDS = ["claude", "pi", "codex"] as const;

const AssistantProviderSchema = z.enum(ASSISTANT_PROVIDER_IDS);
const AssistantEffortSchema = z.enum(["low", "medium", "high"]);

// The efforts of an assistant role, in the order of the error for an unknown effort.
export const ASSISTANT_EFFORTS = AssistantEffortSchema.options;

// The config of a provider that has no key of its own.
const NoConfigSchema = z.strictObject({});

// The schema of a model of the provider.
function modelOf(provider: AssistantProviderId) {
  return nonEmpty.superRefine((model, ctx) => {
    const message = model === "" ? undefined : modelIssue(provider, model);
    if (message !== undefined) ctx.addIssue({ code: "custom", message });
  });
}

// The form of an assistant role with one provider. config is the schema of the keys that only this provider has.
function roleForm<P extends AssistantProviderId, C extends z.ZodType>(provider: P, config: C) {
  return z.strictObject({
    provider: z.literal(provider).describe("The assistant that runs this role."),
    model: modelOf(provider).describe(
      "The model to use for this assistant role. It must be a model of the provider of the role.",
    ),
    effort: AssistantEffortSchema.describe("The effort level to use for this assistant role."),
    config: config.describe("The configuration keys of the provider of the role. Only pi has keys."),
  });
}

// The keys of a role without the rules of a provider.
const RoleBesideProviderSchema = z.strictObject({
  provider: z.unknown().optional(),
  model: nonEmpty,
  effort: AssistantEffortSchema,
  config: z.unknown().optional(),
});

// With a missing or unknown provider, the union gives only the error of provider. This check adds the other errors of
// the role, so the loader reports every error in one run. It adds no error for config or for the form of a model,
// because these rules depend on the provider. beside is the schema of the keys without these rules. role is raw input.
function checkBesideProvider(provider: z.ZodType, beside: z.ZodType) {
  return (role: unknown, ctx: z.RefinementCtx): void => {
    if (!isObject(role) || provider.safeParse(role.provider).success) return;
    for (const issue of beside.safeParse(role).error?.issues ?? []) ctx.addIssue({ ...issue });
  };
}

// The error of a union of the forms of a role, for a missing or unknown provider.
function providerError(ids: readonly AssistantProviderId[]) {
  const message = `Invalid option: expected one of ${ids.map((id) => JSON.stringify(id)).join("|")}`;
  return (issue: { code?: string }) => (issue.code === "invalid_union" ? message : undefined);
}

const RoleSchema = z
  .discriminatedUnion(
    "provider",
    [
      roleForm("claude", NoConfigSchema.prefault({})),
      roleForm("pi", PiConfigSchema.prefault({})),
      roleForm("codex", NoConfigSchema.prefault({})),
    ],
    { error: providerError(ASSISTANT_PROVIDER_IDS) },
  )
  .superRefine(checkBesideProvider(AssistantProviderSchema, RoleBesideProviderSchema), { when: () => true });

const AssistantSchema = z.strictObject({
  plan: RoleSchema.describe("The provider, the model, the effort and the configuration of plan sessions."),
  execute: RoleSchema.describe("The provider, the model, the effort and the configuration of execute sessions."),
  review: RoleSchema.describe("The provider, the model, the effort and the configuration of review sessions."),
});

// The assistant roles, in the order of the report of tasker model.
export const ASSISTANT_ROLES = AssistantSchema.keyof().options;

// Each id is also the kind that herdr gives in herdr agent start --kind.
export const SESSION_PROVIDER_IDS = ["claude", "pi", "codex"] as const;

export type SessionProviderId = (typeof SESSION_PROVIDER_IDS)[number];

const SessionEffortSchema = z.enum(["low", "medium", "high", "xhigh", "max"]);

// The efforts of a session role and of its subagents. They hold each effort of an assistant role.
export const SESSION_EFFORTS = SessionEffortSchema.options;

const limit = z.number().int().positive();

// The keys of each subagent entry. A subagent runs under the provider of its role, so it has no provider and no config.
function subagentShape(model: typeof nonEmpty) {
  return {
    model: model.describe("The model to use for this subagent. It must be a model of the provider of its role."),
    effort: SessionEffortSchema.describe("The effort level to use for this subagent."),
  };
}

function subagent(model: typeof nonEmpty, description: string) {
  return z.strictObject(subagentShape(model)).describe(description);
}

function issuePlanner(model: typeof nonEmpty) {
  return z
    .strictObject({
      ...subagentShape(model),
      subagents: z
        .strictObject({
          "issue-draft": subagent(model, "The model and the effort of draft subagents, which draft an issue."),
          "issue-review": subagent(model, "The model and the effort of review subagents, which review a draft."),
          "issue-post": subagent(model, "The model and the effort of post subagents, which post an approved issue."),
        })
        .describe("The subagents that a planner subagent starts."),
    })
    .describe(
      "The model and the effort of planner subagents, which this role starts for each item of planning work, and of their own subagents.",
    );
}

// The subagents of each role that owns a question pane.
function paneSubagents(model: typeof nonEmpty) {
  return {
    write: subagent(model, "The model and the effort of write subagents, which run approved changes."),
    opener: subagent(
      model,
      "The model and the effort of opener subagents, which open a question pane and start its question session.",
    ),
    reuse: subagent(
      model,
      "The model and the effort of reuse subagents, which clear the question session of a question pane and send it the next question.",
    ),
  };
}

const SUBAGENTS_DESCRIPTION = "The model and the effort of each subagent of this role. Each entry is required.";

function maxPlannerSubagents(role: string) {
  return limit.describe(
    `The highest count of planner subagents of one ${role} that run at the same time. A whole number above 0.`,
  );
}

function orchestratorKeys(model: typeof nonEmpty) {
  return {
    maxTaskSubagents: limit.describe(
      "The highest count of task subagents of one orchestrator that run at the same time. A whole number above 0.",
    ),
    maxPlannerSubagents: maxPlannerSubagents("orchestrator"),
    subagents: z
      .strictObject({
        "issue-planner": issuePlanner(model),
        ...paneSubagents(model),
        task: subagent(
          model,
          "The model and the effort of task subagents, which this role starts for each ticket and for each task change.",
        ),
      })
      .describe(SUBAGENTS_DESCRIPTION),
  };
}

function ticketPlannerKeys(model: typeof nonEmpty) {
  return {
    maxPlannerSubagents: maxPlannerSubagents("ticket planner"),
    subagents: z
      .strictObject({
        "issue-planner": issuePlanner(model),
        ...paneSubagents(model),
        "ticket-list": subagent(model, "The model and the effort of ticket list subagents, which make a ticket list."),
        "ticket-list-review": subagent(
          model,
          "The model and the effort of ticket list review subagents, which review a ticket list.",
        ),
      })
      .describe(SUBAGENTS_DESCRIPTION),
  };
}

function specPlannerKeys(model: typeof nonEmpty) {
  return { subagents: z.strictObject(paneSubagents(model)).describe(SUBAGENTS_DESCRIPTION) };
}

// The limits and the subagents of each session role, for a schema of a model.
const SESSION_ROLE_KEYS = {
  orchestrator: orchestratorKeys,
  "ticket-planner": ticketPlannerKeys,
  "spec-planner": specPlannerKeys,
  question: () => ({}),
};

// The schema of a session role. ownKeys gives the limits and the subagents of the role for a schema of a model.
function sessionRole<S extends z.ZodRawShape>(ownKeys: (model: typeof nonEmpty) => S) {
  const form = <P extends SessionProviderId, C extends z.ZodType>(provider: P, config: C) =>
    z.strictObject({
      provider: z.literal(provider).describe("The assistant that runs this role and its subagents."),
      model: modelOf(provider).describe(
        "The model to use for this session role. It must be a model of the provider of the role.",
      ),
      effort: SessionEffortSchema.describe("The effort level to use for this session role."),
      config: config.describe(
        "The configuration keys of the provider of the role. Only pi has keys. They have no effect on a session role yet.",
      ),
      ...ownKeys(modelOf(provider)),
    });
  const besideProvider = z.strictObject({
    provider: z.unknown().optional(),
    model: nonEmpty,
    effort: SessionEffortSchema,
    config: z.unknown().optional(),
    ...ownKeys(nonEmpty),
  });
  return z
    .discriminatedUnion(
      "provider",
      [
        form("claude", NoConfigSchema.prefault({})),
        form("pi", PiConfigSchema.prefault({})),
        form("codex", NoConfigSchema.prefault({})),
      ],
      { error: providerError(SESSION_PROVIDER_IDS) },
    )
    .superRefine(checkBesideProvider(z.enum(SESSION_PROVIDER_IDS), besideProvider), { when: () => true });
}

const SessionsSchema = z.strictObject({
  orchestrator: sessionRole(SESSION_ROLE_KEYS.orchestrator)
    .optional()
    .describe("The provider, the model, the effort, the limits and the subagents of orchestrator sessions."),
  "ticket-planner": sessionRole(SESSION_ROLE_KEYS["ticket-planner"])
    .optional()
    .describe("The provider, the model, the effort, the limit and the subagents of ticket planner sessions."),
  "spec-planner": sessionRole(SESSION_ROLE_KEYS["spec-planner"])
    .optional()
    .describe("The provider, the model, the effort and the subagents of spec planner sessions."),
  question: sessionRole(SESSION_ROLE_KEYS.question)
    .optional()
    .describe("The provider, the model and the effort of question sessions."),
});

// The session roles, in the order of the report of tasker model.
export const SESSION_ROLES = SessionsSchema.keyof().options;
export type SessionRole = (typeof SESSION_ROLES)[number];

// The schemas of the limits and of the key subagents of a session role, by key. A key that the role does not accept is
// not there.
export function ownKeysOf(role: SessionRole): z.ZodRawShape {
  return SESSION_ROLE_KEYS[role](nonEmpty);
}

const RepoSchema = z
  .strictObject({
    remote: nonEmpty.describe("The remote address of the repo."),
    issueTracker: IssueTrackerSchema.describe("The issue tracker for this repo."),
    assistant: AssistantSchema.describe(
      "The provider, the model, the effort and the configuration of each assistant role of this repo.",
    ),
    sessions: SessionsSchema.optional().describe(
      "The session roles of this repo: orchestrator, ticket planner, spec planner and question. A role with no entry does not start.",
    ),
    verify: VerifySchema.describe("The commands and environment for the verify phase."),
    bootstrap: BootstrapSchema.default({ commands: [], env: [] }).describe(
      "The commands and environment for the bootstrap phase.",
    ),
    defaultBaseBranch: nonEmpty
      .refine((name) => !name.startsWith(LOCAL_PREFIX), {
        message: "must name a remote branch, not a local branch in the form refs/heads/<x>",
      })
      .optional()
      .describe(
        "The origin branch that tasks start from when no learned default exists. It must not start with `refs/heads/`.",
      ),
    overagePolicy: z.enum(["decline", "ask"]).default("decline").describe("What tasker does when quota use gets high."),
    quotaApprovalThreshold: z
      .number()
      .gt(0)
      .max(1)
      .default(0.9)
      .describe("The share of the quota window that pauses a run under ask policy."),
    updateBranchStrategy: z
      .enum(["rebase", "merge"])
      .default("rebase")
      .describe("How tasker brings a branch up to date."),
    forge: ForgeSchema.optional().describe("The forge used for pull requests."),
    vcs: VcsSchema.default({ provider: "git", config: {} })
      .describe("The version control provider and its configuration.")
      .meta({ effectiveDefault: { provider: "git", config: {} } }),
  })
  .describe("Configuration for one repo.");

// The github writes pass these values to a gh flag that splits on commas.
const GH_COMMA_SPLIT_KEYS = ["assignee", "inProgressLabel", "doneLabel", "reviewLabel"] as const;

// A github tracker needs the account that runs gh, and no comma in a value that gh splits.
// tasker checks the merged issueTracker, so a definition under trackers can leave account out.
function githubTrackerIssues(key: string, issueTracker: Record<string, unknown>): string[] {
  if (issueTracker.provider !== "github") {
    return [];
  }
  const issues: string[] = [];
  if (issueTracker.account === undefined) {
    issues.push(issueLine(["repos", key, "issueTracker", "account"], "is required for the github tracker"));
  }
  for (const name of GH_COMMA_SPLIT_KEYS) {
    const value = issueTracker[name];
    if (typeof value === "string" && value.includes(",")) {
      issues.push(issueLine(["repos", key, "issueTracker", name], "must not contain a comma for the github tracker"));
    }
  }
  if (issueTracker.abortStatus !== undefined) {
    issues.push(issueLine(["repos", key, "issueTracker", "abortStatus"], "is not accepted for the github tracker"));
  }
  if (issueTracker.reviewStatus !== undefined) {
    issues.push(issueLine(["repos", key, "issueTracker", "reviewStatus"], "is not accepted for the github tracker"));
  }
  return issues;
}

// acli has no flag for a site or a user for one call, so a Jira repo sets no account. A Jira repo uses statuses, not labels.
const JIRA_REFUSED_KEYS = ["account", "inProgressLabel", "doneLabel", "reviewLabel", "board"] as const;

const JIRA_PROJECT_PATTERN = new RegExp(`^${JIRA_PROJECT}$`);
const JIRA_SITE_PATTERN = new RegExp(`^${SITE_LABEL}(?:\\.${SITE_LABEL})+$`);

// The rules of a jira tracker on the merged issueTracker. A value that is not a string gets no line here, because the schema reports its type.
function jiraTrackerIssues(key: string, issueTracker: Record<string, unknown>): string[] {
  if (issueTracker.provider !== "jira") {
    return [];
  }
  const issues: string[] = [];
  for (const name of JIRA_REFUSED_KEYS) {
    if (issueTracker[name] !== undefined) {
      issues.push(issueLine(["repos", key, "issueTracker", name], "is not accepted for the jira tracker"));
    }
  }
  const { project } = issueTracker;
  if (project === undefined && !JIRA_PROJECT_PATTERN.test(key)) {
    issues.push(
      issueLine(
        ["repos", key, "issueTracker", "project"],
        `is required for the jira tracker when the repo key ${key} is not a Jira project key`,
      ),
    );
  }
  if (typeof project === "string" && !JIRA_PROJECT_PATTERN.test(project)) {
    issues.push(
      issueLine(
        ["repos", key, "issueTracker", "project"],
        `must be a Jira project key that matches ^${JIRA_PROJECT}$, got ${project}`,
      ),
    );
  }
  const { site } = issueTracker;
  if (typeof site === "string" && !JIRA_SITE_PATTERN.test(site)) {
    issues.push(
      issueLine(
        ["repos", key, "issueTracker", "site"],
        "must be a host name such as example.atlassian.net, with no scheme, path or port",
      ),
    );
  }
  return issues;
}

function trackerIssues(key: string, issueTracker: Record<string, unknown>): string[] {
  return [...githubTrackerIssues(key, issueTracker), ...jiraTrackerIssues(key, issueTracker)];
}

interface Prepared {
  input: unknown;
  issues: string[];
}

function issueLine(path: readonly (string | number)[], message: string): string {
  return `${path.join(".")}: ${message}`;
}

// Runs before the schema. It finds the errors that the schema cannot see, and it
// returns a cleaned copy of the input. It never changes raw or an object inside it.
function prepareConfig(raw: unknown): Prepared {
  if (!isObject(raw)) return { input: raw, issues: [] };
  const issues: string[] = [];
  const copy: Record<string, unknown> = { ...raw };
  if (Object.hasOwn(copy, "landing")) {
    issues.push(
      issueLine(
        ["landing"],
        "is not accepted: there is no landing setting; the command you run picks how a task lands",
      ),
    );
    delete copy.landing;
  }
  let trackersBroken = false;
  if (copy.trackers !== undefined && !isObject(copy.trackers)) {
    issues.push(issueLine(["trackers"], "must be an object that maps each tracker name to its definition"));
    delete copy.trackers;
    trackersBroken = true;
  }
  if (!isObject(copy.repos)) return { input: copy, issues };
  const trackers = isObject(copy.trackers) ? copy.trackers : {};
  const repos: Record<string, unknown> = {};
  for (const [key, repo] of Object.entries(copy.repos)) {
    const issueTracker = isObject(repo) ? repo.issueTracker : undefined;
    if (!isObject(repo) || !isObject(issueTracker) || typeof issueTracker.tracker !== "string") {
      if (isObject(repo) && isObject(issueTracker)) {
        issues.push(...trackerIssues(key, issueTracker));
      }
      repos[key] = repo;
      continue;
    }
    const name = issueTracker.tracker;
    const at = ["repos", key, "issueTracker"];
    if (Object.hasOwn(issueTracker, "provider")) {
      issues.push(
        issueLine([...at, "provider"], `must not be set next to tracker; provider comes from tracker '${name}'`),
      );
    }
    const own: Record<string, unknown> = { ...issueTracker };
    delete own.provider;
    // A repo that names a missing or bad tracker gets a placeholder provider.
    // The real error is already reported once: under the tracker name for a
    // missing definition, or under trackers.<name> for a bad one. Without the
    // placeholder, the issueTracker schema adds a second error for the provider.
    // The repo's own provider is removed first, because its error is already
    // reported above.
    const placeholder = { provider: "github", ...own };
    if (trackersBroken) {
      repos[key] = { ...repo, issueTracker: placeholder };
      continue;
    }
    const definition = Object.hasOwn(trackers, name) ? trackers[name] : undefined;
    if (definition === undefined) {
      issues.push(issueLine([...at, "tracker"], `names tracker '${name}', which is not defined under trackers`));
    }
    // Merge the raw definition, so the issueTracker schema applies the defaults once.
    const validDefinition = definition !== undefined && TrackerDefinitionSchema.safeParse(definition).success;
    const merged = validDefinition ? { ...(definition as Record<string, unknown>), ...own } : placeholder;
    if (validDefinition) {
      // Never on the placeholder: the real error is already reported.
      issues.push(...trackerIssues(key, merged));
    }
    repos[key] = { ...repo, issueTracker: merged };
  }
  return { input: { ...copy, repos }, issues };
}

export function buildConfigSchema(env: NodeJS.ProcessEnv, homedir: string) {
  const absolutePath = z.string().transform((value, ctx) => {
    let expanded: string;
    try {
      expanded = expandPath(value, env, homedir);
    } catch (error) {
      ctx.addIssue({ code: "custom", message: errorMessage(error) });
      return z.NEVER;
    }
    if (!isAbsolute(expanded)) {
      ctx.addIssue({
        code: "custom",
        message: `must resolve to an absolute path, got: ${expanded}`,
      });
      return z.NEVER;
    }
    return expanded;
  });

  const top = z.strictObject({
    dataRoot: absolutePath.describe(
      "The folder where tasker keeps its data. Tasker expands a leading `~`, `$NAME`, or `${NAME}` and requires an absolute path. It rejects an unset or empty variable.",
    ),
    retentionDays: z.number().default(30).describe("How many days tasker keeps data."),
    dataRootMinFreeBytes: positive.default(1073741824).describe("The free space that dataRoot must have, in bytes."),
    skillsDirs: z
      .array(absolutePath)
      .min(1)
      .prefault(["~/.claude/skills"])
      .describe(
        "Folders where tasker install-skills copies the skills. Tasker expands a leading `~`, `$NAME`, or `${NAME}` and requires an absolute path. It rejects an unset or empty variable.",
      ),
    limits: LimitsSchema.describe("The time limits for task phases."),
    trackers: z
      .record(z.string(), TrackerDefinitionSchema)
      .default({})
      .describe("Named issue tracker definitions that repos share.")
      .meta({ effectiveDefault: {} }),
    repos: z.record(z.string(), RepoSchema).describe("Maps each repo key to its configuration."),
  });

  return top;
}

export type Config = z.output<ReturnType<typeof buildConfigSchema>>;
export type RepoConfig = Config["repos"][string];

export class ConfigError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid configuration:\n${problemLines(issues)}`);
    this.name = "ConfigError";
    this.issues = issues;
  }
}

export function parseConfig(raw: unknown, env: NodeJS.ProcessEnv, homedir: string): Config {
  const { input, issues } = prepareConfig(raw);
  const result = buildConfigSchema(env, homedir).safeParse(input);
  if (!result.success) throw new ConfigError([...issues, ...formatIssues(result.error.issues, "(config)")]);
  if (issues.length > 0) throw new ConfigError(issues);
  return result.data;
}
