import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

const ruleDocPath = "docs/dev/shared/pane-proposals.md";

/** Give the text with each run of white space turned into one space, so that wrapped lines match. */
function flat(text: string | undefined): string {
  return (text ?? "").replace(/\s+/g, " ");
}

/** Give the relative path of each file under a folder of the package, found by a recursive read. */
function filesUnder(folder: string): string[] {
  const found: string[] = [];
  const walk = (relative: string): void => {
    for (const entry of readdirSync(packagePath(relative), { withFileTypes: true })) {
      const child = join(relative, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) found.push(child);
    }
  };
  walk(folder);
  return found;
}

describe("the home page of the start and handoff rule", () => {
  const newSections = [
    "The list at each start",
    "A start after a handoff",
    "The wait and the item before a handoff",
    "A restart with no handoff file",
    "The end of the work of the spec planner",
    "The failures at a start or a handoff",
  ];

  function section(heading: string): string | undefined {
    return markdownSection(readDoc(ruleDocPath), heading);
  }

  it("has a section for each start and handoff step", () => {
    for (const heading of newSections) {
      expect(section(heading), heading).not.toBeUndefined();
    }
  });

  it("gives the list at each start its steps, its folder link and the restart rule", () => {
    const text = flat(section("The list at each start"));
    expect(text).toContain("end of its start steps");
    expect(text).toContain("#the-folder-and-the-name");
  });

  it("names the place of the ticket planning session in the list at each start", () => {
    const text = flat(section("The list at each start"));
    expect(text).toContain("ticket planning session");
    expect(text).toContain("right after the acknowledgment step, also when it sends no acknowledgment");
    expect(text).not.toContain("milestone title");
    expect(text).not.toContain("wait for the title");
    expect(text).toContain("end of its start steps");
  });

  // Case 8
  it("skips each work record in the list at each start", () => {
    expect(flat(section("The list at each start"))).toContain("The session skips each work record in the list.");
  });

  it("gives the steps of the ticket planning session at each start in this order", () => {
    const text = flat(section("The list at each start"));
    const places = [
      "List `ticket-planner/1/proposals/`.",
      "read the handoff file.",
      "Read the state file.",
      "Change the rows with an old path",
      "Handle the files with no field",
      "Give a notice in the own tab",
      "Ask for the word of the user in the own question pane.",
    ].map((words) => text.indexOf(words));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it("gives a start after a handoff the order", () => {
    const text = flat(section("A start after a handoff"));
    expect(text).toContain("lowest number first");
  });

  it("reads the handoff file between the list and the state file", () => {
    expect(flat(section("A start after a handoff"))).toContain(
      "Right after the list, it reads its handoff file, and then its state file.",
    );
  });

  it("skips each work record at a restart with no handoff file", () => {
    expect(flat(section("A restart with no handoff file"))).toContain("It skips each work record.");
  });

  it("orders the list before the handoff steps in a start after a handoff", () => {
    const text = flat(section("A start after a handoff"));
    expect(text).toContain("lists its folder first");
    expect(text).toContain("#the-list-at-each-start");
  });

  it("gives the wait before a handoff its states", () => {
    const text = flat(section("The wait and the item before a handoff"));
    expect(text).toContain("starts no new planner subagent");
    expect(text).toContain("only the word of the user ends the wait");
  });

  it("gives a restart with no handoff file the word of the user and the orchestrator link", () => {
    const text = flat(section("A restart with no handoff file"));
    expect(text).toContain("starts no planner from those files until the word of the user");
    expect(text).toContain("a-stop-with-no-handoff");
  });

  it("gives the end of the work of the spec planner the command", () => {
    const text = flat(section("The end of the work of the spec planner"));
    expect(text).toContain("tasker spec-planner end");
  });

  it("gives the failures at a start or a handoff the failure rule and the file rule", () => {
    const text = flat(section("The failures at a start or a handoff"));
    expect(text).toContain("limits.md#the-failure-rule");
    expect(text).toContain("each file stays");
  });

  it("holds no session kind word in the new sections", () => {
    for (const heading of newSections) {
      expect(section(heading), heading).not.toMatch(/\bclaude\b|\bpi\b|codex/i);
    }
  });

  it("has a front matter description that starts with a load line and names the start", () => {
    const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(readDoc(ruleDocPath))?.[1] ?? "";
    expect(frontMatter).toMatch(/^description: Load this/m);
    const description = /^description: (.*)$/m.exec(frontMatter)?.[1] ?? "";
    expect(description).toContain("start");
  });

  it("keeps the restart sentence in the home page only, under docs and prompt templates", () => {
    const sentence = "starts no planner from those files until the word of the user";
    const hits = [...filesUnder("docs"), ...filesUnder("prompt-templates")].filter((path) =>
      readDoc(path).includes(sentence),
    );
    expect(hits).toEqual([ruleDocPath]);
  });

  it("names the old folder of the pane proposal files only in the text of its layout step", () => {
    const hits = [...filesUnder("docs"), ...filesUnder("prompt-templates")].filter((path) =>
      readDoc(path).includes("pane-proposals/"),
    );
    expect(hits).toEqual(["docs/dev/code/data-root.md"]);
  });
});

describe("the handoff page and the indexes", () => {
  const handoffDoc = "docs/dev/shared/handoff.md";

  /** Give the lines of a bullet that starts with the marker, joined into one line, or `undefined` if none starts with it. */
  function bulletText(text: string, marker: string): string | undefined {
    const lines = text.split("\n");
    const index = lines.findIndex((line) => line.includes(marker));
    if (index === -1) return undefined;
    let joined = lines[index] ?? "";
    for (let next = index + 1; next < lines.length && lines[next]?.startsWith("  "); next += 1) {
      joined += ` ${lines[next]?.trim() ?? ""}`;
    }
    return joined;
  }

  it("names the ticket planning session in the first sentence", () => {
    const body = flat(readDoc(handoffDoc));
    const firstSentence = /The readers of this page.*?\.(?=\s|$)/.exec(body)?.[0] ?? "";
    expect(firstSentence).toContain("ticket planning session");
  });

  it("links the pane proposal item bullet from the items of a handoff file", () => {
    expect(flat(markdownSection(readDoc(handoffDoc), "The items of a handoff file"))).toContain(
      "pane-proposals.md#the-wait-and-the-item-before-a-handoff",
    );
  });

  it("names the start in the pane owner index line of the rule doc", () => {
    const line = readDoc("docs/pane-owner.md")
      .split("\n")
      .find((entry) => entry.includes("dev/shared/pane-proposals.md"));
    expect(line).toBeDefined();
    expect(line).toContain("start");
  });

  it("names the start in the AGENTS.md entry of the rule doc", () => {
    const entry = bulletText(readDoc("AGENTS.md"), "docs/dev/shared/pane-proposals.md](");
    expect(entry).toBeDefined();
    expect(entry).toContain("start");
  });

  it("names the start in the doc layout clause on the rule doc", () => {
    const layout = flat(readDoc("docs/dev/doc-layout.md"));
    const start = layout.indexOf("`pane-proposals.md` covers");
    expect(start).toBeGreaterThanOrEqual(0);
    const clause = layout.slice(start, layout.indexOf("`GLOSSARY.md`", start));
    expect(clause).toContain("start");
  });
});

describe("the spec planner rules", () => {
  const specPlannerDoc = "docs/dev/spec-planner/spec-planner.md";
  const endLink = "#the-end-of-the-work-of-the-spec-planner";

  /** Give the text of a `## ` section with each run of white space turned into one space. */
  function specSection(heading: string): string {
    return flat(markdownSection(readDoc(specPlannerDoc), heading));
  }

  it("links the end rule before the End paragraph of approval and handoff", () => {
    const section = specSection("Approval and handoff");
    const linkAt = section.indexOf(endLink);
    const endAt = section.indexOf("For spec planner 1, run End");
    expect(linkAt).toBeGreaterThanOrEqual(0);
    expect(endAt).toBeGreaterThanOrEqual(0);
    expect(linkAt).toBeLessThan(endAt);
  });

  it("links the end rule before the command block of the end of the work", () => {
    const section = specSection("The end of the work");
    const linkAt = section.indexOf(endLink);
    const blockAt = section.indexOf("```sh");
    expect(linkAt).toBeGreaterThanOrEqual(0);
    expect(blockAt).toBeGreaterThanOrEqual(0);
    expect(linkAt).toBeLessThan(blockAt);
  });
});

describe("the planner docs and the start templates", () => {
  const plannerDoc = "docs/dev/planner.md";
  const ticketPlannerTemplate = "prompt-templates/start/ticket-planner.md";
  const listLink = "shared/pane-proposals.md#the-list-at-each-start";
  const handoffLink = "shared/pane-proposals.md#a-start-after-a-handoff";

  it("links the list rule and the handoff rule from the M32 ticket planner section", () => {
    const section = flat(markdownSubsection(readDoc(plannerDoc), "The M32 ticket planner"));
    expect(section).toContain(listLink);
    expect(section).toContain(handoffLink);
  });

  it("links the list rule from the ticket planner start template and names the final path field there", () => {
    const text = readDoc(ticketPlannerTemplate);
    expect(text).toContain("docs/dev/shared/pane-proposals.md#the-list-at-each-start");
    const paragraph = text.split(/\n\s*\n/).find((block) => block.includes("docs/dev/shared/pane-proposals.md#the-list-at-each-start"));
    expect(paragraph).toContain("final_path");
  });

  it("places the list in the ticket planner start template right after the acknowledgment step", () => {
    const listPath = "docs/dev/shared/pane-proposals.md#the-list-at-each-start";
    const handoffPath = "docs/dev/shared/pane-proposals.md#a-start-after-a-handoff";
    const text = readDoc(ticketPlannerTemplate);
    const block = text.split(/\n\s*\n/).find((part) => part.includes(listPath));
    const listText = flat(block);
    expect(listText).toContain("acknowledgment");
    expect(listText).toContain("Right after the acknowledgment step, also when you send no acknowledgment, list");
    expect(listText).not.toContain("milestone title");
    expect(listText).toContain("final_path");
    expect(listText).toContain(handoffPath);
    expect(listText).not.toContain("end of your start steps");
    const sendAt = text.indexOf("After the start reads, get");
    const listAt = text.indexOf(listPath);
    const gapAt = text.indexOf("If the user finds a gap");
    expect(sendAt).toBeGreaterThanOrEqual(0);
    expect(listAt).toBeGreaterThan(sendAt);
    expect(gapAt).toBeGreaterThan(listAt);
    expect(text).toContain("After the start reads, get `sender_pane_id`");
  });

  it("gives the M32 ticket planner line the same place and order", () => {
    const section = flat(markdownSubsection(readDoc(plannerDoc), "The M32 ticket planner"));
    expect(section).toMatch(
      /Right after the acknowledgment step, also when it sends no acknowledgment, the session lists the pane proposal files of its queue folder/,
    );
    expect(section).not.toMatch(/waits? for the (?:milestone )?title/);
    expect(section).toContain(listLink);
    expect(section).toContain(handoffLink);
    expect(section).not.toContain("At the end of its start steps");
  });

  it("holds no pane proposal link in the other role indexes", () => {
    for (const path of ["docs/planner.md", "docs/spec-planner.md", "docs/orchestrator.md", "docs/planner-subagent.md"]) {
      expect(readDoc(path), path).not.toContain("pane-proposals.md");
    }
  });
});

describe("the wait for the ticket list", () => {
  const waitLink = "#the-wait-for-the-ticket-list";
  const ticketListLink = "planner.md#the-ticket-list";
  const plannerSubagentDoc = "docs/dev/planner-subagent/planner-subagent.md";

  it.each([
    "first spec",
    "Before that yes, it starts no planner subagent",
    "start after a handoff",
    "the wait ended",
    "../planner.md#the-ticket-list",
  ])("gives the wait in its own subsection: %s", (words) => {
    expect(flat(markdownSubsection(readDoc(ruleDocPath), "The wait for the ticket list"))).toContain(words);
  });

  it.each(["A start after a handoff", "A restart with no handoff file"])("links the wait from: %s", (heading) => {
    expect(flat(markdownSection(readDoc(ruleDocPath), heading))).toContain(waitLink);
  });

  it.each(["The count of planner subagents", "The wait for a busy path"])(
    "links the ticket list from the planner subagent rules: %s",
    (heading) => {
      expect(flat(markdownSubsection(readDoc(plannerSubagentDoc), heading))).toContain(ticketListLink);
    },
  );

  it("links the wait from the rules of the ticket list", () => {
    const section = flat(markdownSubsection(readDoc("docs/dev/planner.md"), "The ticket list"));
    expect(section).toContain(`shared/pane-proposals.md${waitLink}`);
  });
});
