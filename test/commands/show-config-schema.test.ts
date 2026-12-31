import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildConfigSchema } from "../../src/config/schema.js";
import { commands } from "../../src/commands/index.js";
import { runCommand, runHelp } from "../helpers/cli.js";
import { printedJson } from "../helpers/command-output.js";
import { useProcessEnv, useTempDir } from "../helpers/temp.js";

const showConfigSchemaRun = (...extra: string[]) => runCommand(commands, "show-config-schema", ...extra);

interface SchemaLike {
  _def: Record<string, unknown>;
  shape?: Record<string, SchemaLike>;
}

function expectedPaths(schema: SchemaLike, path = ""): string[] {
  const def = schema._def;
  const type = def.type;
  if (["default", "optional", "nullable", "prefault", "nonoptional"].includes(String(type))) {
    return expectedPaths(def.innerType as SchemaLike, path);
  }
  if (type === "pipe") {
    const input = def.in as SchemaLike;
    const side = input._def.type === "object" ? input : (def.out as SchemaLike);
    return expectedPaths(side, path);
  }
  if (type === "object") {
    return Object.entries(schema.shape ?? {}).flatMap(([key, child]) => {
      const childPath = path === "" ? key : `${path}.${key}`;
      return [childPath, ...expectedPaths(child, childPath)];
    });
  }
  if (type === "record") {
    const placeholder = path === "trackers" ? "<name>" : "<key>";
    const childPath = `${path}.${placeholder}`;
    return [childPath, ...expectedPaths(def.valueType as SchemaLike, childPath)];
  }
  if (type === "union" || type === "discriminatedUnion") {
    const options = (def.options ?? []) as SchemaLike[];
    // Two branches of a union can hold the same key.
    return [...new Set(options.flatMap((option) => expectedPaths(option, path)))];
  }
  return [];
}

function entriesOf(output: string): Record<string, unknown>[] {
  return JSON.parse(output) as Record<string, unknown>[];
}

