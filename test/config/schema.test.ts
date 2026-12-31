import { describe, expect, it } from "vitest";
import { ConfigError, parseConfig } from "../../src/config/schema.js";
import {
  completeSessions,
  configWithTrackers,
  mixedAssistant,
  mixedAssistantWithDefaults,
  OLD_LAYOUT_ISSUES,
  oldAssistantLayout,
  providerIssue,
  sessionRole,
  sessionsWithDefaults,
  validConfig,
} from "../helpers/config.js";
import { configIssuesOf } from "../helpers/errors.js";
import { FAKE_EMAIL, FAKE_TOKEN } from "../helpers/fake-credentials.js";

const home = "/home/me";

function issuesOf(raw: unknown, env: NodeJS.ProcessEnv = {}): string[] {
  return configIssuesOf(() => parseConfig(raw, env, home));
}

function refusedLine(name: string, key = "tasker"): string {
  return `repos.${key}.issueTracker.${name}: is not accepted for the jira tracker`;
}

function siteLine(key = "tasker"): string {
  return `repos.${key}.issueTracker.site: must be a host name such as example.atlassian.net, with no scheme, path or port`;
}

function badLine(project: string, key = "tasker"): string {
  return `repos.${key}.issueTracker.project: must be a Jira project key that matches ^[A-Z][A-Z0-9_]*$, got ${project}`;
}

function expectIssueAt(issues: string[], path: string): void {
  expect(issues).toContainEqual(expect.stringMatching(new RegExp(`^${path.replace(/\./g, "\\.")}: `)));
}

const acme = { provider: "jira", updateOnStart: true, inProgressStatus: "In Progress" };

function withTracker(issueTracker: Record<string, unknown>, trackers: unknown = { acme }): Record<string, unknown> {
  const raw = validConfig();
  raw.trackers = trackers;
  raw.repos.tasker.issueTracker = issueTracker;
  return raw;
}

describe("parseConfig top level", () => {
  it("fills in the defaults", () => {
    const config = parseConfig(validConfig(), {}, home);
    expect(config.retentionDays).toBe(30);
    expect(config.dataRootMinFreeBytes).toBe(1073741824);
    expect(config.trackers).toEqual({});
    expect(config.limits.planTimeoutMin).toBe(30);
    expect(config.limits.executeTimeoutMin).toBe(90);
  });

  it("keeps the values that the file gives", () => {
    const raw = validConfig();
    raw.retentionDays = 7;
    raw.dataRootMinFreeBytes = 5;
    raw.limits.planTimeoutMin = 1;
    raw.limits.executeTimeoutMin = 2;
    const config = parseConfig(raw, {}, home);
    expect(config.retentionDays).toBe(7);
    expect(config.dataRootMinFreeBytes).toBe(5);
    expect(config.limits).toEqual({
      bootstrapTimeoutMin: 10,
      verifyTimeoutMin: 20,
      planTimeoutMin: 1,
      executeTimeoutMin: 2,
    });
  });

  it("expands ~ in dataRoot", () => {
    const raw = validConfig();
    raw.dataRoot = "~/data";
    expect(parseConfig(raw, {}, home).dataRoot).toBe("/home/me/data");
  });

  it("expands environment variables in dataRoot", () => {
    const raw = validConfig();
    raw.dataRoot = "$ROOT/t";
    expect(parseConfig(raw, { ROOT: "/srv" }, home).dataRoot).toBe("/srv/t");
  });

  it("rejects a relative dataRoot", () => {
    const raw = validConfig();
    raw.dataRoot = "data";
    expect(issuesOf(raw)).toContainEqual(expect.stringMatching(/^dataRoot: must resolve to an absolute path/));
  });

  it("rejects a dataRoot with an undefined variable", () => {
    const raw = validConfig();
    raw.dataRoot = "$UNSET/x";
    expect(issuesOf(raw)).toContainEqual(expect.stringMatching(/^dataRoot: .*\$UNSET/));
  });

  it.each([
    ["dataRoot", (raw: Record<string, unknown>) => delete raw.dataRoot],
    ["limits", (raw: Record<string, unknown>) => delete raw.limits],
    ["repos", (raw: Record<string, unknown>) => delete raw.repos],
    [
      "limits.verifyTimeoutMin",
      (raw: Record<string, unknown>) => delete (raw.limits as Record<string, unknown>).verifyTimeoutMin,
    ],
  ])("reports a missing %s", (path, remove) => {
    const raw = validConfig();
    remove(raw);
    expectIssueAt(issuesOf(raw), path);
  });

  it("rejects a verifyTimeoutMin of 0", () => {
    const raw = validConfig();
    raw.limits.verifyTimeoutMin = 0;
    expectIssueAt(issuesOf(raw), "limits.verifyTimeoutMin");
  });

  it("rejects unknown keys", () => {
    const raw = validConfig();
    raw.bogus = 1;
    raw.limits.bogus = 1;
    const issues = issuesOf(raw);
    expect(issues).toContain("bogus: unrecognized key");
    expect(issues).toContain("limits.bogus: unrecognized key");
  });

  it("reports every problem at once", () => {
    const raw = validConfig();
    raw.dataRoot = "data";
    raw.limits.verifyTimeoutMin = 0;
    const issues = issuesOf(raw);
    expect(issues).toHaveLength(2);
    expectIssueAt(issues, "dataRoot");
    expectIssueAt(issues, "limits.verifyTimeoutMin");
  });

  it("formats the message with one line for each issue", () => {
    const raw = validConfig();
    raw.bogus = 1;
    raw.limits.bogus = 1;
    try {
      parseConfig(raw, {}, home);
    } catch (error) {
      const config = error as ConfigError;
      expect(config.issues).toHaveLength(2);
      expect(config.message).toBe(`Invalid configuration:\n${config.issues.map((line) => `  - ${line}`).join("\n")}`);
      return;
    }
    throw new Error("expected parseConfig to throw");
  });

  it("rejects a landing key with one clear issue and keeps the other errors", () => {
    const raw = validConfig();
    raw.landing = { mergeMethod: "squash" };
    raw.limits.verifyTimeoutMin = 0;
    const issues = issuesOf(raw);
    expect(issues.filter((line) => line.startsWith("landing"))).toEqual([
      "landing: is not accepted: there is no landing setting; the command you run picks how a task lands",
    ]);
    expectIssueAt(issues, "limits.verifyTimeoutMin");
  });

  it("reports the errors of the steps before the schema together with the schema errors", () => {
    const raw = validConfig();
    raw.landing = {};
    raw.limits.verifyTimeoutMin = 0;
    raw.repos.tasker.verify = { commands: ["npm run check"], comands: ["x"] };
    raw.repos.tasker.issueTracker = { tracker: "nope" };
    const issues = issuesOf(raw);
    expect(issues).toHaveLength(4);
    expect(issues).toContain(
      "landing: is not accepted: there is no landing setting; the command you run picks how a task lands",
    );
    expect(issues).toContainEqual(
      expect.stringMatching(
        /^repos\.tasker\.issueTracker\.tracker: names tracker 'nope', which is not defined under trackers/,
      ),
    );
    expectIssueAt(issues, "limits.verifyTimeoutMin");
    expect(issues).toContain("repos.tasker.verify.comands: unrecognized key");
  });
});

describe("parseConfig repos", () => {
  it("fills in the defaults of a repo", () => {
    const repo = parseConfig(validConfig(), {}, home).repos.tasker as Record<string, unknown>;
    expect(repo.bootstrap).toEqual({ commands: [], env: [] });
    expect((repo.verify as { env: string[] }).env).toEqual([]);
    expect(repo.overagePolicy).toBe("decline");
    expect(repo.quotaApprovalThreshold).toBe(0.9);
    expect(repo.updateBranchStrategy).toBe("rebase");
  });

  it("defaults the forge merge method and draft flag", () => {
    const raw = validConfig();
    raw.repos.tasker.forge = { provider: "github", account: "me" };
    const repo = parseConfig(raw, {}, home).repos.tasker as { forge: unknown };
    expect(repo.forge).toEqual({ provider: "github", account: "me", mergeMethod: "merge", draftPr: false });
  });

  it("accepts a true draftPr", () => {
    const raw = validConfig();
    raw.repos.tasker.forge = { provider: "github", account: "me", draftPr: true };
    const repo = parseConfig(raw, {}, home).repos.tasker as { forge: { draftPr: boolean } };
    expect(repo.forge.draftPr).toBe(true);
  });

  it("allows a repo to omit forge", () => {
    expect(parsedRepo(validConfig())).not.toHaveProperty("forge");
  });

  it("keeps the forge account separate from the issue tracker account", () => {
    const raw = validConfig();
    raw.repos.tasker.forge = { provider: "github", account: "forge-team" };
    const repo = parseConfig(raw, {}, home).repos.tasker as {
      forge: { account: string };
      issueTracker: { account: string };
    };
    expect(repo.forge.account).toBe("forge-team");
    expect(repo.issueTracker.account).toBe("codeguru42");
  });

  it.each(["merge", "squash", "rebase"] as const)("accepts the %s merge method", (mergeMethod) => {
    const raw = validConfig();
    raw.repos.tasker.forge = { provider: "github", account: "me", mergeMethod };
    expect((parsedRepo(raw) as Repo & { forge: { mergeMethod: string } }).forge.mergeMethod).toBe(mergeMethod);
  });

  it("rejects unknown forge keys at their field paths", () => {
    const raw = validConfig();
    raw.repos.tasker.forge = { provider: "github", account: "me", host: "example.com", repo: "other", project: "X" };
    const issues = issuesOf(raw);
    expectIssueAt(issues, "repos.tasker.forge.host");
    expectIssueAt(issues, "repos.tasker.forge.repo");
    expectIssueAt(issues, "repos.tasker.forge.project");
    expect(issues.join("\n")).toContain("host");
    expect(issues.join("\n")).toContain("repo");
    expect(issues.join("\n")).toContain("project");
  });

  it("rejects an empty verify.commands", () => {
    const raw = validConfig();
    raw.repos.tasker.verify.commands = [];
    expectIssueAt(issuesOf(raw), "repos.tasker.verify.commands");
  });

  it("rejects a missing remote", () => {
    const raw = validConfig();
    delete raw.repos.tasker.remote;
    expectIssueAt(issuesOf(raw), "repos.tasker.remote");
  });

  it("rejects a typo in a nested key", () => {
    const raw = validConfig();
    raw.repos.tasker.verify = { comands: ["npm test"] };
    expect(issuesOf(raw)).toContain("repos.tasker.verify.comands: unrecognized key");
  });

  it("rejects a git block as an unknown key", () => {
    const raw = validConfig();
    raw.repos.tasker.git = {};
    expect(issuesOf(raw)).toContain("repos.tasker.git: unrecognized key");
  });

  it("puts a repo key with a slash into the path as it is", () => {
    const raw = validConfig();
    raw.repos["codeguru42/tasker"] = raw.repos.tasker;
    delete raw.repos.tasker;
    raw.repos["codeguru42/tasker"].verify.commands = [];
    expectIssueAt(issuesOf(raw), "repos.codeguru42/tasker.verify.commands");
  });

  const BAD_DEFAULT_BASE_BRANCH =
    "repos.tasker.defaultBaseBranch: must name a remote branch, not a local branch in the form refs/heads/<x>";

  it("rejects a defaultBaseBranch in the form refs/heads/<x>", () => {
    const raw = validConfig();
    raw.repos.tasker.defaultBaseBranch = "refs/heads/main";
    expect(issuesOf(raw)).toContain(BAD_DEFAULT_BASE_BRANCH);
  });

  it("reports a bad defaultBaseBranch together with an error in another repo", () => {
    const raw = validConfig();
    raw.repos.tasker.defaultBaseBranch = "refs/heads/main";
    raw.repos.other = structuredClone(raw.repos.tasker);
    raw.repos.other.defaultBaseBranch = "main";
    raw.repos.other.verify.commands = [];
    const issues = issuesOf(raw);
    expect(issues).toContain(BAD_DEFAULT_BASE_BRANCH);
    expectIssueAt(issues, "repos.other.verify.commands");
  });

  it.each(["main", "release/1.0"])("keeps the defaultBaseBranch %s as it is", (name) => {
    const raw = validConfig();
    raw.repos.tasker.defaultBaseBranch = name;
    expect(parseConfig(raw, {}, home).repos.tasker.defaultBaseBranch).toBe(name);
  });

  it.each([
    ["overagePolicy", "maybe", "repos.tasker.overagePolicy"],
    ["quotaApprovalThreshold", 0, "repos.tasker.quotaApprovalThreshold"],
    ["quotaApprovalThreshold", 1.5, "repos.tasker.quotaApprovalThreshold"],
    ["updateBranchStrategy", "squash", "repos.tasker.updateBranchStrategy"],
    ["verify", ["npm test"], "repos.tasker.verify"],
    ["forge", { provider: "gitlab", account: "me" }, "repos.tasker.forge.provider"],
    ["forge", { account: "me" }, "repos.tasker.forge.provider"],
    ["forge", { provider: "github" }, "repos.tasker.forge.account"],
    ["forge", { provider: "github", account: "" }, "repos.tasker.forge.account"],
    ["forge", { provider: "github", account: "me", mergeMethod: "fast-forward" }, "repos.tasker.forge.mergeMethod"],
    ["forge", { provider: "github", account: "me", draftPr: "yes" }, "repos.tasker.forge.draftPr"],
  ])("rejects a bad %s (%j)", (key, value, path) => {
    const raw = validConfig();
    raw.repos.tasker[key] = value;
    expectIssueAt(issuesOf(raw), path);
  });
});

