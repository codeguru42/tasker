import type { Io } from "../cli.js";
import { formatFields, orFail } from "./shared.js";
import { withTicketPlanner } from "./ticket-planner-lookup.js";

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
