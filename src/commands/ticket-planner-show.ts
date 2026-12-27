import type { Io } from "../cli.js";
import { cannotRead, readTextFile } from "../read-text-file.js";
import { outsideSpecLinksDir, ticketPlannerRunLayout } from "../store/layout.js";
import { readProposalQueue } from "../store/proposal-queue.js";
import { fail, formatFields, oneLine, orFail, withFinalLineEnd } from "./shared.js";
import { ticketPlannerName, withTicketPlanner } from "./ticket-planner-lookup.js";

// The lines of the fields. A field with no value in the role database is none.
function fieldLines(fields: [string, string | number | null][]): string {
  return formatFields(fields.map(([field, value]) => [field, value ?? "none"]));
}

// Prints the data of the ticket planner and of all its sessions. It changes no row.
export async function showTicketPlanner(io: Io, initialName: string, { repo }: { repo?: string }): Promise<void> {
  await withTicketPlanner(io, initialName, { repo }, ({ store, found }) => {
    const sessions = orFail(io, () => store.ticketPlannerSessions(found.roleId));
    const role = fieldLines([
      ["repo", found.repoKey],
      ["milestone slug", found.milestoneSlug],
      ["initial name", found.initialName],
      ["run number", found.runNumber],
      ["state", found.ended ? "ended" : "open"],
      ...(found.ended ? [["kind of end", found.endKind] satisfies [string, string | null]] : []),
    ]);
    const sessionBlocks = sessions.map(({ tabId, paneId, reportPaneId, startedAt }, index) => {
      const current = index === sessions.length - 1 ? " (current)" : "";
      return (
        `session ${index + 1}${current}:\n` +
        fieldLines([
          ["  tab", tabId],
          ["  pane", paneId],
          ["  report pane", reportPaneId],
          ["  started", startedAt],
        ])
      );
    });
    io.stdout(role + (sessions.length === 0 ? fieldLines([["sessions", null]]) : sessionBlocks.join("")));
  });
}

// The text of the states that the state file gives for one file. It works out no state itself.
function statesText(states: readonly string[]): string {
  if (states.length === 0) return "no recorded state";
  return states.map((state) => (state === "" ? "(empty)" : state)).join(", ");
}

// Prints each own proposal file and each outside proposal of the ticket planner. It reads all files before it prints, so
// a failed read leaves stdout empty. It changes no file.
export async function showProposals(io: Io, initialName: string, { repo }: { repo?: string }): Promise<void> {
  await withTicketPlanner(io, initialName, { repo }, ({ target, found }) => {
    const { config, repoFolder, slug } = target;
    const { proposals, proposalStates } = ticketPlannerRunLayout(config.dataRoot, repoFolder, slug, found.runNumber);
    const outsideSpecLinks = outsideSpecLinksDir(config.dataRoot, repoFolder, slug);
    const queue = readProposalQueue({ proposals, proposalStates, outsideSpecLinks });

    // A missing proposals/ counts as an empty folder.
    const errors = queue.failures
      .filter(({ path, missing }) => !(missing && path === proposals))
      .map(({ path, error }) => cannotRead(path, error));
    const blocks: string[] = [];
    for (const [index, { path, states }] of queue.files.entries()) {
      const file = readTextFile(path);
      if (file.text === undefined) {
        errors.push(cannotRead(path, file.error));
        continue;
      }
      const head = `proposal file ${index + 1} of ${queue.files.length}: ${oneLine(path)}\nstate: ${statesText(states)}\n`;
      blocks.push(`${head}\n${withFinalLineEnd(file.text)}`);
    }

    if (errors.length > 0) fail(io, errors.map(oneLine).join("\n"));
    io.stdout(blocks.length === 0 ? `${ticketPlannerName(found)} has no proposal file\n` : blocks.join("\n"));
  });
}
