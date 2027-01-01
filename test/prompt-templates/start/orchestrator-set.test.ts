import { describe, expect, it } from "vitest";
import { packagePath } from "../../../src/package-path.js";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { herdrScriptsDir } from "../../helpers/herdr.js";
import { familyTemplateBody, orchestratorSetPrompt } from "../../helpers/prompt-templates.js";

const path = packagePath("prompt-templates/start/orchestrator-set.md");

const KEYS = "codeguru42/tasker#756, codeguru42/tasker#522 and codeguru42/tasker#748";
const FOLDER = "/data/codeguru42-tasker/docs-fix/orchestrator";

const FILLED_TEXT = `You are orchestrator-docs-fix. Your scope is the issues codeguru42/tasker#756, codeguru42/tasker#522 and codeguru42/tasker#748. Run git branch --show-current. If it does not print main, read nothing and tell me. If git status --porcelain --untracked-files=no prints nothing and you have the Read tool, run git pull --ff-only origin main. After a pull that worked, read docs/dev/shared/doc-reads.md with the Read tool, in pieces to the end. Then read AGENTS.md and docs/orchestrator.md as its doc-read rule says. If status printed a line, the pull failed or was denied, or you have no Read tool, run git fetch origin. Then read docs/dev/shared/doc-reads.md, AGENTS.md and docs/orchestrator.md with git show origin/main:<path>. Read each start doc in full before any other work. Then start.

The JSON fields give the start data. \`orchestrator_folder\` is the absolute path of your orchestrator folder, as "The orchestrator folder" of docs/dev/shared/limits.md says. \`scripts_dir\` is the folder of the herdr scripts. If \`name_command\` is not null, run it after your start reads, and before your ack and your role work, as "The name step of a Codex session" of docs/sessions.md says. \`report_pane_id\` is the herdr pane for your ack, or null. Do "The ack of the start" of docs/orchestrator.md at the time that section gives. \`subagent_overrides\` gives the values of --subagents of this start as JSON text, or null. At each subagent start, these values win over the configuration output for \`sessions\`, as "The overrides of a start" of docs/sessions.md says.

\`\`\`json
{
  "orchestrator_folder": "${FOLDER}",
  "scripts_dir": ${JSON.stringify(herdrScriptsDir)},
  "report_pane_id": "w11:p20",
  "subagent_overrides": null,
  "name_command": null
}
\`\`\``;

const filledPrompt = () => orchestratorSetPrompt({ slug: "docs-fix", issueKeys: KEYS, folder: FOLDER, reportPaneId: "w11:p20" });

describe("prompt-templates/start/orchestrator-set.md", () => {
  it("is a valid prompt template", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
  });

  it("has no final newline", () => {
    expect(familyTemplateBody("start", "orchestrator-set").endsWith("\n")).toBe(false);
  });

  it("has a description for a load", () => {
    expect(readPromptTemplate(path).description.startsWith("Load this template when")).toBe(true);
  });

  it("has the placeholders in order", () => {
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual([
      "SLUG",
      "ISSUE_KEYS",
      "ORCHESTRATOR_FOLDER",
      "SCRIPTS_DIR",
      "REPORT_PANE_ID",
      "SUBAGENT_OVERRIDES",
      "NAME_COMMAND",
    ]);
  });

  it("gives the scope line, the start data paragraph and the JSON block after a fill", () => {
    expect(filledPrompt()).toBe(FILLED_TEXT);
  });

  it("holds the own name, the scope, the start reads and no {{ after a fill", () => {
    const filled = filledPrompt();
    expect(filled).toContain("You are orchestrator-docs-fix.");
    expect(filled).toContain(`Your scope is the issues ${KEYS}.`);
    expect(filled).toContain("AGENTS.md and docs/orchestrator.md");
    expect(filled).toContain("git show origin/main:<path>");
    expect(filled).not.toContain("{{");
  });

  it("names one scope", () => {
    const body = familyTemplateBody("start", "orchestrator-set");
    expect(body.split("Your scope is").length - 1).toBe(1);
  });
});
