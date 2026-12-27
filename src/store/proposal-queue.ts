import { readdirSync } from "node:fs";
import { join } from "node:path";
import { compareText } from "../compare-text.js";
import { errnoCode } from "../errno.js";
import { readErrorText, readTextFile } from "../read-text-file.js";
import { isWholeNumberText } from "../whole-number-text.js";
import { stateRows } from "./question-states.js";

// The paths of the proposal files of a ticket planner run and of their states.
export interface ProposalPaths {
  proposals: string;
  proposalStates: string;
  outsideSpecLinks: string;
}

export interface ProposalFile {
  key: string; // the first column of the state file, for example ../outside-spec/2/7.md
  path: string; // the path to read. For a file behind an outside link, it goes through the link.
  outside: boolean; // true for a file behind an outside link
  states: string[]; // the state of each row with this key, in the order of the rows
}

export interface ReadFailure {
  path: string;
  error: string;
  missing: boolean; // true for ENOENT
}

// The own proposal files, then the files behind each outside link, and each failed read. Each entry of a folder counts
// as a file, with any name, unless it is a folder. Only the state file and the folder of the outside links can be
// missing. When the state file cannot be read, no state is known, so the result holds only that failure.
export function readProposalQueue(paths: ProposalPaths): { files: ProposalFile[]; failures: ReadFailure[] } {
  const stateFile = readTextFile(paths.proposalStates);
  if (stateFile.text === undefined && !stateFile.missing) {
    return { files: [], failures: [{ path: paths.proposalStates, error: stateFile.error, missing: false }] };
  }
  const rows = stateRows(stateFile.text ?? "");
  const files: ProposalFile[] = [];
  const failures: ReadFailure[] = [];

  const addFiles = (folder: string, keyPrefix: string, outside: boolean) => {
    try {
      const names = readdirSync(folder, { withFileTypes: true })
        .filter((entry) => !entry.isDirectory())
        .map((entry) => entry.name)
        .sort(compareText);
      for (const name of names) {
        const key = `${keyPrefix}/${name}`;
        const states = rows.filter(({ id }) => id === key).map(({ state }) => state);
        files.push({ key, path: join(folder, name), outside, states });
      }
    } catch (error) {
      failures.push({ path: folder, error: readErrorText(error), missing: errnoCode(error) === "ENOENT" });
    }
  };

  const linkNames = () => {
    try {
      return readdirSync(paths.outsideSpecLinks).filter(isWholeNumberText).sort(compareText);
    } catch (error) {
      if (errnoCode(error) !== "ENOENT") {
        failures.push({ path: paths.outsideSpecLinks, error: readErrorText(error), missing: false });
      }
      return [];
    }
  };

  addFiles(paths.proposals, "proposals", false);
  for (const name of linkNames()) addFiles(join(paths.outsideSpecLinks, name), `../outside-spec/${name}`, true);
  return { files, failures };
}
