import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { filesUnder, flat, markdownSection, markdownSubsection, readDoc } from "./helpers/doc-text.js";

// The docs call the program that runs a session its provider. These patterns match the older term for it. They match no
// other meaning of "kind", so they are only a guard and do not find each use.
const OLD_TERMS = [
  /\b(?:agent|session|assistant|configured) kinds?\b/i,
  /\bkinds? `(?:claude|pi|codex)`/i,
  /\bkind is `(?:claude|pi|codex)`/i,
  /\bkind other than `claude`/i,
  /\borchestrator of (?:another|each|any) kind\b/i,
  /\bkind, (?:the )?model\b/i,
];

const HEADINGS = [
  {
    path: "docs/config.md",
    heading: "### The seam of a provider",
    oldLink: "#the-seam-of-an-agent-kind)",
  },
  {
    path: "docs/dev/planner-subagent/planner-subagent.md",
    heading: "## The provider of the orchestrator",
    oldLink: "#the-kind-of-the-orchestrator)",
  },
  {
    path: "docs/dev/orchestrator/handoff-orchestrator.md",
    heading: "### The providers of an orchestrator",
    oldLink: "#the-kinds-of-orchestrator)",
  },
  {
    path: "docs/dev/question-pane/question-pane.md",
    heading: "#### The link-removal request for each provider of an orchestrator",
    oldLink: "#the-link-removal-request-for-each-kind-of-orchestrator)",
  },
  {
    path: "docs/dev/shared/pane-proposals.md",
    heading: "## The providers",
    oldLink: "#the-kinds)",
  },
];

/** Give the path of each Markdown file of the docs, the prompt templates and the skills. */
function markdownPaths(): string[] {
  return ["docs", "prompt-templates", "skills"].flatMap(filesUnder).filter((path) => path.endsWith(".md"));
}

