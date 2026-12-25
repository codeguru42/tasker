import type { Landing } from "../provider.js";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function fetchLanding(_o: {
  clone: string;
  env: NodeJS.ProcessEnv;
  sshKey: string | undefined;
  branch: string;
  base: string;
}): Promise<Landing> {
  throw new Error("fetchLanding is not implemented");
}
