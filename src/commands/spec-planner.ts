import { mkdirSync, readdirSync, readFileSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { sep, join } from "node:path";
import { CommanderError } from "commander";
import type { Io, RegisterCommand } from "../cli.js";
import { upstreamOf } from "../assistant/models.js";
import { HerdrCommandError } from "../herdr/command.js";
import { openHerdrTab, startHerdrSession } from "../herdr/tabs.js";
import { loadConfigOrFail, fail, oneLine, orFail, orFailAsync, repoKeyOrFail } from "./shared.js";
import { milestoneSlug, repoSlug } from "../issue-key/path-slug.js";
import { createMissingFile } from "../create-missing-file.js";
import { errorMessage } from "../error-message.js";
import { packagePath } from "../package-path.js";
import { fillTemplate } from "../prompts/template.js";
import { readPromptTemplate } from "../prompts/template-file.js";
import { runTerminalChild } from "../process/run-child.js";
import { approvedSpecLinkLayout, milestonePlannerLayout } from "../store/layout.js";
import { openExistingPlannerStore, openPlannerStore, type PlannerStore } from "../store/planner-store.js";
import { createVcsProvider } from "../vcs/provider.js";
import type { Config } from "../config/schema.js";

const EMPTY_QUESTION_STATES = "| Question ID | State |\n| --- | --- |\n";

interface StartOptions {
  repo?: string;
  reportTo?: string;
  newTab?: boolean;
  session?: boolean;
}

interface EndOptions {
  repo?: string;
}

interface ReportPane {
  workspaceId: string;
  paneId: string;
}

interface ApproveOptions {
  repo?: string;
}

function paneIdOrFail(io: Io, option: string, raw: string | undefined): ReportPane {
  const parts = raw?.split(":");
  if (raw === undefined || /\s/.test(raw) || parts?.length !== 2 || !parts[0] || !parts[1]) {
    fail(io, `${option} must be a workspace:pane ID: ${JSON.stringify(raw)}`);
  }
  return { workspaceId: parts[0], paneId: raw };
}

// The text of an error of the session start in a new tab.
function startErrorText(error: unknown): string {
  if (error instanceof HerdrCommandError && error.details !== undefined) {
    return `Herdr start failed: ${error.details.code}\n${error.details.message}`;
  }
  return errorMessage(error);
}

// The ID of the herdr tab that this command runs in, or null when herdr gives none.
function ownTabId(): string | null {
  const tabId = process.env.HERDR_TAB_ID;
  return tabId?.trim() ? tabId : null;
}

function approvedFilesOrFail(io: Io, path: string): { name: string; bytes: Buffer }[] {
  try {
    return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
      return entry.isFile() ? [{ name: entry.name, bytes: readFileSync(join(path, entry.name)) }] : [];
    });
  } catch (error) {
    fail(io, `cannot read approved spec at ${path}: ${errorMessage(error)}`);
  }
}

function specPlannerFolders(layout: ReturnType<typeof milestonePlannerLayout>): string[] {
  return [
    layout.specPlanner.spec,
    layout.specPlanner.drafts,
    layout.specPlanner.proposals,
    layout.specPlanner.questions,
    layout.specPlanner.writer,
    layout.specPlanner.decisions,
    layout.specPlanner.final,
  ];
}

export async function resolveSpecPlannerRepo(io: Io, config: Config, explicitRepo?: string): Promise<string> {
  if (explicitRepo !== undefined) {
    repoKeyOrFail(io, config, explicitRepo);
    return explicitRepo;
  }

  const repos = Object.entries(config.repos);
  if (repos.length === 0) fail(io, "no configured repo matches the URL of origin; pass --repo <key>");
  const remote = await orFailAsync(
    io,
    () => createVcsProvider(repos[0][1]).workspaceRemoteUrl({ path: process.cwd(), env: process.env }),
    () => "cannot read the URL of origin; pass --repo <key>",
  );
  const matches = repos.filter(([, repo]) => repo.remote === remote);
  if (matches.length === 0) fail(io, "no configured repo matches the URL of origin; pass --repo <key>");
  if (matches.length > 1) {
    fail(
      io,
      `more than one configured repo matches the URL of origin: ${matches
        .map(([key]) => key)
        .join(", ")}; pass --repo <key>`,
    );
  }
  return matches[0][0];
}