interface Repo {
  issueTracker: Record<string, unknown>;
  assistant: Record<string, unknown>;
  sessions: {
    kind: string;
    models: Record<string, unknown>;
    maxPlannerSubagents: number;
    maxTaskSubagents: number;
  };
}

function parsedRepo(raw: unknown): Repo {
  return parseConfig(raw, {}, home).repos.tasker;
}

describe("parseConfig issueTracker", () => {
  it("fills in the defaults", () => {
    const tracker = parsedRepo(validConfig()).issueTracker;
    expect(tracker.updateOnStart).toBe(false);
    expect(tracker.updateOnFinish).toBe(false);
    expect(tracker.assignee).toBe("@me");
  });

  it("stores site in lower case", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", site: "ACME.atlassian.net" };
    expect(parsedRepo(raw).issueTracker.site).toBe("acme.atlassian.net");
  });

  it("folds only the ASCII letters of the site of a github repo", () => {
    const kelvin = String.fromCodePoint(0x212a);
    const raw = validConfig();
    raw.repos.tasker.issueTracker.site = kelvin + "ACME.example.com";
    expect(parsedRepo(raw).issueTracker.site).toBe(kelvin + "acme.example.com");
  });

  it("rejects a missing provider", () => {
    const raw = validConfig();
    delete raw.repos.tasker.issueTracker.provider;
    expectIssueAt(issuesOf(raw), "repos.tasker.issueTracker.provider");
  });

  it("rejects an unknown provider", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker.provider = "gitlab";
    expectIssueAt(issuesOf(raw), "repos.tasker.issueTracker.provider");
  });

  it("rejects an unknown key", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker.bogus = 1;
    expect(issuesOf(raw)).toContain("repos.tasker.issueTracker.bogus: unrecognized key");
  });

  it.each([
    ["github", {}],
    ["jira", { provider: "jira", project: "TEST" }],
  ])("rejects releaseBranchField on a %s repo", (_name, tracker) => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { ...raw.repos.tasker.issueTracker, ...tracker, releaseBranchField: "x" };
    expect(issuesOf(raw)).toContain("repos.tasker.issueTracker.releaseBranchField: unrecognized key");
  });

  it("rejects an empty match", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker.match = {};
    expect(issuesOf(raw)).toContain("repos.tasker.issueTracker.match: must name labels or components");
  });

  it("rejects empty match labels", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker.match = { labels: [] };
    expectIssueAt(issuesOf(raw), "repos.tasker.issueTracker.match.labels");
  });

  it("rejects a github tracker with no account", () => {
    const raw = validConfig();
    delete raw.repos.tasker.issueTracker.account;
    expect(issuesOf(raw)).toEqual(["repos.tasker.issueTracker.account: is required for the github tracker"]);
  });

  it("accepts a jira tracker with no account", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST" };
    expect(parsedRepo(raw).issueTracker.account).toBeUndefined();
  });

  it("reports the missing account with other errors", () => {
    const raw = validConfig();
    delete raw.repos.tasker.issueTracker.account;
    raw.repos.tasker.verify.commands = [];
    raw.bogus = 1;
    const issues = issuesOf(raw);
    expect(issues).toContain("repos.tasker.issueTracker.account: is required for the github tracker");
    expectIssueAt(issues, "repos.tasker.verify.commands");
    expect(issues).toContain("bogus: unrecognized key");
  });

  it("reports the account, an empty verify.commands and an unknown key of one repo together", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "github" };
    raw.repos.tasker.verify.commands = [];
    raw.repos.tasker.bogus = 1;
    const issues = issuesOf(raw);
    expect(issues).toHaveLength(3);
    expect(issues).toContain("repos.tasker.issueTracker.account: is required for the github tracker");
    expectIssueAt(issues, "repos.tasker.verify.commands");
    expect(issues).toContain("repos.tasker.bogus: unrecognized key");
  });

  const commaKeys = ["assignee", "inProgressLabel", "doneLabel"] as const;
  const commaCases = commaKeys.flatMap((name) =>
    [",team-a", "in progress, team-a", "team-a,"].map((value) => [name, value] as const),
  );

  it.each(commaCases)("rejects a comma in %s of the github tracker: %j", (name, value) => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker[name] = value;
    expect(issuesOf(raw)).toEqual([
      `repos.tasker.issueTracker.${name}: must not contain a comma for the github tracker`,
    ]);
  });

  it.each([
    ["assignee", "octocat"],
    ["inProgressLabel", "in progress"],
    ["doneLabel", "in progress"],
  ] as const)("accepts %s with no comma: %j", (name, value) => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker[name] = value;
    expect(parsedRepo(raw).issueTracker[name]).toBe(value);
  });

  it("reports the commas with other errors", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker.inProgressLabel = "a,b";
    raw.repos.tasker.issueTracker.doneLabel = "c,d";
    raw.repos.tasker.verify.commands = [];
    raw.bogus = 1;
    const issues = issuesOf(raw);
    expect(issues).toContain(
      "repos.tasker.issueTracker.inProgressLabel: must not contain a comma for the github tracker",
    );
    expect(issues).toContain("repos.tasker.issueTracker.doneLabel: must not contain a comma for the github tracker");
    expectIssueAt(issues, "repos.tasker.verify.commands");
    expect(issues).toContain("bogus: unrecognized key");
  });
});

describe("parseConfig assistant", () => {
  it.each(["claude-code", "copilot"])("rejects the provider %s and names the accepted values", (provider) => {
    const raw = validConfig();
    raw.repos.tasker.assistant.plan.provider = provider;
    expect(issuesOf(raw)).toEqual([providerIssue("plan")]);
  });

  it("rejects a missing review role", () => {
    const raw = validConfig();
    delete raw.repos.tasker.assistant.review;
    expectIssueAt(issuesOf(raw), "repos.tasker.assistant.review");
  });

  it("rejects an unknown effort", () => {
    const raw = validConfig();
    raw.repos.tasker.assistant.plan.effort = "max";
    expectIssueAt(issuesOf(raw), "repos.tasker.assistant.plan.effort");
  });

  it("rejects an assistant given as a bare string", () => {
    const raw = validConfig();
    raw.repos.tasker.assistant = "claude";
    expectIssueAt(issuesOf(raw), "repos.tasker.assistant");
  });

  it("rejects an unknown key", () => {
    const raw = validConfig();
    raw.repos.tasker.assistant.model = "opus";
    expect(issuesOf(raw)).toContain("repos.tasker.assistant.model: unrecognized key");
  });

  it.each(["plan", "execute", "review"])("rejects a claude model of an unknown form in %s", (role) => {
    const raw = validConfig();
    raw.repos.tasker.assistant[role].model = "gpt-5";
    expect(issuesOf(raw)).toEqual([`repos.tasker.assistant.${role}.model: is not a claude model: gpt-5`]);
  });

  it("accepts an alias with the 1m suffix and a full id", () => {
    const raw = validConfig();
    raw.repos.tasker.assistant.plan.model = "opus[1m]";
    raw.repos.tasker.assistant.execute.model = "claude-opus-5-5";
    expect(() => parseConfig(raw, {}, home)).not.toThrow();
  });

  it("accepts any model for codex", () => {
    const raw = validConfig();
    raw.repos.tasker.assistant.plan = { provider: "codex", model: "gpt-5", effort: "high" };
    expect(() => parseConfig(raw, {}, home)).not.toThrow();
  });

  it.each([
    ["openrouter/auto", undefined],
    ["openrouter/openrouter/auto", undefined],
    ["openrouter/auto:free", undefined],
    ["openrouter", "is not a pi model in the form <provider>/<model-id>: openrouter"],
    ["/auto", "is not a pi model in the form <provider>/<model-id>: /auto"],
    ["openrouter/", "is not a pi model in the form <provider>/<model-id>: openrouter/"],
    ["openrouter/auto now", "is not a pi model in the form <provider>/<model-id>: openrouter/auto now"],
    ["openrouter/:high", "ends in the pi thinking level :high: openrouter/:high"],
    ["openrouter/auto now:high", "is not a pi model in the form <provider>/<model-id>: openrouter/auto now:high"],
    ["openrouter/auto:high", "ends in the pi thinking level :high: openrouter/auto:high"],
  ])("applies the pi model rule to %s", (model, error) => {
    const raw = validConfig();
    raw.repos.tasker.assistant.plan = { provider: "pi", model, effort: "high" };
    if (error === undefined) {
      expect(() => parseConfig(raw, {}, home)).not.toThrow();
    } else {
      const issues = issuesOf(raw);
      expect(issues).toEqual([`repos.tasker.assistant.plan.model: ${error}`]);
    }
  });

  it("reports a bad model together with the other errors of the repo", () => {
    const raw = validConfig();
    delete raw.repos.tasker.verify;
    raw.repos.tasker.assistant.plan.effort = "max";
    raw.repos.tasker.assistant.execute.model = "gpt-5";
    raw.repos.tasker.bogus = 1;
    const issues = issuesOf(raw);
    expectIssueAt(issues, "repos.tasker.verify");
    expectIssueAt(issues, "repos.tasker.assistant.plan.effort");
    expect(issues).toContain("repos.tasker.assistant.execute.model: is not a claude model: gpt-5");
    expect(issues).toContain("repos.tasker.bogus: unrecognized key");
  });

  it("reports a bad model in a second repo under its own key", () => {
    const raw = validConfig();
    raw.repos.other = structuredClone(raw.repos.tasker);
    raw.repos.other.assistant.plan.model = "gpt-5";
    expect(issuesOf(raw)).toEqual(["repos.other.assistant.plan.model: is not a claude model: gpt-5"]);
  });

  describe("model check on a partly valid repo", () => {
    it("adds no model issue when the repo is a string", () => {
      const raw = validConfig();
      raw.repos.tasker = "x";
      expect(issuesOf(raw)).toEqual(["repos.tasker: Invalid input: expected object, received string"]);
    });

    it("adds no model issue when assistant is a string", () => {
      const raw = validConfig();
      raw.repos.tasker.assistant = "claude";
      expect(issuesOf(raw)).toEqual(["repos.tasker.assistant: Invalid input: expected object, received string"]);
    });

    it("adds no model issue when the model is empty", () => {
      const raw = validConfig();
      raw.repos.tasker.assistant.plan.model = "";
      expect(issuesOf(raw)).toEqual([
        "repos.tasker.assistant.plan.model: Too small: expected string to have >=1 characters",
      ]);
    });
  });
});