/** Give the anchor of each heading of the Markdown text. */
function headingAnchors(text: string): string[] {
  return [...text.matchAll(/^#{1,6} (.+)$/gm)].map((match) =>
    (match[1] ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .replaceAll(" ", "-"),
  );
}

describe("the term provider", () => {
  it.each(markdownPaths())("does not use the old term in %s", (path) => {
    const text = flat(readDoc(path));
    for (const pattern of OLD_TERMS) expect.soft(text).not.toMatch(pattern);
  });

  it.each(HEADINGS)("renames the heading $heading", ({ path, heading, oldLink }) => {
    expect.soft(readDoc(path).split("\n")).toContain(heading);
    expect.soft(markdownPaths().filter((file) => readDoc(file).includes(oldLink))).toEqual([]);
  });

  it("resolves each link to a heading with the word provider", () => {
    const links = markdownPaths().flatMap((path) =>
      [...readDoc(path).matchAll(/\]\(([^)\s#]*)#([^)\s]*provider[^)\s]*)\)/g)]
        .map((match) => ({ path, target: match[1] ?? "", anchor: match[2] ?? "" }))
        .filter(({ target }) => !target.includes("://")),
    );
    expect(links).not.toEqual([]);
    const broken = links.filter(({ path, target, anchor }) => {
      const file = target === "" ? path : join(dirname(path), target);
      return !headingAnchors(readDoc(file)).includes(anchor);
    });
    expect(broken).toEqual([]);
  });
});

describe("the provider in the configuration page", () => {
  const page = flat(readDoc("docs/config.md"));

  it("says which sessions and which flags the seam covers", () => {
    const seam = flat(markdownSubsection(readDoc("docs/config.md"), "The seam of a provider"));
    expect.soft(seam).not.toBe("");
    expect.soft(seam).not.toMatch(/\bkinds?\b/i);
    expect.soft(seam).toContain("This section covers a session of a role, not a task run.");
    expect.soft(seam).toContain("The flag in the table belongs to `pi`, and its value is the upstream.");
  });

  it("defines the provider of a session", () => {
    expect(page).toContain("The provider of a session is the program that runs the session");
  });

  it("separates the provider of a session from the upstream of a model", () => {
    expect
      .soft(page)
      .toContain("Here `--provider` is a flag of a `tasker` command, and its value is the provider of the session.");
    expect.soft(page).toContain("`<provider>` in this form means the upstream");
    expect.soft(page).toContain("In this form, `<provider>` means the upstream");
  });

  it("says that the provider of a model is the upstream in the model forms of pi", () => {
    const forms = flat(markdownSubsection(readDoc("docs/dev/code/assistants.md"), "The model forms"));
    expect(forms).toContain("the provider of a model is the upstream");
  });
});

describe("the provider at the start of a herdr session", () => {
  const text = readDoc("docs/sessions.md");

  it.each(["The start of a herdr session", "The herdr agent name in a handoff"])(
    "says that the value of --kind is the provider: %s",
    (heading) => {
      const section = flat(markdownSection(text, heading));
      expect.soft(section).toContain("The value of `--kind` is the provider of the session.");
      expect.soft(section).toContain("--kind <kind> --pane <pane id>");
    },
  );

  it("names no two kinds at the gates of a start", () => {
    expect(flat(text)).not.toContain("for both kinds");
  });
});

describe("the provider in the planner subagent rules", () => {
  it.each([
    ["docs/dev/planner-subagent/planner-subagent.md", 'as "The provider of the orchestrator" says'],
    ["docs/orchestrator.md", "The provider of the orchestrator"],
  ])("names the section by its new heading in %s", (path, words) => {
    expect(flat(readDoc(path))).toContain(words);
  });

  it("gives the limits for any provider and links the measured tools of pi", () => {
    const limits = flat(readDoc("docs/dev/shared/limits.md"));
    expect.soft(limits).toContain("for any provider");
    expect
      .soft(limits)
      .toContain("[The drafts of a session with no role](../planner.md#the-drafts-of-a-session-with-no-role)");
    expect.soft(limits).not.toContain("for any kind");
    expect.soft(limits).not.toContain("The kind of the orchestrator");
  });
});

describe("the provider in the orchestrator docs", () => {
  it("uses the term in the role index of the orchestrator", () => {
    const index = flat(readDoc("docs/orchestrator.md"));
    expect.soft(index).toContain("The providers of an orchestrator");
    expect.soft(index).not.toContain("the command of the kind");
    expect
      .soft(index)
      .toContain("The rule names no provider, so it covers an orchestrator of a milestone scope with each provider.");
  });

  it("names the paragraph of the old orchestrator by its first words", () => {
    const words = "An old orchestrator with the provider `claude` starts a";
    const handoff = flat(readDoc("docs/dev/orchestrator/handoff-orchestrator.md"));
    expect.soft(handoff.split(`${words} planner subagent`)).toHaveLength(4);
    expect.soft(flat(readDoc("docs/dev/shared/handoff.md"))).toContain(`${words} [planner subagent]`);
  });

  it("gives the stopping-point case for each provider", () => {
    expect(flat(readDoc("docs/dev/orchestrator/handoff-orchestrator.md"))).toContain(
      "The rules of this case hold for each provider of an orchestrator that hands off.",
    );
  });

  it("limits the permission rule of pi to a session of a role", () => {
    const permissions = flat(readDoc("docs/dev/orchestrator/permissions.md"));
    expect.soft(permissions).toContain("A session of a role with the provider `pi` gets only the docs");
    expect.soft(permissions).toContain("This rule does not hold for a task run.");
  });
});

describe("the provider in the question pane docs", () => {
  const proposals = flat(readDoc("docs/dev/shared/pane-proposals.md"));

  it("gives the rules of a question pane for each provider", () => {
    const pane = flat(readDoc("docs/dev/question-pane/question-pane.md"));
    expect.soft(pane).toContain("It works for each provider of a session.");
    expect.soft(pane).toContain("The rule holds for each provider of an orchestrator");
    // The row of the table and the list below the table that names the row.
    expect.soft(pane.split("An orchestrator with the provider `pi` or `codex` gets a check request")).toHaveLength(3);
    expect.soft(pane).not.toContain("does not cover its kind");
  });

  it("treats no provider differently in the rule for pane proposals", () => {
    expect.soft(proposals).toContain("This rule names no provider of a session and treats no provider differently.");
    expect.soft(proposals).toContain("It is also not the provider of a session.");
    expect
      .soft(proposals)
      .toContain('[The providers](#the-providers) says what the word "kind" means in the quotes there.');
  });

  it("keeps the two quotes of the user word for word", () => {
    expect
      .soft(proposals)
      .toContain('"Do not prevent or exclude other kinds, but do not impelement them specifically, either."');
    expect.soft(proposals).toContain('"every kind must always be treated the same for now."');
  });

  it("says one time what the word kind means in the two quotes", () => {
    expect(proposals.split('In these two quotes, "kind" means the provider of a session.')).toHaveLength(2);
  });

  it("covers no task run in the exceptions of the doc reads", () => {
    const reads = flat(readDoc("docs/dev/shared/doc-reads.md"));
    expect.soft(reads).toContain("A session with a provider other than `claude`");
    expect.soft(reads).toContain("but no task run");
  });
});

describe("the provider in the tasker skill", () => {
  it.each([
    ["skills/tasker/SKILL.md", "name, provider, model and effort"],
    ["skills/tasker/references/spec-planner.md", "keeps its own provider, model and effort"],
    ["skills/tasker/references/ticket-planner.md", "With the provider `pi`, tasker does not rename the session."],
  ])("uses the term in %s", (path, words) => {
    expect(flat(readDoc(path))).toContain(words);
  });

  it("keeps the kind of end of a ticket planner and names no kind for the rename", () => {
    const reference = flat(readDoc("skills/tasker/references/ticket-planner.md"));
    expect.soft(reference).not.toContain("kind for the rename");
    expect.soft(reference).toContain("kind of end: forced");
  });
});
