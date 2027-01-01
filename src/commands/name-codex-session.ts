import type { RegisterCommand } from "../cli.js";
import { codexThreadId, nameCodexThread } from "../assistant/codex/app-server.js";
import { loadConfig } from "../config/load.js";
import { errorMessage } from "../error-message.js";
import { roleDatabasePath } from "../store/layout.js";
import { openExistingPlannerStore } from "../store/planner-store.js";
import { fail, formatFields, orFailAsync } from "./shared.js";

const NOT_STORED =
  "The name is set and proved. The Codex ID is not stored. If the sandbox of Codex blocked the store, run this " +
  "command again through the automatic review. If not, or if it fails again, tell the user this error and go on " +
  "with the start.";

// Stores the Codex ID in the row of the session. It makes no role database.
async function storeCodexId(sessionId: string, codexId: string): Promise<void> {
  const config = loadConfig();
  const store = await openExistingPlannerStore(config, process.env);
  if (store === undefined) throw new Error(`the role database does not exist: ${roleDatabasePath(config.dataRoot)}`);
  try {
    store.setProviderSessionId(sessionId, codexId);
  } finally {
    store.close();
  }
}

export const nameCodexSession: RegisterCommand = (program, io) => {
  program
    .command("name-codex-session")
    .description(
      "Give the running Codex session its own name and prove the name. Run the command in the shell of the session",
    )
    .argument("<name>", "The own name of the session, for example spec-planner-m32")
    .option(
      "--session-id <id>",
      "The session ID that tasker made for the start. With it, the command also stores the Codex ID of the session",
    )
    .action(async (name: string, { sessionId }: { sessionId?: string }) => {
      if (name.trim() === "") fail(io, "the own name is empty or blank");
      const codexId = codexThreadId(process.env);
      if (codexId === undefined) fail(io, "CODEX_THREAD_ID is missing or blank");
      await orFailAsync(io, () => nameCodexThread({ threadId: codexId, name, env: process.env }));
      if (sessionId !== undefined) {
        await orFailAsync(
          io,
          () => storeCodexId(sessionId, codexId),
          (error) => `${errorMessage(error)}\n${NOT_STORED}`,
        );
      }
      io.stdout(
        formatFields([
          ["name", name],
          ["codex id", codexId],
        ]),
      );
    });
};
