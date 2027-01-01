import { describe, expect, it } from "vitest";
import {
  flat,
  markdownSection,
  markdownSectionWithParts,
  markdownSubsection,
  readDoc,
  sharedWordRuns,
} from "./helpers/doc-text.js";

const HEADING = "The overrides of a start";
const sessionsDoc = readDoc("docs/sessions.md");
const configDoc = readDoc("docs/config.md");
const OPTIONS_LINK = "(../skills/tasker/references/ticket-planner.md#the-override-options)";
const sectionOf = (heading: string) => flat(markdownSection(sessionsDoc, heading));

describe("the overrides of a start in docs/sessions.md", () => {
  it.each([
    // The term
    "An override is a value that an option of a start command gives to the session of that start.",
    "The start commands are `tasker orchestrator start`, `tasker orchestrator handoff`, `tasker ticket-planner start`, `tasker ticket-planner handoff` and `tasker spec-planner start`.",
    OPTIONS_LINK,
    // The rule for the subagents
    "The field `subagent_overrides` of the start prompt gives the values of `--subagents`, or `null`.",
    "They apply to the running session and to all its subagents, for the whole session.",
    "At each subagent start, the session reads the configuration and puts the given values on top.",
    "A value that the field does not give comes from this read.",
    "After a failed read, the session uses the given values and passes no other value.",
    "A missing entry stays a failed start, also with an override.",
    "The session keeps the field through a compaction.",
    "A session with no such field in its start prompt has no override.",
    // The rule for the provider
    "The provider of a running session is the provider with which it started, and not the configured provider.",
  ])("have their home in the section: %s", (words) => {
    expect(sectionOf(HEADING)).toContain(words);
  });

  it("leave the rule for the configuration file to the home of the options", () => {
    expect(sectionOf(HEADING)).not.toContain("An override does not change the configuration file.");
  });

  it("are in the list of the sections at the start of the page", () => {
    expect(flat(sessionsDoc.split("\n## ")[0])).toContain(`"${HEADING}"`);
  });

  it.each(["The start of a session by the user", "The start of a herdr session"])(
    "do not exist for a start by hand: %s",
    (heading) => {
      const section = sectionOf(heading);
      expect.soft(section).toContain("This start uses the configuration and no override of an earlier session.");
      expect.soft(section).toContain("It stores no start values.");
    },
  );

  it("are the only null field of the crash rule for a new session", () => {
    const section = sectionOf("The start of a herdr session");
    expect(section).toContain("with `null` in `subagent_overrides`");
    expect(section).not.toContain("session_handoff_path");
  });

  it("decide the rename of tasker ticket-planner name", () => {
    expect(sectionOf("The read of the own name")).toContain(
      "The provider with which the session started decides the rename of `tasker ticket-planner name`.",
    );
  });
});

