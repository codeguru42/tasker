import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { packagePath } from "../../src/package-path.js";
import { readPromptTemplate } from "../../src/prompts/template-file.js";
import { fillTemplate } from "../../src/prompts/template.js";
import {
  fillFamilyTemplate,
  familyTemplateBody,
  familyTemplatePath,
  firstSpecPlannerPrompt,
  fragmentProblems,
  orchestratorMilestonePrompt,
  orchestratorSetPrompt,
  promptFileProblems,
  promptTemplateTestProblems,
  questionPaneTemplateProblems,
  sessionReadProblems,
  ticketPlannerNoMilestoneHandoffPrompt,
  ticketPlannerNoMilestonePrompt,
  ticketPlannerPrompt,
} from "./prompt-templates.js";
import { herdrScriptsDir } from "./herdr.js";
import { repoRoot } from "./processes.js";
import { readPromptFields } from "./prompt-blocks.js";
import { useTempDir, writeFileWithParents } from "./temp.js";

const PATH_PROBLEM =
  "the path is not prompt-templates/<family>/<name>.md, with lowercase letters, digits and - in each part";

function folders(): { templateDir: string; testDir: string } {
  const root = useTempDir("tasker-prompt-templates-");
  return { templateDir: join(root, "prompt-templates"), testDir: join(root, "test", "prompt-templates") };
}

describe("promptTemplateTestProblems", () => {
  it("reports a template with no test file, then none after the test file exists", () => {
    const { templateDir, testDir } = folders();
    writeFileWithParents(join(templateDir, "fam", "x.md"), "text\n");
    expect(promptTemplateTestProblems(templateDir, testDir)).toEqual([
      join("fam", "x.md") + ": has no test file fam/x.test.ts",
    ]);
    writeFileWithParents(join(testDir, "fam", "x.test.ts"), "\n");
    expect(promptTemplateTestProblems(templateDir, testDir)).toEqual([]);
  });

  it("reports the templates sorted by path", () => {
    const { templateDir, testDir } = folders();
    writeFileWithParents(join(templateDir, "b", "y.md"), "text\n");
    writeFileWithParents(join(templateDir, "a", "z.md"), "text\n");
    expect(promptTemplateTestProblems(templateDir, testDir)).toEqual([
      join("a", "z.md") + ": has no test file a/z.test.ts",
      join("b", "y.md") + ": has no test file b/y.test.ts",
    ]);
  });

  it("gives no problem for an empty folder", () => {
    const { templateDir, testDir } = folders();
    writeFileWithParents(join(templateDir, ".keep"), "");
    expect(promptTemplateTestProblems(templateDir, testDir)).toEqual([]);
  });

  it("gives no problem for a missing folder", () => {
    const { templateDir, testDir } = folders();
    expect(promptTemplateTestProblems(templateDir, testDir)).toEqual([]);
  });

  it("reports a .md file with a wrong path form", () => {
    const { templateDir, testDir } = folders();
    writeFileWithParents(join(templateDir, "x.md"), "text\n");
    expect(promptTemplateTestProblems(templateDir, testDir)).toEqual(["x.md: " + PATH_PROBLEM]);
  });

  it("gives no problem for the real folders", () => {
    const root = fileURLToPath(repoRoot);
    expect(promptTemplateTestProblems(join(root, "prompt-templates"), join(root, "test/prompt-templates"))).toEqual([]);
  });
});

function fragmentText(body: string, placeholders = "{}"): string {
  return `---\nname: shared-x\ndescription: Load this template when you write a prompt.\nplaceholders: ${placeholders}\n---\n${body}`;
}

function promptText(body: string): string {
  return `---\nname: p\ndescription: Load this template when you write a prompt.\nplaceholders:\n  DATA: text\n---\n${body}`;
}

describe("fragmentProblems", () => {
  function fragment(text: string): string {
    const path = join(useTempDir("tasker-fragment-"), "prompt-templates", "tasker", "shared-x.md");
    writeFileWithParents(path, text);
    return path;
  }

  it("gives no problem for a valid fragment", () => {
    expect(fragmentProblems(fragment(fragmentText("One line.")), "One line.")).toEqual([]);
  });

  it("reports a placeholder in the body", () => {
    expect(fragmentProblems(fragment(fragmentText("One {{X}} line.")), "One {{X}} line.")).not.toEqual([]);
  });

  it("reports a final newline in the body", () => {
    expect(fragmentProblems(fragment(fragmentText("One line.\n")), "One line.")).toContain(
      "the body ends with a newline",
    );
  });

  it("reports a body that is not the text", () => {
    expect(fragmentProblems(fragment(fragmentText("One line.")), "Other line.")).toContain("the body is not the text");
  });
});

