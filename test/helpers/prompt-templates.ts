import { existsSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { packagePath } from "../../src/package-path.js";
import { TASKER_FAMILY, taskerPrompt } from "../../src/prompts/tasker-template.js";
import { fillTemplate } from "../../src/prompts/template.js";
import {
  checkPromptTemplate,
  PATH_PROBLEM,
  promptTemplateParts,
  readPromptTemplate,
} from "../../src/prompts/template-file.js";
import { herdrScriptsDir } from "./herdr.js";

/** Give the path of the template `prompt-templates/<family>/<name>.md`. */
export function familyTemplatePath(family: string, name: string): string {
  return packagePath(`prompt-templates/${family}/${name}.md`);
}

/** Give the body of the template `prompt-templates/<family>/<name>.md`. */
export function familyTemplateBody(family: string, name: string): string {
  return readPromptTemplate(familyTemplatePath(family, name)).body;
}

/** Fill the template `prompt-templates/<family>/<name>.md` with the values. */
type TemplateValue = string | number | boolean | null;

export function fillFamilyTemplate(family: string, name: string, values: Record<string, TemplateValue>): string {
  return fillTemplate(`${family}/${name}`, familyTemplateBody(family, name), values);
}

/** Give the filled start prompt of spec planner 1. */
export function firstSpecPlannerPrompt(values: {
  repoKey: string;
  initialName: string;
  milestoneSlug: string;
  // The numbered folder, with no separator at its end.
  folder: string;
  // Without a tab or a report pane, the field is null.
  tab?: string;
  reportPaneId?: string;
  // The JSON text of the subagent overrides. Without it, the field is null.
  subagentOverrides?: string;
}): string {
  return fillFamilyTemplate("start", "spec-planner", {
    REPO_KEY: values.repoKey,
    INITIAL_NAME: values.initialName,
    MILESTONE_SLUG: values.milestoneSlug,
    SPEC_PLANNER_NUMBER: 1,
    SPEC_PLANNER_FOLDER: `${values.folder}${sep}`,
    FOLLOW_UP_SPEC_PLANNER: false,
    TAB: values.tab ?? null,
    REPORT_PANE_ID: values.reportPaneId ?? null,
    SCRIPTS_DIR: herdrScriptsDir,
    POINTS_PATH: null,
    SUBAGENT_OVERRIDES: values.subagentOverrides ?? null,
  });
}

/** Give the filled start prompt of a ticket planner. */
export function ticketPlannerPrompt(values: {
  repoKey: string;
  initialName: string;
  milestoneSlug: string;
  // Null after a handoff.
  milestoneTitle: string | null;
  // The path of the link to the approved spec.
  finalPath: string;
  runFolder: string;
  // Without an older run, a report pane or a handoff file, the field is null. The newest older run comes first.
  olderRunFolders?: string[];
  reportPaneId?: string;
  sessionHandoffPath?: string;
  // The JSON text of the subagent overrides. Without it, the field is null.
  subagentOverrides?: string;
}): string {
  return fillFamilyTemplate("start", "ticket-planner", {
    REPO_KEY: values.repoKey,
    INITIAL_NAME: values.initialName,
    MILESTONE_SLUG: values.milestoneSlug,
    MILESTONE_TITLE: values.milestoneTitle,
    FINAL_PATH: values.finalPath,
    RUN_FOLDER: values.runFolder,
    OLDER_RUN_FOLDERS: values.olderRunFolders?.join("\n") ?? null,
    REPORT_PANE_ID: values.reportPaneId ?? null,
    SCRIPTS_DIR: herdrScriptsDir,
    SESSION_HANDOFF_PATH: values.sessionHandoffPath ?? null,
    SUBAGENT_OVERRIDES: values.subagentOverrides ?? null,
  });
}

/** Give the filled start prompt of a ticket set planner. */
export function ticketPlannerNoMilestonePrompt(values: {
  repoKey: string;
  // Without a report pane, the field is null.
  reportPaneId?: string;
  // The JSON text of the subagent overrides. Without it, the field is null.
  subagentOverrides?: string;
}): string {
  return fillFamilyTemplate("start", "ticket-planner-no-milestone", {
    REPO_KEY: values.repoKey,
    REPORT_PANE_ID: values.reportPaneId ?? null,
    SCRIPTS_DIR: herdrScriptsDir,
    SUBAGENT_OVERRIDES: values.subagentOverrides ?? null,
  });
}

/** Give the filled start prompt of a ticket set planner after a handoff. */
export function ticketPlannerNoMilestoneHandoffPrompt(values: {
  repoKey: string;
  initialName: string;
  runFolder: string;
  // Without a report pane, the field is null.
  reportPaneId?: string;
  sessionHandoffPath: string;
  // The JSON text of the subagent overrides. Without it, the field is null.
  subagentOverrides?: string;
}): string {
  return fillFamilyTemplate("start", "ticket-planner-no-milestone-handoff", {
    REPO_KEY: values.repoKey,
    INITIAL_NAME: values.initialName,
    RUN_FOLDER: values.runFolder,
    REPORT_PANE_ID: values.reportPaneId ?? null,
    SCRIPTS_DIR: herdrScriptsDir,
    SESSION_HANDOFF_PATH: values.sessionHandoffPath,
    SUBAGENT_OVERRIDES: values.subagentOverrides ?? null,
  });
}

interface OrchestratorPromptValues {
  slug: string;
  // The orchestrator folder, with no separator at its end.
  folder: string;
  // Without a report pane, the field is null.
  reportPaneId?: string;
  // The JSON text of the subagent overrides. Without it, the field is null.
  subagentOverrides?: string;
}

function orchestratorPrompt(
  name: string,
  scope: Record<string, string>,
  { slug, folder, reportPaneId, subagentOverrides }: OrchestratorPromptValues,
): string {
  return fillFamilyTemplate("start", name, {
    SLUG: slug,
    ...scope,
    ORCHESTRATOR_FOLDER: folder,
    SCRIPTS_DIR: herdrScriptsDir,
    REPORT_PANE_ID: reportPaneId ?? null,
    SUBAGENT_OVERRIDES: subagentOverrides ?? null,
  });
}

/** Give the filled start prompt of the orchestrator of a milestone. */
export function orchestratorMilestonePrompt(values: OrchestratorPromptValues & { milestoneTitle: string }): string {
  return orchestratorPrompt("orchestrator-milestone", { MILESTONE: values.milestoneTitle }, values);
}

/** Give the filled start prompt of the orchestrator of a ticket set. */
export function orchestratorSetPrompt(
  // The filled list text of the keys.
  values: OrchestratorPromptValues & { issueKeys: string },
): string {
  return orchestratorPrompt("orchestrator-set", { ISSUE_KEYS: values.issueKeys }, values);
}

// The problems of the template folder: a .md file with a wrong path form, and a template with no test file
// <testDir>/<family>/<name>.test.ts. The problems come sorted by the path of the template. A missing folder has none.
export function promptTemplateTestProblems(templateDir: string, testDir: string): string[] {
  if (!existsSync(templateDir)) return [];
  const problems: string[] = [];
  const files = readdirSync(templateDir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".md"))
    .sort();
  for (const file of files) {
    const parts = promptTemplateParts(join(templateDir, file));
    if (!parts) {
      problems.push(`${file}: ${PATH_PROBLEM}`);
    } else if (!existsSync(join(testDir, parts.family, `${parts.name}.test.ts`))) {
      problems.push(`${file}: has no test file ${parts.family}/${parts.name}.test.ts`);
    }
  }
  return problems;
}