describe("parseConfig assistant roles", () => {
  // validConfig() with the assistant entry of mixedAssistant(), changed by change.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawWith = (change: (assistant: Record<string, any>) => void = () => {}): Record<string, unknown> => {
    const raw = validConfig();
    raw.repos.tasker.assistant = mixedAssistant();
    change(raw.repos.tasker.assistant);
    return raw;
  };

  it("loads a claude, a pi and a codex role in one repo and fills in the defaults", () => {
    expect(parsedRepo(rawWith()).assistant).toEqual(mixedAssistantWithDefaults());
  });

  it("names the three providers for a role with no provider", () => {
    expect(issuesOf(rawWith((assistant) => delete assistant.plan.provider))).toEqual([providerIssue("plan")]);
  });

  it("reports an unknown provider and a missing effort in one run", () => {
    const issues = issuesOf(
      rawWith((assistant) => {
        assistant.plan = { provider: "gpt", model: "opus" };
      }),
    );

    expect(issues).toHaveLength(2);
    expect(issues).toContain(providerIssue("plan"));
    expectIssueAt(issues, "repos.tasker.assistant.plan.effort");
  });

  it("adds no config error and no model form error for an unknown provider", () => {
    const issues = issuesOf(
      rawWith((assistant) => {
        assistant.plan = { provider: "gpt", model: "gpt 5", effort: "high", config: { correctiveTurns: -1, bogus: 1 } };
      }),
    );

    expect(issues).toEqual([providerIssue("plan")]);
  });

  it("rejects a model that is not a model of the provider of the role", () => {
    expect(issuesOf(rawWith((assistant) => (assistant.plan.model = "gpt-5")))).toEqual([
      "repos.tasker.assistant.plan.model: is not a claude model: gpt-5",
    ]);
  });

  it("tests the model of each role for its own provider", () => {
    expect(issuesOf(rawWith((assistant) => (assistant.execute.model = "opus")))).toEqual([
      "repos.tasker.assistant.execute.model: is not a pi model in the form <provider>/<model-id>: opus",
    ]);
  });

  it.each(["plan", "review"])("rejects a pi key in config of the role %s, which has another provider", (role) => {
    expect(issuesOf(rawWith((assistant) => (assistant[role].config = { trustedExtensions: [] })))).toEqual([
      `repos.tasker.assistant.${role}.config.trustedExtensions: unrecognized key`,
    ]);
  });

  it("keeps the values that config of a pi role gives", () => {
    const config = { trustedExtensions: ["builtin:codemode"], correctiveTurns: 0 };

    expect(parsedRepo(rawWith((assistant) => (assistant.execute.config = config))).assistant).toMatchObject({
      execute: { config },
    });
  });

  it("reports a bad model, a missing effort and an unknown key of config in one run", () => {
    const issues = issuesOf(
      rawWith((assistant) => {
        assistant.plan = { provider: "claude", model: "gpt-5", config: { trustedExtensions: [] } };
      }),
    );

    expect(issues).toHaveLength(3);
    expect(issues).toContain("repos.tasker.assistant.plan.model: is not a claude model: gpt-5");
    expect(issues).toContain("repos.tasker.assistant.plan.config.trustedExtensions: unrecognized key");
    expectIssueAt(issues, "repos.tasker.assistant.plan.effort");
  });

  it("rejects an empty trusted extension of a pi role", () => {
    expectIssueAt(
      issuesOf(rawWith((assistant) => (assistant.execute.config = { trustedExtensions: [""] }))),
      "repos.tasker.assistant.execute.config.trustedExtensions.0",
    );
  });

  it.each([-1, 1.5])("rejects the value %j for correctiveTurns of a pi role", (correctiveTurns) => {
    const issues = issuesOf(rawWith((assistant) => (assistant.execute.config = { correctiveTurns })));

    expect(issues).toHaveLength(1);
    expectIssueAt(issues, "repos.tasker.assistant.execute.config.correctiveTurns");
  });

  it("rejects config null and does not use the defaults", () => {
    const issues = issuesOf(rawWith((assistant) => (assistant.plan.config = null)));

    expect(issues).toHaveLength(1);
    expectIssueAt(issues, "repos.tasker.assistant.plan.config");
  });

  it("rejects a role that is a string", () => {
    expect(issuesOf(rawWith((assistant) => (assistant.plan = "opus")))).toEqual([
      "repos.tasker.assistant.plan: Invalid input: expected object, received string",
    ]);
  });

  it("rejects a provider that is a list", () => {
    expect(issuesOf(rawWith((assistant) => (assistant.plan.provider = ["claude"])))).toEqual([providerIssue("plan")]);
  });

  it("rejects the old layout", () => {
    const raw = validConfig();
    raw.repos.tasker.assistant = oldAssistantLayout();

    expect(issuesOf(raw)).toEqual(OLD_LAYOUT_ISSUES);
  });

  it("rejects the key account", () => {
    expect(issuesOf(rawWith((assistant) => (assistant.account = "me")))).toEqual([
      "repos.tasker.assistant.account: unrecognized key",
    ]);
  });
});

