import { beforeAll, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { packagePath } from "../../../src/package-path.js";
import { readPromptTemplate, checkPromptTemplate } from "../../../src/prompts/template-file.js";
import { fillTemplate } from "../../../src/prompts/template.js";
import {
  flat,
  markdownSection,
  markdownSectionWithParts,
  markdownSubsection,
  readDoc,
} from "../../helpers/doc-text.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";

type JsonValue = string | number | boolean | null;

const openerPath = packagePath("prompt-templates/question-pane/opener.md");
const reusePath = packagePath("prompt-templates/question-pane/reuse.md");
const sessionPath = packagePath("prompt-templates/question-pane/session.md");
const paneRuleMarkdownPaths = [
  "docs/dev/question-pane/question-pane.md",
  "docs/dev/planner.md",
  "docs/dev/planner-subagent/planner-subagent.md",
  "docs/dev/issue-subagents.md",
  "docs/dev/issue-post.md",
  "docs/dev/shared/GLOSSARY.md",
  "docs/config.md",
  "docs/dev/shared/working-with-the-user.md",
  "docs/dev/shared/items.md",
  "docs/dev/shared/rules.md",
  "docs/dev/shared/limits.md",
  "docs/dev/code/data-root.md",
  "docs/dev/spec-planner/spec-planner.md",
  "docs/dev/orchestrator/permissions.md",
  "docs/dev/orchestrator/allowed-commands.md",
  "docs/dev/shared/tasker-commands.md",
  "docs/dev/shared/doc-reads.md",
  "docs/dev/shared/pane-proposals.md",
  ".claude/skills/session-review/SKILL.md",
];
const cleanupSentence =
  "If the caller ends the operation before it writes a decision, it stops its own background job by its task ID and waits for it to end before it removes `decisionDir`.";
const openerSteps = [
  "fetch origin",
  "show origin/main:prompt-templates/question-pane/session.md",
  "tasker show-config --repo",
  "herdr pane split",
  "herdr agent start",
  "herdr pane read",
];
const reuseSteps = [
  "fetch origin",
  "show origin/main:prompt-templates/question-pane/session.md",
  "herdr agent wait",
  "herdr agent get",
  "send-text",
  "/clear",
  "herdr agent get",
  "send-text",
  "herdr pane read",
];

function assertOrder(text: string, terms: readonly string[]): void {
  let last = -1;
  for (const term of terms) {
    const next = text.indexOf(term, last + 1);
    expect(next, `missing or out-of-order command text: ${term}`).toBeGreaterThan(last);
    last = next;
  }
}

function template(name: "opener" | "reuse") {
  return readPromptTemplate(packagePath(`prompt-templates/question-pane/${name}.md`));
}

function orchestratorSteps(body: string): string {
  const marker = "For an orchestrator, keep these steps in order:";
  const start = body.indexOf(marker);
  expect(start, `missing orchestrator section marker: ${marker}`).toBeGreaterThanOrEqual(0);
  return body.slice(start + marker.length);
}

const writerFolder = "/data/octo-app/m36-a/spec-planners/1/writer/";

// Without a scripts folder, the values are those of an orchestrator, which has no writer folder.
function values(name: "opener" | "reuse", scriptsDir: JsonValue): Record<string, JsonValue> {
  return {
    NAME: 'question "name" \\ one',
    OWNER_NAME: "owner's name",
    OWNER_PANE_ID: "pane-1",
    LOCAL_CLONE: 'repo "quoted" \\ path',
    QUESTION_ID: "question-9",
    ...(name === "opener" ? { REPO_KEY: "codeguru42/tasker" } : { PANE_ID: "question-pane-1" }),
    SCRIPTS_DIR: scriptsDir,
    WRITER_FOLDER: scriptsDir === null ? "none" : writerFolder,
    FIRST_REPLY: "Issue: #99\nThe text {{NAME}} stays.\\last line",
  };
}

function filledAndJoined(
  name: "opener" | "reuse",
  scriptsDir: JsonValue,
): { filled: string; joined: string; fields: Record<string, unknown> } {
  const loaded = template(name);
  const data = values(name, scriptsDir);
  const filled = fillTemplate(name, loaded.body, data);
  const firstReply = String(data.FIRST_REPLY).replace(/\r\n|\r|\n/g, " LINE-BREAK ");
  const withReply = filled.replace(String(data.FIRST_REPLY), firstReply);
  const joined = withReply.split(/\r\n|\r|\n/).join(" ");
  return { filled, joined, fields: readPromptFields(joined) };
}

function fillSessionPrompt(fields: Record<string, unknown>, firstReply: string): string {
  const loaded = readPromptTemplate(sessionPath);
  const filled = fillTemplate("session", loaded.body, {
    NAME: String(fields.name),
    OWNER_NAME: String(fields.owner_name),
    OWNER_PANE_ID: String(fields.owner_pane_id),
    QUESTION_ID: String(fields.question_id),
    WRITER_FOLDER: String(fields.writer_folder),
    LOCAL_CLONE: String(fields.local_clone),
    FIRST_REPLY: firstReply.replace(/\r\n|\r|\n/g, " LINE-BREAK "),
  });
  return filled.split(/\r\n|\r|\n/).join(" ");
}

describe("question-pane prompt workflow", () => {
  it("routes pane reports by owner and keeps skipped questions out of the current run", () => {
    const paneMarkdown = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8");
    const pane = paneMarkdown.replace(/\s+/g, " ");
    const commandsMarkdown = readFileSync(packagePath("docs/dev/orchestrator/allowed-commands.md"), "utf8");
    const commandsStart = commandsMarkdown.indexOf("## A question session");
    const commandsEnd = commandsMarkdown.indexOf("\n## ", commandsStart + 1);
    const commands = commandsMarkdown.slice(commandsStart, commandsEnd < 0 ? undefined : commandsEnd).replace(/\s+/g, " ");
    const stateStart = pane.indexOf("### State table");
    const stateTable = pane.slice(stateStart);
    const reportRows = stateTable.split("\n").filter((line) => line.includes("Sends any findings"));
    const deniedStart = paneMarkdown.indexOf("The commands after the denied call wait");
    const deniedEnd = paneMarkdown.indexOf("\n### ", deniedStart);
    const denied = paneMarkdown.slice(deniedStart, deniedEnd).replace(/\s+/g, " ");
    const start = pane.slice(pane.indexOf("### Start"), pane.indexOf("### ", pane.indexOf("### Start") + 5));

    expect.soft(reportRows).toHaveLength(0);
    expect.soft(stateTable).toMatch(/reuse.{0,180}owner-specific.{0,120}routing rule/i);
    expect.soft(stateTable).toMatch(/close.{0,180}owner-specific.{0,120}routing rule/i);
    expect.soft(denied).toMatch(/planner pane owner.{0,180}fresh write subagent/i);
    expect.soft(denied).toMatch(/orchestrator.{0,180}existing path/i);
    expect.soft(commands).toMatch(/question session sends K9 and K10 messages to its pane owner/i);
    expect.soft(commands).toMatch(/orchestrator pane.{0,180}check request.{0,180}direct herdr/i);
    expect.soft(commands).toMatch(/planner pane.{0,180}decisions and reports.{0,180}send-pane-message\.js/i);
    expect.soft(start).toMatch(/first eligible `open` row/i);
    expect.soft(pane).toMatch(/No decision.{0,180}skip.{0,180}rest of the current run/i);
  });

  it("gives each pane-rule Markdown file a name and load description", () => {
    const skillPath = ".claude/skills/session-review/SKILL.md";
    for (const path of paneRuleMarkdownPaths.filter((item) => item !== skillPath)) {
      const markdown = readFileSync(packagePath(path), "utf8");
      const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown)?.[1] ?? "";
      const name = /^name:\s*\S.+$/m.exec(frontMatter)?.[0];
      const description = /^description:\s*Load this .+$/m.exec(frontMatter)?.[0];

      expect.soft(name, `${path} needs a name in its front matter`).toBeDefined();
      expect.soft(description, `${path} needs a load description in its front matter`).toBeDefined();
    }

    const skill = readFileSync(packagePath(skillPath), "utf8");
    const skillFrontMatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(skill)?.[1] ?? "";
    expect(skillFrontMatter).toContain("name: session-review");
    expect(skillFrontMatter).toMatch(/^description: Load this skill when .+\/session-review\.$/m);
  });

  describe("spec planner handoffs", () => {
    let specPlanner: string;

    beforeAll(() => {
      specPlanner = readFileSync(packagePath("docs/dev/spec-planner/spec-planner.md"), "utf8").replace(/\s+/g, " ");
    });

    it("orders review rounds, open items, spec approval, handoff, and End", () => {
      assertOrder(specPlanner, [
        "When no open spec question remains, run the full rounds of [`/session-review`]",
        "in the working spec before the approval question",
        "leaves no open finding",
        "Read your state file",
        "that you know about but did not ask yet",
        "each other open question of the state file is settled",
        "Write the approval question only after these steps",
        "Save the approved revision as `spec.md`",
        "tasker spec-planner approve",
        "Run no review round between Approve and the steps after it",
        "write `final/handoff.md`",
        "Run `tasker spec-planner end",
      ]);
      expect(specPlanner).not.toContain("If a round changes a requirement or final decision");
      expect(specPlanner).toMatch(/latest approved spec.{0,160}handoff\.md/i);
      expect(specPlanner).toMatch(/failed write.{0,100}blocks? Approve/i);
      expect(specPlanner).toMatch(/failed Approve.{0,120}blocks? handoff/i);
    });

    it("holds the approval question until the rounds finish and each open item is settled", () => {
      expect.soft(specPlanner).toContain(
        "Before the rounds finish, write no approval question. If a round or a send to the question pane fails, the rounds did not finish.",
      );
      expect.soft(specPlanner).toContain(
        "If the read fails, report the error in your own tab and send no approval question.",
      );
      expect.soft(specPlanner).toContain("Include each question or proposal outside the spec.");
      expect.soft(specPlanner).toContain("A question is settled when its row is no longer `open`.");
      expect.soft(specPlanner).toContain(
        "Name each question of your run whose row has the state `settled`, with its id and topic. Say that no other question is open.",
      );
      expect.soft(specPlanner).toContain("gives the rule for work after the rounds.");
    });

    const sectionOf = (heading: string) =>
      (markdownSection(readDoc("docs/dev/spec-planner/spec-planner.md"), heading) ?? "").replace(/\s+/g, " ");

    it("starts the ticket planner with the command in the main checkout", () => {
      const handoff = sectionOf("Approval and handoff");
      expect(handoff).toContain(
        'tasker ticket-planner start <initial name> --repo <repo key> --report-to "$HERDR_PANE_ID"',
      );
      expect(handoff).toContain("Run this command in the top folder of the main checkout");
      expect(handoff).not.toContain("start/ticket-planner.md");
    });

    it.each([
      ["Exit code 0", "Yes"],
      ["Start error `timeout`, `agent_name_not_found` or `unknown`, or a start error with no code", "Yes"],
      ["Start error `agent_name_taken`", "No"],
      ["The tab does not open", "No"],
      ["The command stops before the session start for another reason", "No"],
    ])("gives the wait for the ack after this result: %s", (result, wait) => {
      expect(sectionOf("Approval and handoff")).toContain(`| ${result} | ${wait} |`);
    });

    it("accepts only an ack with its slug, the printed pane ID and the own name", () => {
      const handoff = sectionOf("Approval and handoff");
      expect(handoff).toContain("a parsed `milestone_slug` equal to the slug of the first prompt");
      expect(handoff).toContain("a parsed `sender_pane_id` equal to the pane ID that the command printed");
      expect(handoff).toContain("a parsed `own_name` equal to `ticket-planner-<milestone slug>`");
    });

    it("says that a retry stops while the rows of the ticket planner stay", () => {
      expect(sectionOf("Approval and handoff")).toContain("stops with the error of an open ticket planner");
    });

    it("ends the ticket planner with no session and starts it again", () => {
      assertOrder(sectionOf("Approval and handoff"), [
        "If the user says that no session of the ticket planner runs, do these steps",
        "tasker ticket-planner end <initial name> --repo <repo key> --force",
        "Run the start command again.",
        "Wait for the acknowledgment of the new start.",
      ]);
    });

    it("covers a good start and a start error that keeps the ticket planner", () => {
      expect(sectionOf("Approval and handoff")).toContain(
        "They hold after exit code 0 and after each start error for which you wait.",
      );
    });

    it("runs no end command when the start stored no ticket planner", () => {
      const handoff = sectionOf("Approval and handoff");
      expect(handoff).toContain("Then there is no new ticket planner to end.");
      expect(handoff).toContain("You can run the start command again with no end command.");
    });

    it("accepts only the acknowledgment of the new start", () => {
      expect(sectionOf("Approval and handoff")).toContain(
        "Accept only an acknowledgment with the pane ID that the new start printed.",
      );
    });

    it("gives the user no report of a failure in place of the new start", () => {
      const handoff = sectionOf("Approval and handoff");
      expect(handoff).not.toBe("");
      expect(handoff).not.toContain("If the user says that no acknowledgment will arrive");
    });

    it("leaves the milestone to the start command", () => {
      const milestones = sectionOf("Milestones");
      expect(milestones).toContain("Do not look up, create, or change a milestone");
      expect(milestones).toContain("`tasker ticket-planner start` finds or makes the milestone");
    });

    it("covers the handoffs of spec planner 1 and of a follow up spec planner, and their failure paths", () => {
    expect(specPlanner).toMatch(/wrong slug|milestone_slug.{0,120}first prompt.{0,120}slug/i);
    expect(specPlanner).toMatch(/matching acknowledgment.{0,120}End|End.{0,120}matching acknowledgment/i);
    expect(specPlanner).toMatch(/missing acknowledgment|acknowledgment.{0,120}pending/i);
    expect(specPlanner).toMatch(/failed configuration read|configuration read fails/i);
    expect(specPlanner).toMatch(/missing clone|remote differs|clone.{0,120}remote/i);
    expect(specPlanner).toMatch(/origin.{0,140}remote.{0,100}exact match/i);
    expect(specPlanner).toMatch(/main checkout.{0,120}top folder|top folder.{0,120}main checkout/i);
    expect(specPlanner).toMatch(/linked worktree.{0,120}(?:does not|doesn't) qualify|linked worktree path.{0,120}not the local clone/i);
    expect(specPlanner).toMatch(/same slug.{0,120}old pane.{0,120}(?:wait|pending)|same slug.{0,120}previous pane.{0,120}(?:wait|pending)/i);
    expect(specPlanner).toMatch(/report_pane_id.{0,120}null|target is null/i);
    expect(specPlanner).toMatch(/failed send.{0,120}End pending|send fails.{0,120}End pending/i);
    expect(specPlanner).toContain("A [follow up spec planner](../shared/GLOSSARY.md) can read the earlier handoff note");
    expect(specPlanner).toContain("For a follow up spec planner, send the final report to `report_pane_id`");
    expect(specPlanner).toContain("A follow up spec planner starts no ticket planner.");
    expect(specPlanner).toContain("For a follow up spec planner, run End after the accepted ack of the final report.");
    expect(specPlanner).toContain("A failed report send of a follow up spec planner does the same.");
    assertOrder(specPlanner, ["successful round", "no new finding", "no open finding", "write `final/handoff.md`"]);
    expect(specPlanner).toMatch(/start the milestone planner.{0,120}write.{0,100}succeeds/i);
    });

    it("closes the tab only with the end command, which is the last tool call", () => {
      expect.soft(specPlanner).not.toContain("HERDR_TAB_ID");
      expect.soft(sectionOf("Approval and handoff")).toMatch(
        /Run `tasker spec-planner end <initial name> --repo <repo key>`.{0,160}last tool call/,
      );
    });

    it("chooses the last steps by the field of the start prompt", () => {
      const section = sectionOf("The follow up spec planner");
      expect(section).toContain(
        "The field `follow_up_spec_planner` of your start prompt says which last steps you do. If the value is `false`, each rule of this page for spec planner 1 holds for you, also with a number above 1.",
      );
    });

    it("names only the earlier spec planners with a forced end as abandoned", () => {
      const handoff = sectionOf("Approval and handoff");
      assertOrder(handoff, [
        "If `follow_up_spec_planner` is `false` and your number is above 1, ask the user this question in a question pane: Which earlier spec planners of the milestone had a forced end?",
        "Wait for the answer before you write the handoff note.",
        "In `final/handoff.md`, name only these spec planners as abandoned.",
        "If no earlier spec planner had a forced end, name none.",
      ]);
      expect(handoff).not.toContain("name each earlier spec planner as abandoned");
    });

    it("waits for the ack of the final report with no time limit before End", () => {
      const handoff = sectionOf("Approval and handoff");
      expect.soft(handoff).toContain("The wait has no time limit.");
      expect.soft(handoff).toContain("While the ack is missing, keep the session open and do not run End.");
    });

    it("keeps the final files after the start of the ticket planner", () => {
      expect(sectionOf("Approval and handoff")).toContain(
        "After the start of the ticket planner, do not change `final/spec.md` or `final/handoff.md`.",
      );
    });

    it("closes the question pane before End", () => {
      assertOrder(sectionOf("Approval and handoff"), [
        "(../question-pane/question-pane.md#close-and-continue)",
        "For spec planner 1, run End",
      ]);
    });

    it("says what the end command does to the tab of a resumed session", () => {
      expect(sectionOf("The end of the work")).toContain(
        "The end command closes the stored tab, so a resumed session in another tab keeps its own tab open.",
      );
    });

    it("leaves a forced end to the user", () => {
      expect(sectionOf("The end of the work")).toMatch(
        /the user runs the command with `--force`, or a session runs it on the word of the user\./,
      );
    });
  });

  it("sets the review hold and routes reports and questions to their session paths", () => {
    const rounds = readFileSync(packagePath("docs/dev/shared/session-review-rounds.md"), "utf8").replace(/\s+/g, " ");
    const userRules = readFileSync(packagePath("docs/dev/shared/working-with-the-user.md"), "utf8").replace(/\s+/g, " ");
    expect(rounds).toMatch(/spec planner.{0,180}no new finding.{0,160}each finding is resolved/i);
    expect(rounds).toMatch(/ticket planner.{0,160}question pane/i);
    expect(rounds).toMatch(/failed round.{0,140}handoff.{0,100}pending|handoff.{0,100}pending.{0,140}failed round/i);
    expect(rounds).toMatch(/failed send.{0,140}question pane.{0,120}handoff.{0,100}pending|failed send.{0,140}handoff.{0,100}pending/i);
    expect(rounds).toMatch(/ticket planner.{0,140}before it ends.{0,100}without a separate request/i);
    expect(rounds).toMatch(/waiting decision.{0,120}question pane|open question.{0,120}question pane/i);
    expect(userRules).toMatch(/spec planner.{0,160}question pane.{0,160}report in its own tab/i);
    expect(userRules).toMatch(/ticket planner.{0,160}questions.{0,120}pane|ticket planner.{0,160}reports.{0,120}tab/i);

    const reviewSkill = readFileSync(packagePath(".claude/skills/session-review/SKILL.md"), "utf8").replace(/\s+/g, " ");
    expect(reviewSkill).toMatch(/description: Load this skill when.{0,160}for rounds of a ticket planner.{0,120}without a separate request/i);
    expect(reviewSkill).toMatch(/When to use.{0,220}ticket planner.{0,120}without another request/i);
    expect(reviewSkill).toMatch(/Common mistakes.{0,1200}ticket planner.{0,160}without a separate request/i);
  });

  it("puts the spec planner rounds before the approval question in the shared review docs", () => {
    const rounds = readFileSync(packagePath("docs/dev/shared/session-review-rounds.md"), "utf8").replace(/\s+/g, " ");
    const skill = readFileSync(packagePath(".claude/skills/session-review/SKILL.md"), "utf8").replace(/\s+/g, " ");
    expect.soft(rounds).toContain("A spec planner runs them before the approval question and the handoff.");
    expect.soft(rounds).toContain("Keep the approval question and the handoff pending.");
    expect.soft(rounds).not.toMatch(/after approval/i);
    expect.soft(skill).toContain("or for spec planner rounds before the spec approval, with /session-review.");
    expect.soft(skill).toContain("The spec planner runs its rounds before the approval question, without another request.");
    expect.soft(skill).toContain("Send the approval question only after the rounds finish");
    expect.soft(skill).toContain("The spec planner runs it before the approval question.");
    expect.soft(skill).not.toMatch(/after approval/i);
  });

  it("states that the choices of each question start at (a)", () => {
    const userRules = readFileSync(packagePath("docs/dev/shared/working-with-the-user.md"), "utf8");
    const replyForm = markdownSection(userRules, "The form of a reply");
    expect(replyForm).toBeDefined();
    const section = (replyForm ?? "").replace(/\s+/g, " ");
    const start = section.indexOf("- A nested list uses letters (a, b, c)");
    const end = section.indexOf("- A reply gives each series of items as a numbered list.");
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const bullet = section.slice(start, end);
    expect(bullet).toContain("The choices of each question start at (a).");
    expect(bullet).toContain(
      "They use the letters in order and do not go on from the letters of the choices of an earlier question.",
    );
    expect(bullet).toContain(
      'The reason: the user said in a question pane on 2026-12-16, "every question must start their choices at a".',
    );
    expect(bullet).toContain("roman numerals (i, ii, iii)");
  });

  it("keeps one issue-post index entry and one home for the names of the workers", () => {
    const plannerIndex = readFileSync(packagePath("docs/planner.md"), "utf8");
    const issuePostEntries = plannerIndex.match(/^- \[docs\/dev\/issue-post\.md\]/gm) ?? [];
    expect.soft(issuePostEntries).toHaveLength(1);

    const subagentRules = readFileSync(packagePath("docs/dev/planner-subagent/planner-subagent.md"), "utf8");
    const count = markdownSubsection(subagentRules, "The count of planner subagents").replace(/\s+/g, " ");
    const name = markdownSubsection(subagentRules, "The name").replace(/\s+/g, " ");

    expect(count).toMatch(/At most `maxPlannerSubagents` planner subagents.{0,100}same time/i);
    expect(count).toContain("[The name](#the-name)");
    expect.soft(count).not.toMatch(/ticket planner.{0,120}chooses each `plan-<count>`/i);
    expect(name).toMatch(/ticket planner.{0,160}next count above existing draft names and names already issued/i);
    expect(name).toMatch(/ticket or proposal identity.{0,100}draft path/i);
  });

  it("limits the planner subagents of the orchestrator and of the ticket planner", () => {
    const section = (path: string, heading: string) =>
      markdownSubsection(readFileSync(packagePath(path), "utf8"), heading).replace(/\s+/g, " ");
    const count = section("docs/dev/planner-subagent/planner-subagent.md", "The count of planner subagents");
    const starters = section(
      "docs/dev/shared/pane-proposals.md",
      "The ticket planner",
    );
    const ticketPlanner = section("docs/dev/planner.md", "The ticket planner");

    expect.soft(count).toContain("A counted starter is an orchestrator or a ticket planner.");
    expect.soft(count).toContain("whatever its item is");
    expect
      .soft(count)
      .toContain(
        "For the ticket planner, this rule holds for each planner subagent, whatever its item is.",
      );
    expect
      .soft(count)
      .toContain("When the count of the running planner subagents falls below the limit, a waiting item can start.");
    expect.soft(count).not.toMatch(/applies only to the orchestrator/i);

    expect.soft(starters).toContain("../planner-subagent/planner-subagent.md#the-count-of-planner-subagents");
    expect.soft(starters).not.toContain("does not give that count");

    expect.soft(ticketPlanner).toContain("planner-subagent/planner-subagent.md#the-count-of-planner-subagents");
  });

  it("documents the ticket planner acknowledgment, gap request, and artifact reads", () => {
    const start = readFileSync(packagePath("prompt-templates/start/ticket-planner.md"), "utf8").replace(/\s+/g, " ");
    expect(start).toMatch(/After the start reads.{0,160}sender_pane_id.{0,100}HERDR_PANE_ID/i);
    expect(start).toMatch(/empty.{0,100}stop the acknowledgment and the gap command/i);
    expect(start).toMatch(/failed read.{0,120}command and error/i);
    expect(start).toContain("tasker spec-planner show-spec <initial_name> --repo <repo_key>");
    expect(start).toContain("tasker spec-planner show-handoff <initial_name> --repo <repo_key>");
    assertOrder(start, ["recognize a follow up spec planner's report", "Run both commands again"]);
    expect(start).toMatch(/spec-planner start.{0,120}--report-to/);
  });

  it("keeps planner question records after each stopping point", () => {
    const questionPane = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8").replace(/\s+/g, " ");
    const stateTable = questionPane.slice(questionPane.indexOf("### State table"));

    expect(questionPane).toMatch(/planner.{0,160}(?:state|record)|(?:state|record).{0,160}planner/i);
    expect(questionPane).toMatch(/planner.{0,160}keep.{0,80}question files|keep.{0,80}question files.{0,160}planner/i);
    expect(questionPane).toContain("no longer applies");
    expect(questionPane).toMatch(/failed send.{0,160}settled|settled.{0,160}failed send/i);
    expect(stateTable).toMatch(/planner.{0,160}(?:state|record)|(?:state|record).{0,160}planner/i);
    expect(stateTable).toMatch(/keep.{0,80}question files|question files.{0,80}keep/i);
    expect(stateTable).toContain("no longer applies");
    expect(stateTable).toContain("settled");
    expect(stateTable).toContain("ended");
  });

  it("keeps pane item records, access, artifacts, and legacy IDs consistent", () => {
    const limits = readFileSync(packagePath("docs/dev/shared/limits.md"), "utf8").replace(/\s+/g, " ");
    const specPlanner = readFileSync(packagePath("docs/dev/spec-planner/spec-planner.md"), "utf8").replace(/\s+/g, " ");
    const dataRoot = readFileSync(packagePath("docs/dev/code/data-root.md"), "utf8").replace(/\s+/g, " ");
    const pane = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8").replace(/\s+/g, " ");
    const ownWorktree = limits.slice(limits.indexOf("### The own-worktree rule"));
    const artifacts = specPlanner.slice(specPlanner.indexOf("## Artifacts"), specPlanner.indexOf("## Milestones"));
    const decisions = pane.slice(pane.indexOf("If the planner state write fails"), pane.indexOf("A **No decision** message", pane.indexOf("If the planner state write fails")));
    const itemRule = pane.slice(pane.indexOf("The pane owner drafts no issue"), pane.indexOf("A planner subagent gives its report", pane.indexOf("The pane owner drafts no issue")));
    const relayRule = pane.slice(pane.indexOf("The pane owner relays each"), pane.indexOf("The pane owner sends each", pane.indexOf("The pane owner relays each")));

    expect.soft(ownWorktree).toContain("questions/` directory");
    expect.soft(ownWorktree).toMatch(/opener.{0,100}reuse.{0,100}write.{0,100}question session|opener.{0,100}question session.{0,100}reuse.{0,100}write/i);
    expect.soft(ownWorktree).toMatch(/spec planner.{0,100}read exception.{0,100}own `questions\/` directory/i);
    expect.soft(ownWorktree).toMatch(/spec planner has a second exception for its queue `proposals\/`/i);
    expect.soft(ownWorktree).not.toMatch(/spec planner can read and write its own request and proposal files/i);
    expect.soft(ownWorktree).not.toMatch(/does not read a request or proposal file back/i);
    expect.soft(ownWorktree).toMatch(/ticket planner writes work records in `ticket-planner\/<n>\/proposals\/` before it starts planner subagents/i);
    expect.soft(ownWorktree).toMatch(/planner subagents write drafts and reports in `ticket-planner\/<n>\/drafts\/`/i);
    expect.soft(ownWorktree).not.toMatch(/planner subagents.{0,100}write work records in `ticket-planner\/<n>\/proposals\/`/i);
    expect.soft(artifacts).toContain("`decisions/<question id>-<decision reference>.md` in your spec planner folder");
    expect.soft(decisions).toContain("<spec planner folder>/decisions/<question id>-<decision reference>.md");
    expect.soft(dataRoot).toContain("spec-planners/<n>/decisions/<question id>-<decision reference>.md");
    expect.soft(dataRoot).not.toContain("<milestone slug>/decisions/");
    expect.soft(`${artifacts} ${decisions}`).not.toContain("<milestone folder>/decisions/");
    expect.soft(ownWorktree).toContain("own `decisions/` folder");
    expect.soft(ownWorktree).toContain("have an exception to the own-worktree rule for `writer/`");
    expect.soft(ownWorktree).toMatch(/ticket planner writes each decision artifact in `ticket-planner\/<n>\/decisions\/`/i);
    expect
      .soft(decisions)
      .toContain("<milestone folder>/ticket-planner/<n>/decisions/<question id>-<decision reference>.md");
    expect.soft(decisions).toContain("A missing `decisions/` folder is a failed write.");
    expect.soft(decisions).toContain("The session reports it in its tab and does not make the folder.");
    expect.soft(decisions).toMatch(/pane-d<n>/);
    expect.soft(decisions).toMatch(/tab-<n>/);
    expect.soft(decisions).toMatch(/message order.{0,100}starting at 1/i);
    expect.soft(decisions).toMatch(/new decision.{0,100}next unused reference/i);
    expect.soft(decisions).toMatch(/resend.{0,120}same reference/i);
    expect.soft(decisions).not.toMatch(/pane message number as the decision reference/i);
    expect.soft(artifacts).toMatch(/pane-d<n>.{0,140}tab-<n>|tab-<n>.{0,140}pane-d<n>/i);
    expect.soft(artifacts).not.toMatch(/using the pane message number as (?:the )?reference/i);
    expect.soft(dataRoot).toMatch(/pane-d<n>.{0,160}tab-<n>|tab-<n>.{0,160}pane-d<n>/i);
    expect.soft(artifacts).toMatch(/other artifacts.{0,100}spec planner folder/i);

    expect.soft(itemRule).toContain("<question id>-p<pane opening number>-m<message number>-<item index>");
    expect.soft(itemRule).toContain("<question id>-p<pane opening number>-m0-<item index>");
    expect.soft(itemRule).toMatch(/first session.{0,80}`p1`.{0,180}every later session.{0,180}next unused number/i);
    expect.soft(itemRule).toMatch(/resend.{0,120}within (?:the |an )?opening.{0,120}message number/i);
    expect.soft(itemRule).toMatch(/exact unnumbered message text.{0,160}item ids|item ids.{0,160}exact unnumbered message text/i);
    expect.soft(itemRule).toMatch(/issue key.{0,120}when (?:the )?message supplies|when (?:the )?message supplies.{0,120}issue key/i);
    expect.soft(itemRule).toMatch(/start hash.{0,120}when (?:the )?message supplies|when (?:the )?message supplies.{0,120}start hash/i);
    expect.soft(relayRule).toMatch(/Pane proposal files.{0,80}pane-proposals\.md/i);

    expect.soft(itemRule).toMatch(/next unused.{0,100}index.{0,100}item order/i);
    expect.soft(itemRule).toMatch(/no start hash|start hash.{0,120}absent/i);
    expect.soft(itemRule).toMatch(/issue-draft.{0,120}reads? the issue/i);
    expect.soft(itemRule).toMatch(/Pane proposal files.{0,120}pane-proposals\.md/i);
  });

  it("treats a missing state file or decisions folder as an error of the spec planner and the ticket planner", () => {
    const pane = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8");
    const specPlanner = readFileSync(packagePath("docs/dev/spec-planner/spec-planner.md"), "utf8");
    const working = readFileSync(packagePath("docs/dev/shared/working-with-the-user.md"), "utf8").replace(/\s+/g, " ");
    const questionFile = markdownSubsection(pane, "The question file").replace(/\s+/g, " ");
    const artifacts = markdownSection(specPlanner, "Artifacts")?.replace(/\s+/g, " ");

    expect.soft(questionFile).toContain(
      "For the spec planner and the ticket planner, a missing state file is always a failed read",
    );
    expect.soft(questionFile).toContain("`tasker spec-planner start` and `tasker ticket-planner start` make the file");
    expect.soft(questionFile).toContain("the session never makes it");
    expect.soft(questionFile).not.toContain("For each other planner owner, a missing state file");
    expect.soft(questionFile).toContain("A table with its header and no question row is an empty queue");
    expect
      .soft(artifacts)
      .toMatch(/`decisions\/` is missing.{0,120}report the error.{0,120}do not make the folder/i);
    expect.soft(working).toContain("One spec planner judgment remains open");
    expect.soft(working).not.toContain("whether a missing state file");
  });

  it("routes draft answers of the ticket planner through one fresh planner subagent", () => {
    const planner = readFileSync(packagePath("docs/dev/planner.md"), "utf8");
    const ticketPlanner = markdownSubsection(planner, "The ticket planner").replace(/\s+/g, " ");

    expect.soft(ticketPlanner).toMatch(/issue-draft subagent after an answer or a late report.{0,260}each such start to a fresh planner subagent/i);
    expect.soft(ticketPlanner).toContain("the answer or the report file, its source and each approval");
    expect.soft(ticketPlanner).toContain("the exact command and the undo step");
    expect.soft(ticketPlanner).toMatch(/user ran the measure.{0,100}result/i);
    expect.soft(ticketPlanner).toMatch(/approves a reviewed draft as written.{0,200}fresh planner subagent/i);
    expect.soft(ticketPlanner).toContain("Approval as written needs no new draft or review.");
    expect.soft(planner).toMatch(/A comment on an issue.{0,120}still needs the approval of the user/i);
  });

  it("uses one decision for planner review proposals and routes accepted items", () => {
    const pane = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8");
    const roundsStart = pane.indexOf("### The rounds before the close");
    const roundsEnd = pane.indexOf("### The check of the pane owner", roundsStart);
    const rounds = pane.slice(roundsStart, roundsEnd).replace(/\s+/g, " ");
    const proposalRelayStart = pane.indexOf("The pane owner relays each [doc proposal]");
    const proposalRelay = pane.slice(proposalRelayStart, pane.indexOf("If an orchestrator pane message", proposalRelayStart)).replace(/\s+/g, " ");
    const requestRelay = pane.slice(pane.indexOf("The request goes in a message of its own."), pane.indexOf("The pane owner drafts no issue", pane.indexOf("The request goes in a message of its own."))).replace(/\s+/g, " ");
    const stateTableStart = pane.indexOf("### State table");
    const stateTableEnd = pane.indexOf("### Measured facts", stateTableStart);
    const stateTable = pane.slice(stateTableStart, stateTableEnd);
    const reportRow = stateTable.split(/\r?\n/).find((line) => line.includes("| A report of a round arrives")) ?? "";
    const proposalRow = stateTable.split(/\r?\n/).find((line) => line.includes("| A message gives a doc proposal")) ?? "";
    const precedence = stateTable.slice(stateTable.indexOf("If two rows match")).replace(/\s+/g, " ");

    expect.soft(rounds).toMatch(/planner pane.{0,220}question session.{0,180}(?:decision|accept, change or drop)/i);
    expect.soft(rounds).toMatch(/planner pane owner.{0,200}asks no second question/i);
    expect.soft(rounds).toMatch(/planner pane owner writes each accepted proposal or recurrence as a pane proposal file/i);
    expect.soft(rounds).toMatch(/accepted item first received in the final report/i);
    expect.soft(rounds).toMatch(/pane item id of each accepted item follows \[the pane item rule\]/i);
    expect.soft(proposalRelay).toMatch(/planner pane owner writes it as a pane proposal file after the ack/i);
    expect.soft(proposalRelay).toContain("puts an accepted proposal into the spec in place of a file");
    expect.soft(proposalRelay).toMatch(/accepted proposal from its own pane, the ticket planner.{0,180}pane item rule/i);
    expect.soft(requestRelay).toMatch(/planner pane owner, it is a pane proposal file.{0,200}assigns it an item id/i);
    expect.soft(reportRow).toMatch(/planner.{0,180}(?:decision|already decided|no second prompt)/i);
    expect.soft(reportRow).toMatch(/owner-specific routing rule/i);
    expect.soft(proposalRow).toMatch(/planner pane owner writes the pane proposal file after the ack.{0,160}pane-proposals\.md/i);
    expect.soft(proposalRow).toContain("into the spec or into its outside folder");
    expect.soft(precedence).toMatch(/spec planner puts each accepted item into the spec or into its outside folder.{0,120}ticket planner assigns IDs/i);
    expect.soft(rounds).toMatch(/accepted proposal or recurrence.{0,220}pane proposal file/i);
    expect.soft(rounds).toMatch(/final report routes each accepted proposal or recurrence once/i);
    expect.soft(reportRow).toMatch(/open finding.{0,120}open|open.{0,120}finding/i);
    expect.soft(stateTable).toMatch(/accepted proposal file.{0,120}planner pane owner|planner pane owner.{0,120}accepted proposal file/i);
    expect.soft(stateTable).toMatch(/accepted proposal file.{0,120}reuse|reuse.{0,120}accepted proposal file/i);
  });

  describe("the reuse between two claude sessions", () => {
    const page = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8");
    const close = markdownSubsection(page, "Close and continue").replace(/\s+/g, " ");
    const plannerAt = close.indexOf("For a planner pane owner");
    const plannerReuse = close.slice(plannerAt, close.indexOf("For the planner,", plannerAt));
    const orchestratorReuse = close.slice(close.indexOf("For an orchestrator,"), plannerAt);
    const condition = /the pane owner and the question session both run under `claude`/i;
    const row = "The pane owner or the question session does not run under `claude`, and a reuse is due";

    it("has the condition for both sessions for an orchestrator", () => {
      expect(plannerAt).toBeGreaterThan(-1);
      expect(orchestratorReuse).toMatch(condition);
    });

    it("has the condition for both sessions for a planner pane owner", () => {
      expect(plannerAt).toBeGreaterThan(-1);
      expect(plannerReuse).toMatch(condition);
      expect(plannerReuse).toMatch(/in each other case.{0,100}closes the pane/i);
      expect(plannerReuse).toMatch(/last round.{0,100}found nothing new|round.{0,100}nothing new/i);
    });

    it("closes the pane if one of the two sessions runs under pi", () => {
      expect(close).toContain(
        "If the pane owner or the question session runs under `pi`, the pane owner closes the current pane.",
      );
      expect(close).toMatch(/It opens a new pane for the next eligible question, as the State table says\./);
    });

    it("has the case in a row of the state table and in the order of the rows", () => {
      const stateTable = markdownSubsection(page, "State table");
      expect(stateTable.split("\n").filter((line) => line.startsWith(`| ${row} `))).toHaveLength(1);
      expect(stateTable.replace(/\s+/g, " ")).toContain(`- The row "${row}" wins over the row`);
    });
  });

  describe("the entries that a pane owner reads", () => {
    const page = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8").replace(/\s+/g, " ");

    it.each([
      "sessions.question",
      ".sessions.orchestrator.subagents.opener",
      ".sessions.orchestrator.subagents.reuse",
      ".sessions.orchestrator.subagents.write",
      '.sessions["ticket-planner"].subagents.write',
      '.sessions["spec-planner"].subagents.write',
    ])("names the entry %s", (entry) => {
      expect(page).toContain(entry);
    });

    it.each([
      "also after a failed read and with no entry",
      "A failed read or a missing entry holds back no start",
    ])("does not contain: %s", (words) => {
      expect(page).not.toContain(words);
    });
  });

  it("documents planner pane sends, decision references, and answer relays", () => {
    const pane = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8").replace(/\s+/g, " ");
    const commands = readFileSync(packagePath("docs/dev/orchestrator/allowed-commands.md"), "utf8").replace(/\s+/g, " ");
    const artifacts = readFileSync(packagePath("docs/dev/spec-planner/spec-planner.md"), "utf8").replace(/\s+/g, " ");
    const planner = readFileSync(packagePath("docs/dev/planner.md"), "utf8").replace(/\s+/g, " ");
    const dataRoot = readFileSync(packagePath("docs/dev/code/data-root.md"), "utf8").replace(/\s+/g, " ");
    const terms = pane.slice(pane.indexOf("### Terms"), pane.indexOf("### ", pane.indexOf("### Terms") + 5));
    const sendDecision = pane.slice(pane.indexOf("### Send a decision"), pane.indexOf("### ", pane.indexOf("### Send a decision") + 5));
    const linkRemoval = pane.slice(pane.indexOf("A link-removal request is a write action"), pane.indexOf("A look-first word is a word", pane.indexOf("A link-removal request is a write action")));
    const messageNumbers = pane.slice(pane.indexOf("The question session numbers its messages for the current question"), pane.indexOf("The reason for the message number", pane.indexOf("The question session numbers its messages for the current question")));
    const decisions = pane.slice(pane.indexOf("### The question file"), pane.indexOf("### The pane owner handles a decision"));
    const relay = pane.slice(pane.indexOf("### The pane owner handles a decision"), pane.indexOf("### The rounds before the close"));
    const writeProcedure = pane.slice(pane.indexOf("The write subagent first writes each input file"), pane.indexOf("Right before each start of a write subagent"));

    expect.soft(commands).toMatch(/K9 and K10.{0,300}pane owner.{0,200}send-pane-message\.js/i);
    expect.soft(commands).toMatch(/paneId.{0,80}text/);
    expect.soft(pane).toMatch(/question session.{0,160}pane owner.{0,160}send-pane-message\.js/i);
    expect.soft(relay).toMatch(/answer.{0,180}(?:same|combine|relay).{0,180}(?:exact user words|user words)/i);
    expect.soft(relay).toMatch(/accepted guesses.{0,100}labels|labels.{0,100}accepted guesses/i);
    expect.soft(decisions).toMatch(/pane-d<n>/);
    expect.soft(decisions).toMatch(/message order|order of messages/);
    expect.soft(decisions).toMatch(/resend.{0,120}same reference|same reference.{0,120}resend/i);
    expect.soft(decisions).toMatch(/next unused reference|fresh reference/i);
    expect.soft(artifacts).toMatch(/pane-d<n>.*tab-<n>|tab-<n>.*pane-d<n>/i);
    expect.soft(dataRoot).toMatch(/ticket-planner\/<n>\/proposals\/.{0,200}pane proposal/i);
    expect.soft(messageNumbers).toMatch(/After a reuse, the next question has a new question id\. So the count of the next question starts at `m1` again\./);
    expect.soft(messageNumbers).toMatch(/A returning question keeps its question ID and starts its new session at `m1`\./);
    expect.soft(terms).toContain('<a id="write-input-file"></a>');
    expect.soft(terms).toContain("An input file for a spec planner is in `writer/`");
    expect.soft(terms).toContain("An input file for a ticket planner is in `writer/`");
    expect.soft(pane).toContain("If the value is `none`, the question session takes the folder");
    expect.soft(linkRemoval).toContain('[the input-file definition](#write-input-file)');
    expect.soft(sendDecision).toContain('[the input-file definition](#write-input-file)');
    expect.soft(writeProcedure).toMatch(/exact path supplied with the approved command and file text/i);
    expect.soft(writeProcedure).toMatch(/retry.{0,80}same approved path and text/i);
    expect.soft(writeProcedure).toContain("These rules hold for an input file in `writer/`");
    expect.soft(writeProcedure).toContain("`mkdir -p`");
    expect.soft(writeProcedure).toContain("Other text is a failed command");
    expect.soft(commands).toContain("The opener subagent makes no call on this folder.");
    expect.soft(commands).toContain("The reuse subagent makes no call on this folder.");
    expect.soft(commands).toContain("The question session makes no call on this folder.");
    for (const doc of [artifacts, planner]) {
      expect.soft(doc).toContain("`writer/`");
      expect.soft(doc).toContain("#write-input-file");
      expect.soft(doc).toContain("#the-artifact-rule");
    }
  });

  it("describes the layout step of the input files", () => {
    const dataRoot = readDoc("docs/dev/code/data-root.md").replace(/\s+/g, " ");
    const skill = readDoc("skills/tasker/references/spec-planner.md").replace(/\s+/g, " ");
    const steps = dataRoot.slice(dataRoot.indexOf("### The steps"));

    for (const folder of ["spec-planners", "ticket-planner"]) {
      const [, afterPath] = dataRoot.split(`/${folder}/<n>/writer/\` |`);
      const purpose = afterPath?.split("|")[0];
      expect.soft(purpose).toContain("#write-input-file");
      expect.soft(purpose).not.toContain("reserved path");
    }
    for (const text of ["Step 4 moves", "/tmp/tasker/", "approval, so", "TASKER_OLD_TEMP_DIR"]) {
      expect.soft(steps).toContain(text);
    }
    expect.soft(skill).toContain("One layout step moves the input files");
    expect.soft(skill).toContain("/tmp/tasker/");
  });

  it("describes the layout step of the pane proposal files", () => {
    const dataRoot = readDoc("docs/dev/code/data-root.md").replace(/\s+/g, " ");
    const skill = readDoc("skills/tasker/references/spec-planner.md").replace(/\s+/g, " ");
    const steps = dataRoot.slice(dataRoot.indexOf("### The steps"));

    for (const text of [
      "Step 5 moves",
      "`pane-proposals/`",
      "1 more than the highest number",
      "the same bytes",
      "two sources have this target",
      "A stop can come after the move of one of two old files with the same bytes.",
      "the next run removes the second one, and the queue holds these bytes one time",
    ]) {
      expect.soft(steps).toContain(text);
    }
    expect.soft(skill).toContain("One layout step moves the old pane proposal files");
    expect.soft(skill).toContain("the file gets the next free number");
  });

  it("restores planner worker reads, review gate, recovery, and path checks", () => {
    const docReads = readFileSync(packagePath("docs/dev/shared/doc-reads.md"), "utf8").replace(/\s+/g, " ");
    const plannerSubagent = readFileSync(packagePath("docs/dev/planner-subagent/planner-subagent.md"), "utf8").replace(/\s+/g, " ");
    const planner = readFileSync(packagePath("docs/dev/planner.md"), "utf8").replace(/\s+/g, " ");
    const post = planner.slice(planner.indexOf("### The post of a draft"), planner.indexOf("### ", planner.indexOf("### The post of a draft") + 5));

    expect.soft(docReads).toMatch(/orchestrator.{0,100}planner subagent.{0,200}linked doc|planner subagent.{0,200}orchestrator.{0,200}linked doc/i);
    expect.soft(docReads).toContain("git -C <local clone> fetch origin");
    expect.soft(docReads).toContain("git -C <local clone> show origin/main:<path>");
    expect.soft(plannerSubagent).toMatch(/ticket planner.{0,160}ends with no report/i);
    expect.soft(plannerSubagent).toMatch(/late result.{0,180}replacement|replacement.{0,180}late result/i);
    expect.soft(plannerSubagent).toMatch(/wait notification.{0,120}does not end|does not end.{0,120}wait notification/i);
    expect.soft(plannerSubagent).toMatch(/fresh replacement.{0,160}same item|replacement.{0,160}same item/i);
    expect.soft(post).toMatch(/only after reviews approve the draft.{0,180}planner subagent start the issue-post subagent/i);
    expect.soft(post).toContain("a session with no role starts its ad hoc post subagent");
  });

  it("keeps the base queue, planner actors, and denial routes", () => {
    const plannerSubagent = readFileSync(packagePath("docs/dev/planner-subagent/planner-subagent.md"), "utf8").replace(/\s+/g, " ");
    const planner = readFileSync(packagePath("docs/dev/planner.md"), "utf8").replace(/\s+/g, " ");
    const issueSubagents = readFileSync(packagePath("docs/dev/issue-subagents.md"), "utf8").replace(/\s+/g, " ");
    const issuePost = readFileSync(packagePath("docs/dev/issue-post.md"), "utf8").replace(/\s+/g, " ");
    const glossary = readFileSync(packagePath("docs/dev/shared/GLOSSARY.md"), "utf8").replace(/\s+/g, " ");
    const config = readFileSync(packagePath("docs/config.md"), "utf8").replace(/\s+/g, " ");
    const commands = readFileSync(packagePath("docs/dev/shared/tasker-commands.md"), "utf8").replace(/\s+/g, " ");
    const permissions = readFileSync(packagePath("docs/dev/orchestrator/permissions.md"), "utf8").replace(/\s+/g, " ");
    const kind = plannerSubagent.slice(plannerSubagent.indexOf("## The provider of the orchestrator"), plannerSubagent.indexOf("## The planning requests"));
    const busy = plannerSubagent.slice(plannerSubagent.indexOf("### The wait for a busy path"), plannerSubagent.indexOf("### The name"));
    const proposals = plannerSubagent.slice(plannerSubagent.indexOf("### The proposal file"), plannerSubagent.indexOf("### ", plannerSubagent.indexOf("### The proposal file") + 5));
    const starter = plannerSubagent.slice(plannerSubagent.indexOf("### The starter of an issue subagent"), plannerSubagent.indexOf("### The order of the work on a draft"));
    const itemOfWork = glossary.slice(glossary.indexOf("**Item of planning work**"), glossary.indexOf("**Orchestrator**"));
    const sessions = config.slice(config.indexOf("## `sessions`"));
    const denied = commands.slice(commands.indexOf("## A denied command"));
    const reportChain = permissions.slice(permissions.indexOf("## The report chain"), permissions.indexOf("## A change of the rules"));
    const bans = issueSubagents.slice(issueSubagents.indexOf("## The bans of a subagent"), issueSubagents.indexOf("## Text as data"));

    expect.soft(kind).toMatch(/orchestrator.{0,80}`claude`.{0,100}Agent/);
    expect.soft(plannerSubagent).toMatch(/orchestrator with a provider other than `claude` starts no planner subagent/i);
    expect.soft(busy).toMatch(/failed read of (?:one|a single) item.{0,120}(?:only )?that item/i);
    expect.soft(busy).toMatch(/failed read of (?:the )?busy paths?.{0,160}all comparisons/i);
    expect.soft(busy).toMatch(/place in the count.{0,120}after an end|hold its place in the count.{0,120}after an end/i);
    expect.soft(proposals).toMatch(/failed read of one proposal.{0,120}blocks? that item/i);
    expect.soft(starter).toMatch(/main session of an ad hoc draft starts the issue-draft.{0,100}issue-review/i);
    expect.soft(starter).toMatch(/The subagent of the main session that posts a reviewed ad hoc draft is the ad hoc post subagent/i);
    expect.soft(bans).toMatch(/Start no subagent.{0,220}main session of an ad hoc draft starts the issue-draft.{0,100}issue-review/i);
    expect.soft(planner).toMatch(
      /ticket planner starts no issue subagent.{0,300}planner subagent starts the issue subagents for its item/i,
    );
    expect.soft(issuePost).toMatch(/For a recurrence, the issue-post subagent posts for a planner subagent/i);
    expect.soft(itemOfWork).toMatch(/orchestrator with the provider `claude` starts.{0,160}each item of planning work/i);
    expect.soft(itemOfWork).toMatch(/ticket planner.{0,100}each ticket and each pane item/i);
    expect.soft(sessions).toMatch(/ticket planner starts each planner subagent.{0,40}provider with which its own session started/i);
    expect.soft(sessions).toMatch(/only an orchestrator with the provider `claude`.{0,180}planner subagent.{0,100}Agent tool/i);
    expect.soft(sessions).toContain("The planner subagent starts the issue-draft, issue-review and issue-post subagents.");
    expect.soft(denied).toMatch(/question pane/);
    expect.soft(denied).toMatch(/no `!` run|no command with the `!` prefix/i);
    expect.soft(denied).toMatch(/Task subagent.{0,180}orchestrator relays the word.{0,120}task subagent runs/i);
    expect.soft(denied).toMatch(/user tells another session directly, in that session/i);
    expect.soft(reportChain).toMatch(/orchestrator.{0,120}question pane/i);
    expect.soft(reportChain).toMatch(/planner subagent.{0,120}starter.{0,160}pane owner/i);
  });

  it("describes the entry of each session role in the configuration page", () => {
    const sessions = flat(markdownSection(readDoc("docs/config.md"), "`sessions`"));

    expect.soft(sessions).toContain("sessions.<role>");
    expect.soft(sessions).toContain(
      "Each of the commands `tasker orchestrator start`, `tasker ticket-planner start` and `tasker spec-planner start` needs the entry of its own role and the entry `question`.",
    );
    expect.soft(sessions).toContain("subagents.issue-planner.subagents.issue-draft");
    expect.soft(sessions).not.toMatch(/sessions\.(?:kind|models)/);
  });

  describe("ticket planner rules", () => {
    let plannerText: string;
    let role: string;

    beforeAll(() => {
      plannerText = readFileSync(packagePath("docs/dev/planner.md"), "utf8");
      role = markdownSubsection(plannerText, "The ticket planner").replace(/\s+/g, " ");
    });

    it("gives the ticket planner its role, scope, and worker prompt", () => {
      const worker = readFileSync(packagePath("prompt-templates/planner/planner-subagent.md"), "utf8").replace(/\s+/g, " ");

      expect(role).toMatch(/ticket planner.{0,120}role `ticket-planner`/i);
      expect(role).not.toContain("role `planner`");
      expect(role).toMatch(/approved `spec\.md`|final_path.{0,120}spec\.md/i);
      expect(role).toMatch(/starter_role: ticket-planner|STARTER_ROLE.{0,80}ticket-planner/i);
      expect(role).toMatch(/one ticket.{0,100}planner subagent/i);
      expect(role).toMatch(/`milestone_title`.{0,60}start prompt.{0,60}exact milestone title/i);
      expect(role).not.toMatch(/user supplies the milestone title|title from the ticket planning tab/i);
      expect(role).toMatch(/exact milestone title.{0,100}in `scope`|in `scope`.{0,100}exact milestone title/i);
      expect(role).toMatch(/(?:retain|keep).{0,100}(?:title|it).{0,100}continuations?.{0,100}replacements?|continuations?.{0,100}replacements?.{0,100}(?:title|it)/i);
      expect(worker).toMatch(/ticket-planner.{0,120}starter role|starter role.{0,120}ticket-planner/i);
    });

    it("delegates posts with the same draft and approval context", () => {
      const escapeHatch = markdownSubsection(plannerText, "The escape hatch").replace(/\s+/g, " ");
      const post = markdownSubsection(plannerText, "The post of a draft").replace(/\s+/g, " ");
      const wait = markdownSubsection(plannerText, "The wait for a report").replace(/\s+/g, " ");

      expect(escapeHatch).toMatch(/If the answer accepts the draft with no change.{0,240}ticket planner.{0,180}planner subagent/i);
      expect(escapeHatch).toMatch(/same draft.{0,120}approval as written|approval as written.{0,120}same draft/i);
      expect(post).toMatch(/ticket planner.{0,180}planner subagent.{0,180}(?:same|existing) draft.{0,160}approval/i);
      expect(post).toMatch(/same draft.{0,140}approval as written|approval as written.{0,140}same draft/i);
      expect(wait).toMatch(/ticket planner follows.{0,180}approval as written.{0,160}escape hatch/i);
    });

    it("delegates all late-report draft starts", () => {
      const wait = markdownSubsection(plannerText, "The wait for a report").replace(/\s+/g, " ");
      const unposted = wait.slice(wait.indexOf("If the planner did not post the draft"), wait.indexOf("If the planner posted the draft and the issue is open"));
      const postedOpen = wait.slice(wait.indexOf("If the planner posted the draft and the issue is open"), wait.indexOf("If the planner posted the draft and the issue is closed"));
      const postedClosed = wait.slice(wait.indexOf("If the planner posted the draft and the issue is closed"));

      expect(role).toMatch(/The wait for a report.{0,160}each such start to a fresh planner subagent/i);
      expect(unposted).toMatch(/did not post the draft.{0,180}issue-draft subagent.{0,180}draft file.{0,80}report file/i);
      expect(postedOpen).toMatch(/posted the draft and the issue is open.{0,180}issue-draft subagent.{0,100}report file/i);
      expect(postedClosed).toMatch(/posted the draft and the issue is closed.{0,180}issue-draft subagent.{0,100}report file.{0,160}follow-up issue/i);
      expect(role).not.toMatch(/ticket planner.{0,120}starts? (?:a |an )?issue-draft subagent/i);
    });

  it("orders ticket workers by posted blockers and preserves waiting work", () => {
    expect(role).toMatch(/needs and likely-files table.{0,120}blocked-by links|blocked-by links.{0,120}needs and likely-files table/i);
    expect(role).toMatch(/one ticket.{0,100}blocker issue numbers/i);
    expect(role).toMatch(/all blockers.{0,120}posted before.{0,100}start/i);
    expect(role).toMatch(/approved drop.{0,160}blocker.{0,120}waiting for a user decision/i);
    expect(role).toMatch(/queue.{0,120}cannot supply a missing blocker number/i);
    expect(role).toMatch(/\[The name\].{0,120}planner-subagent\.md#the-name/i);
    expect(role).not.toMatch(/ticket planner.{0,120}(?:next count|count above).{0,120}existing drafts/i);
  });

  it("requires user approval for ticket drops and reports worker outcomes", () => {
    expect(role).toMatch(/user's word.{0,160}drop a milestone ticket/i);
    expect(role).toMatch(/full cover.{0,140}closed issue.{0,140}whole change landed/i);
    expect(role).toMatch(/returns a question and posts nothing/i);
    expect(role).toMatch(/post or drop report.{0,140}issue link.{0,100}draft path/i);
    expect(role).toMatch(/report parts in The post of a draft/i);
    expect(role).toMatch(/worker question.{0,100}pane/i);
    expect(role).toMatch(/recurrence comment recommendations.{0,100}pane/i);
  });

  it("queues pane proposals in arrival order and holds after failed starts", () => {
    const dataRoot = readFileSync(packagePath("docs/dev/code/data-root.md"), "utf8").replace(/\s+/g, " ");

    expect(role).toMatch(/one pane proposal file per item, as \[Pane proposal files\]\(shared\/pane-proposals\.md\)/i);
    expect(role).toMatch(/busy-path comparison/i);
    expect(role).toMatch(/failed start.{0,120}ask the user.{0,120}wait.{0,120}starting any more/i);
    expect(role).toMatch(/keep the approved source and pending item/i);
    expect(dataRoot).toContain("ticket-planner/<n>/proposals/<number>.md");
  });

  it("routes draft changes and replacement starts through their waits", () => {
    const plannerSubagent = readFileSync(packagePath("docs/dev/planner-subagent/planner-subagent.md"), "utf8");
    const escapeHatch = markdownSubsection(plannerText, "The escape hatch").replace(/\s+/g, " ");
    const changedDraft = (/If the answer changes the draft[\s\S]*?(?= - The user| Each planner|$)/i.exec(escapeHatch))?.[0] ?? "";
    const recovery = (markdownSection(plannerSubagent, "The life of a planner subagent") ?? "").replace(/\s+/g, " ");

    expect.soft(role).toMatch(/requested change.{0,180}fresh planner subagent|fresh planner subagent.{0,180}requested change/i);
    expect.soft(role).toMatch(/existing draft path.{0,180}(?:work item|item).{0,180}source|(?:work item|item).{0,180}existing draft path.{0,180}source/i);
    expect.soft(role).toMatch(/approval.{0,100}scope|scope.{0,100}approval/i);
    expect.soft(changedDraft).toMatch(/ticket planner.{0,140}planner subagent|planner subagent.{0,140}ticket planner/i);
    expect.soft(changedDraft).toMatch(/ticket planner starts no issue-draft subagent/i);
    expect.soft(changedDraft).not.toMatch(/ticket planner starts a new issue-draft subagent/i);
    expect.soft(recovery).toMatch(/worker of a ticket planner has a failed start.{0,180}wait/i);
    expect.soft(recovery).toMatch(/failed Agent call.{0,180}(?:does not|doesn't) lift.{0,100}wait|wait.{0,180}even if.{0,100}failed Agent call/i);
    expect.soft(recovery).toMatch(/worker that started.{0,180}ended without a report.{0,180}recovery/i);
  });

  it("holds the final report for active approved findings", () => {
    const roundsText = readFileSync(packagePath("docs/dev/shared/session-review-rounds.md"), "utf8");
    const hold = roundsText
      .split(/\n\s*\n/)
      .find((paragraph) => paragraph.includes("#the-ticket-planner)") && /approved finding|worker/i.test(paragraph))
      ?.replace(/\s+/g, " ") ?? "";

    expect(hold).toMatch(/approved finding.{0,160}worker|worker.{0,160}approved finding/i);
    expect(hold).toMatch(/approved finding from a review with an active worker/i);
    expect(hold).toMatch(/any approved finding remains pending|approved finding remains pending/i);
    expect(hold).toMatch(/recovery ends without a report.{0,120}finding pending|finding pending.{0,120}recovery ends without a report/i);
    expect(hold).toMatch(/no approved finding remains pending.{0,120}release|release.{0,120}no approved finding remains pending/i);
    expect(hold).toMatch(/round.{0,140}no new finding|no new finding.{0,140}round/i);
    expect(hold).toMatch(/before.{0,100}final report.{0,100}session ends|final report.{0,100}session ends/i);
  });

  it("routes recovery failures of the ticket planner to its question pane", () => {
    const plannerSubagent = readFileSync(packagePath("docs/dev/planner-subagent/planner-subagent.md"), "utf8");
    const recovery = (markdownSection(plannerSubagent, "The life of a planner subagent") ?? "").replace(/\s+/g, " ");

    expect(recovery).toMatch(/ticket planner.{0,180}replacement.{0,180}(?:cannot start|ends? without a report).{0,180}question pane|replacement.{0,180}(?:cannot start|ends? without a report).{0,180}ticket planner.{0,180}question pane/i);
    expect(recovery).toMatch(/next authorized attempt.{0,120}pending|pending.{0,120}next authorized attempt/i);
  });

  it("links shared start and queue rules to the planner guide", () => {
    const questionPane = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8");
    const paneRule = questionPane
      .split(/\n\s*\n/)
      .find((paragraph) => paragraph.includes("The milestone planner stores questions"))
      ?.replace(/\s+/g, " ") ?? "";
    const issueSubagents = readFileSync(packagePath("docs/dev/issue-subagents.md"), "utf8");
    const blockedByRule = (/Before it starts milestone workers,[\s\S]*?(?=\n\n)/i.exec(issueSubagents)?.[0] ?? "").replace(/\s+/g, " ");

    expect(paneRule).toMatch(/milestone planner stores questions.{0,180}ticket-planner\/<n>\/questions/);
    expect(paneRule).toContain("question-states.md");
    expect(paneRule).toContain("../shared/pane-proposals.md");
    expect(paneRule).toMatch(/\[Pane proposal files\]\(\.\.\/shared\/pane-proposals\.md\)/);
    expect(paneRule).not.toMatch(/next number above|arrival order|busy-path|failed start/i);
    expect(blockedByRule).toMatch(/\[The ticket planner\].{0,120}planner\.md#the-ticket-planner\)/);
    expect(blockedByRule).not.toMatch(/needs and likely-files table|blocker issue numbers|all blockers.{0,80}worker starts/i);
  });

  it("relays tool denials of the ticket planner through the actor that received them", () => {
    const commands = readFileSync(packagePath("docs/dev/shared/tasker-commands.md"), "utf8").replace(/\s+/g, " ");
    const permissions = readFileSync(packagePath("docs/dev/orchestrator/permissions.md"), "utf8").replace(/\s+/g, " ");

    expect(role).toMatch(/issue subagent.{0,120}planner subagent.{0,120}ticket planner/i);
    expect(role).toMatch(/planner subagent.{0,100}denial.{0,120}ticket planner/i);
    expect(commands).toMatch(/ticket planner.{0,180}(?:choices|options).{0,120}original actor/i);
    expect(commands).toMatch(/actor that got the denial.{0,140}authorized form once/i);
    expect(permissions).toMatch(/its starter: the orchestrator or the ticket planner/i);
    expect(permissions).toMatch(/issue subagent.{0,120}planner subagent.{0,120}ticket planner/i);
  });

  });

  it("keeps valid front matter and the orchestrator command order in both prompts", () => {
    for (const [name, path, steps] of [
      ["opener", openerPath, openerSteps],
      ["reuse", reusePath, reuseSteps],
    ] as const) {
      expect(checkPromptTemplate(path)).toEqual([]);
      const loaded = template(name);
      expect(loaded.name).toBe(name);
      expect(loaded.description.startsWith("Load this template when ")).toBe(true);
      assertOrder(orchestratorSteps(loaded.body), steps);
    }
  });

  it("states the role-specific paths and shared pane owner rules", () => {
    const markdown = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8");
    const normalized = markdown.replace(/\s+/g, " ");
    const promptsStart = markdown.indexOf("### The prompts");
    const promptsEnd = markdown.indexOf("\n### ", promptsStart + 5);
    const prompts = markdown.slice(promptsStart, promptsEnd).replace(/\s+/g, " ");
    const stateStart = markdown.indexOf("### State table");
    const stateEnd = markdown.indexOf("### Measured facts", stateStart);
    const state = markdown.slice(stateStart, stateEnd);
    const decisionStart = markdown.indexOf("### The pane owner handles a decision");
    const decisionEnd = markdown.indexOf("\n### ", decisionStart + 5);
    const decision = markdown.slice(decisionStart, decisionEnd).replace(/\s+/g, " ");

    expect(prompts).toMatch(/planner.{0,180}open-question-pane\.js.{0,180}quoted JSON argument/i);
    expect(prompts).toMatch(/orchestrator.{0,180}`scripts_dir`.{0,20}`null`.{0,180}direct shell steps/i);
    expect(prompts).toMatch(/opener.{0,120}quotes the joined prompt.{0,100}herdr agent start/i);
    expect(prompts).toMatch(/reuse subagent.{0,180}clears the context.{0,180}quoted here-document/i);
    expect(normalized).toMatch(/first session.{0,80}`p1`.{0,180}every later session.{0,180}next unused number/i);
    expect(normalized).toMatch(/retry.{0,100}same opening.{0,80}number/i);
    expect(decision).toMatch(/pane owner.{0,100}tab.{0,150}priority.{0,120}later pane decision/i);
    expect(decision).toMatch(/matching header.{0,120}cannot.{0,120}take effect/i);
    expect(decision).toMatch(/pane owner that started.{0,100}write subagent.{0,100}exit code and output.{0,120}user.{0,40}in one line/i);
    expect(state).toMatch(/\| A tab answer arrives[\s\S]*?pane owner's tab takes priority over a later pane decision/i);
    expect(normalized).toMatch(/a round report.{0,160}tab answer priority does not apply|round reports.{0,160}tab answer priority does not apply/i);
  });

  it("keeps the planner script path and one JSON input in each prompt", () => {
    for (const [name, script] of [
      ["opener", "open-question-pane.js"],
      ["reuse", "reuse-question-pane.js"],
    ] as const) {
      const body = template(name).body;
      const marker = "For an orchestrator, keep these steps in order:";
      const start = body.indexOf(marker);
      expect(start, `missing orchestrator section marker: ${marker}`).toBeGreaterThanOrEqual(0);
      const planner = body.slice(0, start);
      expect(planner).toContain(script);
      expect(planner).toContain("scripts_dir");
      expect(body.match(/```json\n/g)).toHaveLength(1);
    }
  });

  it.each(["opener", "reuse"] as const)("fills %s JSON fields with escaped values and keeps the join parseable", (name) => {
    const result = filledAndJoined(name, "/installed/tasker/herdr-scripts");
    const expected: Record<string, unknown> = {
      name: 'question "name" \\ one',
      owner_name: "owner's name",
      owner_pane_id: "pane-1",
      local_clone: 'repo "quoted" \\ path',
      question_id: "question-9",
      scripts_dir: "/installed/tasker/herdr-scripts",
      writer_folder: writerFolder,
    };
    if (name === "opener") expected.repo_key = "codeguru42/tasker";
    else expected.pane_id = "question-pane-1";
    expect(result.fields).toEqual(expected);
    expect(JSON.stringify(result.fields)).not.toContain("\n");
    expect(result.filled).toContain("FIRST-REPLY Issue: #99");
    expect(result.joined).toContain("The text {{NAME}} stays.");
  });

  it.each(["opener", "reuse"] as const)("fills the %s session prompt from decoded values as plain text", (name) => {
    const result = filledAndJoined(name, "/installed/tasker/herdr-scripts");
    const clonePath = 'repo "quoted" \\ path';
    expect(result.fields.local_clone).toBe(clonePath);

    const prompt = fillSessionPrompt(result.fields, "Issue: #99\nPlain first reply");
    expect(prompt).toContain(`in ${clonePath}, run git branch --show-current`);
    expect(prompt).toContain("FIRST-REPLY Issue: #99 LINE-BREAK Plain first reply");
    const filledClonePath = /repo "quoted" (\\+) path/.exec(prompt);
    expect(filledClonePath?.[1]).toBe("\\");
  });

  it.each([
    ["opener", "a planner", "/installed/tasker/herdr-scripts", writerFolder],
    ["opener", "an orchestrator", null, "none"],
    ["reuse", "a planner", "/installed/tasker/herdr-scripts", writerFolder],
    ["reuse", "an orchestrator", null, "none"],
  ] as const)("gives the %s session prompt of %s its writer folder", (name, _owner, scriptsDir, folder) => {
    const { fields } = filledAndJoined(name, scriptsDir);

    expect(fillSessionPrompt(fields, "Issue: #99")).toContain(`The writer folder is ${folder}.`);
  });

  it.each(["opener", "reuse"] as const)("encodes a null planner script directory in %s as JSON null", (name) => {
    const result = filledAndJoined(name, null);
    expect(result.fields).toMatchObject({ scripts_dir: null });
    expect(JSON.stringify(result.fields)).toContain('"scripts_dir":null');
  });

  it.each(["opener", "reuse"] as const)("places the complete %s first reply once at the end", (name) => {
    const loaded = template(name);
    const reply = "Issue: #314\nA unique first reply.\nLiteral token {{NAME}} stays here.";
    const filled = fillTemplate(name, loaded.body, { ...values(name, null), FIRST_REPLY: reply.replace(/\r\n|\r|\n/g, " LINE-BREAK ") });
    const renderedReply = reply.replace(/\r\n|\r|\n/g, " LINE-BREAK ");
    expect(filled.endsWith(`FIRST-REPLY ${renderedReply}`)).toBe(true);
    expect(filled.split(renderedReply)).toHaveLength(2);

    const bodyWithoutJson = loaded.body.replace(/```json\n[\s\S]*?\n```/, "");
    const bodyWithoutReply = bodyWithoutJson.replace(/FIRST-REPLY \{\{FIRST_REPLY\}\}$/, "");
    expect(bodyWithoutReply).not.toMatch(/\{\{[^{}]+\}\}/);
  });

  it("documents the caller cleanup in each question pane procedure", () => {
    const docs = [
      "docs/dev/question-pane/question-pane.md",
      "prompt-templates/question-pane/opener.md",
      "prompt-templates/question-pane/reuse.md",
    ].map((path) => readFileSync(packagePath(path), "utf8"));

    for (const body of docs) expect(body.replace(/\s+/g, " ")).toContain(cleanupSentence);
  });

  it("documents the scripts folder of the start prompt and the background launch", () => {
    const sessions = readFileSync(packagePath("docs/sessions.md"), "utf8").replace(/\s+/g, " ");
    const questionPane = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8").replace(/\s+/g, " ");
    const allowedCommands = readFileSync(packagePath("docs/dev/orchestrator/allowed-commands.md"), "utf8").replace(/\s+/g, " ");

    for (const doc of [sessions, questionPane, allowedCommands]) {
      expect(doc).not.toContain("Each other planner resolves");
      expect(doc).not.toContain("<package>/dist/main.js");
    }
    for (const doc of [sessions, questionPane]) {
      expect(doc).toContain(
        "A spec planner and a ticket planner take the folder of the herdr scripts from the field `scripts_dir` of their start prompt.",
      );
    }
    expect(allowedCommands).toContain(
      "A spec planner and a ticket planner take `<scripts_dir>` from the field `scripts_dir` of their start prompt.",
    );
    // The question session in a planner pane still finds its script with this lookup.
    for (const doc of [questionPane, allowedCommands]) {
      expect(doc).toMatch(/`command -v tasker`, `realpath` and the installed `herdr-scripts\/` folder/);
    }
    expect(questionPane).toMatch(/background shell tool call/);
    expect(allowedCommands).toMatch(/background shell tool call/);
  });

  it("keeps orchestrator and reference instructions clear about plain session values", () => {
    const orchestratorSteps = [template("opener").body, template("reuse").body].map((body) =>
      body.slice(body.indexOf("For an orchestrator, keep these steps in order:")).replace(/\s+/g, " "),
    );
    for (const steps of orchestratorSteps) {
      expect(steps).toContain("decoded strings as plain text");
      expect(steps).not.toMatch(/Encode (?:them|the structured values) as JSON first/);
    }

    const questionPane = readFileSync(packagePath("docs/dev/question-pane/question-pane.md"), "utf8").replace(/\s+/g, " ");
    expect(questionPane).toContain("opener or reuse JSON block");
    expect(questionPane).toContain("decoded strings as plain text");

    const promptDocs = readFileSync(packagePath("docs/dev/code/prompt-templates.md"), "utf8").replace(/\s+/g, " ");
    expect(promptDocs).toContain("plain session placeholders");
    expect(promptDocs).toContain("finished prompt as a JSON script argument");
    expect(promptDocs).not.toMatch(/encode the structured field values as JSON first/i);
  });

  it("quotes apostrophes in the joined opener prompt", () => {
    const openerSteps = template("opener").body.slice(template("opener").body.indexOf("For an orchestrator, keep these steps in order:"));
    const escape = /write each single quote as `([^`]+)`/.exec(openerSteps)?.[1];
    expect(escape).toBe("'\\''");

    const fields = filledAndJoined("opener", null).fields;
    const prompt = fillSessionPrompt(fields, "I'm ready");
    expect(prompt.split("'").join(escape ?? "")).toContain("I'\\''m ready");
  });

  it("groups both reuse sends and keeps their order", () => {
    const body = orchestratorSteps(template("reuse").body).replace(/\s+/g, " ");
    const clear = "herdr pane send-text <pane_id> '/clear' && timeout 20 bash -c 'sleep 1' && herdr pane send-keys <pane_id> enter";
    const prompt = 'herdr pane send-text <pane_id> "$PROMPT" && timeout 20 bash -c \'sleep 1\' && herdr pane send-keys <pane_id> enter';

    const clearAt = body.indexOf(clear);
    const clearCall = body.indexOf("Run these three commands in one call.", clearAt);
    const pollAt = body.indexOf("Read `herdr agent get <pane_id>` at most six times");
    const promptBlockAt = body.indexOf("<<'PROMPT'", pollAt);
    const promptAt = body.indexOf(prompt);
    const promptCall = body.indexOf("Write the here-document and run these three commands in one call.", promptAt);
    const readAt = body.indexOf("Run `herdr pane read <pane_id>`");

    expect(clearAt).toBeGreaterThan(-1);
    expect(clearCall).toBeGreaterThan(clearAt);
    expect(pollAt).toBeGreaterThan(clearCall);
    expect(body.slice(pollAt, promptAt)).toContain("session value is nonempty and differs from the old value");
    expect(promptBlockAt).toBeGreaterThan(pollAt);
    expect(body.slice(pollAt, promptAt)).toContain("PROMPT");
    expect(promptAt).toBeGreaterThan(promptBlockAt);
    expect(promptCall).toBeGreaterThan(promptAt);
    expect(readAt).toBeGreaterThan(promptCall);
    expect(body).toContain("Keep each apostrophe as it is");
  });

  it.each([
    "docs/sessions.md",
    "docs/orchestrator.md",
    "docs/dev/spec-planner/spec-planner.md",
    "docs/dev/question-pane/question-pane.md",
    "docs/dev/orchestrator/allowed-commands.md",
    "prompt-templates/question-pane/opener.md",
    "prompt-templates/question-pane/reuse.md",
    "prompt-templates/start/spec-planner.md",
    "prompt-templates/start/ticket-planner.md",
  ])("names only herdr scripts of the package in %s", (path) => {
    const names = readDoc(path).match(/[a-z]+(?:-[a-z]+)+\.js\b/g) ?? [];
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => !existsSync(packagePath(`herdr-scripts/${name}`)))).toEqual([]);
  });

  it("runs the name wait only after a successful pi start", () => {
    const section = markdownSubsection(readDoc("docs/sessions.md"), "The herdr scripts").replace(/\s+/g, " ");
    expect(section).toContain("Run `wait-session-name.js` only after a successful start of a `pi` session.");
    expect(section).toContain("a deadline within 300 seconds of the start return");
    expect(section).toContain("A wrong name or another read error fails.");
    expect(section).toContain("`tasker ticket-planner start` does not use `wait-session-name.js`.");
    expect(section).not.toMatch(/recovery/);
  });

  it.each(["docs/sessions.md", "docs/dev/shared/limits.md"])("names no decision folder of a tab start in %s", (path) => {
    const text = readDoc(path).replace(/\s+/g, " ");
    expect(text).not.toMatch(/`decisionDir` of a session start|private `decisionDir`|observation-1\.json|decision-1\.json/);
    expect(text).not.toContain("planner-start-scripts");
  });

  it("places planner closure after the orchestrator state table", () => {
    const close = readFileSync(packagePath("docs/dev/orchestrator/milestone-close.md"), "utf8");
    const statesIntro = close.indexOf("The own-session closure has these states.");
    const stateTable = close.indexOf("| State", statesIntro);
    const plannerClosure = close.indexOf("## Planner closure");
    const closeTable = close.indexOf("## The table of the close");

    expect(statesIntro).toBeGreaterThan(-1);
    expect(stateTable).toBeGreaterThan(statesIntro);
    expect(plannerClosure).toBeGreaterThan(stateTable);
    expect(closeTable).toBeGreaterThan(plannerClosure);
    expect(close.slice(stateTable, plannerClosure)).toContain("| Ended: no closure");
  });

  it("documents the built herdr wrapper import", () => {
    const conventions = readFileSync(packagePath("docs/dev/code/code-conventions.md"), "utf8").replace(/\s+/g, " ");
    const entry = conventions.slice(conventions.indexOf("- `herdr-scripts/`"), conventions.indexOf("- `dist/`"));

    expect(entry).toContain("the package omits `scripts/`");
    expect(entry).toContain("Each wrapper imports the built entry point `dist/herdr/script.js` through `../dist/herdr/script.js`");
    expect(entry).toContain("holds no herdr command");
  });
});

describe("the milestone slug in the docs", () => {
  const dataRootDoc = "docs/dev/code/data-root.md";
  const glossaryDoc = "docs/dev/shared/GLOSSARY.md";
  const otherDocs = [
    glossaryDoc,
    "docs/sessions.md",
    "docs/dev/spec-planner/spec-planner.md",
    "skills/tasker/SKILL.md",
    "skills/tasker/references/spec-planner.md",
  ];

  it.each([dataRootDoc, ...otherDocs])("is the term and the field of %s", (path) => {
    const text = readDoc(path);
    expect(text).not.toMatch(/planner_slug/i);
    expect(text).toMatch(/milestone[\s_]slug/i);
  });

  it.each(otherDocs)("has no example with upper case letters in %s", (path) => {
    expect(readDoc(path)).not.toMatch(/M3[23]-[A-Z]/);
  });

  it("has an example in lower case in the data root doc", () => {
    const text = readDoc(dataRootDoc).replace(/\s+/g, " ");
    expect(text).toContain("`M32 — Initial Planner` gives `m32-initial-planner`");
    expect(text).not.toContain("gives `M32-Initial-Planner`");
  });

  it("has an entry in the glossary", () => {
    expect(readDoc(glossaryDoc)).toContain("**Milestone slug**:");
  });

  it("names the milestone folder in each row of the data root doc below a repo folder", () => {
    const rows = readDoc(dataRootDoc)
      .split("\n")
      .filter((line) => line.startsWith("| `<dataRoot>/<repo slug>/"));
    expect(rows).not.toEqual([]);
    for (const row of rows) expect(row).toMatch(/^\| `<dataRoot>\/<repo slug>\/(<milestone slug>|<folder name>\/orchestrator)\//);
  });

  it.each(["spec-planners", "ticket-planner"])("has a row for the writer folder of %s in the data root doc", (role) => {
    expect(readDoc(dataRootDoc)).toContain(`| \`<dataRoot>/<repo slug>/<milestone slug>/${role}/<n>/writer/\` `);
  });

  it("has a row for the writer folder of the orchestrator in the data root doc", () => {
    expect(readDoc(dataRootDoc)).toContain("| `<dataRoot>/<repo slug>/<folder name>/orchestrator/writer/` ");
  });

  it("defines the folder name of the orchestrator folder", () => {
    const section = markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The orchestrator folder");
    expect(section).toContain("`<data root>/<repo slug>/<folder name>/orchestrator/`");
    expect(section.replace(/\s+/g, " ")).toContain(
      "the title `M31 — Orchestrator` gives the folder name `m31-orchestrator`",
    );
  });
});

describe("the follow up spec planner in the docs", () => {
  it.each([
    "docs/dev/spec-planner/spec-planner.md",
    "prompt-templates/start/ticket-planner.md",
    "skills/tasker/references/spec-planner.md",
  ])("has one name in %s", (path) => {
    const text = readDoc(path);
    expect(text).not.toMatch(/later\s+(?:spec\s+)?planner|planner\s+2\s+or\s+later/i);
    expect(text).toMatch(/follow\s+up\s+spec\s+planner/i);
  });

  it("has the exception for a milestone with no started ticket planner in the glossary", () => {
    const glossary = readDoc("docs/dev/shared/GLOSSARY.md").replace(/\s+/g, " ");
    expect(glossary).toContain(
      "**Follow up spec planner**: Each spec planner of a milestone after spec planner 1. There is one exception. If no ticket planner started for the milestone, the next spec planner is no follow up spec planner. It does the steps of spec planner 1. A ticket planner with a forced end does not count as started.",
    );
  });

  it("gets an ack of its final report from the ticket planner", () => {
    const section = markdownSubsection(readDoc("docs/dev/planner.md"), "The ack of a final report");
    expect(section.split("\n")).toContain(
      "TICKET-PLANNER: ACK. The final report arrived. Own name: <own name>. Pane ID: <own pane id>.",
    );
    expect(section).toContain("send-pane-message.js");
  });

  it("links to the ack of the final report", () => {
    expect(readDoc("docs/dev/spec-planner/spec-planner.md")).toContain("(../planner.md#the-ack-of-a-final-report)");
  });

  it("gives no further work and no proposal to the ticket planner after a forced end", () => {
    const section = markdownSubsection(readDoc("docs/dev/planner.md"), "The ticket planner").replace(/\s+/g, " ");
    expect(section).toContain("A forced end abandons the spec of the spec planner.");
    expect(section).toContain("accepts no further work from this spec planner and none of its proposals");
  });

  it("starts only from an open milestone planner", () => {
    const rules = readDoc("docs/dev/spec-planner/spec-planner.md");
    const section = (markdownSection(rules, "The follow up spec planner") ?? "").replace(/\s+/g, " ");
    expect(section).toContain("(../shared/GLOSSARY.md)");
    expect(section).toContain("Only an open milestone planner starts a follow up spec planner.");
    expect(section).toContain("A milestone planner that did not start, or that ended, starts none.");
    expect(section).toContain("(../planner.md#a-gap-in-the-approved-spec)");
  });

  it("states that a start resumes no spec planner", () => {
    const rules = readDoc("docs/dev/spec-planner/spec-planner.md");
    const section = (markdownSection(rules, "The end of the work") ?? "").replace(/\s+/g, " ");
    expect(section).toContain("If you record no end, the next start for the milestone stops with an error.");
    expect(section).toContain("It does not resume the spec planner.");
    expect(section).toContain("(../../../skills/tasker/references/spec-planner.md#tasker-spec-planner)");
    expect(section).toContain("After a crash, the user can resume the agent session with the agent itself.");
    expect(section).toContain(
      "tasker does nothing for such a resume, so the stored tab ID and pane ID can then be wrong.",
    );
    expect(section).toContain("(../code/data-root.md#the-role-database)");
  });
});

describe("the files of a spec planner in the docs", () => {
  const spec = readDoc("docs/dev/spec-planner/spec-planner.md");

  it("writes and reads the working spec only with the commands", () => {
    const artifacts = flat(markdownSection(spec, "Artifacts"));
    for (const text of [
      "spec/spec.md",
      "drafts/spec.md",
      "tasker spec-planner write",
      "tasker spec-planner show-spec",
      "--working",
      "The working spec stays as it was, and the draft holds the new text.",
      "Then run the command again.",
    ]) {
      expect.soft(artifacts).toContain(text);
    }
    expect.soft(artifacts).not.toContain("Keep the working spec in");
  });

  it("reads the earlier handoff note with the command before the first Approve", () => {
    const handoff = flat(markdownSection(spec, "Approval and handoff"));
    expect.soft(handoff).toContain("tasker spec-planner show-handoff");
    expect.soft(handoff).toContain("before its first Approve");
    expect.soft(handoff).toContain("does not read the copy in `spec/`");
  });

  it("gives the draft and the write command in the own-worktree rule", () => {
    const rule = flat(markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The own-worktree rule"));
    expect.soft(rule).toContain("drafts/spec.md");
    expect.soft(rule).toContain("tasker spec-planner write");
  });

  it("lets the ticket planner read the spec and the handoff note with the commands", () => {
    const section = flat(markdownSubsection(readDoc("docs/dev/planner.md"), "The ticket planner"));
    expect.soft(section).toContain("tasker spec-planner show-spec");
    expect.soft(section).toContain("tasker spec-planner show-handoff");
    expect.soft(section).not.toContain("from its `final_path`");
  });

  it("gives the read commands of the ticket planner in the own-worktree rule", () => {
    const rule = flat(markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The own-worktree rule"));
    expect.soft(rule).toContain("tasker spec-planner show-handoff");
    expect.soft(rule).not.toContain("reads the approved files through `final_path`");
  });
});

describe("the role of the ticket planner in the docs", () => {
  const flatDoc = (path: string) => readDoc(path).replace(/\s+/g, " ");

  it("has its own name, its role and its start command in the sessions doc", () => {
    const section = (markdownSection(readDoc("docs/sessions.md"), "The read of the own name") ?? "").replace(/\s+/g, " ");
    expect(section).toContain(
      "The milestone planner uses `ticket-planner-<milestone_slug>` as its own name and has the role `ticket-planner`.",
    );
    expect(section).toMatch(/`ticket-planner-<milestone_slug>`.{0,240}cut to 32 characters.{0,40}herdr agent name/);
    expect(section).toContain("`tasker ticket-planner start`");
    expect(flatDoc("docs/sessions.md")).not.toContain("planner-m32-<milestone_slug>");
  });

  it("takes the scripts folder from the start prompt", () => {
    const section = markdownSubsection(readDoc("docs/sessions.md"), "The herdr scripts").replace(/\s+/g, " ");
    expect(section).toContain(
      "A spec planner and a ticket planner take the folder of the herdr scripts from the field `scripts_dir` of their start prompt.",
    );
  });

  it("comes from the prefix of the own name in the glossary", () => {
    const entry = readDoc("docs/dev/shared/GLOSSARY.md")
      .split(/\n\s*\n/)
      .find((block) => block.startsWith("**Own name**:"));
    const text = (entry ?? "").replace(/\s+/g, " ");
    expect(text).toMatch(/starts with `ticket-planner-`, the role is `ticket-planner`, and the rest is the (?:\[Milestone slug\]|milestone slug)/);
    // The general rule splits at the first `-`, so the rule of this prefix comes before it.
    const prefixAt = text.indexOf("`ticket-planner-`");
    expect(prefixAt).toBeGreaterThan(-1);
    expect(text.indexOf("For other names")).toBeGreaterThan(prefixAt);
  });

  it("uses the model key of the planner in the configuration doc", () => {
    const text = flatDoc("docs/config.md");
    expect(text).toContain("The ticket planner has the role `ticket-planner` and uses the key of the same name.");
    expect(readDoc("docs/config.md")).toMatch(/^\| `ticket-planner` /m);
  });

  it("has its own role index", () => {
    expect(flatDoc("docs/planner.md")).toContain("This page is the role index of the ticket planner.");
    expect(flatDoc("AGENTS.md")).toContain("[docs/planner.md](docs/planner.md): the role index of the ticket planner.");
  });
});

describe("the start of each session of the ticket planner in the docs", () => {
  const flat = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ");
  const sessionsSection = (heading: string) => flat(markdownSection(readDoc("docs/sessions.md"), heading));
  const homeLink = "sessions.md#the-start-of-a-herdr-session";

  it.each([
    "starts the first session of a milestone planner.",
    "After a forced end, the same command starts a new run with a new session.",
    "While the ticket planner is open, and after a normal end, the command stops with an error.",
    "In a handoff, `tasker ticket-planner handoff <name> <file>` starts the new session.",
    "(../prompt-templates/start/ticket-planner-handoff.md)",
    "For a new session after a crash, the steps of this section hold.",
    "(../prompt-templates/start/ticket-planner.md)",
    "The role `ticket-planner` uses the entry of its own name.",
  ])("has its home in the start of a herdr session: %s", (words) => {
    expect(sessionsSection("The start of a herdr session")).toContain(words);
  });

  it("names the model entry of the ticket planner in the start of a session by the user", () => {
    expect(sessionsSection("The start of a session by the user")).toContain(
      "The role `ticket-planner` uses the entry of its own name.",
    );
  });

  describe.each(["The start of a session by the user", "The start of a herdr session"])(
    "the entry of the role in the section: %s",
    (heading) => {
      it("is at the path of the role and gives the provider", () => {
        const section = sessionsSection(heading);
        expect(section).toContain("sessions.<role>");
        expect(section).toContain("`provider`");
      });

      it("stops the start if it is missing", () => {
        const section = sessionsSection(heading);
        expect(section).toMatch(/finds no entry.{0,120}does not (?:start|open)/i);
        expect(section).toMatch(/names? the missing path/i);
      });

      it.each(["sessions.models", "sessions.kind"])("does not name the old key %s", (key) => {
        const section = sessionsSection(heading);
        expect(section).not.toBe("");
        expect(section).not.toContain(key);
      });
    },
  );

  it("links from the own name to the home", () => {
    const section = sessionsSection("The read of the own name");
    expect(section).toContain("starts the first session of a milestone");
    expect(section).toContain("(#the-start-of-a-herdr-session)");
    expect(section).not.toContain("To start this session, use");
  });

  it.each([
    "- A ticket planner of `tasker ticket-planner start` has the first 32 characters of its own name as its herdr agent name.",
    "- In a handoff, the herdr agent name of the new session ends with a suffix, as [The herdr agent name in a handoff](#the-herdr-agent-name-in-a-handoff) says. This also holds for `tasker ticket-planner handoff`.",
    "- In each other start, a spec planner, a ticket planner, an orchestrator and a session of a topic handoff have the same text for both.",
    "- An orchestrator of `tasker orchestrator start` has the first 32 characters of its own name as its herdr agent name.",
  ])("gives this relation of the own name and the herdr agent name: %s", (item) => {
    expect(sessionsSection("The read of the own name")).toContain(item);
  });

  it("takes the own name after a handoff of a ticket planner from the start prompt", () => {
    expect(sessionsSection("The read of the own name")).toContain(
      "In a handoff, the new session of a ticket planner takes its own name from the field `own_name` of its start prompt.",
    );
  });

  it.each([
    "For a ticket planner, `tasker ticket-planner handoff` makes the name `<own name>-<number>`.",
    "`ticket-planner-m36-ticket-plan-2`",
    "The cut shortens the own name and keeps the number.",
    // An orchestrator
    "For an orchestrator, the herdr agent name is `<own name>-<time>`.",
  ])("gives the herdr agent name in a handoff: %s", (words) => {
    expect(sessionsSection("The herdr agent name in a handoff")).toContain(words);
  });

  it("leaves out the pi gate only for a start that waits for the ack", () => {
    const section = sessionsSection("The start gate of a pi session");
    expect(section).toContain("It also does not apply to a later session whose start waits for the acknowledgment");
    expect(section).not.toContain("This gate does not apply to the ticket planner");
  });

  it("links from the configuration doc to the home", () => {
    const text = flat(readDoc("docs/config.md"));
    expect(text).toContain("starts the first session of a milestone planner.");
    expect(text).toContain("After a forced end, it starts a new run.");
    expect(text).toContain("In a handoff, `tasker ticket-planner handoff` starts the new session.");
    expect(text).toContain(`(${homeLink})`);
    expect(text).toContain("gives the start of each other later session, for example after a crash.");
    expect(text).not.toContain("gives the start of each later session");
  });

  it("links from the glossary to the home", () => {
    const entry = readDoc("docs/dev/shared/GLOSSARY.md")
      .split(/\n\s*\n/)
      .find((block) => block.startsWith("**Milestone planner**:"));
    expect(flat(entry)).toContain("starts the first session of a milestone");
    expect(flat(entry)).toContain("After a forced end, it starts a new run.");
    expect(flat(entry)).toContain("In a handoff, `tasker ticket-planner handoff` starts the new session.");
    expect(flat(entry)).toContain(`(../../${homeLink})`);
  });

  it("says in the command reference which session the command starts", () => {
    const text = readDoc("skills/tasker/references/ticket-planner.md");
    const intro = flat(markdownSection(text, "`tasker ticket-planner`"));
    expect(intro).toContain("Without `--handoff`, this command starts the first session of a run.");
    expect(intro).toContain("With `--handoff`, it starts a new session of the open ticket planner.");
    expect(intro).toContain("[--handoff <file>]");
    expect(intro).toContain(`(../../../docs/${homeLink})`);
    expect(flat(markdownSection(text, "Errors"))).toContain("If that session ended, start a later session");
  });

  it.each([
    "--handoff must name a file <date>-<time>-<role>.md, for example 2026-12-25-1530-m36-ticket-planner-ticket-planner.md: <value>",
    "the milestone <slug> has no open ticket planner",
    "the milestone <slug> has the open spec planner <number>, so its ticket planner cannot hand off",
    "initial name: <initial name>",
    "cannot remove the new session from the role database: <error>",
  ])("gives this error of a handoff start in the command reference: %s", (error) => {
    const text = readDoc("skills/tasker/references/ticket-planner.md");
    expect(flat(markdownSection(text, "Start after a handoff"))).toContain(error);
  });

  it.each([
    'the name of the handoff file must be <number>.md, with a number from 1 and no leading zero: "<value>"',
    "the handoff file <path> does not exist",
    "cannot read the handoff file <path>: <error>",
    "error: missing required argument 'file'",
    "the milestone <slug> has no open ticket planner",
    "the milestone <slug> has the open spec planner <number>, so its ticket planner cannot hand off",
    "initial name: <initial name>",
    "agent_name_taken",
    "cannot remove the new session from the role database: <error>",
  ])("gives this error of the handoff command in the command reference: %s", (error) => {
    const text = readDoc("skills/tasker/references/ticket-planner.md");
    expect(flat(markdownSectionWithParts(text, "`tasker ticket-planner handoff`"))).toContain(error);
  });

  it("links from the command index of the skill to the handoff command", () => {
    expect(markdownSubsection(readDoc("skills/tasker/SKILL.md"), "`tasker ticket-planner handoff`")).toContain(
      "(references/ticket-planner.md#tasker-ticket-planner-handoff)",
    );
  });

  it.each([
    "the milestone <slug> has no ticket planner",
    "the ticket planner of the milestone <slug> has no session in pane <pane>",
    "the session in pane <pane> is the newest session of the ticket planner, so its tab stays open",
  ])("gives this error of close-tab in the command reference: %s", (error) => {
    const text = readDoc("skills/tasker/references/ticket-planner.md");
    expect(flat(markdownSection(text, "`tasker ticket-planner close-tab`"))).toContain(error);
  });

  it("says in the command reference how close-tab finds the tab", () => {
    const text = readDoc("skills/tasker/references/ticket-planner.md");
    const section = flat(markdownSection(text, "`tasker ticket-planner close-tab`"));
    expect(section).toContain(
      "It reads the present tab of this pane from herdr, because you can move a pane to another tab.",
    );
    expect(section).not.toContain("the role database has no tab for");
  });

  it("links from the command index of the skill to close-tab", () => {
    expect(markdownSubsection(readDoc("skills/tasker/SKILL.md"), "`tasker ticket-planner close-tab`")).toContain(
      "(references/ticket-planner.md#tasker-ticket-planner-close-tab)",
    );
  });

  it.each(["The change from `planner.db`", "The layout migration"])(
    "names each command that opens the role database: %s",
    (heading) => {
      const section = flat(markdownSection(readDoc("skills/tasker/references/spec-planner.md"), heading));
      expect(section).toContain("`tasker ticket-planner start`");
      expect(section).toContain("`tasker ticket-planner name`");
      expect(section).toContain("`tasker ticket-planner handoff`");
      expect(section).toContain("`tasker ticket-planner close-tab`");
      expect(section).toContain("`tasker ticket-planner end`");
      expect(section).toContain("`tasker ticket-planner show`");
      expect(section).toContain("`tasker ticket-planner show-proposals`");
      expect(section).toContain("`tasker orchestrator start`");
    },
  );

  const ticketPlannerReference = () => readDoc("skills/tasker/references/ticket-planner.md");

  it("says in the command reference that a proposal file with no recorded state is normal output", () => {
    const section = flat(markdownSection(ticketPlannerReference(), "`tasker ticket-planner show-proposals`"));
    expect(section).toContain("`state: no recorded state`");
    expect(section).toContain("A file with no recorded state is normal output");
  });

  it("says which ticket planner commands only read and which ones change the state", () => {
    const section = flat(markdownSection(readDoc("docs/dev/code/data-root.md"), "The role database"));
    expect(section).toContain("`tasker ticket-planner show`");
    expect(section).toContain("`tasker ticket-planner show-proposals`");
    expect(section).toContain(
      "Only `tasker ticket-planner start`, `tasker ticket-planner name` and `tasker ticket-planner end` change the state of a ticket planner",
    );
  });

  it.each([
    "`--handoff needs an initial name`",
    "The start prompt matches the kind of the open ticket planner.",
    "For a ticket set planner, use the name that you gave to `tasker ticket-planner name`.",
  ])("describes the handoff of both kinds in the command reference: %s", (words) => {
    expect(flat(markdownSection(ticketPlannerReference(), "Start after a handoff"))).toContain(words);
  });

  it.each(["`ticket-planner-set-<id>`", "(#tasker-ticket-planner-name)"])(
    "gives the start with no initial name in the command reference: %s",
    (words) => {
      expect(flat(markdownSection(ticketPlannerReference(), "Start with no initial name"))).toContain(words);
    },
  );

  it("has a section for the name command in the command reference", () => {
    expect(markdownSection(ticketPlannerReference(), "`tasker ticket-planner name`")).toContain(
      "tasker ticket-planner name <name> --start-values <json> [--repo <key>]",
    );
  });

  it.each([
    ["Errors of the name", "`HERDR_TAB_ID is missing or blank`"],
    ["Errors of the name", "`HERDR_PANE_ID is missing or blank`"],
    ["Errors of the name", '`a milestone already has the slug <slug>: "<title>" (<state>)`'],
    ["Errors of the name", "`the folder <path> exists`"],
    ["Errors of the name", "`cannot make the folder <path>: <error>`"],
    ["Errors of the name", "`cannot remove the folder <path>: <error>`"],
    ["A failed rename", "The name is stored. Do not run the command again."],
    ["A resume of the session", "`claude --resume`"],
    ["A resume of the session", "A resume changes no row."],
    ["A resume of the session", "(#limits-of-the-end)"],
  ])("gives this text of the name command in the command reference, in %s: %s", (heading, words) => {
    expect(flat(markdownSubsection(ticketPlannerReference(), heading))).toContain(words);
  });

  it("links from the command index of the skill to the name command", () => {
    expect(markdownSubsection(readDoc("skills/tasker/SKILL.md"), "`tasker ticket-planner name`")).toContain(
      "(references/ticket-planner.md#tasker-ticket-planner-name)",
    );
  });

  it.each([
    ["The checks of the end", 'cannot end ticket planner 1 for codeguru42/tasker "M36 — Ticket Planner":'],
    ["The checks of the end", "- these proposal files wait: proposals/4.md, ../outside-spec/2/7.md"],
    ["The checks of the end", "- these questions are open: tp-1.4"],
    ["The checks of the end", "- no orchestrator started for the milestone m36-ticket-planner"],
    ["The checks of the end", "- the tab w1:t2 has 1 other pane"],
    ["The checks of the end", '- spec planner 2 is open, initial name: "M36: \\"Ticket\\" Planner 2"'],
    ["The checks of the end", "`cannot read <path>: <error>`"],
    ["The close of the tab", 'Ended ticket planner 1 for codeguru42/tasker "M36 — Ticket Planner".'],
    ["Errors of the end", "`the milestone <slug> has no ticket planner`"],
    ["Errors of the end", "`the role database has no tab for the ticket planner of the milestone <slug>`"],
    ["Errors of the end", "`cannot close the tab <tab id>: <error>`"],
    ["Errors of the end", "`cannot remove the end mark from the role database: <error>`"],
  ])("gives this message of the end command in the command reference, in %s: %s", (heading, message) => {
    expect(flat(markdownSubsection(ticketPlannerReference(), heading))).toContain(message);
  });

  it("gives the limit of the end command in the command reference", () => {
    const section = flat(markdownSubsection(ticketPlannerReference(), "Limits of the end"));
    expect(section).toContain("If the user resumed the session in another tab, that tab stays open.");
    expect(section).not.toContain("still stops with the error");
  });

  it.each([
    "It is 1 more than the highest run number",
    "A ticket set planner also counts.",
    "`ticket-planner/2/`",
  ])("gives the number and the folder of a run in the command reference: %s", (words) => {
    expect(flat(markdownSection(ticketPlannerReference(), "The run of a ticket planner"))).toContain(words);
  });

  it("says in the command reference which end clears the name of a ticket set planner", () => {
    const section = flat(markdownSubsection(ticketPlannerReference(), "The end with no check"));
    expect(section).toContain("A forced end of a ticket set planner clears its name.");
    expect(section).toContain("A normal end does not clear the name.");
    expect(section).not.toContain("posted no ticket");
  });

  it("no longer says in the command reference that a milestone gets no second ticket planner", () => {
    expect(flat(ticketPlannerReference())).not.toContain("starts no second ticket planner for a milestone");
  });

  it("says in the command reference how to end the rows of a failed start", () => {
    const section = flat(markdownSection(ticketPlannerReference(), "Start errors"));
    expect(section).toContain("[`tasker ticket-planner end`](#tasker-ticket-planner-end)");
    expect(section).toContain("`--force`");
    expect(section).not.toContain("No command removes this ticket planner");
  });

  it("links from the error of an open ticket planner to the end command", () => {
    expect(flat(markdownSection(ticketPlannerReference(), "Errors"))).toContain("(#tasker-ticket-planner-end)");
  });

  it("names the end in the description of the command reference", () => {
    expect(ticketPlannerReference()).toMatch(/^description: .*\bend\b.*$/m);
  });

  it("links from the command index of the skill to the end command", () => {
    expect(markdownSubsection(readDoc("skills/tasker/SKILL.md"), "`tasker ticket-planner end`")).toContain(
      "(references/ticket-planner.md#tasker-ticket-planner-end)",
    );
  });

  it.each(["The search for a milestone", "The make of a milestone"])(
    "gives the exception of a handoff in the issue tracker doc: %s",
    (heading) => {
      const section = markdownSubsection(readDoc("docs/dev/code/issue-trackers.md"), heading);
      expect(section).toContain("`tasker ticket-planner handoff`");
      expect(section).not.toContain("`--handoff`");
    },
  );

  it.each([
    "Start a milestone planner with `tasker ticket-planner start`.",
    "After a forced end, the start makes a new run.",
    "After a normal end, it stops with an error.",
  ])("says in the command index of the skill when the start works: %s", (words) => {
    expect(flat(readDoc("skills/tasker/SKILL.md"))).toContain(words);
  });

  it("says in the data root doc which later session gets a row", () => {
    const text = flat(readDoc("docs/dev/code/data-root.md"));
    expect(text).toContain(
      "A handoff of a ticket planner keeps the row in `roles` and adds one row to `role_sessions`.",
    );
    expect(text).toContain("A later session of a ticket planner gets no row if it starts without the command.");
    expect(text).toContain(
      "`tasker ticket-planner close-tab` finds the old session by its pane ID and records no end.",
    );
    expect(text).not.toContain("So no session runs without a row.");
  });

  it.each([
    "`tasker ticket-planner end` stores the mark in `ended` and the kind in `end_kind` in one write.",
    "If the close of the tab fails, the command removes the mark and the kind that it stored.",
    "If the ticket planner already ended, the first end stays.",
    "The command makes no role database.",
  ])("says in the data root doc how the end of a ticket planner is stored: %s", (words) => {
    expect(flat(markdownSection(readDoc("docs/dev/code/data-root.md"), "The role database"))).toContain(words);
  });

  it.each([
    "This number is 1 more than the highest run number for the repo key and the milestone slug.",
    "If there is no run, the number is 1.",
    "The row of a ticket set planner also counts",
    "`tasker ticket-planner name` stores the run number 1.",
    "`tasker ticket-planner name` stores 1 in `ticket_planner_no_milestone`.",
    "A row with a forced end does not stop the command.",
    "It changes no old row.",
  ])("says in the data root doc how a new run of a ticket planner is stored: %s", (words) => {
    expect(flat(markdownSection(readDoc("docs/dev/code/data-root.md"), "The role database"))).toContain(words);
  });

  it("no longer says in the data root doc that each ended row stops the start", () => {
    const section = markdownSection(readDoc("docs/dev/code/data-root.md"), "The role database");
    expect(flat(section)).not.toContain("also for an ended row");
  });

  it("no longer says in the data root doc that a ticket planner has no end", () => {
    const text = flat(readDoc("docs/dev/code/data-root.md"));
    expect(text).not.toContain("no command ends a ticket planner");
    expect(text).not.toContain("No command ends a ticket planner");
  });

  it("names the end of a ticket planner in the writes from more than one process", () => {
    const section = flat(markdownSection(readDoc("docs/dev/code/data-root.md"), "Writes from more than one process"));
    expect(section).toMatch(/end of a ticket planner[^.]*`BEGIN IMMEDIATE`/);
  });
});

describe("the handoff of the ticket planner in the docs", () => {
  const flat = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ");
  const heading = "The handoff of the ticket planner";
  const anchor = "#the-handoff-of-the-ticket-planner";
  const steps = () => flat(markdownSubsection(readDoc("docs/dev/planner.md"), heading));

  it.each([
    "it starts the handoff at once",
    "It asks the user no question about the handoff and waits for no word of the user about it.",
    "an idle wait can leave tokens of the quota unused",
    "only while no spec planner of its milestone is open",
    "The wait has no time limit.",
    "Without an accepted ack, do not run `close-tab`.",
    "(shared/pane-proposals.md#the-wait-and-the-item-before-a-handoff)",
    "(question-pane/question-pane.md#terms)",
    "(spec-planner/spec-planner.md#approval-and-handoff)",
    "(../../skills/tasker/references/ticket-planner.md#tasker-ticket-planner-handoff)",
  ])("gives this part of the handoff: %s", (words) => {
    expect(steps()).toContain(words);
  });

  it("gives the file, the start, the wait for the ack and the close in this order", () => {
    assertOrder(steps(), [
      "1. Write the handoff file",
      "2. ",
      'tasker ticket-planner handoff <initial name> <file> --repo <repo key> --report-to "$HERDR_PANE_ID"',
      "3. Wait for the ack",
      "4. ",
      "tasker ticket-planner close-tab <initial name> --repo <repo key>",
    ]);
  });

  it.each([
    "The handoff file of the ticket planner holds no prompt",
    "exact milestone title",
    `(../planner.md${anchor})`,
  ])("gives this part in the shared handoff doc: %s", (words) => {
    expect(flat(readDoc("docs/dev/shared/handoff.md"))).toContain(words);
  });

  it.each([
    "`tasker ticket-planner close-tab <name>`",
    "It asks the user no question about the close.",
  ])("gives this part in the planner closure: %s", (words) => {
    const section = markdownSection(readDoc("docs/dev/orchestrator/milestone-close.md"), "Planner closure");
    expect(flat(section)).toContain(words);
  });

  it("names the handoff in the topics of the role index", () => {
    const topics = readDoc("docs/planner.md")
      .split(/\n(?=- )/)
      .find((item) => item.startsWith("- [docs/dev/planner.md]"));
    expect(flat(topics)).toContain("the handoff of the ticket planner");
  });
});

describe("the end of the ticket planner in the docs", () => {
  const flat = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ");
  const heading = "The end of the ticket planner";
  const anchor = "#the-end-of-the-ticket-planner";
  const start = 'tasker orchestrator start <initial name> --repo <repo key> --report-to "$HERDR_PANE_ID"';
  const end = "tasker ticket-planner end <initial name> --repo <repo key>";
  const steps = () => flat(markdownSubsection(readDoc("docs/dev/planner.md"), heading));

  it.each([
    "No planner subagent runs.",
    "No ticket and no proposal file waits for a planner subagent.",
    "No question is open.",
    "it starts its end steps at once",
    "It asks the user no question about the end and waits for no word of the user about it.",
    "A recommendation of a handoff does not hold this start.",
    "an idle wait can leave tokens of the quota unused before a reset of the quota",
    '"you must automatically start the end process. Don\'t need to wait for me"',
    "2026-12-25",
  ])("gives this part of the start of the end: %s", (words) => {
    expect(steps()).toContain(words);
  });

  it("gives the rounds, the start of the orchestrator, the ack and the end command in this order", () => {
    assertOrder(steps(), [
      "1. ",
      "outside proposals",
      "2. Run the rounds",
      "until a round finds nothing new",
      "3. ",
      "no question pane of the session is open",
      "(question-pane/question-pane.md#close-and-continue)",
      "can still run its own rounds",
      "new proposal files",
      "refuses a tab with another pane",
      "the three conditions hold again",
      start,
      "4. Wait for the ack of the orchestrator",
      "5. ",
      "final report",
      end,
    ]);
  });

  it.each([
    "(shared/pane-proposals.md#the-states-of-the-outside-proposals)",
    "(shared/session-review-rounds.md)",
    "hold rule",
    "(../orchestrator.md#the-ack-of-the-start)",
    "a spec planner that the user gave up",
    "(../../skills/tasker/references/ticket-planner.md#tasker-ticket-planner-end)",
  ])("links or names this rule of the end: %s", (words) => {
    expect(steps()).toContain(words);
  });

  it.each([
    "accepts only an ack with the pane ID that the start printed",
    "After a start error, the ticket planner reports the command and the error in its tab.",
    "It does not run the start again at once.",
    "It accepts a later ack with that pane ID.",
    "Without an accepted ack, do not run the end command.",
    "no ack can reach a closed pane",
  ])("gives this rule for the ack: %s", (words) => {
    expect(steps()).toContain(words);
  });

  it.each([
    "If the end command fails, the ticket planner reports the command and the error in its tab and stays open.",
    "It can run the end command again.",
    "It starts no second orchestrator.",
  ])("gives this rule for a failed end command: %s", (words) => {
    expect(steps()).toContain(words);
  });

  it("keeps `--force` for a ticket planner whose session does not continue the work", () => {
    expect(steps()).toMatch(/`--force`[^.]*does not continue the work/);
    expect(steps()).toContain("after the user stops the work");
    expect(steps()).toContain("a new run can continue its work");
    expect(steps()).not.toContain("posted no ticket");
  });

  it("says in the shared handoff doc that a recommendation does not hold the end steps", () => {
    const section = flat(markdownSection(readDoc("docs/dev/shared/handoff.md"), "The suggestion of a handoff"));
    expect(section).toContain("does not hold the start of the end steps");
    expect(section).toContain(`(../planner.md${anchor})`);
  });

  it("links the end steps in the introduction of the review rounds", () => {
    const introduction = readDoc("docs/dev/shared/session-review-rounds.md").split("A round is one full run of")[0];
    expect(flat(introduction)).toContain(`(../planner.md${anchor})`);
  });

  it.each([
    "At the end of its work, the ticket planner closes its tab with `tasker ticket-planner end <name>`",
    `(../planner.md${anchor})`,
  ])("gives this part of the end in the planner closure: %s", (words) => {
    const section = markdownSection(readDoc("docs/dev/orchestrator/milestone-close.md"), "Planner closure");
    expect(flat(section)).toContain(words);
  });

  it("names the end in the topics of the role index", () => {
    const topics = readDoc("docs/planner.md")
      .split(/\n(?=- )/)
      .find((item) => item.startsWith("- [docs/dev/planner.md]"));
    expect(flat(topics)).toContain("the end of the ticket planner");
  });
});

describe("the start of an orchestrator by the ticket planner in the docs", () => {
  const flat = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ");
  const exception = "the ticket planner starts the orchestrator of its milestone";
  const anchor = "#the-end-of-the-ticket-planner";
  const planner = () => readDoc("docs/dev/planner.md");
  const orchestrator = () => readDoc("docs/orchestrator.md");
  const userSteps = () => flat(markdownSubsection(orchestrator(), "The steps of the user"));

  it.each([
    {
      place: "the order of the work",
      text: () => markdownSection(planner(), "The order of the work"),
      link: `(${anchor})`,
    },
    {
      place: "the rules for the user alone",
      text: () => markdownSubsection(planner(), "The rules for the user alone"),
      link: `(${anchor})`,
    },
    {
      place: "the introduction of the orchestrator",
      text: () => orchestrator().split("\n## ")[0],
      link: `(dev/planner.md${anchor})`,
    },
    { place: "the steps of the user", text: userSteps, link: `(dev/planner.md${anchor})` },
  ])("gives the exception with a link to the end steps in $place", ({ text, link }) => {
    expect(flat(text())).toContain(exception);
    expect(flat(text())).toContain(link);
  });

  it("gives one way to stop an orchestrator of the user and of a ticket planner", () => {
    expect(userSteps()).toContain(
      "The user stops an orchestrator that a ticket planner started in the same way as one that the user started.",
    );
  });
});

describe("the ack of an orchestrator in the docs", () => {
  it("gives the text, the time and the failed start check", () => {
    const section = markdownSubsection(readDoc("docs/orchestrator.md"), "The ack of the start").replace(/\s+/g, " ");
    expect(section).toContain(
      "ORCHESTRATOR: ACK. The orchestrator started. Own name: <own name>. Pane ID: <own pane id>.",
    );
    expect(section).toContain("after all [start checks](#the-start-checks) pass and before the list of `questions/`");
    expect(section).toContain("After a failed start check, it sends no ack.");
  });
});

describe("the question state file of an orchestrator in the docs", () => {
  it("reports a missing item, starts no bar and goes on", () => {
    const section = markdownSubsection(readDoc("docs/dev/shared/limits.md"), "The orchestrator folder").replace(
      /\s+/g,
      " ",
    );
    expect.soft(section).toContain("If `decisions/` or the question state file is missing, this is an error.");
    expect.soft(section).toContain("It makes neither of them, and it goes on with its other work.");
    expect
      .soft(section)
      .toContain("a missing `decisions/` or question state file at the end of the start steps");
    expect.soft(section).toContain("a `questions/` with only the question state file");
  });

  it("counts the question state file as no open question", () => {
    const section = markdownSubsection(readDoc("docs/dev/question-pane/question-pane.md"), "The question file").replace(
      /\s+/g,
      " ",
    );
    expect.soft(section).toContain("the orchestrator counts it as no open question");
    expect
      .soft(section)
      .toContain(
        "For an orchestrator whose prompt gives the path of its folder, a missing question state file is an error",
      );
  });
});
