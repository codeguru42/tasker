import type { Io } from "../cli.js";
import { openExistingPlannerStore, type PlannerStore, type TicketPlanner } from "../store/planner-store.js";
import { resolveRoleTarget, type RoleTarget } from "./role-start.js";
import { fail, orFail, orFailAsync } from "./shared.js";

export interface FoundTicketPlanner {
  target: RoleTarget;
  store: PlannerStore;
  found: TicketPlanner;
}

// Stops the command when no ticket planner has the slug. With no role database, the store is undefined.
export function ticketPlannerOrFail(
  io: Io,
  store: PlannerStore | undefined,
  { repoKey, slug }: Pick<RoleTarget, "repoKey" | "slug">,
): { store: PlannerStore; found: TicketPlanner } {
  const found = orFail(io, () => store?.findTicketPlanner(repoKey, slug));
  if (store === undefined || found === undefined) fail(io, `the milestone ${slug} has no ticket planner`);
  return { store, found };
}

// Finds the ticket planner with the slug of initialName and gives it to use(). The store stays open until use() ends.
// This function makes no role database.
export async function withTicketPlanner<T>(
  io: Io,
  initialName: string,
  { repo }: { repo?: string },
  use: (context: FoundTicketPlanner) => T | Promise<T>,
): Promise<T> {
  const target = await resolveRoleTarget(io, initialName, { repo });
  const store = await orFailAsync(io, () => openExistingPlannerStore(target.config, process.env));
  try {
    return await use({ target, ...ticketPlannerOrFail(io, store, target) });
  } finally {
    store?.close();
  }
}

// The name of a ticket planner in the output, for example: ticket planner 1 for codeguru42/tasker "M36"
export function ticketPlannerName({ runNumber, repoKey, initialName }: TicketPlanner): string {
  return `ticket planner ${runNumber} for ${repoKey} ${JSON.stringify(initialName)}`;
}