describe("the overrides of a start in docs/config.md", () => {
  const sessions = flat(markdownSection(configDoc, "`sessions`"));
  const seam = flat(markdownSubsection(configDoc, "The seam of a provider"));

  it.each([
    `[${HEADING}](sessions.md#the-overrides-of-a-start)`,
    `[The override options]${OPTIONS_LINK} gives the rules of the options, also for the values after a later handoff.`,
    // The entry
    "A start needs the entry of its role also when the options give each value, because the entry holds the limits.",
    // The values
    "The loader tests the values of a start as it tests an entry.",
  ])("are in the section of the key sessions: %s", (words) => {
    expect(sessions).toContain(words);
  });

  it.each([
    "which takes the upstream",
    "the start also needs `--config '{}'`",
    "accepts only `--subagents` of these options",
  ])("leave this rule to the home of the options: %s", (words) => {
    expect(sessions).not.toContain(words);
  });

  it("have no limit to one start", () => {
    expect(sessions).not.toContain("For one start, the options");
  });

  it("are in the row of the key provider", () => {
    const rows = markdownSection(configDoc, "`sessions`")?.split("\n") ?? [];
    const row = rows.find((line) => line.startsWith("| `provider` "));
    expect.soft(row).not.toContain("The program that runs the session and each of its subagents. ");
    expect.soft(row).toContain("A start can override it with `--provider`.");
  });

  it.each([
    {
      old: "A subagent runs under the provider of its role",
      now: "A subagent runs under the provider with which its session started",
    },
    {
      old: "The command uses the entry `orchestrator`.",
      now: "The command uses the entry `orchestrator`, with the overrides of the start on top.",
    },
    {
      old: "Each of these starts of a ticket planner uses the entry `ticket-planner`.",
      now: "Each of these starts of a ticket planner uses the entry `ticket-planner`, and a start with the command puts its overrides on top.",
    },
    {
      old: "under the provider of the entry `ticket-planner`",
      now: "The ticket planner starts each planner subagent under the provider with which its own session started",
    },
    {
      old: "uses the provider, the model and the effort of the entry `spec-planner` only when it launches a session",
      now: "When `tasker spec-planner start` launches a session, it uses the entry `spec-planner`, with the overrides of the start on top.",
    },
    {
      old: "For a session of a role, the key is `sessions.<role>.provider`.",
      now: "For a session of a role, the option `--provider` of its start gives the provider, or else the key `sessions.<role>.provider`.",
    },
  ])("replace the old sentence: $old", ({ old, now }) => {
    expect.soft(sessions).not.toContain(old);
    expect.soft(sessions).toContain(now);
  });

  it("replace the old sentence of the seam", () => {
    expect.soft(seam).not.toContain("The provider of such a session is the `provider` of its entry in `sessions`.");
    expect
      .soft(seam)
      .toContain(
        "The provider of such a session is the value of `--provider` of its start, or else the `provider` of its entry in `sessions`.",
      );
  });
});

describe("the stored start values in docs/dev/code/data-root.md", () => {
  const section = markdownSection(readDoc("docs/dev/code/data-root.md"), "The role database") ?? "";

  it.each([
    ["session_id", "The random UUID that tasker made for the session. `claude` and `pi` get it with `--session-id`."],
    [
      "provider_session_id",
      "NULL for `claude` and for `pi`, because both use the session ID of tasker. " +
        "For `codex`, it is the Codex ID, or NULL until the name step stores it.",
    ],
    ["provider", "The provider of the session."],
    ["model", "The model of the session."],
    ["effort", "The effort of the session."],
    ["config", "The `config` of the session as JSON text, with no default filled in. `{}` if there is none."],
    ["subagents", "The model and the effort of each subagent of both levels as JSON text."],
  ])("have a table row for the column %s", (column, words) => {
    const rows = section.split("\n").filter((line) => line.startsWith(`| \`${column}\` `));
    expect(rows).toHaveLength(1);
    expect(flat(rows[0])).toContain(words);
  });

  it.each([
    "Schema version 6 adds the seven columns of the start values to `role_sessions`.",
    "The start values of a session are its base values with the overrides of the start on top.",
    "The base values are the values of the role entry.",
    "For `tasker ticket-planner handoff` and `tasker orchestrator handoff`, they are the start values of the newest row of the role, if none of the five values is NULL.",
    "(../../sessions.md#the-overrides-of-a-start)",
    // The rows with NULL
    "A row that an older schema version stored has NULL in each of these columns.",
    "With `--no-session`, `tasker spec-planner start` stores only `subagents`, and the other six columns are NULL.",
    // The commands that store other values
    "`tasker ticket-planner name` stores the values of its option `--start-values`.",
    "`tasker ticket-planner handoff` and `tasker orchestrator handoff` store the values of the new session, and not those of the old session.",
    // One set of values for the subagents
    "The row holds one set of subagent values, as they were at the start.",
    "The row is a history of the start, so a later change of the configuration does not change it.",
    "tasker stores no row for a subagent.",
    // The unique index
    "Two rows cannot have the same session ID.",
  ])("have their text in the section: %s", (words) => {
    expect(flat(section)).toContain(words);
  });
});

describe("the lookup of the session ID in docs/dev/code/data-root.md", () => {
  const dataRootDoc = flat(readDoc("docs/dev/code/data-root.md"));

  it.each([
    "The command looks for a session with the session ID of `--start-values`",
    "the unique index refuses the second row",
  ])("has its text: %s", (words) => {
    expect(dataRootDoc).toContain(words);
  });

  it("takes the place of the old text", () => {
    expect(dataRootDoc).not.toContain("`tasker ticket-planner name` does no such lookup.");
  });
});