describe("parseConfig sessions", () => {
  const sessionRoles = ["ticket-planner", "orchestrator", "question", "spec-planner"];

  it("fills in the defaults when sessions is missing", () => {
    expect(parsedRepo(validConfig()).sessions).toEqual({
      kind: "claude",
      models: {},
      maxPlannerSubagents: 3,
      maxTaskSubagents: 3,
    });
  });

  it("fills in kind and models when sessions is empty", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = {};
    expect(parsedRepo(raw).sessions).toEqual({
      kind: "claude",
      models: {},
      maxPlannerSubagents: 3,
      maxTaskSubagents: 3,
    });
  });

  it("fills in both counts when sessions has only kind", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { kind: "claude" };
    const sessions = parsedRepo(raw).sessions;
    expect(sessions.maxPlannerSubagents).toBe(3);
    expect(sessions.maxTaskSubagents).toBe(3);
  });

  it("keeps both counts that the file sets", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { maxPlannerSubagents: 1, maxTaskSubagents: 5 };
    expect(parsedRepo(raw).sessions).toEqual({
      kind: "claude",
      models: {},
      maxPlannerSubagents: 1,
      maxTaskSubagents: 5,
    });
  });

  it("fills in both counts next to a models entry", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { "ticket-planner": { model: "opus", effort: "high" } } };
    expect(parsedRepo(raw).sessions).toEqual({
      kind: "claude",
      models: { "ticket-planner": { model: "opus", effort: "high" } },
      maxPlannerSubagents: 3,
      maxTaskSubagents: 3,
    });
  });

  describe.each(["maxPlannerSubagents", "maxTaskSubagents"])("%s", (key) => {
    it.each([0, -1, 2.5, "3"])("rejects the value %j", (value) => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { [key]: value };
      expectIssueAt(issuesOf(raw), `repos.tasker.sessions.${key}`);
    });
  });

  it("reports a bad value at both keys in one run", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { maxPlannerSubagents: 0, maxTaskSubagents: "3" };
    const issues = issuesOf(raw);
    expectIssueAt(issues, "repos.tasker.sessions.maxPlannerSubagents");
    expectIssueAt(issues, "repos.tasker.sessions.maxTaskSubagents");
  });

  it("keeps the model and the effort of each role", () => {
    const raw = validConfig();
    const models = {
      "ticket-planner": { model: "claude-opus-5-5", effort: "xhigh" },
      orchestrator: { model: "sonnet[1m]", effort: "low" },
      question: { model: "opus", effort: "max" },
    };
    raw.repos.tasker.sessions = { models };
    expect(parsedRepo(raw).sessions.models).toEqual(models);
  });

  it("keeps the spec planner model next to a distinct ticket planner model under claude", () => {
    const raw = validConfig();
    const models = {
      "ticket-planner": { model: "sonnet", effort: "low" },
      "spec-planner": { model: "opus", effort: "high" },
    };
    raw.repos.tasker.sessions = { kind: "claude", models };
    expect(parsedRepo(raw).sessions.models).toEqual(models);
  });

  it("keeps the model and the effort of each subagent role", () => {
    const raw = validConfig();
    const models = {
      "issue-planner": { model: "opus", effort: "high" },
      "ticket-list": { model: "sonnet", effort: "high" },
      "ticket-list-review": { model: "opus", effort: "xhigh" },
      "issue-draft": { model: "opus", effort: "max" },
      "issue-review": { model: "opus", effort: "max" },
      "issue-post": { model: "opus", effort: "max" },
      write: { model: "opus", effort: "max" },
      opener: { model: "sonnet", effort: "low" },
      reuse: { model: "haiku", effort: "max" },
      task: { model: "opus", effort: "max" },
    };
    raw.repos.tasker.sessions = { models };
    expect(parsedRepo(raw).sessions.models).toEqual(models);
  });

  it("rejects a gpt model in the subagent role issue-review", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { "issue-review": { model: "gpt-5", effort: "high" } } };
    expect(issuesOf(raw)).toContain("repos.tasker.sessions.models.issue-review.model: is not a claude model: gpt-5");
  });

  it("rejects a gpt model in the subagent role task", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { task: { model: "gpt-5", effort: "high" } } };
    expect(issuesOf(raw)).toContain("repos.tasker.sessions.models.task.model: is not a claude model: gpt-5");
  });

  it.each(["issue-planner", "ticket-list", "ticket-list-review", "opener", "reuse"])(
    "rejects a gpt model in the subagent role %s",
    (role) => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { models: { [role]: { model: "gpt-5", effort: "low" } } };
      expect(issuesOf(raw)).toContain(`repos.tasker.sessions.models.${role}.model: is not a claude model: gpt-5`);
    },
  );

  it.each(["issue-planner", "ticket-list", "ticket-list-review", "opener", "reuse"])(
    "rejects a claude model of the subagent role %s under the kind pi",
    (role) => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { kind: "pi", models: { [role]: { model: "opus", effort: "low" } } };
      expect(issuesOf(raw)).toContain(
        `repos.tasker.sessions.models.${role}.model: is not a pi model in the form <provider>/<model-id>: opus`,
      );
    },
  );

  it.each(["issue-planner", "ticket-list", "ticket-list-review", "opener", "reuse"])(
    "reports entry faults of the subagent role %s at their paths",
    (role) => {
      const missing = validConfig();
      missing.repos.tasker.sessions = { models: { [role]: { model: "opus" } } };
      expectIssueAt(issuesOf(missing), `repos.tasker.sessions.models.${role}.effort`);

      const extra = validConfig();
      extra.repos.tasker.sessions = { models: { [role]: { model: "opus", effort: "low", x: 1 } } };
      expect(issuesOf(extra)).toContain(`repos.tasker.sessions.models.${role}.x: unrecognized key`);
    },
  );

  it("reports write entry faults at their paths", () => {
    const extra = validConfig();
    extra.repos.tasker.sessions = { models: { write: { model: "opus", effort: "high", extra: 1 } } };
    expect(issuesOf(extra)).toContain("repos.tasker.sessions.models.write.extra: unrecognized key");

    const missing = validConfig();
    missing.repos.tasker.sessions = { models: { write: {} } };
    const missingIssues = issuesOf(missing);
    expectIssueAt(missingIssues, "repos.tasker.sessions.models.write.model");
    expectIssueAt(missingIssues, "repos.tasker.sessions.models.write.effort");

    const effort = validConfig();
    effort.repos.tasker.sessions = { models: { write: { model: "opus", effort: "extreme" } } };
    expectIssueAt(issuesOf(effort), "repos.tasker.sessions.models.write.effort");
  });

  it("reports a bad subagent model together with the other errors of the file", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { "issue-draft": { model: "gpt-5", effort: "high" } } };
    raw.bogus = 1;
    const issues = issuesOf(raw);
    expect(issues).toContain("repos.tasker.sessions.models.issue-draft.model: is not a claude model: gpt-5");
    expect(issues).toContain("bogus: unrecognized key");
  });

  it("rejects the unknown key initial-planner", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { "initial-planner": { model: "opus", effort: "high" } } };
    expect(issuesOf(raw)).toContain("repos.tasker.sessions.models.initial-planner: unrecognized key");
  });

  it.each(["ticket-planner", "issue-planner", "ticket-list", "ticket-list-review", "issue-review"])(
    "gives only the entry %s when the file has only this entry",
    (role) => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { models: { [role]: { model: "opus", effort: "high" } } };
      expect(Object.keys(parsedRepo(raw).sessions.models)).toEqual([role]);
    },
  );

  it.each([
    ["alone", []],
    ["next to the new keys", ["ticket-planner", "issue-planner", "ticket-list", "ticket-list-review"]],
  ])("rejects the key planner as an unknown key: %s", (_name, others) => {
    const raw = validConfig();
    const entry = { model: "opus", effort: "high" };
    raw.repos.tasker.sessions = {
      models: Object.fromEntries(["planner", ...others].map((role) => [role, entry])),
    };
    expect(issuesOf(raw)).toEqual(["repos.tasker.sessions.models.planner: unrecognized key"]);
  });

  it("rejects the key operator as an unknown key", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { operator: { model: "opus", effort: "high" } } };
    expect(issuesOf(raw)).toEqual(["repos.tasker.sessions.models.operator: unrecognized key"]);
  });

  it("rejects an unknown kind", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { kind: "codex" };
    expectIssueAt(issuesOf(raw), "repos.tasker.sessions.kind");
  });

  it("rejects an unknown key", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = {
      bogus: 1,
      models: {
        reviewer: { model: "opus", effort: "high" },
        "ticket-planner": { model: "opus", effort: "high", extra: 1 },
      },
    };
    const issues = issuesOf(raw);
    expect(issues).toContain("repos.tasker.sessions.bogus: unrecognized key");
    expect(issues).toContain("repos.tasker.sessions.models.reviewer: unrecognized key");
    expect(issues).toContain("repos.tasker.sessions.models.ticket-planner.extra: unrecognized key");
  });

  it("rejects a missing model and a missing effort", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { "ticket-planner": {} } };
    const issues = issuesOf(raw);
    expectIssueAt(issues, "repos.tasker.sessions.models.ticket-planner.model");
    expectIssueAt(issues, "repos.tasker.sessions.models.ticket-planner.effort");
  });

  it("rejects an empty model", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { "ticket-planner": { model: "", effort: "high" } } };
    expect(issuesOf(raw)).toEqual([
      "repos.tasker.sessions.models.ticket-planner.model: Too small: expected string to have >=1 characters",
    ]);
  });

  it.each(sessionRoles)("reports entry faults of the session role %s at their paths", (role) => {
    const missingModel = validConfig();
    missingModel.repos.tasker.sessions = { models: { [role]: { effort: "high" } } };
    expectIssueAt(issuesOf(missingModel), `repos.tasker.sessions.models.${role}.model`);

    const missingEffort = validConfig();
    missingEffort.repos.tasker.sessions = { models: { [role]: { model: "opus" } } };
    expectIssueAt(issuesOf(missingEffort), `repos.tasker.sessions.models.${role}.effort`);

    const effort = validConfig();
    effort.repos.tasker.sessions = { models: { [role]: { model: "opus", effort: "extreme" } } };
    expectIssueAt(issuesOf(effort), `repos.tasker.sessions.models.${role}.effort`);

    const extra = validConfig();
    extra.repos.tasker.sessions = { models: { [role]: { model: "opus", effort: "low", x: 1 } } };
    expect(issuesOf(extra)).toContain(`repos.tasker.sessions.models.${role}.x: unrecognized key`);
  });

  it("rejects a role given as a bare string", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { models: { "ticket-planner": "opus" } };
    expect(issuesOf(raw)).toEqual([
      "repos.tasker.sessions.models.ticket-planner: Invalid input: expected object, received string",
    ]);
  });

  it("rejects sessions given as a bare string", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = "claude";
    expect(issuesOf(raw)).toEqual(["repos.tasker.sessions: Invalid input: expected object, received string"]);
  });

  it.each(sessionRoles)("rejects a claude model of an unknown form in %s", (role) => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { kind: "claude", models: { [role]: { model: "gpt-5", effort: "high" } } };
    expect(issuesOf(raw)).toEqual([`repos.tasker.sessions.models.${role}.model: is not a claude model: gpt-5`]);
  });

  it("adds no model issue when the kind is bad", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { kind: "codex", models: { "ticket-planner": { model: "gpt-5", effort: "high" } } };
    const issues = issuesOf(raw);
    expect(issues).toHaveLength(1);
    expectIssueAt(issues, "repos.tasker.sessions.kind");
  });

  describe("kind pi", () => {
    const PI_MODEL = "openrouter/deepseek/deepseek-v4.1-flash";

    it("accepts the kind pi with no models", () => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { kind: "pi" };
      expect(parsedRepo(raw).sessions).toEqual({
        kind: "pi",
        models: {},
        maxPlannerSubagents: 3,
        maxTaskSubagents: 3,
      });
    });

    it.each(sessionRoles)("accepts a pi model in %s under the kind pi", (role) => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { kind: "pi", models: { [role]: { model: PI_MODEL, effort: "high" } } };
      expect(parsedRepo(raw).sessions.models).toEqual({ [role]: { model: PI_MODEL, effort: "high" } });
    });

    it.each(sessionRoles)("rejects a pi model with no slash in %s", (role) => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { kind: "pi", models: { [role]: { model: "opus", effort: "high" } } };
      expect(issuesOf(raw)).toEqual([
        `repos.tasker.sessions.models.${role}.model: is not a pi model in the form <provider>/<model-id>: opus`,
      ]);
    });

    it.each(sessionRoles)("rejects a pi model that ends in a thinking level in %s", (role) => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { kind: "pi", models: { [role]: { model: "openrouter/auto:high", effort: "high" } } };
      expect(issuesOf(raw)).toEqual([
        `repos.tasker.sessions.models.${role}.model: ends in the pi thinking level :high: openrouter/auto:high`,
      ]);
    });

    it("gives only the first pi error for a model with both faults", () => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { kind: "pi", models: { "ticket-planner": { model: "opus:high", effort: "high" } } };
      expect(issuesOf(raw)).toEqual([
        "repos.tasker.sessions.models.ticket-planner.model: is not a pi model in the form <provider>/<model-id>: opus:high",
      ]);
    });

    it.each(["low", "medium", "high", "xhigh", "max"])("accepts the effort %s under the kind pi", (effort) => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { kind: "pi", models: { "ticket-planner": { model: PI_MODEL, effort } } };
      expect(parsedRepo(raw).sessions.models).toEqual({ "ticket-planner": { model: PI_MODEL, effort } });
    });

    it("adds no pi model issue when the kind is bad", () => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { kind: "codex", models: { "ticket-planner": { model: "opus", effort: "high" } } };
      const issues = issuesOf(raw);
      expect(issues).toHaveLength(1);
      expectIssueAt(issues, "repos.tasker.sessions.kind");
    });

    it("rejects a claude model of the subagent role write under the kind pi", () => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { kind: "pi", models: { write: { model: "opus", effort: "high" } } };
      expect(issuesOf(raw)).toContain(
        "repos.tasker.sessions.models.write.model: is not a pi model in the form <provider>/<model-id>: opus",
      );
    });

    it("rejects a claude model of the subagent role task under the kind pi", () => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { kind: "pi", models: { task: { model: "opus", effort: "high" } } };
      expect(issuesOf(raw)).toContain(
        "repos.tasker.sessions.models.task.model: is not a pi model in the form <provider>/<model-id>: opus",
      );
    });

    it("rejects a pi model that ends in a thinking level in the subagent role task", () => {
      const raw = validConfig();
      raw.repos.tasker.sessions = { kind: "pi", models: { task: { model: "openrouter/auto:high", effort: "high" } } };
      expect(issuesOf(raw)).toEqual([
        "repos.tasker.sessions.models.task.model: ends in the pi thinking level :high: openrouter/auto:high",
      ]);
    });

    it("reports a bad pi session model together with the other errors of the file", () => {
      const raw = validConfig();
      delete raw.repos.tasker.verify;
      raw.repos.tasker.sessions = { kind: "pi", models: { question: { model: "opus", effort: "high" } } };
      raw.bogus = 1;
      const issues = issuesOf(raw);
      expectIssueAt(issues, "repos.tasker.verify");
      expect(issues).toContain("bogus: unrecognized key");
      expect(issues).toContain(
        "repos.tasker.sessions.models.question.model: is not a pi model in the form <provider>/<model-id>: opus",
      );
    });
  });

  it("reports a bad session model together with the other errors of the file", () => {
    const raw = validConfig();
    delete raw.repos.tasker.verify;
    raw.repos.tasker.sessions = {
      models: {
        orchestrator: { model: "opus", effort: "huge" },
        "ticket-planner": { model: "gpt-5", effort: "high" },
        question: { model: "gpt-5", effort: "high" },
      },
    };
    raw.bogus = 1;
    const issues = issuesOf(raw);
    expectIssueAt(issues, "repos.tasker.verify");
    expectIssueAt(issues, "repos.tasker.sessions.models.orchestrator.effort");
    expect(issues).toContain("repos.tasker.sessions.models.ticket-planner.model: is not a claude model: gpt-5");
    expect(issues).toContain("repos.tasker.sessions.models.question.model: is not a claude model: gpt-5");
    expect(issues).toContain("bogus: unrecognized key");
  });

  it("reports a bad session model in a second repo under its own key", () => {
    const raw = validConfig();
    raw.repos.other = structuredClone(raw.repos.tasker);
    raw.repos.other.sessions = { models: { "ticket-planner": { model: "gpt-5", effort: "high" } } };
    expect(issuesOf(raw)).toEqual(["repos.other.sessions.models.ticket-planner.model: is not a claude model: gpt-5"]);
  });

  it("reports a bad assistant model and a bad session model together", () => {
    const raw = validConfig();
    raw.repos.tasker.assistant.plan.model = "gpt-5";
    raw.repos.tasker.sessions = { models: { orchestrator: { model: "gpt-5", effort: "high" } } };
    const issues = issuesOf(raw);
    expect(issues).toContain("repos.tasker.assistant.plan.model: is not a claude model: gpt-5");
    expect(issues).toContain("repos.tasker.sessions.models.orchestrator.model: is not a claude model: gpt-5");
  });
});