function launchArgs(kind: "claude" | "pi", model: string, effort: string): string[] {
  if (kind === "claude") return ["--model", model, "--effort", effort];
  const upstream = upstreamOf(model);
  if (upstream === undefined) throw new Error(`invalid pi model: ${model}`);
  return ["--provider", upstream, "--model", model, "--thinking", effort];
}

async function startSpec(io: Io, initialName: string, options: StartOptions): Promise<void> {
  if (options.reportTo !== undefined) paneIdOrFail(io, "--report-to", options.reportTo);
  const config = loadConfigOrFail(io);
  const repoKey = await resolveSpecPlannerRepo(io, config, options.repo);

  const slug = orFail(io, () => milestoneSlug(initialName));
  const repoFolder = orFail(io, () => repoSlug(repoKey));
  const currentPane = paneIdOrFail(io, "HERDR_PANE_ID", process.env.HERDR_PANE_ID);
  let store: PlannerStore | undefined = await orFailAsync(io, () => openPlannerStore(config, process.env));
  let record;
  try {
    record = store.findSpecPlanner(repoKey, initialName);
    const number = record === undefined ? 1 : record.ended ? record.number + 1 : record.number;
    const layout = milestonePlannerLayout(config.dataRoot, repoFolder, initialName, number);
    const repo = config.repos[repoKey];
    const fullName = `spec-planner-${slug}`;
    const approvedFiles = record?.ended === true ? approvedFilesOrFail(io, layout.specPlanners.approvedSpecLink) : [];
    const templatePath = packagePath("prompt-templates/start/spec-planner.md");
    const template = readPromptTemplate(templatePath);
    for (const folder of specPlannerFolders(layout)) mkdirSync(folder, { recursive: true });
    createMissingFile(layout.specPlanner.questionStates, EMPTY_QUESTION_STATES);
    for (const file of approvedFiles) writeFileSync(join(layout.specPlanner.spec, file.name), file.bytes);

    let tab: Awaited<ReturnType<typeof openHerdrTab>> | undefined;
    if (options.session !== false && options.newTab) {
      tab = await openHerdrTab({ workspaceId: currentPane.workspaceId, cwd: process.cwd(), label: fullName });
    }
    const prompt = fillTemplate("start/spec-planner", template.body, {
      REPO_KEY: repoKey,
      INITIAL_NAME: initialName,
      MILESTONE_SLUG: slug,
      SPEC_PLANNER_NUMBER: number,
      SPEC_PLANNER_FOLDER: `${layout.specPlanner.root}${sep}`,
      // This field gives only a tab that the start made, so the spec planner leaves its own tab open.
      TAB: tab?.tabId ?? null,
      REPORT_PANE_ID: options.reportTo ?? null,
      SCRIPTS_DIR: packagePath("herdr-scripts"),
    });

    let launch: { kind: typeof repo.sessions.kind; args: string[] } | undefined;
    if (options.session !== false) {
      const kind = repo.sessions.kind;
      const args = ["-n", fullName];
      const model = repo.sessions.models["spec-planner"];
      if (model !== undefined) args.push(...launchArgs(kind, model.model, model.effort));
      if (tab === undefined) args.push(prompt);
      launch = { kind, args };
    }
    const { tabId, paneId } = tab ?? { tabId: ownTabId(), paneId: currentPane.paneId };
    store.insertSpecPlanner({
      repoKey,
      slug,
      initialName,
      number,
      tabId,
      paneId,
      parentPaneId: options.reportTo ?? null,
    });
    store.close();
    store = undefined;
    if (launch === undefined) {
      io.stdout(prompt);
      return;
    }
    if (tab !== undefined) {
      const herdrName = fullName.slice(0, 32);
      await orFailAsync(
        io,
        () =>
          startHerdrSession({
            agentName: herdrName,
            kind: launch.kind,
            paneId: tab.paneId,
            args: launch.args,
            prompt,
          }),
        (error) =>
          `${startErrorText(error)}\ntab: ${tab.tabId}\npane: ${tab.paneId}\nThe session can still run in pane ${tab.paneId}.`,
      );
      io.stdout(`tab: ${tab.tabId}\npane: ${tab.paneId}\n`);
      return;
    }
    const result = await runTerminalChild(launch.kind, launch.args, {
      cwd: process.cwd(),
      env: process.env,
    });
    if (result.signal !== null) fail(io, `spec planner stopped by signal ${result.signal}`);
    if (result.code !== 0) {
      const code = result.code ?? 1;
      io.stderr(`spec planner exited with code ${code}\n`);
      throw new CommanderError(code, "tasker.child", `spec planner exited with code ${code}`);
    }
  } catch (error) {
    if (error instanceof CommanderError) throw error;
    fail(io, errorMessage(error));
  } finally {
    store?.close();
  }
}