/** Give the lines after the line of the heading, up to the next heading of any level, on one line. */
function partOf(path: string, headingLine: string): string {
  const lines = readDoc(path).split("\n");
  const start = lines.indexOf(headingLine);
  expect(start, `${headingLine} in ${path}`).toBeGreaterThan(-1);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,6} /.test(line));
  return flat((end === -1 ? rest : rest.slice(0, end)).join("\n"));
}

describe("the overrides of a start at each subagent start", () => {
  it.each([
    { path: "docs/dev/planner-subagent/planner-subagent.md", heading: "## The start", root: "../../" },
    { path: "docs/dev/planner.md", heading: "#### The subagents of the list", root: "../" },
    { path: "docs/dev/planner.md", heading: "### The drafts of a session with no role", root: "../" },
    {
      path: "docs/dev/orchestrator/pick-the-tickets.md",
      heading: "### The start of a task subagent",
      root: "../../",
    },
    {
      path: "docs/dev/question-pane/question-pane.md",
      heading: "#### The model of an opener subagent or a reuse subagent",
      root: "../../",
    },
    {
      path: "docs/dev/question-pane/question-pane.md",
      heading: "#### The actor of each write action",
      root: "../../",
    },
  ])("win over the entry in $path, $heading", ({ path, heading, root }) => {
    expect(partOf(path, heading)).toContain(
      `[${HEADING}](${root}sessions.md#the-overrides-of-a-start) win over the entry, also after a failed read.`,
    );
  });
});

describe("the start values of a ticket set planner in docs/dev/planner.md", () => {
  it.each([
    "The session takes the value of `--start-values` from its start prompt.",
    "Each run of `tasker ticket-planner name` before the name is stored uses the same `--start-values` argument, also after a refused name.",
  ])("have their steps in the part of this planner: %s", (words) => {
    expect(partOf("docs/dev/planner.md", "### The ticket set planner")).toContain(words);
  });
});

