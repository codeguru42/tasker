import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { isObject } from "../object.js";
import { errnoCode } from "../errno.js";
import {
  buildHerdrAgentStartArgs,
  HerdrCommandError,
  makeHerdrTabStartError,
  parseHerdrJson,
  requiredFieldError,
  requiredString,
  runHerdrCommand,
} from "./command.js";

export interface HerdrTab {
  tabId: string;
  paneId: string;
}

export async function openHerdrTab(input: { workspaceId: string; cwd: string; label: string }): Promise<HerdrTab> {
  const args = [
    "tab",
    "create",
    "--workspace",
    input.workspaceId,
    "--cwd",
    input.cwd,
    "--label",
    input.label,
    "--no-focus",
  ];
  const result = await runHerdrCommand(args, "open tab");
  const payload = parseHerdrJson(result, args, "open tab");
  const root = isObject(payload.result) ? payload.result : undefined;
  const tab = isObject(root?.tab) ? root.tab : undefined;
  const pane = isObject(root?.root_pane) ? root.root_pane : undefined;
  const tabId = requiredString(tab?.tab_id, "result.tab.tab_id", args, result, "open tab");
  const paneId = requiredString(pane?.pane_id, "result.root_pane.pane_id", args, result, "open tab");
  return { tabId, paneId };
}

// Gives the ID of the tab that holds the pane now. A pane can move to another tab.
export async function herdrTabOfPane(paneId: string): Promise<string> {
  const args = ["pane", "get", paneId];
  const result = await runHerdrCommand(args, "read tab of pane");
  const payload = parseHerdrJson(result, args, "read tab of pane");
  const root = isObject(payload.result) ? payload.result : undefined;
  const pane = isObject(root?.pane) ? root.pane : undefined;
  return requiredString(pane?.tab_id, "result.pane.tab_id", args, result, "read tab of pane");
}

export interface HerdrStartInput {
  agentName: string;
  kind: string;
  paneId: string;
  args: readonly string[];
  prompt: string;
}

// Starts a session in the pane. After a start error, it throws a HerdrCommandError and runs no other herdr command.
export async function startHerdrSession(input: HerdrStartInput): Promise<void> {
  const args = buildHerdrAgentStartArgs(input);
  const result = await runHerdrCommand(args, "start session", { allowFailure: true, textArgument: true });
  if (result.code !== 0) throw makeHerdrTabStartError(args, "start session", result);
}

export type HerdrStartResult =
  { status: "started" } | { status: "known-error"; code: string; error: string; screen: string };

// Starts a session and reads the screen of the pane after a known start error. Only start-tab.js uses it. A start
// command must not use it, because a start command reads no pane.
export async function startHerdrSessionWithScreen(input: HerdrStartInput): Promise<HerdrStartResult> {
  try {
    await startHerdrSession(input);
    return { status: "started" };
  } catch (error) {
    const details = error instanceof HerdrCommandError ? error.details : undefined;
    if (details?.code !== "agent_name_not_found" && details?.code !== "timeout") throw error;
    const screen = await runHerdrCommand(["pane", "read", input.paneId], "read screen after start error");
    return { status: "known-error", code: details.code, error: details.message, screen: screen.stdout };
  }
}

function preconditionError(stage: string, command: string, message: string): HerdrCommandError {
  return new HerdrCommandError({
    command,
    code: "invalid_input",
    stage,
    stdout: "",
    stderr: "",
    exitCode: null,
    signal: null,
    message,
  });
}

// Closes the tab only when it has exactly one pane.
export async function closeHerdrTabWithOnePane(tabId: string): Promise<void> {
  const getArgs = ["tab", "get", tabId];
  const getResult = await runHerdrCommand(getArgs, "check tab pane count");
  const tabGet = parseHerdrJson(getResult, getArgs, "check tab pane count");
  const tabRoot = isObject(tabGet.result) ? tabGet.result : undefined;
  const tab = isObject(tabRoot?.tab) ? tabRoot.tab : undefined;
  if (typeof tab?.pane_count !== "number" || tab.pane_count !== 1) {
    throw requiredFieldError(getArgs, getResult, "check tab pane count", "result.tab.pane_count equal to 1");
  }

  await runHerdrCommand(["tab", "close", tabId], "close own tab");
}