describe("parseConfig session roles", () => {
  const ROOT = "repos.tasker.sessions";
  const MISSING_OBJECT = "Invalid input: expected object, received undefined";
  const PROVIDER_ERROR = 'Invalid option: expected one of "claude"|"pi"';
  const EFFORT_ERROR = 'Invalid option: expected one of "low"|"medium"|"high"|"xhigh"|"max"';
  const ISSUE_SUBAGENTS = ["issue-draft", "issue-review", "issue-post"];
  const SUBAGENTS = {
    orchestrator: ["issue-planner", "write", "opener", "reuse", "task"],
    "ticket-planner": ["issue-planner", "write", "opener", "reuse", "ticket-list", "ticket-list-review"],
    "spec-planner": ["write", "opener", "reuse"],
  };

  // The raw configuration with complete sessions after change.
  function withSessions(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    change: (sessions: Record<string, any>) => void = () => undefined,
    providers: Parameters<typeof completeSessions>[0] = {},
  ): Record<string, unknown> {
    const raw = validConfig();
    raw.repos.tasker.sessions = completeSessions(providers);
    change(raw.repos.tasker.sessions);
    return raw;
  }

  // The issues of the raw configuration in alphabetical order, without the start of the path of sessions.
  const sessionIssues = (raw: unknown) =>
    issuesOf(raw)
      .map((line) => line.replace(`${ROOT}.`, ""))
      .sort();

  it("loads four complete roles with mixed providers and fills in only the defaults of config", () => {
    const providers = { "ticket-planner": "pi", question: "pi" } as const;

    expect(parsedRepo(withSessions(undefined, providers)).sessions).toEqual(
      sessionsWithDefaults(completeSessions(providers)),
    );
  });

  it("gives no value for a file with no sessions", () => {
    expect(parsedRepo(validConfig()).sessions).toBeUndefined();
  });

  it("loads an empty sessions and adds no role", () => {
    const raw = validConfig();
    raw.repos.tasker.sessions = {};

    expect(parsedRepo(raw).sessions).toEqual({});
  });

  it.each(["orchestrator", "ticket-planner", "spec-planner", "question"] as const)("loads only the role %s", (role) => {
    const raw = validConfig();
    raw.repos.tasker.sessions = { [role]: sessionRole(role) };

    expect(parsedRepo(raw).sessions).toEqual(sessionsWithDefaults({ [role]: sessionRole(role) }));
  });

  it("keeps the two issue-planner entries apart", () => {
    const raw = withSessions((sessions) => {
      sessions.orchestrator.subagents["issue-planner"].subagents["issue-draft"].model = "opus";
      sessions["ticket-planner"].subagents["issue-planner"].subagents["issue-draft"].model = "haiku";
    });

    expect(parsedRepo(raw).sessions).toMatchObject({
      orchestrator: { subagents: { "issue-planner": { subagents: { "issue-draft": { model: "opus" } } } } },
      "ticket-planner": { subagents: { "issue-planner": { subagents: { "issue-draft": { model: "haiku" } } } } },
    });
  });

  it("loads the config of a pi role", () => {
    const config = { trustedExtensions: ["builtin:codemode"], correctiveTurns: 2 };
    const raw = withSessions((sessions) => (sessions.question.config = config), { question: "pi" });

    expect(parsedRepo(raw).sessions).toMatchObject({ question: { config } });
  });

  it.each([
    ["kind", "claude"],
    ["models", {}],
    ["maxPlannerSubagents", 3],
    ["maxTaskSubagents", 3],
    ["planner", {}],
  ])("rejects the key %s of sessions", (key, value) => {
    expect(sessionIssues(withSessions((sessions) => (sessions[key] = value)))).toEqual([`${key}: unrecognized key`]);
  });

  describe.each(["orchestrator", "ticket-planner", "spec-planner", "question"])("the role %s", (role) => {
    it.each([undefined, "codex"])("rejects the provider %j", (provider) => {
      expect(sessionIssues(withSessions((sessions) => (sessions[role].provider = provider)))).toEqual([
        `${role}.provider: ${PROVIDER_ERROR}`,
      ]);
    });

    it("requires the model and the effort", () => {
      const raw = withSessions((sessions) => {
        delete sessions[role].model;
        delete sessions[role].effort;
      });

      expect(sessionIssues(raw)).toEqual([
        `${role}.effort: ${EFFORT_ERROR}`,
        `${role}.model: Invalid input: expected string, received undefined`,
      ]);
    });

    it("rejects a model of another provider", () => {
      expect(sessionIssues(withSessions((sessions) => (sessions[role].model = "gpt-5")))).toEqual([
        `${role}.model: is not a claude model: gpt-5`,
      ]);
    });

    it("rejects a role that is a string", () => {
      expect(sessionIssues(withSessions((sessions) => (sessions[role] = "opus")))).toEqual([
        `${role}: Invalid input: expected object, received string`,
      ]);
    });

    it("rejects a pi key in the config of a claude role", () => {
      expect(sessionIssues(withSessions((sessions) => (sessions[role].config = { correctiveTurns: 2 })))).toEqual([
        `${role}.config.correctiveTurns: unrecognized key`,
      ]);
    });
  });

  it.each(Object.entries(SUBAGENTS).flatMap(([role, names]) => names.map((name) => [role, name])))(
    "requires in %s the subagent %s",
    (role, name) => {
      expect(sessionIssues(withSessions((sessions) => (sessions[role].subagents[name] = undefined)))).toEqual([
        `${role}.subagents.${name}: ${MISSING_OBJECT}`,
      ]);
    },
  );

  it.each(["orchestrator", "ticket-planner"].flatMap((role) => ISSUE_SUBAGENTS.map((name) => [role, name])))(
    "requires in the issue-planner of %s the subagent %s",
    (role, name) => {
      const raw = withSessions((sessions) => (sessions[role].subagents["issue-planner"].subagents[name] = undefined));

      expect(sessionIssues(raw)).toEqual([`${role}.subagents.issue-planner.subagents.${name}: ${MISSING_OBJECT}`]);
    },
  );

  it.each(Object.keys(SUBAGENTS))("requires the key subagents in %s", (role) => {
    expect(sessionIssues(withSessions((sessions) => delete sessions[role].subagents))).toEqual([
      `${role}.subagents: ${MISSING_OBJECT}`,
    ]);
  });

  it("requires the key subagents in an issue-planner", () => {
    const raw = withSessions((sessions) => delete sessions.orchestrator.subagents["issue-planner"].subagents);

    expect(sessionIssues(raw)).toEqual([`orchestrator.subagents.issue-planner.subagents: ${MISSING_OBJECT}`]);
  });

  it("rejects the key subagents in question", () => {
    expect(sessionIssues(withSessions((sessions) => (sessions.question.subagents = {})))).toEqual([
      "question.subagents: unrecognized key",
    ]);
  });

  it.each([
    ["orchestrator", "ticket-list"],
    ["ticket-planner", "task"],
    ["spec-planner", "issue-planner"],
  ])("rejects in %s the subagent %s of another role", (role, name) => {
    expect(sessionIssues(withSessions((sessions) => (sessions[role].subagents[name] = {})))).toEqual([
      `${role}.subagents.${name}: unrecognized key`,
    ]);
  });

  describe.each([
    ["orchestrator", "maxTaskSubagents"],
    ["orchestrator", "maxPlannerSubagents"],
    ["ticket-planner", "maxPlannerSubagents"],
  ])("the limit %s.%s", (role, limit) => {
    it.each([
      [undefined, "Invalid input: expected number, received undefined"],
      [0, "Too small: expected number to be >0"],
      [1.5, "Invalid input: expected int, received number"],
      ["3", "Invalid input: expected number, received string"],
    ])("rejects the value %j", (value, message) => {
      expect(sessionIssues(withSessions((sessions) => (sessions[role][limit] = value)))).toEqual([
        `${role}.${limit}: ${message}`,
      ]);
    });
  });

  it.each([
    ["ticket-planner", "maxTaskSubagents"],
    ["spec-planner", "maxPlannerSubagents"],
    ["question", "maxPlannerSubagents"],
  ])("rejects in %s the limit %s", (role, limit) => {
    expect(sessionIssues(withSessions((sessions) => (sessions[role][limit] = 3)))).toEqual([
      `${role}.${limit}: unrecognized key`,
    ]);
  });

  it("reports a missing subagent and a missing limit in one run", () => {
    const raw = withSessions((sessions) => {
      delete sessions.orchestrator.subagents.opener;
      delete sessions.orchestrator.maxTaskSubagents;
    });

    expect(sessionIssues(raw)).toEqual([
      "orchestrator.maxTaskSubagents: Invalid input: expected number, received undefined",
      `orchestrator.subagents.opener: ${MISSING_OBJECT}`,
    ]);
  });

  it("rejects a nested model of another provider, also next to a missing sibling", () => {
    const raw = withSessions((sessions) => {
      const { subagents } = sessions.orchestrator.subagents["issue-planner"];
      subagents["issue-draft"].model = "gpt-5";
      delete subagents["issue-post"];
    });

    expect(issuesOf(raw).sort()).toEqual([
      `${ROOT}.orchestrator.subagents.issue-planner.subagents.issue-draft.model: is not a claude model: gpt-5`,
      `${ROOT}.orchestrator.subagents.issue-planner.subagents.issue-post: ${MISSING_OBJECT}`,
    ]);
  });

  it("rejects a claude model of a subagent under a pi role", () => {
    const raw = withSessions((sessions) => (sessions["spec-planner"].subagents.write.model = "opus"), {
      "spec-planner": "pi",
    });

    expect(sessionIssues(raw)).toEqual([
      "spec-planner.subagents.write.model: is not a pi model in the form <provider>/<model-id>: opus",
    ]);
  });

  it("rejects a provider and a config in a subagent", () => {
    const raw = withSessions((sessions) =>
      Object.assign(sessions.orchestrator.subagents.write, { provider: "claude", config: {} }),
    );

    expect(sessionIssues(raw)).toEqual([
      "orchestrator.subagents.write.config: unrecognized key",
      "orchestrator.subagents.write.provider: unrecognized key",
    ]);
  });

  it.each([undefined, "codex"])(
    "reports the provider %j and a bad effort in a nested subagent in one run",
    (provider) => {
      const raw = withSessions((sessions) => {
        sessions.orchestrator.provider = provider;
        sessions.orchestrator.subagents["issue-planner"].subagents["issue-review"].effort = "huge";
      });

      expect(sessionIssues(raw)).toEqual([
        `orchestrator.provider: ${PROVIDER_ERROR}`,
        `orchestrator.subagents.issue-planner.subagents.issue-review.effort: ${EFFORT_ERROR}`,
      ]);
    },
  );

  it("does not test the config and the form of a model without a known provider", () => {
    const raw = withSessions((sessions) => {
      delete sessions.question.provider;
      sessions.question.model = "gpt-5";
      sessions.question.config = { bogus: 1 };
    });

    expect(sessionIssues(raw)).toEqual([`question.provider: ${PROVIDER_ERROR}`]);
  });

  it("reports the errors of two roles and of the rest of the file in one run", () => {
    const raw = withSessions((sessions) => {
      sessions.orchestrator.effort = "huge";
      sessions.question.model = "gpt-5";
    });
    raw.bogus = 1;

    expect(sessionIssues(raw)).toEqual([
      "bogus: unrecognized key",
      `orchestrator.effort: ${EFFORT_ERROR}`,
      "question.model: is not a claude model: gpt-5",
    ]);
  });
});

