import type { Io } from "../cli.js";
import { approvedSpecPath, milestonePlannerLayout } from "../store/layout.js";
import { readFileOrFail } from "./shared.js";
import { exactNewestSpecPlannerOrFail } from "./spec-planner-newest.js";

export interface ShowSpecOptions {
  repo?: string;
  working?: boolean;
}

// The text of the approved spec of the milestone. A missing or unreadable file stops the command with exit code 1.
export function readApprovedSpecOrFail(
  io: Io,
  { dataRoot, repoFolder, slug }: { dataRoot: string; repoFolder: string; slug: string },
): string {
  const path = approvedSpecPath(dataRoot, repoFolder, slug);
  return readFileOrFail(io, path, {
    missing: `the milestone ${slug} has no approved spec at ${path}`,
    unreadable: `cannot read the approved spec at ${path}`,
  });
}

// Prints the exact text of the approved spec, or with working, of the working spec of the newest spec planner. It never
// prints one spec in place of the other.
export async function showSpec(io: Io, initialName: string, { repo, working }: ShowSpecOptions): Promise<void> {
  const { dataRoot, repoFolder, newest } = await exactNewestSpecPlannerOrFail(io, initialName, { repo });
  const { slug, number } = newest;
  if (!working) {
    io.stdout(readApprovedSpecOrFail(io, { dataRoot, repoFolder, slug }));
    return;
  }
  const { workingSpec } = milestonePlannerLayout(dataRoot, repoFolder, initialName, number).specPlanner;
  io.stdout(
    readFileOrFail(io, workingSpec, {
      missing: `spec planner ${number} of the milestone ${slug} has no working spec at ${workingSpec}`,
      unreadable: `cannot read the working spec at ${workingSpec}`,
    }),
  );
}