describe("promptFileProblems", () => {
  function root(body: string): string {
    const dir = join(useTempDir("tasker-prompt-file-"), "prompt-templates");
    writeFileWithParents(join(dir, "tasker", "p.md"), promptText(body));
    return dir;
  }

  it("gives no problem for a valid prompt", () => {
    expect(promptFileProblems("p", { DATA: "x" }, root("Text {{DATA}}\n"))).toEqual([]);
  });

  it("reports a body that ends with two newlines", () => {
    expect(promptFileProblems("p", { DATA: "x" }, root("Text {{DATA}}\n\n"))).toContain(
      "the filled text has an extra newline",
    );
  });

  it("reports a rule name of the body that the list lacks", () => {
    expect(promptFileProblems("p", { DATA: "x" }, root("Text {{DATA}} {{RULE_FILE_ACCESS}}\n"))).toContain(
      "the body uses {{RULE_FILE_ACCESS}}, but placeholders does not list it",
    );
  });
});

function questionPaneText(placeholders: string[], body: string): string {
  const lines = placeholders.map((name) => `  ${name}: text`).join("\n");
  return `---\nname: q\ndescription: Load this template when you write a prompt.\nplaceholders:\n${lines}\n---\n${body}`;
}

function questionPaneFile(placeholders: string[], body: string): string {
  const path = join(useTempDir("tasker-question-pane-"), "prompt-templates", "question-pane", "q.md");
  writeFileWithParents(path, questionPaneText(placeholders, body));
  return path;
}

describe("questionPaneTemplateProblems", () => {
  const names = ["NAME", "LOCAL_CLONE", "SCRIPTS_DIR", "FIRST_REPLY"];
  const body =
    'You are {{NAME}}.\n```json\n{"local_clone": {{LOCAL_CLONE}}, "scripts_dir": {{SCRIPTS_DIR}}}\n```\nFIRST-REPLY {{FIRST_REPLY}}';
  const values = {
    NAME: "question-x",
    LOCAL_CLONE: 'repo "quoted" \\ path',
    SCRIPTS_DIR: null,
    FIRST_REPLY: "Issue: x\nThe text {{NAME}} stays.",
  };

  it("gives no problem for a valid template", () => {
    expect(questionPaneTemplateProblems(questionPaneFile(names, body), values)).toEqual([]);
  });

  it("fills decoded JSON fields before the plain first reply", () => {
    const path = questionPaneFile(names, body);
    expect(questionPaneTemplateProblems(path, values)).toEqual([]);
    const filled = fillTemplate("q", readPromptTemplate(path).body, values);
    const json = /```json\n([\s\S]*?)\n```/.exec(filled)?.[1];
    expect(JSON.parse(json ?? "null")).toEqual({ local_clone: 'repo "quoted" \\ path', scripts_dir: null });
    expect(filled.endsWith(`FIRST-REPLY ${values.FIRST_REPLY}`)).toBe(true);
  });

  it("reports a problem of the file check", () => {
    const text = "You are {{NAME}} {{OTHER}}. FIRST-REPLY {{FIRST_REPLY}}";
    expect(questionPaneTemplateProblems(questionPaneFile(names, text), values)).toContain(
      "the body uses {{OTHER}}, but placeholders does not list it",
    );
  });

  it("reports a body that does not end with the first reply", () => {
    expect(questionPaneTemplateProblems(questionPaneFile(names, `${body}\n`), values)).toContain(
      "the body does not end with FIRST-REPLY {{FIRST_REPLY}}",
    );
  });

  it("reports a filled text that holds {{ before the first reply", () => {
    expect(questionPaneTemplateProblems(questionPaneFile(names, body), { ...values, NAME: "{{X}}" })).toContain(
      "the filled text holds {{ before the first reply",
    );
  });

  it("reports a filled text that does not end with the first reply", () => {
    const problems = questionPaneTemplateProblems(
      questionPaneFile(["NAME", "FIRST_REPLY"], "You are {{NAME}}. FIRST-REPLY {{FIRST_REPLY}} x"),
      { NAME: "question-x", FIRST_REPLY: "Issue: x" },
    );
    expect(problems).toContain("the body does not end with FIRST-REPLY {{FIRST_REPLY}}");
    expect(problems).toContain("the filled text does not end with FIRST-REPLY and the first reply");
  });
});