function parsedVcs(raw: unknown): unknown {
  return (parseConfig(raw, {}, home).repos.tasker as Record<string, unknown>).vcs;
}

describe("parseConfig vcs", () => {
  it("defaults to git with an empty config when vcs is missing", () => {
    expect(parsedVcs(validConfig())).toEqual({ provider: "git", config: {} });
  });

  it("defaults the provider to git when vcs is empty", () => {
    const raw = validConfig();
    raw.repos.tasker.vcs = {};
    expect(parsedVcs(raw)).toEqual({ provider: "git", config: {} });
  });

  it("keeps the git config", () => {
    const raw = validConfig();
    const config = {
      authorName: "Tasker",
      authorEmail: "tasker@example.com",
      sshKey: "~/.ssh/tasker",
    };
    raw.repos.tasker.vcs = { provider: "git", config };
    expect(parsedVcs(raw)).toEqual({ provider: "git", config });
  });

  it("rejects a provider other than git", () => {
    const raw = validConfig();
    raw.repos.tasker.vcs = { provider: "hg" };
    expectIssueAt(issuesOf(raw), "repos.tasker.vcs.provider");
  });

  it("rejects an unknown key in the git config", () => {
    const raw = validConfig();
    raw.repos.tasker.vcs = { config: { authorname: "Tasker" } };
    expect(issuesOf(raw)).toContain("repos.tasker.vcs.config.authorname: unrecognized key");
  });

  it("rejects a git key next to provider", () => {
    const raw = validConfig();
    raw.repos.tasker.vcs = { provider: "git", sshKey: "~/.ssh/id" };
    expect(issuesOf(raw)).toContain("repos.tasker.vcs.sshKey: unrecognized key");
  });

  it.each(["authorName", "authorEmail", "sshKey"])("rejects an empty %s", (key) => {
    const raw = validConfig();
    raw.repos.tasker.vcs = { config: { [key]: "" } };
    expectIssueAt(issuesOf(raw), `repos.tasker.vcs.config.${key}`);
  });

  it("rejects a vcs given as a bare string", () => {
    const raw = validConfig();
    raw.repos.tasker.vcs = "git";
    const issues = issuesOf(raw);
    expect(issues).not.toContain("repos.tasker.vcs: unrecognized key");
    expectIssueAt(issues, "repos.tasker.vcs");
  });

  it("reports a bad provider together with the other errors of the repo", () => {
    const raw = validConfig();
    raw.repos.tasker.vcs = { provider: "hg" };
    raw.repos.tasker.verify.commands = [];
    const issues = issuesOf(raw);
    expectIssueAt(issues, "repos.tasker.vcs.provider");
    expectIssueAt(issues, "repos.tasker.verify.commands");
  });

  it("reports every vcs error together with the other errors of the repo", () => {
    const raw = validConfig();
    raw.repos.tasker.vcs = { provider: "git", config: { authorname: "x", sshKey: "" }, sshKey: "y" };
    raw.repos.tasker.verify.commands = [];
    const issues = issuesOf(raw);
    expect(issues).toHaveLength(4);
    expect(issues).toContain("repos.tasker.vcs.config.authorname: unrecognized key");
    expectIssueAt(issues, "repos.tasker.vcs.config.sshKey");
    expect(issues).toContain("repos.tasker.vcs.sshKey: unrecognized key");
    expectIssueAt(issues, "repos.tasker.verify.commands");
  });

  it("reports a vcs error together with an error of another repo and of the top level", () => {
    const raw = validConfig();
    raw.repos.other = structuredClone(raw.repos.tasker);
    raw.repos.tasker.vcs = { config: { authorname: "x" } };
    raw.repos.other.verify.commands = [];
    raw.bogus = 1;
    const issues = issuesOf(raw);
    expect(issues).toContain("repos.tasker.vcs.config.authorname: unrecognized key");
    expectIssueAt(issues, "repos.other.verify.commands");
    expect(issues).toContain("bogus: unrecognized key");
  });
});

describe.each(["verify", "bootstrap"])("parseConfig %s.env", (phase) => {
  const at = `repos.tasker.${phase}.env.0`;

  function withEnv(names: string[]): Record<string, unknown> {
    const raw = validConfig();
    raw.repos.tasker[phase] = { ...raw.repos.tasker[phase], env: names };
    return raw;
  }

  it("accepts and keeps an ordinary name", () => {
    const repo = parseConfig(withEnv(["NPM_TOKEN"]), {}, home).repos.tasker as unknown as Record<
      string,
      { env: string[] }
    >;
    expect(repo[phase].env).toEqual(["NPM_TOKEN"]);
  });

  it("rejects a TASKER_ name", () => {
    expect(issuesOf(withEnv(["TASKER_CONFIG"]))).toContain(
      `${at}: must not start with TASKER_: a TASKER_ variable is tasker's own and is never handed to a phase`,
    );
  });

  it("rejects CODEX_HOME, which every phase receives", () => {
    expect(issuesOf(withEnv(["CODEX_HOME"]))).toContain(
      `${at}: must not be a name every phase already receives (such as HOME); remove it from env`,
    );
  });

  it.each(["HOME", "NVM_DIR"])("rejects the name %s that every phase receives", (name) => {
    expect(issuesOf(withEnv([name]))).toContain(
      `${at}: must not be a name every phase already receives (such as HOME); remove it from env`,
    );
  });

  it.each(["1BAD", "A-B"])("rejects %s as a variable name", (name) => {
    expect(issuesOf(withEnv([name]))).toContain(`${at}: must be an environment variable name`);
  });
});

