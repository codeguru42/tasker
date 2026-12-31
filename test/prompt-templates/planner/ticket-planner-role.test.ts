import { existsSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const GLOSSARY = "docs/dev/shared/GLOSSARY.md";
const PANE_PROPOSALS = "docs/dev/shared/pane-proposals.md";

/** Give the path of each file that can name the role. */
function scannedPaths(): string[] {
  const folders = ["docs", "prompt-templates", "skills", ".claude/skills/session-review", "src", "test"];
  const found = folders.flatMap((folder) =>
    readdirSync(packagePath(folder), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(packagePath("."), join(entry.parentPath, entry.name))),
  );
  return ["AGENTS.md", ...found];
}

// The mark at the start of a line of a comment.
const COMMENT_MARK = /^[ \t]*(?:\/\/|\*)/gm;

// The files do not change during the tests, so each search uses the same texts. Each line loses its comment mark, and
// then the wrapped lines join. As a result, a search also finds a name that wraps in a comment.
const SCANNED_TEXTS = scannedPaths().map((path) => ({ path, text: flat(readDoc(path).replace(COMMENT_MARK, "")) }));

/** Give `<path>: <count>` for each file that holds a match. The case of letters does not count. */
function filesWith(pattern: string): string[] {
  return SCANNED_TEXTS.flatMap(({ path, text }) => {
    const count = [...text.matchAll(new RegExp(pattern, "gi"))].length;
    return count === 0 ? [] : [`${path}: ${count}`];
  });
}

// Each old name is built from parts, so that the search does not find this file.
describe("the old names of the ticket planner", () => {
  it.each([
    ["M32", "ticket planner"],
    ["ticket", "planning session"],
    ["M32", "session"],
    ["ticket", "session"],
    ["ticket planner", "with no milestone"],
    ["ticket planner", "of a milestone"],
  ])("are in no file: %s + %s", (...parts) => {
    expect(filesWith(parts.join(" "))).toEqual([]);
  });

  it("are only in two quotes of the user: ad hoc + planner", () => {
    expect(filesWith(["ad[ -]hoc", "planner"].join(" "))).toEqual([`${PANE_PROPOSALS}: 2`]);
  });

  it.each([
    ["more precisely an ad hoc", "planner must delegate work the same way a ticket planner or orchestrator does."],
    [
      '"one at a time" sounds serialized to me. The ad hoc',
      "planner (now the ticket set planner) may run multiple subagents in parallel when approprite, just like the milestone ticket planner.",
    ],
  ])("stay word for word in the quote that starts: %s", (...parts) => {
    const quotes = readDoc(PANE_PROPOSALS)
      .split(/\n\s*\n/)
      .filter((block) => block.startsWith("> "))
      .map((block) => flat(block.replace(/^> ?/gm, "")).trim());
    expect(quotes).toContain(parts.join(" "));
  });

  it("are only in the name of a milestone: initial + planner", () => {
    const words = ["initial", "planner"].join("[ -](?:milestone )?");
    const template = ["planner", "initial"].join("-");
    // The milestone name puts the words right after `M32` and at most 4 other characters.
    expect(filesWith(`(?<!m32.{0,4})(?:${words}|${template})`)).toEqual([]);
  });

  it.each(["prompt-templates/start/%.md", "test/prompt-templates/start/%.test.ts"])(
    "have no start template and no test of it: %s",
    (path) => {
      expect(existsSync(packagePath(path.replace("%", ["planner", "initial"].join("-"))))).toBe(false);
    },
  );
});

// The forms that name the removed key `planner` of `sessions.models`. A `planner` request of the tasker skill is no key.
const OLD_KEY_IN_DOCS =
  /sessions\.models\.planner\b|"planner": \{|(?:keys?|entry|entries|roles are) `planner`|`planner` (?:model )?(?:key|entry)|`planner: none`|review, planner,/i;

describe("the rules after the removal of the older planner role", () => {
  it("names the removed key planner in no doc", () => {
    const docs = SCANNED_TEXTS.filter(({ path }) => path.endsWith(".md"));
    expect(docs.filter(({ text }) => OLD_KEY_IN_DOCS.test(text)).map(({ path }) => path)).toEqual([]);
  });

  it.each([
    "The session roles are `orchestrator`, `ticket-planner`, `spec-planner` and `question`.",
    "The order is plan, execute, review, orchestrator, ticket-planner, spec-planner, question.",
    "A set changes one role and needs `--role`.",
    "the role <role> does not accept <option>",
    "--subagents must be a JSON object",
  ])("says in the setup page of the tasker skill: %s", (words) => {
    expect(flat(readDoc("skills/tasker/references/setup.md"))).toContain(words);
  });

  it.each([
    "The subagent roles are",
    "has no entry: give --model and --effort",
    "tasker model does not change it",
    "sets one assistant role",
  ])("does not say in the setup page of the tasker skill: %s", (words) => {
    expect(flat(readDoc("skills/tasker/references/setup.md"))).not.toContain(words);
  });

  describe("the old layout of sessions in the configuration page", () => {
    const page = readDoc("docs/config.md");
    const errors = flat(markdownSection(page, "Errors"));

    it.each(["`planner`", "as for the key `operator`"])("does not contain: %s", (words) => {
      expect(flat(page)).not.toContain(words);
    });

    it.each(["kind", "models", "maxPlannerSubagents", "maxTaskSubagents"])("has the error line of the key %s", (key) => {
      expect(errors).toContain(`repos.<key>.sessions.${key}: unrecognized key`);
    });

    it("has the steps of the repair in order", () => {
      const steps = [
        "Move the role entries from `sessions.models` to `sessions`.",
        "the key `provider`",
        "Copy each subagent entry",
        "Add the missing entries.",
        "Move `maxTaskSubagents`",
        "Remove the keys `kind`, `models`, `maxPlannerSubagents` and `maxTaskSubagents` from `sessions`.",
        "Run `tasker install-skills`.",
      ];
      let place = errors.indexOf("repos.<key>.sessions.kind: unrecognized key");
      expect(place).toBeGreaterThan(-1);
      for (const step of steps) {
        place = errors.indexOf(step, place);
        expect(place, step).toBeGreaterThan(-1);
      }
    });
  });

  it.each(["`tasker ticket-planner start`", "the user types the prompt of the file as the request"])(
    "gives the start of a ticket planner in a topic handoff: %s",
    (words) => {
      expect(flat(markdownSection(readDoc("docs/dev/shared/handoff.md"), "A topic handoff"))).toContain(words);
    },
  );

  it("names the two held sessions of a milestone hold", () => {
    const section = flat(markdownSection(readDoc("docs/dev/shared/working-with-the-user.md"), "A milestone hold"));
    expect(section).toMatch(/The held sessions are.{0,200}`orchestrator-<slug>` and `ticket-planner-<milestone slug>`/);
    expect(section).not.toContain("`planner-<slug>`");
  });

  it("keeps the read of the milestones", () => {
    const section = markdownSubsection(readDoc("docs/dev/planner.md"), "The read of the milestones");
    expect(section).toContain("repos/codeguru42/tasker/milestones?state=all");
  });

  it("names the spec planner and each ticket planner in the covered sessions", () => {
    const section = markdownSubsection(readDoc("docs/dev/shared/doc-reads.md"), "The covered sessions");
    expect(flat(section)).toContain("The orchestrator, the spec planner, each ticket planner and the [question session]");
  });

  describe("the starter of an issue subagent", () => {
    const doc = readDoc("docs/dev/planner-subagent/planner-subagent.md");
    const section = flat(markdownSubsection(doc, "The starter of an issue subagent"));

    it.each([
      "A planner subagent starts a subagent of the three kinds.",
      "The main session of an ad hoc draft starts the issue-draft subagent and the issue-review subagent.",
      "The ticket planner starts no issue subagent.",
    ])("contains: %s", (words) => {
      expect(section).toContain(words);
    });

    it("names no other planner as a starter", () => {
      expect(section).not.toMatch(/planner session/i);
    });
  });
});

describe("the rules for a draft in the rules of the ticket planner", () => {
  const planner = readDoc("docs/dev/planner.md");
  const part = (heading: string) => flat(markdownSubsection(planner, heading));

  describe("the drafts of a session with no role", () => {
    const section = part("The drafts of a session with no role");

    it.each([
      "`adhoc-<number>`",
      "`adhoc-<word>`",
      "at most 12 characters",
      "`/tmp/tasker/<ad hoc name>/drafts/<file>.md`",
      "a reboot deletes the open drafts",
      "2026-11-21",
      "ad hoc post subagent",
      "(#the-review-loop-of-a-draft)",
      "(#the-post-of-a-draft)",
      "(#the-escape-hatch)",
      "(shared/issues.md#before-a-post)",
    ])("contains: %s", (words) => {
      expect(section).toContain(words);
    });

    it("says that the main session asks the user in its chat", () => {
      expect(section).toMatch(/main session asks[^.]{0,120} in its chat/i);
    });
  });

  it("lets a planner subagent start the poster of each draft of the ticket planner", () => {
    expect(part("The post of a draft")).toMatch(
      /planner subagent starts the issue-post subagent for each draft of the ticket planner/i,
    );
  });

  it("lets the ticket planner ask a decision about a draft in its question pane", () => {
    expect(part("The escape hatch")).toMatch(/ticket planner asks[^.]{0,80} in its question pane/i);
  });

  it("names the ticket planner as the starter of a subagent of the ticket list", () => {
    expect(part("The wait for a report")).toMatch(
      /the starter is.{0,400}ticket planner for [^.]{0,80}subagent of the ticket list/i,
    );
  });
});

describe("the record of the first question panes", () => {
  it.each(["`adhoc-m19`", "2026-11-11", "2026-11-12", "herdr 0.9.3"])("keeps the fact: %s", (fact) => {
    const facts = markdownSubsection(readDoc("docs/dev/question-pane/question-pane.md"), "Measured facts");
    expect(flat(facts.split(/\n\s*\n/)[1])).toContain(fact);
  });
});

const START_MILESTONE = "`tasker ticket-planner start <initial name>`";
const START_TICKET_SET = "`tasker ticket-planner start`";
const END = "`tasker ticket-planner end <name>`";

describe("the ticket planner in the glossary", () => {
  const glossary = readDoc(GLOSSARY);
  const blocks = glossary.split(/\n\s*\n/);
  const entry = (term: string) => flat(blocks.find((block) => block.startsWith(`**${term}**:`)));

  it.each(["milestone planner", "ticket set planner", START_MILESTONE, START_TICKET_SET, END])(
    "names in the entry of the role: %s",
    (words) => {
      expect(entry("Ticket planner").toLowerCase()).toContain(words.toLowerCase());
    },
  );

  it.each(["Milestone planner", "Ticket set planner"])("defines a kind of the role: %s", (term) => {
    expect(entry(term)).toMatch(/\bkind of the \[?ticket planner\b/i);
  });

  it.each(["slug", "milestone-slug"])("has the anchor of an entry: %s", (id) => {
    expect(blocks.map((block) => block.trim())).toContain(`<a id="${id}"></a>`);
  });
});

describe("the section of the ticket planner", () => {
  const subsection = markdownSubsection(readDoc("docs/dev/planner.md"), "The ticket planner");
  const section = flat(subsection);

  it.each([
    START_MILESTONE,
    START_TICKET_SET,
    END,
    "A rule that needs a spec, a spec planner or a milestone holds only for a milestone planner.",
  ])("contains: %s", (words) => {
    expect(section).toContain(words);
  });

  it("has one column for each kind in the table of the differences", () => {
    expect(subsection).toMatch(/^\| Difference +\| Milestone planner +\| Ticket set planner +\|$/m);
  });

  it.each(["The input", "The approval of the tickets", "The milestone"])("has the table row: %s", (name) => {
    const rows = subsection.split("\n").filter((line) => line.startsWith(`| ${name} `));
    expect(rows).toHaveLength(1);
  });
});

describe("the ticket planner in the indexes and in the doc layout", () => {
  it("has the role index", () => {
    expect(flat(readDoc("docs/planner.md"))).toContain("This page is the role index of the ticket planner.");
  });

  it.each(["the role index of the ticket planner", "the rules of the ticket planner"])(
    "is in the index of the docs: %s",
    (words) => {
      expect(flat(readDoc("AGENTS.md"))).toContain(words);
    },
  );

  it("is no deprecated role, and only the operator is one", () => {
    const sentences = flat(readDoc("docs/dev/doc-layout.md"))
      .split(/(?<=\.) /)
      .filter((sentence) => sentence.includes("deprecated"));
    expect(sentences.filter((sentence) => sentence.includes("operator"))).toHaveLength(1);
    expect(sentences.filter((sentence) => sentence.includes("planner"))).toEqual([]);
  });
});
