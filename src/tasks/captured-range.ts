import type { ReviewRange, VcsContext, VcsProvider } from "../vcs/provider.js";

// The captured range of a task: the full commit ID of the base and of the branch tip. The tip is read first, then
// both revisions are resolved to commit objects.
export async function capturedRange(
  vcs: VcsProvider,
  ctx: VcsContext,
  o: { baseRef: string; branch: string },
): Promise<ReviewRange> {
  const tipRefRevision = await vcs.taskRefRevision(ctx, { taskRef: o.branch });
  const baseRevision = await vcs.resolveCommitRevision(ctx, { revision: o.baseRef });
  const tipRevision = await vcs.resolveCommitRevision(ctx, { revision: tipRefRevision });
  return { baseRevision, tipRevision };
}