describe("parseConfig named trackers", () => {
  it("merges the definition into the repo", () => {
    const raw = withTracker({ tracker: "acme", project: "CIR" });
    expect(parsedRepo(raw).issueTracker).toMatchObject({
      provider: "jira",
      updateOnStart: true,
      inProgressStatus: "In Progress",
      project: "CIR",
      tracker: "acme",
      assignee: "@me",
    });
  });

  it("folds only the ASCII letters of the site of a definition", () => {
    const kelvin = String.fromCodePoint(0x212a);
    const raw = withTracker(
      { tracker: "acme", account: "me" },
      { acme: { provider: "github", site: kelvin + "ACME.example.com" } },
    );
    expect(parseConfig(raw, {}, home).trackers.acme.site).toBe(kelvin + "acme.example.com");
  });

  it("lets a key of the repo win over the definition", () => {
    const raw = withTracker({ tracker: "acme", project: "TEST", updateOnStart: false });
    expect(parsedRepo(raw).issueTracker.updateOnStart).toBe(false);
  });

  it("reports an undefined tracker name once", () => {
    const issues = issuesOf(withTracker({ tracker: "nope" }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(
      /^repos\.tasker\.issueTracker\.tracker: names tracker 'nope', which is not defined under trackers/,
    );
  });

  it("rejects provider next to tracker", () => {
    const issues = issuesOf(withTracker({ tracker: "acme", provider: "github" }));
    expect(issues).toContain(
      "repos.tasker.issueTracker.provider: must not be set next to tracker; provider comes from tracker 'acme'",
    );
  });

  it.each(["project", "match", "tracker"])("rejects %s in a definition", (key) => {
    const value = key === "match" ? { labels: ["a"] } : "x";
    const raw = withTracker({ provider: "github" }, { acme: { ...acme, [key]: value } });
    expect(issuesOf(raw)).toContain(`trackers.acme.${key}: unrecognized key`);
  });

  it("rejects releaseBranchField in a definition", () => {
    const raw = withTracker({ tracker: "acme", project: "TEST" }, { acme: { ...acme, releaseBranchField: "x" } });
    expect(issuesOf(raw)).toContain("trackers.acme.releaseBranchField: unrecognized key");
  });

  it("reports a bad definition once, even when two repos use it", () => {
    const raw = withTracker({ tracker: "acme" }, { acme: { provider: "gitlab" } });
    raw.repos = {
      tasker: { ...(raw.repos as Record<string, object>).tasker },
      other: { ...(raw.repos as Record<string, object>).tasker },
    };
    const issues = issuesOf(raw);
    expect(issues).toHaveLength(1);
    expectIssueAt(issues, "trackers.acme.provider");
  });

  it("rejects trackers that is not an object", () => {
    const issues = issuesOf(withTracker({ provider: "github", account: "codeguru42" }, []));
    expect(issues).toHaveLength(1);
    expectIssueAt(issues, "trackers");
  });

  it("rejects provider next to tracker when trackers is not an object", () => {
    const issues = issuesOf(withTracker({ tracker: "acme", provider: "github" }, []));
    expect(issues).toHaveLength(2);
    expectIssueAt(issues, "trackers");
    expect(issues).toContain(
      "repos.tasker.issueTracker.provider: must not be set next to tracker; provider comes from tracker 'acme'",
    );
  });

  it("reports a bad provider next to tracker once", () => {
    const issues = issuesOf(withTracker({ tracker: "acme", provider: "gitlab", project: "TEST" }));
    expect(issues).toEqual([
      "repos.tasker.issueTracker.provider: must not be set next to tracker; provider comes from tracker 'acme'",
    ]);
  });

  it("reports a bad provider next to an undefined tracker once", () => {
    const issues = issuesOf(withTracker({ tracker: "nope", provider: "gitlab" }));
    expect(issues).toHaveLength(2);
    expectIssueAt(issues, "repos.tasker.issueTracker.tracker");
    expect(issues.filter((line) => line.startsWith("repos.tasker.issueTracker.provider"))).toEqual([
      "repos.tasker.issueTracker.provider: must not be set next to tracker; provider comes from tracker 'nope'",
    ]);
  });

  it("accepts a github definition with no account when the repo sets it", () => {
    const raw = withTracker({ tracker: "hub", account: "codeguru42" }, { hub: { provider: "github" } });
    expect(parsedRepo(raw).issueTracker.account).toBe("codeguru42");
  });

  it("rejects a github definition when neither the definition nor the repo sets the account", () => {
    const raw = withTracker({ tracker: "hub" }, { hub: { provider: "github" } });
    const issues = issuesOf(raw);
    expect(issues).toEqual(["repos.tasker.issueTracker.account: is required for the github tracker"]);
  });

  it("reports the missing account for each repo that uses the definition", () => {
    const raw = withTracker({ tracker: "hub" }, { hub: { provider: "github" } });
    raw.repos = {
      tasker: { ...(raw.repos as Record<string, object>).tasker },
      other: { ...(raw.repos as Record<string, object>).tasker },
    };
    expect(issuesOf(raw).sort()).toEqual([
      "repos.other.issueTracker.account: is required for the github tracker",
      "repos.tasker.issueTracker.account: is required for the github tracker",
    ]);
  });

  it("rejects a comma in a github definition", () => {
    const raw = withTracker(
      { tracker: "hub", account: "codeguru42" },
      { hub: { provider: "github", inProgressLabel: "a,b" } },
    );
    expect(issuesOf(raw)).toEqual([
      "repos.tasker.issueTracker.inProgressLabel: must not contain a comma for the github tracker",
    ]);
  });

  it("rejects a comma that the repo sets next to a github tracker name", () => {
    const raw = withTracker(
      { tracker: "hub", account: "codeguru42", doneLabel: "a,b" },
      { hub: { provider: "github" } },
    );
    expect(issuesOf(raw)).toEqual([
      "repos.tasker.issueTracker.doneLabel: must not contain a comma for the github tracker",
    ]);
  });

  it("does not change the raw object", () => {
    const raw = withTracker({ tracker: "acme", project: "CIR" });
    const copy = structuredClone(raw);
    parseConfig(raw, {}, home);
    expect(raw).toEqual(copy);
    raw.landing = {};
    const withLanding = structuredClone(raw);
    issuesOf(raw);
    expect(raw).toEqual(withLanding);
  });

  describe("jira doneStatus from a definition", () => {
    const finishing = { ...acme, updateOnFinish: true };

    it("accepts a repo that sets doneStatus", () => {
      const raw = withTracker({ tracker: "acme", project: "TEST", doneStatus: "Done" }, { acme: finishing });
      expect(parsedRepo(raw).issueTracker.doneStatus).toBe("Done");
    });

    it("accepts a repo that leaves doneStatus out of a merged tracker definition", () => {
      const raw = withTracker({ tracker: "acme", project: "TEST" }, { acme: finishing });
      const issueTracker = parsedRepo(raw).issueTracker;
      expect(issueTracker.updateOnFinish).toBe(true);
      expect(issueTracker.doneStatus).toBeUndefined();
    });

    it("accepts a repo that sets updateOnFinish to false over the definition", () => {
      const raw = withTracker({ tracker: "acme", project: "TEST", updateOnFinish: false }, { acme: finishing });
      expect(parsedRepo(raw).issueTracker.updateOnFinish).toBe(false);
    });
  });

  describe("jira keys that mean nothing", () => {
    it("reports a refused key of a definition under the repo", () => {
      const raw = withTracker({ tracker: "acme", project: "TEST" }, { acme: { ...acme, account: "me" } });
      expect(issuesOf(raw)).toEqual([refusedLine("account")]);
    });

    it("reports a refused key of a definition once for each repo that uses it", () => {
      const raw = withTracker({ tracker: "acme", project: "TEST" }, { acme: { ...acme, doneLabel: "done" } });
      const repos = raw.repos as Record<string, { issueTracker: unknown }>;
      raw.repos = {
        tasker: repos.tasker,
        other: { ...repos.tasker, issueTracker: { tracker: "acme", project: "TEST" } },
      };
      expect(issuesOf(raw).sort()).toEqual([refusedLine("doneLabel", "other"), refusedLine("doneLabel")].sort());
    });

    it("reports nothing for a jira definition that no repo uses", () => {
      const raw = validConfig();
      raw.trackers = { acme: { ...acme, account: "me", site: "https://bad" } };
      expect(() => parseConfig(raw, {}, home)).not.toThrow();
    });
  });
});

describe("parseConfig abortStatus", () => {
  const hub = { provider: "github" };

  function githubLine(key = "tasker"): string {
    return `repos.${key}.issueTracker.abortStatus: is not accepted for the github tracker`;
  }

  function twoRepos(raw: Record<string, unknown>, other: Record<string, unknown>): void {
    const repos = raw.repos as Record<string, { issueTracker: unknown }>;
    raw.repos = { tasker: repos.tasker, other: { ...repos.tasker, issueTracker: other } };
  }

  it("refuses abortStatus on a github repo", () => {
    const raw = validConfig();
    Object.assign(raw.repos.tasker.issueTracker, { abortStatus: "Cancelled" });
    expect(issuesOf(raw)).toEqual([githubLine()]);
  });

  it("refuses abortStatus that comes from a github definition", () => {
    const raw = withTracker({ tracker: "hub", account: "codeguru42" }, { hub: { ...hub, abortStatus: "Cancelled" } });
    expect(issuesOf(raw)).toEqual([githubLine()]);
  });

  it("refuses abortStatus that the repo sets next to a github tracker name", () => {
    const raw = withTracker({ tracker: "hub", account: "codeguru42", abortStatus: "Cancelled" }, { hub });
    expect(issuesOf(raw)).toEqual([githubLine()]);
  });

  it("reports abortStatus of a definition once for each repo that uses it", () => {
    const raw = withTracker({ tracker: "hub", account: "codeguru42" }, { hub: { ...hub, abortStatus: "Cancelled" } });
    twoRepos(raw, { tracker: "hub", account: "codeguru42" });
    expect(issuesOf(raw).sort()).toEqual([githubLine("other"), githubLine()].sort());
  });

  it("reports abortStatus together with another error in one run", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "github", abortStatus: "Cancelled" };
    expect(issuesOf(raw).sort()).toEqual(
      [githubLine(), "repos.tasker.issueTracker.account: is required for the github tracker"].sort(),
    );
  });

  it("reports only the undefined tracker name when abortStatus sits next to it", () => {
    const raw = withTracker({ tracker: "missing", abortStatus: "Cancelled" }, { hub });
    const issues = issuesOf(raw);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(/^repos\.tasker\.issueTracker\.tracker: names tracker 'missing'/);
  });

  it("reports no abortStatus line for a bad definition", () => {
    const raw = withTracker({ tracker: "hub", abortStatus: "Cancelled" }, { hub: { provider: "gitlab" } });
    const issues = issuesOf(raw);
    expect(issues).toHaveLength(1);
    expectIssueAt(issues, "trackers.hub.provider");
  });

  it("reports nothing for a github definition that no repo uses", () => {
    const raw = validConfig();
    raw.trackers = { hub: { ...hub, abortStatus: "Cancelled" } };
    expect(() => parseConfig(raw, {}, home)).not.toThrow();
  });

  it("keeps abortStatus on a jira repo", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", abortStatus: "Cancelled" };
    expect(parsedRepo(raw).issueTracker.abortStatus).toBe("Cancelled");
  });

  it("keeps abortStatus that comes from a jira definition", () => {
    const raw = withTracker({ tracker: "acme", project: "TEST" }, { acme: { ...acme, abortStatus: "Cancelled" } });
    expect(parsedRepo(raw).issueTracker.abortStatus).toBe("Cancelled");
  });

  it("rejects an empty abortStatus", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", abortStatus: "" };
    expectIssueAt(issuesOf(raw), "repos.tasker.issueTracker.abortStatus");
  });
});

describe("parseConfig GitHub board", () => {
  function withBoard(board: unknown): Record<string, unknown> {
    const raw = validConfig();
    const repos = raw.repos as Record<string, { issueTracker: Record<string, unknown> }>;
    repos.tasker.issueTracker.board = board;
    return raw;
  }

  it("accepts a board and defaults its field to Status", () => {
    const raw = withBoard({ owner: "codeguru42", number: 3, inProgress: "In progress", done: "Done", abort: "Todo" });
    expect(parsedRepo(raw).issueTracker.board).toEqual({
      owner: "codeguru42",
      number: 3,
      field: "Status",
      inProgress: "In progress",
      done: "Done",
      abort: "Todo",
    });
  });

  it("requires an owner", () => {
    expectIssueAt(issuesOf(withBoard({ number: 3 })), "repos.tasker.issueTracker.board.owner");
  });

  it("requires a positive board number", () => {
    expectIssueAt(issuesOf(withBoard({ owner: "codeguru42", number: 0 })), "repos.tasker.issueTracker.board.number");
  });

  it("rejects unknown board keys", () => {
    expect(issuesOf(withBoard({ owner: "codeguru42", number: 3, status: "In progress" }))).toContain(
      "repos.tasker.issueTracker.board.status: unrecognized key",
    );
  });

  it("refuses a board on a Jira tracker", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", board: { owner: "me", number: 3 } };
    expect(issuesOf(raw)).toContain("repos.tasker.issueTracker.board: is not accepted for the jira tracker");
  });

  it("keeps the GitHub abortStatus refusal with a board", () => {
    const raw = withBoard({ owner: "codeguru42", number: 3 });
    const repos = raw.repos as Record<string, { issueTracker: Record<string, unknown> }>;
    Object.assign(repos.tasker.issueTracker, { abortStatus: "Cancelled" });
    expect(issuesOf(raw)).toContain("repos.tasker.issueTracker.abortStatus: is not accepted for the github tracker");
  });

  it("replaces a definition board with the whole repo board", () => {
    const raw = withTracker(
      { tracker: "hub", account: "codeguru42", board: { owner: "repo-owner", number: 8 } },
      { hub: { provider: "github", board: { owner: "definition-owner", number: 3, done: "Done" } } },
    );
    expect(parsedRepo(raw).issueTracker.board).toEqual({ owner: "repo-owner", number: 8, field: "Status" });
  });
});

