import type { Io } from "../cli.js";
import { errorMessage } from "../error-message.js";
import { replaceFile } from "../replace-file.js";
import { approvedHandoffPath, approvedSpecPath, milestonePlannerLayout } from "../store/layout.js";
import { fail, oneLine, readFileOrFail } from "./shared.js";
import { exactNewestSpecPlannerOrFail } from "./spec-planner-newest.js";

export interface ShowSpecOptions {
  repo?: string;
  working?: boolean;
}

export interface ShowHandoffOptions {
  repo?: string;
}

export interface WriteSpecOptions {
  repo?: string;
  file: string;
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

// Prints the exact text of the handoff note of the approved spec.
export async function showHandoff(io: Io, initialName: string, { repo }: ShowHandoffOptions): Promise<void> {
  const { dataRoot, repoFolder, newest } = await exactNewestSpecPlannerOrFail(io, initialName, { repo });
  const path = approvedHandoffPath(dataRoot, repoFolder, newest.slug);
  io.stdout(
    readFileOrFail(io, path, {
      missing: `the milestone ${newest.slug} has no handoff note at ${path}`,
      unreadable: `cannot read the handoff note at ${path}`,
    }),
  );
}

// Replaces the working spec of the newest spec planner with the text of file. After an error, the old working spec stays.
export async function writeWorkingSpec(io: Io, initialName: string, { repo, file }: WriteSpecOptions): Promise<void> {
  const { dataRoot, repoFolder, newest } = await exactNewestSpecPlannerOrFail(io, initialName, { repo });
  const { repoKey, number } = newest;
  const text = readFileOrFail(io, file, {
    missing: `the file of --file does not exist: ${file}`,
    unreadable: `cannot read the file of --file at ${file}`,
  });
  const { workingSpec } = milestonePlannerLayout(dataRoot, repoFolder, initialName, number).specPlanner;
  try {
    // The working spec can be a link to the approved spec. A write through the link would change the approved spec.
    replaceFile(workingSpec, text, { followSymlink: false });
  } catch (error) {
    fail(io, `cannot write the working spec at ${workingSpec}: ${errorMessage(error)}`);
  }
  io.stdout(
    `Wrote the working spec of spec planner ${number} for ${oneLine(repoKey)} ${JSON.stringify(initialName)}.\n`,
  );
}
