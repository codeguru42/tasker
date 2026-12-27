import type { Io } from "../cli.js";
import { errorMessage } from "../error-message.js";
import { closeHerdrTab } from "../herdr/tabs.js";
import { openPlannerStore, type PlannerStore, type SpecPlannerRecord } from "../store/planner-store.js";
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

// Marks the end of the spec planner and then closes its tab. herdr can stop this command when the tab closes, so the
// mark comes first. A failed close removes it.
export async function endSpec(io: Io, initialName: string, options: EndOptions): Promise<void> {
  const config = loadConfigOrFail(io);
  const repoKey = await resolveRoleRepo(io, config, options.repo);
  const store = await orFailAsync(io, () => openPlannerStore(config, process.env));
  try {
    const newest = newestSpecPlannerOrFail(io, store, repoKey, initialName);
    const { roleId, number, tabId } = newest;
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
