import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { writeFileWithParents } from "./temp.js";

// The text of a proposal state file without a row.
export const EMPTY_PROPOSAL_STATES = "| Proposal file | State |\n| --- | --- |\n";

// Writes the proposal state file of a run folder with one row for each pair. It replaces an older state file.
export function writeProposalStates(runFolder: string, ...rows: [file: string, state: string][]): void {
  const lines = rows.map(([file, state]) => `| ${file} | ${state} |\n`);
  writeFileWithParents(join(runFolder, "proposal-states.md"), EMPTY_PROPOSAL_STATES + lines.join(""));
}

// Writes the outside proposals of the spec planner with this number and the outside link of the ticket planner to their
// folder. files gives the text of each file by its name.
export function writeOutsideProposals(milestone: string, number: number, files: Record<string, string>): void {
  const target = join(milestone, "spec-planners", String(number), "proposals", "outside-spec");
  mkdirSync(target, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileWithParents(join(target, name), text);
  const links = join(milestone, "ticket-planner", "outside-spec");
  mkdirSync(links, { recursive: true });
  symlinkSync(target, join(links, String(number)));
}
