import { appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ageFile, writeFileWithParents } from "./temp.js";

// The text of a question state file without a row.
export const EMPTY_STATE_TABLE = "| Question ID | State |\n| --- | --- |\n";

// Writes the question file of a role folder and adds its row to the state table. The question file is one hour old, so
// a file that the test writes later is newer on each machine.
export function writeQuestion(roleFolder: string, id: string, text: string, state = "settled"): void {
  const questions = join(roleFolder, "questions");
  const question = join(questions, `${id}.md`);
  writeFileWithParents(question, text);
  ageFile(question, 60 * 60 * 1000);
  const states = join(questions, "question-states.md");
  if (!existsSync(states)) writeFileWithParents(states, EMPTY_STATE_TABLE);
  appendFileSync(states, `| ${id} | ${state} |\n`);
}