describe("sessionReadProblems", () => {
  const read = "2. Run git -C {{LOCAL_CLONE}} show origin/main:prompt-templates/question-pane/session.md.";

  it("gives no problem for a body that reads the session file", () => {
    expect(sessionReadProblems(questionPaneFile(["LOCAL_CLONE"], read))).toEqual([]);
  });

  it("reports a body that does not read the session file", () => {
    const text = "2. Run git -C {{LOCAL_CLONE}} show origin/main:docs/dev/question-pane/question-pane.md.";
    expect(sessionReadProblems(questionPaneFile(["LOCAL_CLONE"], text))).toContain(
      "the body does not read prompt-templates/question-pane/session.md",
    );
  });

  it("reports a fence line", () => {
    expect(sessionReadProblems(questionPaneFile(["LOCAL_CLONE"], `${read}\n\`\`\`text\nx\n\`\`\`\n`))).toContain(
      "the body has a line that starts with three backticks",
    );
  });
});

describe("familyTemplatePath", () => {
  it("gives the path of the template of a family", () => {
    expect(familyTemplatePath("planner", "issue-review")).toBe(packagePath("prompt-templates/planner/issue-review.md"));
  });
});

describe("familyTemplateBody", () => {
  it("gives the body of the template of a family", () => {
    expect(familyTemplateBody("subagents", "task-restart")).toBe(
      readPromptTemplate(packagePath("prompt-templates/subagents/task-restart.md")).body,
    );
  });
});

describe("fillFamilyTemplate", () => {
  it("fills each placeholder with its value", () => {
    const names = Object.keys(
      readPromptTemplate(packagePath("prompt-templates/subagents/task-restart.md")).placeholders,
    );
    const values = Object.fromEntries(names.map((name) => [name, `value-of-${name}`]));
    const text = fillFamilyTemplate("subagents", "task-restart", values);
    expect(text).not.toContain("{{");
    for (const name of names) expect(text).toContain(`value-of-${name}`);
  });

  it("names the family and the template in the error for a missing value", () => {
    expect(() => fillFamilyTemplate("subagents", "task-restart", {})).toThrow(
      "prompt subagents/task-restart needs a value",
    );
  });
});

describe("firstSpecPlannerPrompt", () => {
  const values = {
    repoKey: "tasker",
    initialName: "M32 — Initial Planner",
    milestoneSlug: "m32-initial-planner",
    folder: join(sep, "data", "spec-planners", "1"),
  };

  it("gives all fields, with null for a missing tab and a missing report pane", () => {
    expect(readPromptFields(firstSpecPlannerPrompt(values))).toEqual({
      repo_key: "tasker",
      initial_name: "M32 — Initial Planner",
      milestone_slug: "m32-initial-planner",
      spec_planner_number: 1,
      spec_planner_folder: `${values.folder}${sep}`,
      follow_up_spec_planner: false,
      tab: null,
      report_pane_id: null,
      scripts_dir: herdrScriptsDir,
      points_path: null,
      subagent_overrides: null,
    });
  });

  it("gives the tab and the report pane", () => {
    const prompt = firstSpecPlannerPrompt({ ...values, tab: "w1:t2", reportPaneId: "w11:p20" });
    expect(readPromptFields(prompt)).toMatchObject({ tab: "w1:t2", report_pane_id: "w11:p20" });
  });
});

describe("ticketPlannerPrompt", () => {
  const values = {
    repoKey: "tasker",
    initialName: "M32 — Initial Planner",
    milestoneSlug: "m32-initial-planner",
    milestoneTitle: "m32: initial planner",
    finalPath: join(sep, "data", "spec-planners", "final"),
    runFolder: join(sep, "data", "ticket-planner", "3"),
  };

  it("gives all fields, with null for no older run, a missing report pane and a missing handoff file", () => {
    expect(readPromptFields(ticketPlannerPrompt(values))).toEqual({
      repo_key: "tasker",
      initial_name: "M32 — Initial Planner",
      milestone_slug: "m32-initial-planner",
      milestone_title: "m32: initial planner",
      final_path: values.finalPath,
      run_folder: values.runFolder,
      older_run_folders: null,
      report_pane_id: null,
      scripts_dir: herdrScriptsDir,
      session_handoff_path: null,
      subagent_overrides: null,
    });
  });

  it("gives the folders of the older runs, one on each line", () => {
    const olderRunFolders = ["2", "1"].map((run) => join(sep, "data", "ticket-planner", run));
    const prompt = ticketPlannerPrompt({ ...values, olderRunFolders });
    expect(readPromptFields(prompt)).toMatchObject({
      run_folder: values.runFolder,
      older_run_folders: `${olderRunFolders[0]}\n${olderRunFolders[1]}`,
    });
  });

  it("gives the report pane", () => {
    const prompt = ticketPlannerPrompt({ ...values, reportPaneId: "w11:p20" });
    expect(readPromptFields(prompt)).toMatchObject({ report_pane_id: "w11:p20" });
  });

  it("gives the handoff file and null for the milestone title", () => {
    const sessionHandoffPath = join(sep, "data", "handoffs", "2026-12-25-1530-m32-initial-planner-ticket-planner.md");
    const prompt = ticketPlannerPrompt({ ...values, milestoneTitle: null, sessionHandoffPath });
    expect(readPromptFields(prompt)).toMatchObject({ milestone_title: null, session_handoff_path: sessionHandoffPath });
  });
});

