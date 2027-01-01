import { z } from "zod";
import { errorMessage } from "../../error-message.js";
import { CommandNotFoundError } from "../../process/run-child.js";
import { type LineChild, withLineChild } from "../../process/run-line-child.js";
import { readVersion } from "../../version.js";

// The Codex ID of the session whose shell has this env. It gives undefined for a missing or blank value.
export function codexThreadId(env: NodeJS.ProcessEnv): string | undefined {
  const id = env.CODEX_THREAD_ID;
  return id === undefined || id.trim() === "" ? undefined : id;
}

// A message of the app server. A notification has no id. A request of the app server has an id and a method.
const MessageSchema = z.object({
  id: z.unknown().optional(),
  method: z.string().optional(),
  result: z.unknown().optional(),
  error: z.object({ message: z.string() }).optional(),
});

const ThreadReadSchema = z.object({ thread: z.object({ id: z.string(), name: z.string().nullish() }) });

// Gives the function that sends one request and waits for the result of its answer. It skips each other message.
function requester(child: LineChild) {
  let lastId = 0;

  async function resultOf(id: number): Promise<unknown> {
    for (;;) {
      const message = MessageSchema.parse(JSON.parse(await child.readLine()));
      if (message.id !== id || message.method !== undefined) continue;
      if (message.error !== undefined) throw new Error(message.error.message);
      return message.result;
    }
  }

  return async <T>(method: string, params: object, schema: z.ZodType<T>): Promise<T> => {
    const id = ++lastId;
    child.writeLine(JSON.stringify({ id, method, params }));
    try {
      return schema.parse(await resultOf(id));
    } catch (error) {
      if (error instanceof CommandNotFoundError) throw error;
      const message = error instanceof z.ZodError ? z.prettifyError(error) : errorMessage(error);
      throw new Error(`codex app-server: ${method} failed: ${message}`, { cause: error });
    }
  };
}

// Gives the thread its name through codex app-server. Then it reads the thread and rejects if Codex does not give
// exactly this ID and this name. The app server gets env unchanged, so it uses the same Codex home as the session.
export async function nameCodexThread({
  threadId,
  name,
  env,
  timeoutMs = 30_000,
}: {
  threadId: string;
  name: string;
  env: NodeJS.ProcessEnv;
  timeoutMs?: number;
}): Promise<void> {
  const { thread } = await withLineChild("codex", ["app-server"], { env, timeoutMs }, async (child) => {
    const request = requester(child);
    const clientInfo = { name: "tasker", title: "tasker", version: readVersion() };
    await request("initialize", { clientInfo }, z.unknown());
    child.writeLine(JSON.stringify({ method: "initialized" }));
    await request("thread/name/set", { threadId, name }, z.unknown());
    return request("thread/read", { threadId, includeTurns: false }, ThreadReadSchema);
  });
  if (thread.id !== threadId) {
    throw new Error(`Codex gives the session ${JSON.stringify(thread.id)}, not ${JSON.stringify(threadId)}`);
  }
  if (thread.name !== name) {
    throw new Error(
      `Codex gives the name ${JSON.stringify(thread.name ?? null)} for the session ${threadId}, not ${JSON.stringify(name)}`,
    );
  }
}
