import { hasMilestoneSlug, milestoneSlug } from "../issue-key/path-slug.js";
import type { IssueProvider } from "./provider.js";

// One milestone of an issue tracker.
export interface Milestone {
  title: string;
  state: "open" | "closed";
}

// Each open or closed milestone whose title has the milestone slug of initialName.
export async function matchingMilestones(
  provider: Pick<IssueProvider, "milestones">,
  project: string,
  initialName: string,
  env: NodeJS.ProcessEnv,
): Promise<Milestone[]> {
  const slug = milestoneSlug(initialName);
  return (await provider.milestones(project, env)).filter(({ title }) => hasMilestoneSlug(title, slug));
}

// The title and the state of each milestone, for an error text.
export function milestoneListText(milestones: readonly Milestone[]): string {
  return milestones.map(({ title, state }) => `${JSON.stringify(title)} (${state})`).join(", ");
}

// The exact title of the one open milestone whose title has the milestone slug of initialName, or undefined if none has
// it. A closed match and more than one match are errors, because tasker cannot know which milestone the user wants.
export async function findMilestone(
  provider: Pick<IssueProvider, "milestones">,
  project: string,
  initialName: string,
  env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
  const matches = await matchingMilestones(provider, project, initialName, env);
  if (matches.length > 1) {
    throw new Error(
      `more than one milestone has the slug ${milestoneSlug(initialName)}: ${milestoneListText(matches)}`,
    );
  }
  if (matches.length === 0) return undefined;
  const [{ title, state }] = matches;
  if (state === "closed") throw new Error(`the milestone ${JSON.stringify(title)} is closed`);
  return title;
}

// The title that findMilestone() gives. If no milestone matches, the function makes one with initialName as its title.
// It never changes a milestone that exists.
export async function findOrMakeMilestone(
  provider: Pick<IssueProvider, "milestones" | "createMilestone">,
  project: string,
  initialName: string,
  env: NodeJS.ProcessEnv,
): Promise<string> {
  const title = await findMilestone(provider, project, initialName, env);
  return title ?? (await provider.createMilestone(project, initialName, env)).title;
}
