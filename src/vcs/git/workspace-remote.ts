import { runGit } from "./run.js";

// Reads the origin URL from a working folder. It makes no remote call.
export async function readWorkspaceRemoteUrl(input: { path: string; env: NodeJS.ProcessEnv }): Promise<string> {
  const remote = (await runGit(["remote", "get-url", "origin"], { cwd: input.path, env: input.env })).replace(
    /\r?\n$/,
    "",
  );
  if (remote === "") throw new Error("git remote get-url origin returned an empty URL");
  return remote;
}