async function approveSpec(io: Io, initialName: string, options: ApproveOptions): Promise<void> {
  const config = loadConfigOrFail(io);
  const repoKey = await resolveSpecPlannerRepo(io, config, options.repo);
  const repoFolder = orFail(io, () => repoSlug(repoKey));
  const store = await orFailAsync(io, () => openExistingPlannerStore(config, process.env));
  if (store === undefined) {
    fail(io, `no spec planner exists for repo ${repoKey} and initial name ${JSON.stringify(initialName)}`);
  }

  let number: number;
  let slug: string;
  try {
    const exact = orFail(io, () => store.findSpecPlanner(repoKey, initialName));
    if (exact === undefined) {
      fail(io, `no spec planner exists for repo ${repoKey} and initial name ${JSON.stringify(initialName)}`);
    }
    slug = exact.slug;
    const current = orFail(io, () => store.newestSpecPlanner(repoKey, exact.slug));
    if (current === undefined) {
      fail(io, `no spec planner exists for repo ${repoKey} and initial name ${JSON.stringify(initialName)}`);
    }
    if (current.initialName !== initialName) {
      fail(
        io,
        `repo ${repoKey} milestone slug ${exact.slug} has current initial name ${JSON.stringify(current.initialName)}, requested ${JSON.stringify(initialName)}`,
      );
    }
    number = current.number;
    orFail(io, () => store.approveSpec(repoKey, exact.slug));
  } finally {
    orFail(io, () => store.close());
  }

  const approvedLink = approvedSpecLinkLayout(config.dataRoot, repoFolder, slug, number);
  try {
    symlinkSync(approvedLink.relativeTarget, approvedLink.tempPath, "dir");
    try {
      renameSync(approvedLink.tempPath, approvedLink.linkPath);
    } catch (error) {
      try {
        unlinkSync(approvedLink.tempPath);
      } catch (cleanupError) {
        throw new Error(`${errorMessage(error)}; cannot remove temporary link: ${errorMessage(cleanupError)}`, {
          cause: cleanupError,
        });
      }
      throw error;
    }
  } catch (error) {
    fail(io, `cannot update approved spec link at ${approvedLink.linkPath}: ${errorMessage(error)}`);
  }
  io.stdout(`approved spec: ${approvedLink.linkPath}\n`);
}

async function endSpec(io: Io, initialName: string, options: EndOptions): Promise<void> {
  const config = loadConfigOrFail(io);
  const repoKey = await resolveSpecPlannerRepo(io, config, options.repo);
  const store = await orFailAsync(io, () => openPlannerStore(config, process.env));
  let record;
  try {
    record = orFail(io, () => {
      const found = store.findSpecPlanner(repoKey, initialName);
      if (found === undefined) {
        fail(io, `no spec planner exists for repo ${oneLine(repoKey)} and initial name ${JSON.stringify(initialName)}`);
      }
      store.endSpecPlanner(repoKey, found.slug);
      return found;
    });
  } finally {
    store.close();
  }
  io.stdout(`Ended spec planner ${record.number} for ${oneLine(repoKey)} ${JSON.stringify(initialName)}.\n`);
}

export const specPlanner: RegisterCommand = (program, io) => {
  const group = program.command("spec-planner").description("Start, resume, or end a spec planner");
  group
    .command("start")
    .description("Start or resume a spec planner for an initial name")
    .argument("<initial name>", "The initial name of the planned work")
    .option("--repo <key>", "Use the repo with this key")
    .option("--report-to <pane-id>", "Send the ack and the reports to this herdr pane")
    .option("--new-tab", "Start the spec planner in a new herdr tab")
    .option("--no-session", "Print the start prompt without starting a session")
    .action(async (initialName: string, options: StartOptions) => startSpec(io, initialName, options));
  group
    .command("approve")
    .description("Record approval for a running spec planner")
    .argument("<initial name>", "The exact initial name of the spec planner")
    .option("--repo <key>", "Use the repo with this key")
    .action(async (initialName: string, options: ApproveOptions) => approveSpec(io, initialName, options));
  group
    .command("end")
    .description("Record the end of a spec planner's work")
    .argument("<initial name>", "The initial name of the planned work")
    .option("--repo <key>", "Use the repo with this key")
    .action(async (initialName: string, options: EndOptions) => endSpec(io, initialName, options));
};