describe("ticketPlannerNoMilestoneHandoffPrompt", () => {
  const values = {
    repoKey: "tasker",
    initialName: "Fix Login",
    runFolder: join(sep, "data", "fix-login", "ticket-planner", "1"),
    sessionHandoffPath: join(sep, "data", "handoffs", "2026-12-25-1530-fix-login-ticket-planner.md"),
  };

  it.each([
    ["the report pane", "w11:p20", "w11:p20"],
    ["null for a missing report pane", undefined, null],
  ])("gives all fields, with %s", (_name, reportPaneId, reportPaneField) => {
    expect(readPromptFields(ticketPlannerNoMilestoneHandoffPrompt({ ...values, reportPaneId }))).toEqual({
      repo_key: "tasker",
      initial_name: "Fix Login",
      run_folder: values.runFolder,
      report_pane_id: reportPaneField,
      scripts_dir: herdrScriptsDir,
      session_handoff_path: values.sessionHandoffPath,
      subagent_overrides: null,
    });
  });
});

describe("orchestratorMilestonePrompt", () => {
  const values = {
    slug: "m31",
    milestoneTitle: "M31 — Orchestrator",
    folder: join(sep, "data", "orchestrator"),
  };

  it("gives the scope and all fields, with null for a missing report pane", () => {
    const prompt = orchestratorMilestonePrompt(values);
    expect(prompt).toContain("You are orchestrator-m31. Your scope is the milestone M31 — Orchestrator.");
    expect(readPromptFields(prompt)).toEqual({
      orchestrator_folder: values.folder,
      scripts_dir: herdrScriptsDir,
      report_pane_id: null,
      subagent_overrides: null,
    });
  });

  it("gives the report pane", () => {
    const prompt = orchestratorMilestonePrompt({ ...values, reportPaneId: "w11:p20" });
    expect(readPromptFields(prompt)).toMatchObject({ report_pane_id: "w11:p20" });
  });
});

describe("orchestratorSetPrompt", () => {
  const values = {
    slug: "docs-fix",
    issueKeys: "R#1 and R#2",
    folder: join(sep, "data", "orchestrator"),
  };

  it("gives the scope and all fields, with null for a missing report pane", () => {
    const prompt = orchestratorSetPrompt(values);
    expect(prompt).toContain("You are orchestrator-docs-fix. Your scope is the issues R#1 and R#2.");
    expect(readPromptFields(prompt)).toEqual({
      orchestrator_folder: values.folder,
      scripts_dir: herdrScriptsDir,
      report_pane_id: null,
      subagent_overrides: null,
    });
  });

  it("gives the report pane", () => {
    const prompt = orchestratorSetPrompt({ ...values, reportPaneId: "w11:p20" });
    expect(readPromptFields(prompt)).toMatchObject({ report_pane_id: "w11:p20" });
  });
});

describe("the subagent overrides of a start prompt", () => {
  const subagentOverrides = '{"write":{"effort":"high"}}';
  const names = { repoKey: "tasker", initialName: "Fix Login" };
  const milestone = { ...names, milestoneSlug: "fix-login" };
  const scope = { slug: "fix-login", folder: join(sep, "data") };

  it.each([
    ["firstSpecPlannerPrompt", firstSpecPlannerPrompt({ ...milestone, folder: join(sep, "data"), subagentOverrides })],
    [
      "ticketPlannerPrompt",
      ticketPlannerPrompt({ ...milestone, milestoneTitle: null, finalPath: "f", runFolder: "r", subagentOverrides }),
    ],
    ["ticketPlannerNoMilestonePrompt", ticketPlannerNoMilestonePrompt({ repoKey: "tasker", subagentOverrides })],
    [
      "ticketPlannerNoMilestoneHandoffPrompt",
      ticketPlannerNoMilestoneHandoffPrompt({ ...names, runFolder: "r", sessionHandoffPath: "h", subagentOverrides }),
    ],
    [
      "orchestratorMilestonePrompt",
      orchestratorMilestonePrompt({ ...scope, milestoneTitle: "Fix Login", subagentOverrides }),
    ],
    ["orchestratorSetPrompt", orchestratorSetPrompt({ ...scope, issueKeys: "R#1", subagentOverrides })],
  ])("%s gives them", (_name, prompt) => {
    expect(readPromptFields(prompt)).toMatchObject({ subagent_overrides: subagentOverrides });
  });
});
