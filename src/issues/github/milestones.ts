import { z } from "zod";
import type { Milestone } from "../milestone.js";
import { runGh } from "./run.js";

// A field that tasker does not read passes, and the result leaves it out.
const milestoneShape = z.object({ title: z.string(), state: z.enum(["open", "closed"]) });

// The milestone that text holds as one JSON object, or undefined for each other text.
function parseMilestone(text: string): Milestone | undefined {
  try {
    return milestoneShape.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

// Each milestone of the project, open and closed. The --jq filter prints one JSON object for each milestone, on all
// pages.
export async function readGithubMilestones(
  project: string,
  account: string,
  env: NodeJS.ProcessEnv,
): Promise<Milestone[]> {
  const stdout = await runGh(
    [
      "api",
      `repos/${project}/milestones?state=all&per_page=100`,
      "--paginate",
      "--jq",
      ".[] | {title, state} | tojson",
    ],
    { account, env },
  );
  return stdout
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const milestone = parseMilestone(line);
      if (milestone === undefined) {
        throw new Error(
          `gh api gave bad output for the milestones of ${project}: a line is no JSON object with a title and a state`,
        );
      }
      return milestone;
    });
}

// Makes a milestone with only a title, and gives the milestone of the answer. GitHub makes it open. The title goes as a
// string (-f), because -F turns 123 or true into a number or a Boolean.
export async function createGithubMilestone(
  project: string,
  title: string,
  account: string,
  env: NodeJS.ProcessEnv,
): Promise<Milestone> {
  const stdout = await runGh(["api", "--method", "POST", `repos/${project}/milestones`, "-f", `title=${title}`], {
    account,
    env,
  });
  const milestone = parseMilestone(stdout);
  if (milestone === undefined) {
    throw new Error(`gh api gave bad output for the new milestone of ${project}: the fields do not match`);
  }
  return milestone;
}
