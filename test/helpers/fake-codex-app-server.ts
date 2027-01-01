import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { shellQuote } from "../../src/shell-quote.js";
import { logLine, readArgLog, writeFakeCommand } from "./fake-commands.js";
import { useTempDir } from "./temp.js";

export interface FakeAppServerOptions {
  // The message of the error answer for a method.
  errors?: Record<string, string>;
  // The name or the ID that thread/read gives in place of the true one.
  readName?: string;
  readId?: string;
  // The fake ends at this method, before its answer.
  exitAt?: { method: string; code: number; stderr: string };
  // The fake gives no answer to this method.
  silentAt?: string;
  // The text that the fake prints on stderr at its start.
  warning?: string;
  // The fake sends two notifications before each answer.
  notifications?: boolean;
}

export interface AppServerMessage {
  id?: number;
  method: string;
  params?: Record<string, unknown>;
}

export interface FakeAppServer {
  // The folder of the fake codex. It holds no other program.
  binDir: string;
  // The env of the process with binDir alone as PATH.
  env: NodeJS.ProcessEnv;
  // The arguments of each start of the fake.
  calls: () => string[][];
  // The messages that the fake got, in their order.
  messages: () => AppServerMessage[];
}

// The program of the fake. process.argv holds the log, the options as JSON and then the arguments of codex.
const PROGRAM = `
import { appendFileSync, writeSync } from "node:fs";
import { createInterface } from "node:readline";

const [log, optionsText, ...args] = process.argv.slice(2);
const options = JSON.parse(optionsText);
if (args.join(" ") !== "app-server") {
  writeSync(2, "fake codex: unexpected arguments: " + args.join(" ") + "\\n");
  process.exit(2);
}

const names = new Map();
let ready = false;
const send = (message) => writeSync(1, JSON.stringify(message) + "\\n");

const results = {
  initialize: () => ({ userAgent: "fake" }),
  "thread/name/set": ({ threadId, name }) => {
    names.set(threadId, name);
    return {};
  },
  "thread/read": ({ threadId }) => ({
    thread: { id: options.readId ?? threadId, name: options.readName ?? names.get(threadId) ?? null },
  }),
};

function answerOf({ method, params }) {
  const refuse = (message) => ({ error: { code: -32600, message } });
  if (!ready && method !== "initialize") return refuse("Not initialized");
  if (options.errors?.[method] !== undefined) return refuse(options.errors[method]);
  if (results[method] === undefined) return refuse("unknown method " + method);
  ready = true;
  return { result: results[method](params) };
}

if (options.warning !== undefined) writeSync(2, options.warning);
for await (const line of createInterface({ input: process.stdin })) {
  appendFileSync(log, line + "\\n");
  const message = JSON.parse(line);
  if (options.exitAt?.method === message.method) {
    writeSync(2, options.exitAt.stderr);
    process.exit(options.exitAt.code);
  }
  if (message.id === undefined || options.silentAt === message.method) continue;
  const answer = answerOf(message);
  if (options.notifications) {
    send({ method: "remoteControl/status/changed", params: { status: "disabled" } });
    send({ method: "thread/name/updated", params: { threadId: "another-thread", threadName: "another name" } });
  }
  send({ id: message.id, ...answer });
}
`;

// A fake codex in a new temp folder (see useTempDir()). Its command app-server answers like the real one. Call it inside
// a test.
export function useFakeCodexAppServer(options: FakeAppServerOptions = {}): FakeAppServer {
  const dir = useTempDir("tasker-codex-app-server-");
  const binDir = join(dir, "bin");
  const program = join(dir, "app-server.mjs");
  const callLog = join(dir, "calls.log");
  const messageLog = join(dir, "messages.log");
  writeFileSync(program, PROGRAM);
  const start = [process.execPath, program, messageLog, JSON.stringify(options)].map(shellQuote).join(" ");
  writeFakeCommand(binDir, "codex", `${logLine(callLog)}\nexec ${start} "$@"`);
  return {
    binDir,
    env: { ...process.env, PATH: binDir },
    calls: () => readArgLog(callLog),
    messages: () =>
      (existsSync(messageLog) ? readFileSync(messageLog, "utf8") : "")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as AppServerMessage),
  };
}