describe("parseConfig review targets", () => {
  it("accepts review targets on their matching providers and definitions", () => {
    const gh = validConfig();
    gh.repos.tasker.issueTracker = {
      provider: "github",
      account: "codeguru42",
      reviewLabel: "peer-review",
      inProgressStatus: "In Progress",
      doneStatus: "Done",
    };
    expect(parsedRepo(gh).issueTracker.reviewLabel).toBe("peer-review");
    expect(parsedRepo(gh).issueTracker.inProgressStatus).toBe("In Progress");
    expect(parsedRepo(gh).issueTracker.doneStatus).toBe("Done");

    const jira = withTracker({ tracker: "acme", project: "TEST" }, { acme: { ...acme, reviewStatus: "In Review" } });
    expect((parseConfig(jira, {}, home).repos.tasker.issueTracker as Record<string, unknown>).reviewStatus).toBe(
      "In Review",
    );
    expect((parseConfig(jira, {}, home).trackers.acme as Record<string, unknown>).reviewStatus).toBe("In Review");
  });

  it("rejects empty review targets", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", reviewStatus: "" };
    expectIssueAt(issuesOf(raw), "repos.tasker.issueTracker.reviewStatus");
  });

  it("rejects reviewLabel on jira and reviewStatus on github", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", reviewLabel: "review" };
    expect(issuesOf(raw)).toContain(refusedLine("reviewLabel"));
    raw.repos.tasker.issueTracker = { provider: "github", account: "codeguru42", reviewStatus: "Review" };
    expect(issuesOf(raw)).toContain("repos.tasker.issueTracker.reviewStatus: is not accepted for the github tracker");
  });

  it("rejects commas in a github reviewLabel", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "github", account: "codeguru42", reviewLabel: "one,two" };
    expect(issuesOf(raw)).toContain(
      "repos.tasker.issueTracker.reviewLabel: must not contain a comma for the github tracker",
    );
  });
});

describe("parseConfig jira tracker", () => {
  function jiraConfig(keys: Record<string, unknown>): Record<string, unknown> {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", ...keys };
    return raw;
  }

  it("gives a github repo no jira line", () => {
    const raw = validConfig();
    Object.assign(raw.repos.tasker.issueTracker, { inProgressLabel: "wip", updateOnFinish: true });
    expect(parsedRepo(raw).issueTracker.inProgressLabel).toBe("wip");
  });

  it.each(["account", "inProgressLabel", "doneLabel"])("refuses %s on a jira repo", (name) => {
    expect(issuesOf(jiraConfig({ [name]: "x" }))).toEqual([refusedLine(name)]);
  });

  describe("doneStatus", () => {
    it("accepts updateOnFinish without doneStatus", () => {
      const raw = jiraConfig({ updateOnFinish: true });
      const issueTracker = parsedRepo(raw).issueTracker;
      expect(issueTracker.updateOnFinish).toBe(true);
      expect(issueTracker.doneStatus).toBeUndefined();
    });

    it("accepts updateOnFinish with doneStatus", () => {
      const raw = jiraConfig({ updateOnFinish: true, doneStatus: "Done" });
      expect(parsedRepo(raw).issueTracker.doneStatus).toBe("Done");
    });

    it("reports every rule in one run", () => {
      const raw = jiraConfig({ account: "me", project: "bad", site: "https://bad", updateOnFinish: true });
      (raw.repos as Record<string, { verify: { commands: unknown } }>).tasker.verify.commands = [];
      raw.bogus = 1;
      const issues = issuesOf(raw);
      expect(issues).toContain(refusedLine("account"));
      expect(issues).toContain(badLine("bad"));
      expect(issues).toContain(siteLine());
      expectIssueAt(issues, "repos.tasker.verify.commands");
      expect(issues).toContain("bogus: unrecognized key");
    });
  });

  describe("site", () => {
    it.each([
      "https://example.atlassian.net",
      "example.atlassian.net/",
      "example.atlassian.net:443",
      "example",
      "a..net",
      ".a.net",
      "a.net.",
      "-a.net",
      "a.net\n",
    ])("refuses the site %j", (site) => {
      expect(issuesOf(jiraConfig({ site }))).toEqual([siteLine()]);
    });

    it("refuses a site with the Kelvin sign", () => {
      const site = String.fromCodePoint(0x212a) + "acme.atlassian.net";
      expect(issuesOf(jiraConfig({ site }))).toEqual([siteLine()]);
    });

    it("contains the line for an empty site", () => {
      expect(issuesOf(jiraConfig({ site: "" }))).toContain(siteLine());
    });

    it("gives one line and no jira text for a site that is not a string", () => {
      const issues = issuesOf(jiraConfig({ site: 5 }));
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatch(/^repos\.tasker\.issueTracker\.site: /);
      expect(issues[0]).not.toContain("host name");
    });

    it("reports a bad site of a definition under the repo", () => {
      const raw = validConfig();
      raw.trackers = { acme: { provider: "jira", site: "https://bad" } };
      raw.repos.tasker.issueTracker = { tracker: "acme", project: "TEST" };
      expect(issuesOf(raw)).toEqual([siteLine()]);
    });

    it("accepts a site in upper case and stores it in lower case", () => {
      expect(parsedRepo(jiraConfig({ site: "ACME.atlassian.net" })).issueTracker.site).toBe("acme.atlassian.net");
    });
  });

  describe("project", () => {
    const requiredLine = (key: string) =>
      `repos.${key}.issueTracker.project: is required for the jira tracker when the repo key ${key} is not a Jira project key`;

    function withoutProject(key: string): Record<string, unknown> {
      const raw = jiraConfig({});
      delete (raw.repos as Record<string, Record<string, Record<string, unknown>>>).tasker.issueTracker.project;
      const repos = raw.repos as Record<string, unknown>;
      raw.repos = { [key]: repos.tasker };
      return raw;
    }

    it.each(["test", "T-1", "1A"])("refuses the project %s", (project) => {
      expect(issuesOf(jiraConfig({ project }))).toEqual([badLine(project)]);
    });

    it("contains the line for an empty project", () => {
      expect(issuesOf(jiraConfig({ project: "" }))).toContain(badLine(""));
    });

    it("gives one line and no jira text for a project that is not a string", () => {
      const issues = issuesOf(jiraConfig({ project: 5 }));
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatch(/^repos\.tasker\.issueTracker\.project: /);
      expect(issues[0]).not.toContain("jira");
    });

    it("requires a project when the repo key is not a project key", () => {
      expect(issuesOf(withoutProject("tasker"))).toEqual([requiredLine("tasker")]);
    });

    it("names the repo key in the line for a key with a slash", () => {
      expect(issuesOf(withoutProject("acme/foo"))).toEqual([requiredLine("acme/foo")]);
    });

    it("accepts a repo key that is a project key and has no project", () => {
      expect(() => configWithTrackers({ TEST: { provider: "jira" } })).not.toThrow();
    });

    it.each(["TEST", "A_B"])("accepts the project %s", (project) => {
      expect(parsedRepo(jiraConfig({ project })).issueTracker.project).toBe(project);
    });
  });
});

describe("parseConfig skillsDirs", () => {
  function withSkillsDirs(skillsDirs: unknown): Record<string, unknown> {
    return { ...validConfig(), skillsDirs };
  }

  it("gives ~/.claude/skills, expanded, as the default", () => {
    expect(parseConfig(validConfig(), {}, home).skillsDirs).toEqual(["/home/me/.claude/skills"]);
  });

  it("expands ~ and each variable in skillsDirs", () => {
    const raw = withSkillsDirs(["~/a", "$ROOT/b", "${ROOT}/c"]);
    expect(parseConfig(raw, { ROOT: "/srv" }, home).skillsDirs).toEqual(["/home/me/a", "/srv/b", "/srv/c"]);
  });

  it("rejects a relative folder in skillsDirs", () => {
    expect(issuesOf(withSkillsDirs(["/ok", "rel"]))).toContainEqual(
      expect.stringMatching(/^skillsDirs\.1: must resolve to an absolute path/),
    );
  });

  it("rejects a skillsDirs folder with an undefined or empty variable", () => {
    expect(issuesOf(withSkillsDirs(["$UNSET/x"]))).toContainEqual(expect.stringMatching(/^skillsDirs\.0: .*\$UNSET/));
    expect(issuesOf(withSkillsDirs(["$EMPTY/x"]), { EMPTY: "" })).toContainEqual(
      expect.stringMatching(/^skillsDirs\.0: .*\$EMPTY/),
    );
  });

  it("rejects an empty skillsDirs", () => {
    expect(issuesOf(withSkillsDirs([]))).toContain("skillsDirs: Too small: expected array to have >=1 items");
  });

  it("rejects a skillsDirs that is not a list of strings", () => {
    expectIssueAt(issuesOf(withSkillsDirs("~/x")), "skillsDirs");
    expectIssueAt(issuesOf(withSkillsDirs([1])), "skillsDirs.0");
  });

  it("reports each skillsDirs problem with the other problems in one run", () => {
    const raw = { ...withSkillsDirs(["rel", "$UNSET/x"]), dataRoot: "data" };
    const issues = issuesOf(raw);
    expect(issues).toHaveLength(3);
    expectIssueAt(issues, "skillsDirs.0");
    expectIssueAt(issues, "skillsDirs.1");
    expectIssueAt(issues, "dataRoot");
  });
});

describe("parseConfig base branch field keys", () => {
  const fieldKeys = { baseBranchFieldName: "Release Branch", apiToken: FAKE_TOKEN, email: FAKE_EMAIL };

  it("accepts the three keys on a jira repo", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", ...fieldKeys };
    expect(parsedRepo(raw).issueTracker).toMatchObject(fieldKeys);
  });

  it("accepts the three keys in a definition and gives them to a repo that names it", () => {
    const raw = withTracker({ tracker: "acme", project: "TEST" }, { acme: { ...acme, ...fieldKeys } });
    const config = parseConfig(raw, {}, home);
    expect(config.trackers.acme).toMatchObject(fieldKeys);
    expect(config.repos.tasker.issueTracker).toMatchObject(fieldKeys);
  });

  it.each(["baseBranchFieldName", "apiToken", "email"])("rejects an empty %s", (key) => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", [key]: "" };
    expectIssueAt(issuesOf(raw), `repos.tasker.issueTracker.${key}`);
  });

  it("rejects releaseBranchFieldId on a repo", () => {
    const raw = validConfig();
    raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST", releaseBranchFieldId: "customfield_10001" };
    expect(issuesOf(raw)).toContain("repos.tasker.issueTracker.releaseBranchFieldId: unrecognized key");
  });

  it("rejects releaseBranchFieldId in a definition", () => {
    const raw = withTracker(
      { tracker: "acme", project: "TEST" },
      { acme: { ...acme, releaseBranchFieldId: "customfield_10001" } },
    );
    expect(issuesOf(raw)).toContain("trackers.acme.releaseBranchFieldId: unrecognized key");
  });
});
