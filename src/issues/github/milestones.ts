import { runGh } from "./run.js";

// The value of a line that holds one JSON string, or undefined for each other line.
function jsonString(line: string): string | undefined {
  try {
    const value: unknown = JSON.parse(line);
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

// The title of each milestone of the project, open and closed. The --jq filter prints one JSON string for each title,
// on all pages.
export async function readGithubMilestoneTitles(
  project: string,
  account: string,
  env: NodeJS.ProcessEnv,
): Promise<string[]> {
  const stdout = await runGh(
    ["api", `repos/${project}/milestones?state=all&per_page=100`, "--paginate", "--jq", ".[].title | tojson"],
    { account, env },
  );
  return stdout
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const title = jsonString(line);
      if (title === undefined) {
        throw new Error(`gh api gave bad output for the milestones of ${project}: a line is no JSON string`);
      }
      return title;
    });
}
