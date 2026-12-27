import { errorMessage } from "../error-message.js";
import { HerdrCommandError } from "../herdr/command.js";
import { closeHerdrTab, herdrTabOfPane, herdrTabPaneCount } from "../herdr/tabs.js";
import type { PlannerStore } from "../store/planner-store.js";
import { oneLine } from "./shared.js";

// The checks and the close of a command that ends a role. Each check gives one line for each problem.

export function orchestratorProblems(store: PlannerStore, repoKey: string, slug: string): string[] {
  return store.findOrchestrator(repoKey, slug) === undefined
    ? [`no orchestrator started for the milestone ${slug}`]
    : [];
}

export function openSpecPlannerProblems(store: PlannerStore, repoKey: string, slug: string): string[] {
  const open = store.findOpenSpecPlanner(repoKey, slug);
  return open === undefined
    ? []
    : [`spec planner ${open.number} is open, initial name: ${JSON.stringify(open.initialName)}`];
}

// Whether the pane is in the tab now. A pane can move to another tab, and a pane that is gone is in no tab.
async function isPaneInTab(paneId: string, tabId: string): Promise<boolean> {
  try {
    return (await herdrTabOfPane(paneId)) === tabId;
  } catch (error) {
    if (error instanceof HerdrCommandError && error.code === "pane_not_found") return false;
    throw error;
  }
}

// The panes of the tab without the own pane of the role. A tab that is gone has no pane.
export async function otherPaneProblems(tabId: string, paneId: string | null): Promise<string[]> {
  const paneCount = await herdrTabPaneCount(tabId);
  if (paneCount === undefined) return [];
  const others = paneId !== null && (await isPaneInTab(paneId, tabId)) ? paneCount - 1 : paneCount;
  return others === 0 ? [] : [`the tab ${tabId} has ${others} other ${others === 1 ? "pane" : "panes"}`];
}

// Runs each check in its order, also after a problem. A thrown error becomes one line of the list.
export async function collectProblems(checks: readonly (() => string[] | Promise<string[]>)[]): Promise<string[]> {
  const problems: string[] = [];
  for (const check of checks) {
    try {
      problems.push(...(await check()));
    } catch (error) {
      problems.push(oneLine(errorMessage(error)));
    }
  }
  return problems;
}

// Writes the end mark and then closes the tab. The mark comes first, because the close can stop tasker when tasker runs
// in that tab. mark tells whether this call wrote the mark. After a failed close, unmark removes only such a mark, so
// an older mark stays.
export async function markAndCloseTab({
  tabId,
  mark,
  unmark,
}: {
  tabId: string;
  mark: () => boolean;
  unmark: () => void;
}): Promise<void> {
  const marked = mark();
  try {
    await closeHerdrTab(tabId);
  } catch (error) {
    const lines = [`cannot close the tab ${tabId}: ${oneLine(errorMessage(error))}`];
    try {
      if (marked) unmark();
    } catch (unmarkError) {
      lines.push(`cannot remove the end mark from the role database: ${oneLine(errorMessage(unmarkError))}`);
    }
    throw new Error(lines.join("\n"), { cause: error });
  }
}
