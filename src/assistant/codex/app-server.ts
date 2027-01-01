// The Codex ID of the session whose shell has this env. It gives undefined for a missing or blank value.
export const codexThreadId: (env: NodeJS.ProcessEnv) => string | undefined = () => {
  throw new Error("not implemented");
};

// Gives the thread its name through codex app-server. Then it reads the thread and rejects if Codex does not give
// exactly this ID and this name. timeoutMs is 30000 by default.
export const nameCodexThread: (input: {
  threadId: string;
  name: string;
  env: NodeJS.ProcessEnv;
  timeoutMs?: number;
}) => Promise<void> = () => {
  throw new Error("not implemented");
};
