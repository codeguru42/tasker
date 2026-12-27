import { cannotRead, readTextFile } from "../read-text-file.js";
import { readProposalQueue, type ProposalPaths } from "./proposal-queue.js";
import { questionIdsWithState } from "./question-states.js";

// The states in which a proposal file does not wait. The files behind an outside link have their own states.
const DONE_OWN_STATES: readonly string[] = ["ended", "in spec"];
const DONE_OUTSIDE_STATES: readonly string[] = ["duplicate", "in spec", "posted", "dropped"];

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
export function proposalProblems(paths: ProposalPaths): string[] {
  const { files, failures } = readProposalQueue(paths);
  const waiting = files
    .filter(({ outside, states }) => {
      const doneStates = outside ? DONE_OUTSIDE_STATES : DONE_OWN_STATES;
      return states.length === 0 || !states.every((state) => doneStates.includes(state));
    })
    .map(({ key }) => key);
  return [
    ...(waiting.length === 0 ? [] : [`these proposal files wait: ${waiting.join(", ")}`]),
    ...failures.map(({ path, error }) => cannotRead(path, error)),
  ];
}