export async function closeOwnHerdrTab(input: {
  ownName: string;
  tabId: string | undefined;
  paneId: string | undefined;
}): Promise<void> {
  if (!input.ownName.trim() || !input.tabId?.trim() || !input.paneId?.trim()) {
    throw preconditionError("close own tab", "herdr agent list", "own name, tab ID, and pane ID are required");
  }
  const listArgs = ["agent", "list"];
  const listResult = await runHerdrCommand(listArgs, "check own session identity");
  const list = parseHerdrJson(listResult, listArgs, "check own session identity");
  const agents = isObject(list.result) ? list.result.agents : undefined;
  if (!Array.isArray(agents)) {
    throw requiredFieldError(listArgs, listResult, "check own session identity", "result.agents");
  }
  const agentRows = agents as unknown[];
  const matches = agentRows.filter((item) => isObject(item) && item.terminal_title_stripped === input.ownName);
  if (matches.length !== 1)
    throw requiredFieldError(
      listArgs,
      listResult,
      "check own session identity",
      "one matching terminal_title_stripped row",
    );
  const row = matches[0];
  if (!isObject(row)) throw requiredFieldError(listArgs, listResult, "check own session identity", "agent row");
  if (row.tab_id !== input.tabId || row.pane_id !== input.paneId) {
    throw requiredFieldError(listArgs, listResult, "check own session identity", "matching tab_id and pane_id");
  }

  await closeHerdrTabWithOnePane(input.tabId);
}

type NameRead = { status: "done" } | { status: "pending" };

async function readName(input: { paneId: string; expectedName: string }): Promise<NameRead> {
  const args = ["agent", "list"];
  const result = await runHerdrCommand(args, "read session name");
  const payload = parseHerdrJson(result, args, "read session name");
  const agents = isObject(payload.result) ? payload.result.agents : undefined;
  if (!Array.isArray(agents)) throw requiredFieldError(args, result, "read session name", "result.agents");
  const agentRows = agents as unknown[];
  const row = agentRows.find((agent) => isObject(agent) && agent.pane_id === input.paneId);
  const session = isObject(row) && isObject(row.agent_session) ? row.agent_session : undefined;
  const sessionPath = session?.value;
  if (typeof sessionPath !== "string" || !sessionPath.trim()) return { status: "pending" };

  let sessionRecord: Record<string, unknown> | undefined;
  let readError: unknown;
  const stream = createReadStream(sessionPath, { encoding: "utf8" });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const item of lines) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(item) as unknown;
      } catch {
        continue;
      }
      if (isObject(parsed) && parsed.type === "session_info") {
        sessionRecord = parsed;
        break;
      }
    }
  } catch (error) {
    readError = error;
  } finally {
    lines.close();
    stream.destroy();
  }
  if (readError !== undefined) {
    if (errnoCode(readError) === "ENOENT") return { status: "pending" };
    const message =
      readError instanceof Error ? readError.message : typeof readError === "string" ? readError : "unknown read error";
    throw preconditionError("read session name", `read ${sessionPath}`, message);
  }
  if (sessionRecord === undefined) return { status: "pending" };
  const name = sessionRecord.name;
  if (typeof name !== "string" || !name.trim()) {
    throw preconditionError("read session name", `read ${sessionPath}`, "session_info.name is missing or invalid");
  }
  if (name !== input.expectedName) {
    throw preconditionError(
      "read session name",
      `read ${sessionPath}`,
      `expected ${input.expectedName}, found ${name}`,
    );
  }
  return { status: "done" };
}

export async function waitForHerdrSessionName(input: {
  paneId: string;
  expectedName: string;
  deadlineAt: number;
}): Promise<void> {
  if (!input.paneId.trim() || !input.expectedName.trim() || !Number.isFinite(input.deadlineAt)) {
    throw preconditionError(
      "wait for session name",
      "herdr agent list",
      "pane ID, expected name, and deadline are required",
    );
  }
  const deadlineError = () =>
    preconditionError(
      "wait for session name",
      "herdr agent list",
      "the session name did not appear before the deadline",
    );
  while (true) {
    if (Date.now() >= input.deadlineAt) throw deadlineError();
    const result = await readName(input);
    const now = Date.now();
    if (now >= input.deadlineAt) throw deadlineError();
    if (result.status === "done") return;
    const remaining = input.deadlineAt - now;
    await new Promise((resolve) => setTimeout(resolve, Math.min(15_000, remaining)));
  }
}
