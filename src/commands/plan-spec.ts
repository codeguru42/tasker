import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { sep, join } from "node:path";
import { CommanderError } from "commander";
import type { Io, RegisterCommand } from "../cli.js";
import { upstreamOf } from "../assistant/models.js";
import { loadConfigOrFail, fail, orFail, orFailAsync, repoKeyOrFail } from "./shared.js";
import { pathSlug, repoSlug } from "../issue-key/path-slug.js";
import { errorMessage } from "../error-message.js";
import { packagePath } from "../package-path.js";
import { fillTemplate } from "../prompts/template.js";
import { readPromptTemplate } from "../prompts/template-file.js";
import { runTerminalChild } from "../process/run-child.js";
import { milestonePlannerLayout } from "../store/layout.js";
import { openPlannerStore } from "../store/planner-store.js";
import { createVcsProvider } from "../vcs/provider.js";

interface StartOptions {
  repo?: string;
  reportTo?: string;
}

interface ReportPane {
  workspaceId: string;
  paneId: string;
}

function paneIdOrFail(io: Io, option: string, raw: string | undefined): ReportPane {
  const parts = raw?.split(":");
  if (raw === undefined || /\s/.test(raw) || parts?.length !== 2 || !parts[0] || !parts[1]) {
    fail(io, `${option} must be a workspace:pane ID: ${JSON.stringify(raw)}`);
  }
  return { workspaceId: parts[0], paneId: parts[1] };
}

function approvedFilesOrFail(io: Io, path: string): { name: string; bytes: Buffer }[] {
  try {
    return readdirSync(path).flatMap((name) => {
      const source = join(path, name);
      return lstatSync(source).isFile() ? [{ name, bytes: readFileSync(source) }] : [];
    });
  } catch (error) {
    fail(io, `cannot read approved spec at ${path}: ${errorMessage(error)}`);
  }
}

function specPlannerFolders(layout: ReturnType<typeof milestonePlannerLayout>): string[] {
  return [
    layout.root,
    layout.specPlanners.root,
    layout.specPlanner.root,
    layout.specPlanner.spec,
    layout.specPlanner.drafts,
    layout.specPlanner.proposals,
    layout.specPlanner.questions,
    layout.specPlanner.final,
  ];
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
  let repoKey: string;
  if (options.repo !== undefined) {
    repoKeyOrFail(io, config, options.repo);
    repoKey = options.repo;
  } else {
    const repos = Object.entries(config.repos);
    if (repos.length === 0) fail(io, "no configured repo matches because the repo map is empty; pass --repo <key>");
    const remote = await orFailAsync(
      io,
      () => createVcsProvider(repos[0][1]).workspaceRemoteUrl({ path: process.cwd(), env: process.env }),
      (error) => `cannot find a configured repo: ${errorMessage(error)}; pass --repo <key>`,
    );
    const matches = repos.filter(([, repo]) => repo.remote === remote);
    if (matches.length === 0) {
      fail(io, `no configured repo matches origin URL ${JSON.stringify(remote)}; pass --repo <key>`);
    }
    if (matches.length > 1) {
      fail(
        io,
        `more than one configured repo matches origin URL ${JSON.stringify(remote)}: ${matches
          .map(([key]) => key)
          .join(", ")}; pass --repo <key>`,
      );
    }
    repoKey = matches[0][0];
  }

  let slug: string;
  let repoFolder: string;
  try {
    slug = pathSlug(initialName);
  } catch (error) {
    fail(io, errorMessage(error));
  }
  try {
    repoFolder = repoSlug(repoKey);
  } catch (error) {
    fail(io, errorMessage(error));
  }
  paneIdOrFail(io, "HERDR_PANE_ID", process.env.HERDR_PANE_ID);
  let store: ReturnType<typeof openPlannerStore> | undefined = orFail(io, () => openPlannerStore(config.dataRoot));
  let record;
  try {
    record = orFail(io, () => store!.findSpecPlanner(repoKey, initialName));
    const number = record === undefined ? 1 : record.ended ? record.number + 1 : record.number;
    const layout = milestonePlannerLayout(config.dataRoot, repoFolder, initialName, number);
    const approvedFiles = record?.ended === true ? approvedFilesOrFail(io, layout.specPlanners.approvedSpecLink) : [];
    const templatePath = packagePath("prompt-templates/start/spec-planner.md");
    const template = orFail(io, () => readPromptTemplate(templatePath));
    const prompt = orFail(io, () =>
      fillTemplate("start/spec-planner", template.body, {
        REPO_KEY: repoKey,
        INITIAL_NAME: initialName,
        PLANNER_SLUG: slug,
        SPEC_PLANNER_NUMBER: number,
        SPEC_PLANNER_FOLDER: `${layout.specPlanner.root}${sep}`,
        TAB: null,
        REPORT_PANE_ID: options.reportTo ?? null,
      }),
    );

    for (const folder of specPlannerFolders(layout)) mkdirSync(folder, { recursive: true });
    for (const file of approvedFiles) writeFileSync(join(layout.specPlanner.spec, file.name), file.bytes);

    const model = config.repos[repoKey].sessions.models["spec-planner"];
    const args = ["-n", `spec-planner-${slug}`];
    if (model !== undefined) args.push(...launchArgs(config.repos[repoKey].sessions.kind, model.model, model.effort));
    args.push(prompt);
    store.insertSpecPlanner({
      repoKey,
      slug,
      initialName,
      number,
      tabId: null,
      paneId: null,
      parentPaneId: options.reportTo ?? null,
    });
    store.close();
    store = undefined;
    const result = await runTerminalChild(config.repos[repoKey].sessions.kind, args, {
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

export const planSpec: RegisterCommand = (program, io) => {
  const group = program.command("plan-spec").description("Start or resume a spec planner");
  group
    .command("start")
    .description("Start or resume a spec planner for an initial name")
    .argument("<initial name>", "The initial name of the planned work")
    .option("--repo <key>", "Use the repo with this key")
    .option("--report-to <pane-id>", "Report to this herdr pane")
    .action(async (initialName: string, options: StartOptions) => startSpec(io, initialName, options));
};