describe("the provider of a running session in the docs", () => {
  // One sentence names the provider with which a session started, and it links to the rule.
  const RUNNING_PROVIDER =
    /the provider with which [^.]{1,80} started, as \[The overrides of a start\]\(\.\.\/\.\.\/sessions\.md#the-overrides-of-a-start\) says/i;
  const PLANNER_SUBAGENT = "docs/dev/planner-subagent/planner-subagent.md";
  const QUESTION_PANE = "docs/dev/question-pane/question-pane.md";
  const PANE_PROPOSALS = "docs/dev/shared/pane-proposals.md";
  const DOC_READS = "docs/dev/shared/doc-reads.md";
  const GLOSSARY = "docs/dev/shared/GLOSSARY.md";

  it.each([
    [PLANNER_SUBAGENT, "## The provider of the orchestrator"],
    [PLANNER_SUBAGENT, "## The start"],
    [QUESTION_PANE, "#### The model of an opener subagent or a reuse subagent"],
    [QUESTION_PANE, "### The check of the pane owner"],
    [QUESTION_PANE, "### Close and continue"],
    [QUESTION_PANE, "### State table"],
    [DOC_READS, "### The covered sessions"],
    [PANE_PROPOSALS, "## The providers"],
  ])("is the provider of the start in %s, %s", (path, heading) => {
    expect(partOf(path, heading)).toMatch(RUNNING_PROVIDER);
  });

  it("holds for the orchestrator and for the ticket planner", () => {
    const part = partOf(PLANNER_SUBAGENT, "## The provider of the orchestrator");
    expect(part).toMatch(/the provider with which the orchestrator or the ticket planner started/i);
  });

  it("is the provider of the start in the glossary entry of the planner subagent", () => {
    const entry = readDoc(GLOSSARY)
      .split(/\n\s*\n/)
      .find((block) => block.startsWith("**Planner subagent**"));
    expect(flat(entry)).toMatch(RUNNING_PROVIDER);
  });

  it.each([
    [PLANNER_SUBAGENT, "the provider of its role"],
    [DOC_READS, "entry `sessions.orchestrator`"],
    [PANE_PROPOSALS, "its configured provider"],
    [GLOSSARY, "the configured planner-subagent start path"],
  ])("takes the place of the old text in %s: %s", (path, old) => {
    expect(flat(readDoc(path))).not.toContain(old);
  });
});

describe("the override options in the references of the tasker skill", () => {
  const reference = (name: string) => readDoc(`skills/tasker/references/${name}.md`);
  const OPTIONS_HEADING = "The override options";
  const optionsPart = (name: string) => flat(markdownSection(reference(name), OPTIONS_HEADING));

  const HOME = "ticket-planner";

  it.each([
    "--provider <provider>",
    "--model <model>",
    "--effort <effort>",
    "--config <json>",
    "--subagents <json>",
    // The scope
    "`tasker orchestrator start`",
    "`tasker orchestrator handoff`",
    "`tasker ticket-planner start`",
    "`tasker ticket-planner handoff`",
    "`tasker spec-planner start`",
    "A later handoff of a ticket planner or of an orchestrator keeps an override.",
    "They do not change the configuration file.",
    // The limits of the values
    "tasker tests and stores the config, but it has no effect on the session yet.",
    "The option `--provider` is not the flag `--provider` of pi, which takes the upstream.",
    "`--config '{}'`",
    // The running session
    "`subagent_overrides`",
    "(../../../docs/sessions.md#the-overrides-of-a-start)",
    // The errors
    "`--config is not valid JSON: <error>`",
    "`--config must be a JSON object`",
    "`--subagents is not valid JSON: <error>`",
    "`--subagents must be a JSON object`",
    "`the start values of the role <role> are not valid:`",
    // The stored values
    "tasker stores the start values and the session ID of the session in the role database.",
    "(../../../docs/dev/code/data-root.md#the-role-database)",
  ])("have their home in ticket-planner.md: %s", (words) => {
    expect(optionsPart(HOME)).toContain(words);
  });

  describe("in the section of tasker ticket-planner handoff", () => {
    const handoffPart = () => markdownSectionWithParts(reference(HOME), "`tasker ticket-planner handoff`");

    it.each([
      "[<override options>]",
      "(#the-override-options)",
      "The stored values take the place of the role entry.",
      "The field `subagent_overrides` holds all entries of the start values.",
    ])("have the text: %s", (words) => {
      expect(flat(handoffPart())).toContain(words);
    });

    it("have no copy of the text of the home", () => {
      const part = handoffPart();
      expect(part).toBeDefined();
      expect(sharedWordRuns(part ?? "", optionsPart(HOME))).toEqual([]);
    });
  });

  describe.each(["orchestrator", "spec-planner"])("%s.md", (name) => {
    it.each([
      ...["`--provider`", "`--model`", "`--effort`", "`--config`", "`--subagents`"],
      "(ticket-planner.md#the-override-options)",
    ])("has in its section of the options: %s", (words) => {
      expect(optionsPart(name)).toContain(words);
    });

    it("has no copy of the text of the home", () => {
      expect(sharedWordRuns(optionsPart(name), optionsPart(HOME))).toEqual([]);
    });
  });

  it("are in the usage text of tasker ticket-planner start", () => {
    expect(markdownSection(reference(HOME), "`tasker ticket-planner`")).toContain("[<override options>]");
  });

  describe("in the section of tasker orchestrator handoff", () => {
    const handoffPart = () => markdownSectionWithParts(reference("orchestrator"), "`tasker orchestrator handoff`");

    it.each([
      "[<override options>]",
      "(ticket-planner.md#the-override-options)",
      "The stored values take the place of the role entry.",
    ])("have the text: %s", (words) => {
      expect(flat(handoffPart())).toContain(words);
    });

    it("have no copy of the text of the home", () => {
      const part = handoffPart();
      expect(part).toBeDefined();
      expect(sharedWordRuns(part ?? "", optionsPart(HOME))).toEqual([]);
    });
  });

  it.each(["A handoff does not use this command", "A handoff takes none of these options"])(
    "no longer say of an orchestrator: %s",
    (old) => {
      expect(flat(reference("orchestrator"))).not.toContain(old);
    },
  );

  it.each([
    [
      "Start with no initial name",
      "This start stores no start values. The start prompt gives them to the session as the value of `--start-values`.",
    ],
    [
      "`tasker ticket-planner name`",
      "Each run of the command before the name is stored uses the same `--start-values` argument, also after a refused name.",
    ],
  ])("give the rules of a ticket planner in the section %s", (heading, words) => {
    expect(flat(markdownSection(reference("ticket-planner"), heading))).toContain(words);
  });

  it("say that the provider of the start decides the rename of a ticket planner", () => {
    expect(flat(markdownSubsection(reference("ticket-planner"), "The steps of the name"))).toContain(
      "The `provider` in `--start-values` decides the rename.",
    );
  });

  it("say that the command looks for the session ID in the role database", () => {
    expect(flat(markdownSubsection(reference("ticket-planner"), "The steps of the name"))).toContain(
      "It makes sure that the role database has no session with the `session_id` of `--start-values`.",
    );
  });

  it("give the error for a session that already has a name", () => {
    const errors = flat(markdownSubsection(reference("ticket-planner"), "Errors of the name"));
    expect.soft(errors).toContain('`this session already has a name: "<initial name>"`');
    expect.soft(errors).not.toContain("A second run with the same name also gives this error.");
  });

  it.each([
    "`error: required option '--start-values <json>' not specified`",
    "`--start-values is not valid JSON: <error>`",
    "`--start-values must be a JSON object`",
    "`--start-values is not valid:`",
    "`the values of --start-values are not valid:`",
  ])("give the error of --start-values: %s", (error) => {
    expect(flat(markdownSubsection(reference("ticket-planner"), "Errors of the name"))).toContain(error);
  });

  it.each([
    "`--no-session` refuses `--provider`, `--model`, `--effort` and `--config`.",
    "`--no-session does not accept <options>: the current session goes on with its own values`",
    "With `--no-session`, `--subagents` changes the values of the subagents of the current session.",
    "A start with `--no-session` stores only the subagent values of the entry `spec-planner`, with `--subagents` on top.",
    "tasker compares these values with the provider of the entry `spec-planner`, and not with the provider of the current session.",
  ])("give the rules of --no-session: %s", (words) => {
    expect(optionsPart("spec-planner")).toContain(words);
  });

  it.each([
    ["orchestrator", "The session uses the provider, the model and the effort of `sessions.orchestrator`."],
    ["ticket-planner", "The session uses the provider, the model and the effort of `sessions.ticket-planner`."],
    ["ticket-planner", "The provider, the model, the effort and the output are also the same as in the first start."],
    ["ticket-planner", "The `provider` of the entry `ticket-planner` decides the rename."],
    ["spec-planner", "under the provider of the entry `sessions.spec-planner`"],
    ["spec-planner", "with the provider, the model and the effort of `sessions.spec-planner`"],
    ["spec-planner", "only to make sure that they exist"],
  ])("no longer say in %s.md: %s", (name, old) => {
    expect(flat(reference(name))).not.toContain(old);
  });
});

describe("the override options in skills/tasker/SKILL.md", () => {
  const skill = readDoc("skills/tasker/SKILL.md");

  it("are named for the start commands and for the handoff commands", () => {
    expect(flat(markdownSubsection(skill, "Override options"))).toContain(
      "The commands `tasker orchestrator start`, `tasker orchestrator handoff`, `tasker ticket-planner start`, `tasker ticket-planner handoff` and `tasker spec-planner start` take `--provider`, `--model`, `--effort`, `--config` and `--subagents`.",
    );
  });

  it("have a link to their home", () => {
    expect(flat(markdownSubsection(skill, "Override options"))).toContain(
      "(references/ticket-planner.md#the-override-options)",
    );
  });

  it.each([
    "`--subagents <json>` and `--subagents=<json>`",
    "The JSON of `--subagents` is one argument, from the first `{` to the matching `}`, also with spaces in it.",
    "A brace inside a JSON string does not count.",
    "If one pair of single quotes or double quotes stands around the JSON, remove this pair.",
    'planner M33 — Next --subagents {"write": {"model": "opus", "effort": "high"}} --report-to w11:pG',
  ])("have the rule for a planner request: %s", (words) => {
    expect(flat(skill)).toContain(words);
  });
});