describe("show-config-schema", () => {
  it("prints the schema as a JSON array with one described entry per path", async () => {
    const result = await showConfigSchemaRun();

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    expect(result.out.endsWith("\n")).toBe(true);
    const entries = entriesOf(result.out);
    expect(result.out).toBe(printedJson(entries));
    expect(
      entries.every(
        (entry) =>
          Object.keys(entry).every((key) =>
            [
              "path",
              "type",
              "required",
              "description",
              "acceptedValues",
              "default",
              "provider",
              "constraints",
            ].includes(key),
          ) &&
          typeof entry.path === "string" &&
          typeof entry.type === "string" &&
          typeof entry.required === "boolean" &&
          typeof entry.description === "string" &&
          entry.description.length > 0,
      ),
    ).toBe(true);
    const actualPaths = entries.map((entry) => entry.path);
    expect(actualPaths).toEqual(expectedPaths(buildConfigSchema({}, process.cwd()) as unknown as SchemaLike));
    expect(actualPaths).toContain("repos.<key>.forge");
    expect(actualPaths).toContain("repos.<key>.vcs.config.authorName");
  });

  it("uses nested task command names in tracker descriptions", async () => {
    const entries = entriesOf((await showConfigSchemaRun()).out);
    const byPath = new Map(entries.map((entry) => [entry.path, entry]));

    expect(byPath.get("repos.<key>.issueTracker.doneStatus")?.description).toContain("tasker task finish");
    expect(byPath.get("repos.<key>.issueTracker.reviewStatus")?.description).toContain("tasker task open-pr");
    expect(byPath.get("repos.<key>.issueTracker.reviewLabel")?.description).toContain("tasker task open-pr");
  });

  it("prints the keys of each assistant role, with the pi keys marked", async () => {
    const root = "repos.<key>.assistant";
    const entries = entriesOf((await showConfigSchemaRun(root)).out);

    expect(entries.map((entry) => entry.path)).toEqual([
      root,
      ...["plan", "execute", "review"].flatMap((role) =>
        ["", ".provider", ".model", ".effort", ".config", ".config.trustedExtensions", ".config.correctiveTurns"].map(
          (key) => `${root}.${role}${key}`,
        ),
      ),
    ]);
    const byPath = new Map(entries.map((entry) => [entry.path, entry]));
    for (const role of ["plan", "execute", "review"]) {
      expect(byPath.get(`${root}.${role}.provider`)).toMatchObject({
        required: true,
        acceptedValues: ["claude", "pi", "codex"],
      });
      expect(byPath.get(`${root}.${role}.config`)).toMatchObject({ required: false });
    }
    expect(entries.filter((entry) => entry.provider === "pi").map((entry) => entry.path)).toEqual(
      ["plan", "execute", "review"].flatMap((role) => [
        `${root}.${role}.config.trustedExtensions`,
        `${root}.${role}.config.correctiveTurns`,
      ]),
    );
  });

  it("prints each path of the session roles with its description and its rules", async () => {
    const root = "repos.<key>.sessions";
    const roles = ["orchestrator", "ticket-planner", "spec-planner", "question"];
    const subagent = (path: string) => [path, `${path}.model`, `${path}.effort`];
    const issuePlanner = (path: string) => [
      ...subagent(path),
      `${path}.subagents`,
      ...["issue-draft", "issue-review", "issue-post"].flatMap((name) => subagent(`${path}.subagents.${name}`)),
    ];
    const role = (name: string, limits: string[], subagents: string[]) => {
      const path = `${root}.${name}`;
      return [
        path,
        ...["provider", "model", "effort", "config", "config.trustedExtensions", "config.correctiveTurns"].map(
          (key) => `${path}.${key}`,
        ),
        ...limits.map((limit) => `${path}.${limit}`),
        ...(subagents.length === 0 ? [] : [`${path}.subagents`]),
        ...subagents.flatMap((key) => (key === "issue-planner" ? issuePlanner : subagent)(`${path}.subagents.${key}`)),
      ];
    };

    const entries = entriesOf((await showConfigSchemaRun(root)).out);

    expect(entries.map((entry) => entry.path)).toEqual([
      root,
      ...role(
        "orchestrator",
        ["maxTaskSubagents", "maxPlannerSubagents"],
        ["issue-planner", "write", "opener", "reuse", "task"],
      ),
      ...role(
        "ticket-planner",
        ["maxPlannerSubagents"],
        ["issue-planner", "write", "opener", "reuse", "ticket-list", "ticket-list-review"],
      ),
      ...role("spec-planner", [], ["write", "opener", "reuse"]),
      ...role("question", [], []),
    ]);
    for (const entry of entries) expect(entry.description, String(entry.path)).toMatch(/\w/);
    // Only sessions, a role and the config of a role are optional.
    expect(entries.filter((entry) => entry.required === false).map((entry) => entry.path)).toEqual([
      root,
      ...roles.flatMap((name) => [
        `${root}.${name}`,
        ...["config", "config.trustedExtensions", "config.correctiveTurns"].map((key) => `${root}.${name}.${key}`),
      ]),
    ]);
    expect(entries.filter((entry) => entry.provider === "pi").map((entry) => entry.path)).toEqual(
      roles.flatMap((name) => [`${root}.${name}.config.trustedExtensions`, `${root}.${name}.config.correctiveTurns`]),
    );
    const byPath = new Map(entries.map((entry) => [entry.path, entry]));
    for (const name of roles) {
      expect(byPath.get(`${root}.${name}.provider`)).toMatchObject({ acceptedValues: ["claude", "pi"] });
      expect(byPath.get(`${root}.${name}.effort`)).toMatchObject({
        acceptedValues: ["low", "medium", "high", "xhigh", "max"],
      });
      expect(byPath.get(`${root}.${name}`)?.description).toMatch(new RegExp(name.replace("-", " "), "i"));
    }
  });

  it("prints the selected path and all descendants in schema order", async () => {
    const entries = entriesOf((await showConfigSchemaRun("repos.<key>.forge")).out);

    expect(entries.map((entry) => entry.path)).toEqual([
      "repos.<key>.forge",
      "repos.<key>.forge.provider",
      "repos.<key>.forge.account",
      "repos.<key>.forge.mergeMethod",
      "repos.<key>.forge.draftPr",
    ]);
  });

  it.each(["task", "opener", "reuse"])("prints the entries of the subagent role %s", async (role) => {
    const entries = entriesOf((await showConfigSchemaRun(`repos.<key>.sessions.models.${role}`)).out);

    expect(entries.map((entry) => entry.path)).toEqual([
      `repos.<key>.sessions.models.${role}`,
      `repos.<key>.sessions.models.${role}.model`,
      `repos.<key>.sessions.models.${role}.effort`,
    ]);
    for (const entry of entries) expect(entry.description).not.toBe("");
  });

  it("prints the optional spec-planner role and its required fields", async () => {
    const result = await showConfigSchemaRun("repos.<key>.sessions.models.spec-planner");
    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    const entries = entriesOf(result.out);

    expect(entries.map((entry) => entry.path)).toEqual([
      "repos.<key>.sessions.models.spec-planner",
      "repos.<key>.sessions.models.spec-planner.model",
      "repos.<key>.sessions.models.spec-planner.effort",
    ]);
    expect(entries[0]).toMatchObject({ required: false });
    expect(entries[1]).toMatchObject({ required: true });
    expect(entries[2]).toMatchObject({ required: true, acceptedValues: ["low", "medium", "high", "xhigh", "max"] });
    expect(entries[0]?.description).toMatch(/spec planner/i);
  });

  it("prints a key for each planner role and no key planner", async () => {
    const result = await showConfigSchemaRun("repos.<key>.sessions.models");
    expect(result.code).toBe(0);
    const paths = entriesOf(result.out).map((entry) => String(entry.path));

    for (const role of ["ticket-planner", "issue-planner", "ticket-list", "ticket-list-review"]) {
      expect(paths).toContain(`repos.<key>.sessions.models.${role}`);
    }
    const oldPath = "repos.<key>.sessions.models.planner";
    expect(paths.filter((path) => path === oldPath || path.startsWith(`${oldPath}.`))).toEqual([]);
  });

  it("prints the counts of planner subagents and task subagents", async () => {
    const entries = entriesOf((await showConfigSchemaRun("repos.<key>.sessions")).out);
    const byPath = new Map(entries.map((entry) => [entry.path, entry]));

    expect(byPath.get("repos.<key>.sessions.maxPlannerSubagents")).toMatchObject({ default: 3 });
    expect(byPath.get("repos.<key>.sessions.maxTaskSubagents")).toMatchObject({ default: 3 });
    expect(byPath.get("repos.<key>.sessions.maxPlannerSubagents")?.description).toMatch(/planner subagents/i);
    expect(byPath.get("repos.<key>.sessions.maxTaskSubagents")?.description).toMatch(/task subagents/i);
    expect(byPath.get("repos.<key>.sessions")?.description).toMatch(/planner subagents.*task subagents/i);
  });

  it("names each kind of subagent in the description of sessions", async () => {
    const path = "repos.<key>.sessions";
    const result = await showConfigSchemaRun(path);
    expect(result.code).toBe(0);
    const entry = entriesOf(result.out).find((item) => item.path === path);
    expect(entry?.description).toMatch(
      /planner, ticket list, ticket list review, draft, review, post, write, opener, reuse and task subagents/,
    );
  });

  it("names the orchestrator and the ticket planner in the description of maxPlannerSubagents", async () => {
    const path = "repos.<key>.sessions.maxPlannerSubagents";
    const result = await showConfigSchemaRun(path);
    expect(result.code).toBe(0);
    const entries = entriesOf(result.out);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ path, default: 3 });
    expect(entries[0]?.description).toMatch(/one orchestrator.*one ticket planner/i);
  });

  it("prints tracker provider metadata and field defaults", async () => {
    const entries = entriesOf((await showConfigSchemaRun()).out);
    const byPath = new Map(entries.map((entry) => [entry.path, entry]));

    expect(byPath.get("trackers.<name>.provider")).toMatchObject({ acceptedValues: ["github", "jira"] });
    expect(byPath.get("trackers.<name>.account")).toMatchObject({ provider: "github" });
    expect(byPath.get("trackers.<name>.apiToken")).toMatchObject({ provider: "jira" });
    expect(byPath.get("trackers.<name>.assignee")).toMatchObject({ default: "@me" });
    expect(byPath.get("repos.<key>.forge.mergeMethod")).toMatchObject({
      acceptedValues: ["merge", "squash", "rebase"],
      default: "merge",
    });
    expect(byPath.get("repos.<key>.forge.draftPr")).toMatchObject({ default: false });
    expect(byPath.get("repos.<key>.verify.commands")).toMatchObject({ constraints: { minItems: 1 } });
    expect(byPath.get("repos.<key>.verify.commands")).toMatchObject({
      constraints: { items: { minLength: 1 } },
    });
    expect(byPath.get("repos.<key>.verify.env")).toMatchObject({
      constraints: { items: { pattern: "^[A-Za-z_][A-Za-z0-9_]*$" } },
    });
    expect(byPath.get("repos.<key>.bootstrap.env")).toMatchObject({
      constraints: { items: { pattern: "^[A-Za-z_][A-Za-z0-9_]*$" } },
    });
    expect(byPath.get("repos.<key>.bootstrap.commands")).not.toHaveProperty("constraints.items");
    for (const path of [
      "repos.<key>.issueTracker.match.labels",
      "repos.<key>.issueTracker.match.components",
      "repos.<key>.assistant.plan.config.trustedExtensions",
    ]) {
      expect(byPath.get(path)).toMatchObject({ constraints: { items: { minLength: 1 } } });
    }
    expect(byPath.get("repos.<key>.issueTracker.account")?.provider).toBe("github");
    expect(byPath.get("repos.<key>.issueTracker.provider")?.required).toBe(false);
    expect(byPath.get("repos.<key>.issueTracker.provider")?.description).toMatch(
      /without `?tracker`?.*absent.*`?tracker`?/i,
    );
    expect(byPath.get("trackers.<name>.provider")?.required).toBe(true);
    expect(byPath.get("repos.<key>.issueTracker.match")?.description).toMatch(/labels.*components/i);
    expect(byPath.get("repos.<key>.issueTracker.account")?.description).toMatch(/GitHub.*requires.*Jira.*refuses/i);
    expect(byPath.get("repos.<key>.issueTracker.doneStatus")?.description).toMatch(
      /configuration loads without.*updateOnFinish.*key is missing.*doctor warns.*done write.*fails and only warns/i,
    );
    expect(byPath.get("trackers")?.default).toEqual({});
    expect(byPath.get("repos.<key>.vcs")?.default).toEqual({ provider: "git", config: {} });
    expect(byPath.get("repos.<key>.assistant.plan.config.trustedExtensions")?.default).toEqual([]);
    expect(byPath.get("repos.<key>.issueTracker.assignee")?.description).toMatch(/GitHub.*comma/i);
    expect(byPath.get("repos.<key>.issueTracker.inProgressLabel")?.description).toMatch(/GitHub.*comma/i);
    expect(byPath.get("repos.<key>.issueTracker.doneLabel")?.description).toMatch(/GitHub.*comma/i);
    expect(byPath.get("repos.<key>.issueTracker.inProgressLabel")?.description).toMatch(/Jira.*refuses/i);
    expect(byPath.get("repos.<key>.issueTracker.doneLabel")?.description).toMatch(/Jira.*refuses/i);
    expect(byPath.get("repos.<key>.issueTracker.abortStatus")?.description).toMatch(/GitHub.*refuses/i);
    expect(byPath.get("repos.<key>.issueTracker.project")?.description).toMatch(
      /If it is absent, tasker uses the repo key\. For Jira, a set project must be a Jira project key/i,
    );
    expect(byPath.get("repos.<key>.issueTracker.site")?.description).toMatch(/Jira.*bare.*host.*dot/i);
    expect(byPath.get("repos.<key>.defaultBaseBranch")?.description).toMatch(/refs\/heads\//);
    for (const path of ["repos.<key>.verify.env", "repos.<key>.bootstrap.env"]) {
      expect(byPath.get(path)?.description).toMatch(/\^\[A-Za-z_\]\[A-Za-z0-9_\]\*\$/);
      expect(byPath.get(path)?.description).toMatch(/TASKER_/);
      expect(byPath.get(path)?.description).toMatch(/already receives.*HOME/i);
    }
    expect(byPath.get("dataRoot")?.description).toMatch(/expand.*~.*\$NAME.*\$\{NAME\}.*absolute/i);
    expect(byPath.get("skillsDirs")?.description).toMatch(/expand.*~.*\$NAME.*\$\{NAME\}.*absolute/i);
    expect(byPath.get("repos.<key>.issueTracker.site")?.description).toMatch(/ASCII.*uppercase.*lowercase/i);
    expect(byPath.get("repos.<key>.issueTracker.provider")?.description).toMatch(/^The kind of tracker\./);
    expect(byPath.get("repos.<key>.issueTracker.project")?.description).toMatch(/If it is absent.*repo key/i);
    expect(byPath.get("repos.<key>.sessions.models.ticket-planner.model")?.description).toMatch(
      /model of the agent kind/i,
    );
    expect(byPath.has("repos.<key>.sessions.models.question.model")).toBe(true);
    expect(byPath.has("repos.<key>.sessions.models.question.effort")).toBe(true);
    expect(byPath.get("repos.<key>.sessions.models.question")?.description).toMatch(/question sessions/i);
    for (const role of [
      "issue-planner",
      "ticket-list",
      "ticket-list-review",
      "issue-draft",
      "issue-review",
      "issue-post",
      "write",
      "opener",
      "reuse",
      "task",
    ]) {
      expect(byPath.has(`repos.<key>.sessions.models.${role}.model`)).toBe(true);
      expect(byPath.has(`repos.<key>.sessions.models.${role}.effort`)).toBe(true);
    }
    const subagentWords: Record<string, RegExp> = {
      "issue-planner": /planner subagents/i,
      "ticket-list": /ticket list subagents/i,
      "ticket-list-review": /ticket list review subagents/i,
      "issue-draft": /draft subagent/i,
      "issue-review": /review subagent/i,
      "issue-post": /post subagent/i,
      write: /write subagent/i,
      opener: /opener subagent.*question pane/i,
      reuse: /reuse subagent.*question pane/i,
      task: /task subagent/i,
    };
    for (const [role, pattern] of Object.entries(subagentWords)) {
      expect(byPath.get(`repos.<key>.sessions.models.${role}`)?.description).toMatch(pattern);
    }
    expect(byPath.get("repos.<key>.sessions.models.ticket-planner")?.description).toMatch(/ticket planner sessions/i);
    expect(byPath.get("repos.<key>.sessions.models.ticket-planner")?.description).not.toMatch(/subagent/i);
    expect(byPath.get("repos.<key>.sessions")?.description).toMatch(
      /draft, review, post, write, opener, reuse and task subagents/i,
    );
    for (const path of [
      "repos.<key>.sessions.kind",
      "repos.<key>.sessions.models",
      "repos.<key>.sessions.models.ticket-planner.model",
      "repos.<key>.sessions.models.ticket-planner.effort",
    ]) {
      expect(byPath.get(path)?.description).toMatch(/subagent role/i);
    }
    expect(byPath.get("repos.<key>.assistant.plan.config.trustedExtensions")?.description).toMatch(/only pi/i);
    expect(byPath.get("repos.<key>.assistant.plan.model")?.description).toMatch(/provider/i);
    expect(byPath.get("repos.<key>.sessions")?.description).toMatch(
      /models of ticket planner and orchestrator sessions.*models of question and spec planner sessions/i,
    );
    expect(byPath.get("repos.<key>.sessions.models.ticket-planner.model")?.description).toMatch(/provider/i);
    expect(
      [...byPath.keys()].filter((path) => String(path).startsWith("repos.<key>.sessions.models.operator")),
    ).toEqual([]);
    expect(byPath.get("repos.<key>.sessions")?.description).not.toMatch(/operator/i);
    expect(
      [...byPath.keys()].filter((path) => /operator session/i.test(String(byPath.get(path)?.description))),
    ).toEqual([]);
    expect(byPath.get("repos.<key>.issueTracker.site")?.description).toMatch(/site of the tracker/i);
    expect(byPath.get("repos.<key>.issueTracker.abortStatus")?.provider).toBe("jira");
    expect(byPath.get("repos.<key>.assistant.plan.config.trustedExtensions")?.provider).toBe("pi");
    expect(byPath.get("repos.<key>.vcs.provider")).toMatchObject({ required: false, default: "git" });
  });

  it.each(["repos.codeguru42/tasker.forge", "no.such.key"])("rejects unknown path %s", async (path) => {
    expect(await showConfigSchemaRun(path)).toEqual({
      code: 1,
      out: "",
      err: `configuration key path not found: ${path}\n`,
    });
  });

  it("does not read a missing configuration file", async () => {
    const path = join(useTempDir("tasker-schema-"), "missing.json");
    useProcessEnv({ TASKER_CONFIG: path });

    expect(await showConfigSchemaRun()).toMatchObject({ code: 0, err: "" });
  });

  it("shows help and rejects output format flags", async () => {
    const { code, help } = await runHelp(commands, "show-config-schema");
    expect(code).toBe(0);
    expect(help).toContain("configuration schema");
    expect((await showConfigSchemaRun("--json")).err).toContain("error: unknown option '--json'");
  });
});
