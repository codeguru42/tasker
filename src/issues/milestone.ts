import { hasMilestoneSlug, milestoneSlug } from "../issue-key/path-slug.js";
import type { IssueProvider } from "./provider.js";

// One milestone of an issue tracker.
export interface Milestone {
  title: string;
  state: "open" | "closed";
}

// The exact title of the milestone whose title has the milestone slug of initialName. If no milestone has it, the
// function makes one with initialName as its title. It never changes a milestone that exists. A closed match and more
// than one match are errors, because tasker cannot know which milestone the user wants.
export async function findOrMakeMilestone(
  provider: Pick<IssueProvider, "milestones" | "createMilestone">,
  project: string,
  initialName: string,
  env: NodeJS.ProcessEnv,
): Promise<string> {
  const slug = milestoneSlug(initialName);
  const matches = (await provider.milestones(project, env)).filter(({ title }) => hasMilestoneSlug(title, slug));
  if (matches.length > 1) {
    const list = matches.map(({ title, state }) => `${JSON.stringify(title)} (${state})`).join(", ");
    throw new Error(`more than one milestone has the slug ${slug}: ${list}`);
  }
  if (matches.length === 0) return (await provider.createMilestone(project, initialName, env)).title;
  const [{ title, state }] = matches;
  if (state === "closed") throw new Error(`the milestone ${JSON.stringify(title)} is closed`);
  return title;
}
