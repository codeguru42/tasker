import { readlinkSync } from "node:fs";
import type { Io } from "../cli.js";
import { errnoCode } from "../errno.js";
import { errorMessage } from "../error-message.js";
import { HerdrCommandError } from "../herdr/command.js";
import { closeHerdrTab, herdrTabOfPane, herdrTabPaneCount } from "../herdr/tabs.js";
import { repoSlug } from "../issue-key/path-slug.js";
import { readErrorText, readTextFile } from "../read-text-file.js";
import { milestonePlannerLayout, outsideSpecLinkLayout } from "../store/layout.js";
import {
  openPlannerStore,
  type PlannerStore,
  type SpecPlannerRecord,
  ticketPlannerStarted,
} from "../store/planner-store.js";
import { questionIdsWithState } from "../store/question-states.js";
import { resolveRoleRepo } from "./role-start.js";
import { fail, loadConfigOrFail, oneLine, orFail, orFailAsync } from "./shared.js";

export interface EndOptions {
  repo?: string;
  force?: boolean;
}

// The spec planner with the newest start of the milestone that has a spec planner with this initial name.
function newestSpecPlannerOrFail(io: Io, store: PlannerStore, repoKey: string, initialName: string): SpecPlannerRecord {
  return orFail(io, () => {
    const found = store.findSpecPlanner(repoKey, initialName);
    const newest = found && store.newestSpecPlanner(repoKey, found.slug);
    if (newest === undefined) {
      fail(io, `no spec planner exists for repo ${oneLine(repoKey)} and initial name ${JSON.stringify(initialName)}`);
    }
    return newest;
  });
}

function questionFailures(path: string): string[] {
  const file = readTextFile(path);
  if (file.text === undefined) {
    return [`cannot read ${path}: ${file.missing ? "the file does not exist" : oneLine(file.error)}`];
  }
  return questionIdsWithState(file.text, "open").map((id) => `question ${id} is open in ${path}`);
}

// True when the stored pane of the spec planner is in the tab now. A pane that is gone or moved is not in it.
async function isPaneInTab(paneId: string, tabId: string): Promise<boolean> {
  try {
    return (await herdrTabOfPane(paneId)) === tabId;
  } catch (error) {
    if (error instanceof HerdrCommandError && error.code === "pane_not_found") return false;
    throw error;
  }
}

async function paneFailures({ tabId, paneId }: SpecPlannerRecord): Promise<string[]> {
  if (tabId === null) return [];
  try {
    const count = await herdrTabPaneCount(tabId);
    if (count === undefined) return [];
    const others = paneId !== null && (await isPaneInTab(paneId, tabId)) ? count - 1 : count;
    return others === 0 ? [] : [`tab ${tabId} has ${others} other ${others === 1 ? "pane" : "panes"}`];
  } catch (error) {
    return [`cannot read the panes of tab ${tabId}: ${oneLine(errorMessage(error))}`];
  }
}

function fileFailures(path: string): string[] {
  const file = readTextFile(path);
  if (file.text !== undefined) return [];
  return [file.missing ? `${path} does not exist` : `cannot read ${path}: ${oneLine(file.error)}`];
}

// The check does not follow the link, because the folder of the outside proposals can be missing.
function linkFailures(path: string): string[] {
  try {
    readlinkSync(path);
    return [];
  } catch (error) {
    if (errnoCode(error) === "ENOENT") return [`${path} does not exist`];
    return [`cannot read ${path}: ${oneLine(readErrorText(error))}`];
  }
}

// One text for each part of the handoff that is not complete. A failed check does not stop the next one.
async function handoffFailures(store: PlannerStore, dataRoot: string, newest: SpecPlannerRecord): Promise<string[]> {
  const { repoKey, slug, initialName, number, approvals } = newest;
  const repoFolder = repoSlug(repoKey);
  const { specPlanner } = milestonePlannerLayout(dataRoot, repoFolder, initialName, number);
  return [
    ...questionFailures(specPlanner.questionStates),
    ...(await paneFailures(newest)),
    ...(approvals.length === 0 ? ["the spec has no approval"] : []),
    ...fileFailures(specPlanner.finalSpec),
    ...fileFailures(specPlanner.finalHandoff),
    ...linkFailures(outsideSpecLinkLayout(dataRoot, repoFolder, slug, number).linkPath),
    ...(ticketPlannerStarted(store.findTicketPlanner(repoKey, slug))
      ? []
      : ["no ticket planner started for the milestone"]),
  ];
}

// Removes the mark of the end when this run wrote it. It gives the line that tells the state of the spec planner.
function stateAfterFailedClose(store: PlannerStore, { roleId, number }: SpecPlannerRecord, wrote: boolean): string {
  if (!wrote) return `spec planner ${number} stays ended`;
  try {
    store.reopenSpecPlanner(roleId);
    return `spec planner ${number} is open again`;
  } catch (error) {
    return `spec planner ${number} stays ended, because tasker cannot open it again: ${errorMessage(error)}`;
  }
}

// Makes sure that the handoff is complete, marks the end of the spec planner and then closes its tab. With force, it
// skips the checks. herdr can stop this command when the tab closes, so the mark comes first. A failed close removes it.
export async function endSpec(io: Io, initialName: string, options: EndOptions): Promise<void> {
  const config = loadConfigOrFail(io);
  const repoKey = await resolveRoleRepo(io, config, options.repo);
  const store = await orFailAsync(io, () => openPlannerStore(config, process.env));
  try {
    const newest = newestSpecPlannerOrFail(io, store, repoKey, initialName);
    const { roleId, number, tabId } = newest;
    if (!options.force) {
      const failures = await orFailAsync(io, () => handoffFailures(store, config.dataRoot, newest));
      if (failures.length > 0) {
        fail(io, [`spec planner ${number} cannot end:`, ...failures.map((text) => `- ${text}`)].join("\n"));
      }
    }
    const wrote = orFail(io, () => store.endSpecPlanner(roleId, options.force ? "forced" : "normal"));
    if (tabId !== null) {
      await orFailAsync(
        io,
        () => closeHerdrTab(tabId),
        (error) =>
          `cannot close the tab ${tabId} of spec planner ${number}: ${errorMessage(error)}\n` +
          stateAfterFailedClose(store, newest, wrote),
      );
    }
    io.stdout(`Ended spec planner ${number} for ${oneLine(repoKey)} ${JSON.stringify(newest.initialName)}.\n`);
  } finally {
    store.close();
  }
}
