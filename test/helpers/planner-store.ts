import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "../../src/config/schema.js";
import { openExistingPlannerStore, openPlannerStore, type PlannerStore } from "../../src/store/planner-store.js";
import { configWithTrackers, type Trackers } from "./config.js";
import { closeAfter } from "./store.js";

// A parsed configuration with this data root and one repo for each entry of trackers.
export function configWithDataRoot(dataRoot: string, trackers: Trackers = {}): Config {
  return { ...configWithTrackers(trackers), dataRoot };
}

// The open planner store of the data root, with a configuration that has no repo. The environment has only the variable
// of the old temporary folder, so that no layout step reads the real folder.
export function openPlannerStoreAt(dataRoot: string): Promise<PlannerStore> {
  return openPlannerStore(configWithDataRoot(dataRoot), { TASKER_OLD_TEMP_DIR: process.env.TASKER_OLD_TEMP_DIR });
}

// Runs run with the open planner store of the data root, then closes the store, as closeAfter does.
export async function withPlannerStoreAt<T>(dataRoot: string, run: (store: PlannerStore) => T): Promise<T> {
  return closeAfter(await openPlannerStoreAt(dataRoot), run);
}

// Like openPlannerStoreAt, but undefined when the data root has no role database.
export function openExistingPlannerStoreAt(dataRoot: string): Promise<PlannerStore | undefined> {
  return openExistingPlannerStore(configWithDataRoot(dataRoot), {
    TASKER_OLD_TEMP_DIR: process.env.TASKER_OLD_TEMP_DIR,
  });
}

// Ends the spec planner with the newest start of the milestone. It throws when the milestone has no spec planner.
export function endNewestSpecPlanner(
  store: PlannerStore,
  repoKey: string,
  slug: string,
  kind: "normal" | "forced" = "normal",
): void {
  const newest = store.newestSpecPlanner(repoKey, slug);
  if (newest === undefined) throw new Error(`repo ${repoKey} and slug ${slug} have no spec planner`);
  store.endSpecPlanner(newest.roleId, kind);
}

// Writes the spec of spec planner 1 of the milestone and the relative link to its folder, as an approval does. It gives
// the path of the link.
export function writeApprovedSpec(dataRoot: string, repoSlug: string, milestoneSlug: string): string {
  const specPlanners = join(dataRoot, repoSlug, milestoneSlug, "spec-planners");
  const link = join(specPlanners, "final");
  mkdirSync(join(specPlanners, "1", "final"), { recursive: true });
  writeFileSync(join(specPlanners, "1", "final", "spec.md"), "# Spec\n");
  symlinkSync(join("1", "final"), link, "dir");
  return link;
}
