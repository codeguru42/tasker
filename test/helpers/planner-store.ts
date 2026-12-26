import type { Config } from "../../src/config/schema.js";
import { openExistingPlannerStore, openPlannerStore, type PlannerStore } from "../../src/store/planner-store.js";
import { configWithTrackers, type Trackers } from "./config.js";

// A parsed configuration with this data root and one repo for each entry of trackers.
export function configWithDataRoot(dataRoot: string, trackers: Trackers = {}): Config {
  return { ...configWithTrackers(trackers), dataRoot };
}

// The open planner store of the data root, with a configuration that has no repo. The environment has only the variable
// of the old temporary folder, so that no layout step reads the real folder.
export function openPlannerStoreAt(dataRoot: string): Promise<PlannerStore> {
  return openPlannerStore(configWithDataRoot(dataRoot), { TASKER_OLD_TEMP_DIR: process.env.TASKER_OLD_TEMP_DIR });
}

// Like openPlannerStoreAt, but undefined when the data root has no role database.
export function openExistingPlannerStoreAt(dataRoot: string): Promise<PlannerStore | undefined> {
  return openExistingPlannerStore(configWithDataRoot(dataRoot), {
    TASKER_OLD_TEMP_DIR: process.env.TASKER_OLD_TEMP_DIR,
  });
}