// The problems of the fragment file at path. A fragment has no placeholder, and its body is exactly text.
export function fragmentProblems(path: string, text: string): string[] {
  const problems = checkPromptTemplate(path);
  if (problems.length > 0) return problems;
  const template = readPromptTemplate(path);
  if (Object.keys(template.placeholders).length > 0) problems.push("placeholders is not {}");
  if (template.body !== text) problems.push("the body is not the text");
  if (template.body.endsWith("\n") && !text.endsWith("\n")) problems.push("the body ends with a newline");
  return problems;
}

// The problems of the prompt file tasker/<name>.md under root, and of its filled text. The values fill each data
// placeholder.
export function promptFileProblems(
  name: string,
  values: Record<string, TemplateValue>,
  root: string = packagePath("prompt-templates"),
): string[] {
  const path = join(root, TASKER_FAMILY, `${name}.md`);
  const problems = checkPromptTemplate(path);
  if (problems.length > 0) return problems;
  const filled = fillTemplate(name, taskerPrompt(name, root), values);
  if (filled.includes("{{")) problems.push("the filled text holds {{");
  if (!filled.endsWith("\n") || filled.endsWith("\n\n")) problems.push("the filled text has an extra newline");
  return problems;
}

// The problems of the question-pane template at path, and of its text after a fill with values. The body ends with
// FIRST-REPLY {{FIRST_REPLY}}, the filled text ends with FIRST-REPLY and the first reply, and the filled text holds no
// {{ before the first reply.
export function questionPaneTemplateProblems(path: string, values: Record<string, TemplateValue>): string[] {
  const problems = checkPromptTemplate(path);
  if (problems.length > 0) return problems;
  const template = readPromptTemplate(path);
  if (!template.body.endsWith("FIRST-REPLY {{FIRST_REPLY}}")) {
    problems.push("the body does not end with FIRST-REPLY {{FIRST_REPLY}}");
  }
  const filled = fillTemplate(template.name, template.body, { ...values, FIRST_REPLY: "__FIRST_REPLY__" });
  const end = "FIRST-REPLY __FIRST_REPLY__";
  let head = filled;
  if (filled.endsWith(end)) {
    head = filled.slice(0, filled.length - end.length);
  } else {
    problems.push("the filled text does not end with FIRST-REPLY and the first reply");
  }
  if (head.includes("{{")) problems.push("the filled text holds {{ before the first reply");
  return problems;
}

// The problems of the read step of the session file in the question-pane template at path. It throws if the file is
// not valid.
export function sessionReadProblems(path: string): string[] {
  const problems: string[] = [];
  const body = readPromptTemplate(path).body;
  if (
    !body.includes("show origin/main:prompt-templates/question-pane/session.md") ||
    (!body.includes('"local_clone"') && !body.includes("{{LOCAL_CLONE}}"))
  ) {
    problems.push("the body does not read prompt-templates/question-pane/session.md");
  }
  const withoutJsonBlock = body.replace(/```json\r?\n[\s\S]*?\r?\n```/g, "");
  if (/^\s*```/m.test(withoutJsonBlock)) problems.push("the body has a line that starts with three backticks");
  return problems;
}
