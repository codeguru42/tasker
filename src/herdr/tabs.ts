import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { isObject } from "../object.js";
import { errnoCode } from "../errno.js";
import { errorMessage } from "../error-message.js";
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

export async function renameHerdrTab(input: { tabId: string; label: string }): Promise<void> {
  await runHerdrCommand(["tab", "rename", input.tabId, input.label], "rename tab");
}

// Changes the herdr agent name of the session in the pane. The own name of the session stays the same.
export async function renameHerdrAgent(input: { paneId: string; agentName: string }): Promise<void> {
  await runHerdrCommand(["agent", "rename", input.paneId, input.agentName], "rename agent");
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

// Reads the tab once. tab is undefined when the answer holds no tab. args and result are for the error of a bad field.
async function readHerdrTab(tabId: string, stage: string) {
  const args = ["tab", "get", tabId];
  const result = await runHerdrCommand(args, stage);
  const payload = parseHerdrJson(result, args, stage);
  const root = isObject(payload.result) ? payload.result : undefined;
  return { args, result, tab: isObject(root?.tab) ? root.tab : undefined };
}

const isTabNotFound = (error: unknown) => error instanceof HerdrCommandError && error.code === "tab_not_found";

// The number of panes of the tab, or undefined when the tab is gone.
export async function herdrTabPaneCount(tabId: string): Promise<number | undefined> {
  const stage = "count tab panes";
  let read: Awaited<ReturnType<typeof readHerdrTab>>;
  try {
    read = await readHerdrTab(tabId, stage);
  } catch (error) {
    if (isTabNotFound(error)) return undefined;
    throw error;
  }
  const count = read.tab?.pane_count;
  if (typeof count !== "number") throw requiredFieldError(read.args, read.result, stage, "result.tab.pane_count");
  return count;
}

// Closes the tab with all its panes. A close can fail after herdr closed the tab, for example when a signal stops
// herdr. So after a failed close it reads the tab once, and a tab that is gone counts as closed.
export async function closeHerdrTab(tabId: string): Promise<void> {
  try {
    await runHerdrCommand(["tab", "close", tabId], "close tab");
  } catch (closeError) {
    try {
      await readHerdrTab(tabId, "read tab after failed close");
    } catch (readError) {
      if (isTabNotFound(readError)) return;
      throw new Error(`${errorMessage(closeError)}\n${errorMessage(readError)}`, { cause: readError });
    }
    throw closeError;
  }
}

// Closes the tab only when it has exactly one pane.
export async function closeHerdrTabWithOnePane(tabId: string): Promise<void> {
  const { args, result, tab } = await readHerdrTab(tabId, "check tab pane count");
  if (typeof tab?.pane_count !== "number" || tab.pane_count !== 1) {
    throw requiredFieldError(args, result, "check tab pane count", "result.tab.pane_count equal to 1");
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
