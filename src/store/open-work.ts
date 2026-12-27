import { readdirSync } from "node:fs";
import { join } from "node:path";
import { compareText } from "../compare-text.js";
import { errnoCode } from "../errno.js";
import { readErrorText, readTextFile } from "../read-text-file.js";
import { isWholeNumberText } from "../whole-number-text.js";
import { questionIdsWithState, stateRows } from "./question-states.js";

// The states in which a proposal file does not wait. The files behind an outside link have their own states.
const DONE_OWN_STATES: readonly string[] = ["ended", "in spec"];
const DONE_OUTSIDE_STATES: readonly string[] = ["duplicate", "in spec", "posted", "dropped"];

const cannotRead = (path: string, error: string) => `cannot read ${path}: ${error}`;

// One line with the open questions of the state file, or one line for a failed read. A missing file is a failed read.
export function questionProblems(questionStatesPath: string): string[] {
  const file = readTextFile(questionStatesPath);
  if (file.text === undefined) return [cannotRead(questionStatesPath, file.error)];
  const ids = questionIdsWithState(file.text, "open");
  return ids.length === 0 ? [] : [`these questions are open: ${ids.join(", ")}`];
}

// One line with the waiting proposal files, then one line for each failed read. A file waits unless it has a row and
// each of its rows has a done state. Only the state file and the folder of the outside links can be missing. When the
// state file cannot be read, no state is known, so the result holds only that read error.
export function proposalProblems(paths: {
  proposals: string;
  proposalStates: string;
  outsideSpecLinks: string;
}): string[] {
  const stateFile = readTextFile(paths.proposalStates);
  if (stateFile.text === undefined && !stateFile.missing) return [cannotRead(paths.proposalStates, stateFile.error)];
  const rows = stateRows(stateFile.text ?? "");
  const waiting: string[] = [];
  const failures: string[] = [];

  const addWaiting = (folder: string, keyPrefix: string, doneStates: readonly string[]) => {
    try {
      const keys = readdirSync(folder, { withFileTypes: true })
        .filter((entry) => !entry.isDirectory())
        .map((entry) => `${keyPrefix}/${entry.name}`)
        .sort(compareText);
      waiting.push(
        ...keys.filter((key) => {
          const states = rows.filter(({ id }) => id === key).map(({ state }) => state);
          return states.length === 0 || !states.every((state) => doneStates.includes(state));
        }),
      );
    } catch (error) {
      failures.push(cannotRead(folder, readErrorText(error)));
    }
  };

  const linkNames = () => {
    try {
      return readdirSync(paths.outsideSpecLinks).filter(isWholeNumberText).sort(compareText);
    } catch (error) {
      if (errnoCode(error) !== "ENOENT") failures.push(cannotRead(paths.outsideSpecLinks, readErrorText(error)));
      return [];
    }
  };

  addWaiting(paths.proposals, "proposals", DONE_OWN_STATES);
  for (const name of linkNames()) {
    addWaiting(join(paths.outsideSpecLinks, name), `../outside-spec/${name}`, DONE_OUTSIDE_STATES);
  }
  return [...(waiting.length === 0 ? [] : [`these proposal files wait: ${waiting.join(", ")}`]), ...failures];
}
