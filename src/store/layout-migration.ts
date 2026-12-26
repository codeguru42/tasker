import type { DatabaseSync } from "node:sqlite";
import { errorMessage } from "../error-message.js";
import { checkMoves } from "./layout-check.js";
import { runMoves } from "./layout-moves.js";
import type { LayoutMove, LayoutStep, LayoutStepContext } from "./layout-steps.js";
import { explainBusyAsync } from "./sqlite.js";
import { immediateTransactionAsync } from "./transaction.js";

// The moves of the step. An error or a rejection of the step gets the number of the step.
async function callStep(step: LayoutStep, number: number, context: LayoutStepContext): Promise<LayoutMove[]> {
  try {
    return await step(context.config.dataRoot, context);
  } catch (error) {
    throw new Error(`step ${number} failed: ${errorMessage(error)}`, { cause: error });
  }
}

// Runs the first step that has no row and writes its row. It gives false when each step has a row.
async function runNextStep(
  db: DatabaseSync,
  context: LayoutStepContext,
  steps: readonly LayoutStep[],
): Promise<boolean> {
  const rows = db.prepare("SELECT number FROM layout_steps").all() as { number: number }[];
  const done = new Set(rows.map(({ number }) => number));
  const index = steps.findIndex((_step, i) => !done.has(i + 1));
  if (index === -1) return false;
  const number = index + 1;
  const { problems, moves } = checkMoves(await callStep(steps[index], number, context));
  if (problems.length > 0) throw new Error(problems.join("\n"));
  runMoves(moves);
  db.prepare("INSERT INTO layout_steps (number, ran_at) VALUES (?, ?)").run(number, new Date().toISOString());
  return true;
}

// Runs each layout step that has no row in the table layout_steps, in the order of the list. Each step has its own
// transaction, so a step that finished keeps its row when a later step fails. The transaction holds the write lock from
// the read of the table to the new row, also while a step waits, so at most one process at a time runs a step. An error
// stops the run.
export async function runLayoutMigration(
  db: DatabaseSync,
  context: LayoutStepContext,
  steps: readonly LayoutStep[],
): Promise<void> {
  while (await explainBusyAsync(() => immediateTransactionAsync(db, () => runNextStep(db, context, steps))));
}
