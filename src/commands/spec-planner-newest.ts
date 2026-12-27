import type { Io } from "../cli.js";
import { repoSlug } from "../issue-key/path-slug.js";
import { openExistingPlannerStore, type PlannerStore, type SpecPlannerRecord } from "../store/planner-store.js";
import { resolveRoleRepo } from "./role-start.js";
import { fail, loadConfigOrFail, oneLine, orFail, orFailAsync } from "./shared.js";

export interface NewestSpecPlanner {
  dataRoot: string;
  repoFolder: string;
  newest: SpecPlannerRecord;
}

function noSpecPlanner(io: Io, repoKey: string, initialName: string): never {
  fail(io, `no spec planner exists for repo ${oneLine(repoKey)} and initial name ${JSON.stringify(initialName)}`);
}

// The spec planner with the newest start of the milestone that has a spec planner with this initial name.
export function newestSpecPlannerOrFail(
  io: Io,
  store: PlannerStore,
  repoKey: string,
  initialName: string,
): SpecPlannerRecord {
  return orFail(io, () => {
    const found = store.findSpecPlanner(repoKey, initialName);
    const newest = found && store.newestSpecPlanner(repoKey, found.slug);
    return newest ?? noSpecPlanner(io, repoKey, initialName);
  });
}

// The newest spec planner of the milestone. Its stored initial name must be exactly initialName. use runs with the open
// store after the checks. The function makes no database and always closes the store.
export async function exactNewestSpecPlannerOrFail(
  io: Io,
  initialName: string,
  options: { repo?: string },
  use?: (store: PlannerStore, newest: SpecPlannerRecord) => void,
): Promise<NewestSpecPlanner> {
  const config = loadConfigOrFail(io);
  const repoKey = await resolveRoleRepo(io, config, options.repo);
  const repoFolder = orFail(io, () => repoSlug(repoKey));
  const store = await orFailAsync(io, () => openExistingPlannerStore(config, process.env));
  if (store === undefined) noSpecPlanner(io, repoKey, initialName);
  try {
    const newest = newestSpecPlannerOrFail(io, store, repoKey, initialName);
    if (newest.initialName !== initialName) {
      fail(
        io,
        `repo ${repoKey} milestone slug ${newest.slug} has current initial name ${JSON.stringify(newest.initialName)}, requested ${JSON.stringify(initialName)}`,
      );
    }
    orFail(io, () => use?.(store, newest));
    return { dataRoot: config.dataRoot, repoFolder, newest };
  } finally {
    orFail(io, () => store.close());
  }
}
