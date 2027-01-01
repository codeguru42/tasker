import { runChild, type ChildResult } from "../process/run-child.js";
import { isObject } from "../object.js";
import {
  HerdrCommandError,
  buildHerdrAgentStartArgs,
  commandText,
  herdrErrorDetails,
  makeHerdrError,
  makeHerdrTabStartError,
  parseHerdrJson,
  requiredFieldError,
  requiredString,
  runHerdrCommand,
  type HerdrCommandReportItem,
  type HerdrSessionReadReport,
} from "./command.js";

export type JudgeFirstReply = (observation: { paneId: string; attempt: number; screen: string }) => Promise<boolean>;

export interface FirstReplyProof {
  attempt: number;
  screen: string;
}

export interface HerdrCommandReport {
  commands: HerdrCommandReportItem[];
  startError?: { code: string; message: string; command: string };
  oldSessionValue?: string;
  newSessionValue?: string;
  readsAfterClear?: HerdrSessionReadReport[];
}

export interface QuestionPaneOpenResult {
  paneId: string;
  proof: FirstReplyProof;
  report: HerdrCommandReport;
}

export interface QuestionPaneReuseResult {
  paneId: string;
  proof: FirstReplyProof;
  report: HerdrCommandReport;
}

function failureFromError(
  error: unknown,
  report: HerdrCommandReport,
  input: { stage?: string; paneId?: string },
): HerdrCommandError {
  const source = error instanceof HerdrCommandError ? error : undefined;
  return new HerdrCommandError({
    command: source?.command ?? "question-pane operation",
    code: source?.code ?? "unknown",
    stage: input.stage ?? source?.stage ?? "question-pane operation",
    stdout: source?.stdout ?? "",
    stderr: source?.stderr ?? (error instanceof Error ? error.message : String(error)),
    exitCode: source?.exitCode ?? null,
    signal: source?.signal ?? null,
    message: source?.message ?? String(error),
    paneId: input.paneId,
    commandResults: [...report.commands],
    startError: report.startError,
    oldSessionValue: report.oldSessionValue,
    newSessionValue: report.newSessionValue,
    readsAfterClear: report.readsAfterClear === undefined ? undefined : [...report.readsAfterClear],
  });
}

async function herdrStep(
  args: readonly string[],
  stage: string,
  report: HerdrCommandReport,
  options: { allowFailure?: boolean; textArgument?: boolean | number } = {},
): Promise<ChildResult> {
  try {
    const result = await runHerdrCommand(args, stage, options);
    report.commands.push({
      command: commandText(args, options.textArgument),
      stage,
      exitCode: result.code,
      signal: result.signal,
      stdout: result.stdout,
      stderr: result.stderr,
    });
    return result;
  } catch (error) {
    if (error instanceof HerdrCommandError) {
      report.commands.push({
        command: error.command,
        stage: error.stage,
        exitCode: error.exitCode,
        signal: error.signal,
        stdout: error.stdout,
        stderr: error.stderr,
      });
    }
    throw error;
  }
}

async function waitFor(seconds: 1 | 10, stage: string, report: HerdrCommandReport, paneId: string): Promise<void> {
  const args = ["20", "bash", "-c", `sleep ${seconds}`];
  const command = `timeout ${args.join(" ")}`;
  try {
    const result = await runChild("timeout", args, { env: process.env });
    report.commands.push({
      command,
      stage,
      exitCode: result.code,
      signal: result.signal,
      stdout: result.stdout,
      stderr: result.stderr,
    });
    if (result.code !== 0) {
      throw new HerdrCommandError({
        command,
        code: "unknown",
        stage,
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.code,
        signal: result.signal,
        message: result.stderr.trim() || `wait exited with ${String(result.code)}`,
        paneId,
        commandResults: [...report.commands],
      });
    }
  } catch (error) {
    if (error instanceof HerdrCommandError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    const result = { command, stage, exitCode: null, signal: null, stdout: "", stderr: message } as const;
    report.commands.push(result);
    throw new HerdrCommandError({
      ...result,
      code: "unknown",
      message,
      paneId,
      commandResults: [...report.commands],
    });
  }
}

function paneIdFromSplit(result: ChildResult, args: readonly string[]): string {
  const root = parseHerdrJson(result, args, "split question pane");
  const resultObject = isObject(root.result) ? root.result : undefined;
  const pane = isObject(resultObject?.pane) ? resultObject.pane : undefined;
  return requiredString(pane?.pane_id, "result.pane.pane_id", args, result, "split question pane");
}

async function sendTextAndEnter(
  paneId: string,
  text: string,
  report: HerdrCommandReport,
  stage: string,
): Promise<void> {
  const textArgs = ["pane", "send-text", paneId, text];
  await herdrStep(textArgs, `${stage}: send text`, report, { textArgument: true });
  await waitFor(1, `${stage}: wait before enter`, report, paneId);
  await herdrStep(["pane", "send-keys", paneId, "enter"], `${stage}: press enter`, report);
}

async function proveFirstReply(
  paneId: string,
  report: HerdrCommandReport,
  judge: JudgeFirstReply,
): Promise<FirstReplyProof> {
  const args = ["pane", "read", paneId];
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const result = await herdrStep(args, `read screen for first-reply proof ${attempt}`, report);
    try {
      if (await judge({ paneId, attempt, screen: result.stdout })) return { attempt, screen: result.stdout };
    } catch (error) {
      throw failureFromError(error, report, { stage: `judge first-reply screen ${attempt}`, paneId });
    }
    if (attempt < 6) await waitFor(10, `first-reply proof wait ${attempt}`, report, paneId);
  }
  throw new HerdrCommandError({
    command: commandText(args),
    code: "first_reply_not_proved",
    stage: "first-reply screen proof",
    stdout: report.commands.at(-1)?.stdout ?? "",
    stderr: report.commands.at(-1)?.stderr ?? "",
    exitCode: 0,
    signal: null,
    message: "the caller did not confirm a first reply after six screen reads",
    paneId,
    commandResults: [...report.commands],
  });
}

function startFailure(error: HerdrCommandError): { code: string; message: string; command: string } {
  return {
    code: error.details?.code ?? error.code,
    message: error.details?.message ?? error.message,
    command: error.command,
  };
}

// The codes of the start errors after which a codex session can run in the pane.
const CODEX_CAN_RUN_CODES: readonly string[] = ["timeout", "agent_name_not_found"];

// Makes sure that a codex session runs in the pane after a start error. It throws if herdr finds no agent there, and
// after each other start error.
async function findCodexSession(
  paneId: string,
  startError: HerdrCommandError,
  report: HerdrCommandReport,
): Promise<void> {
  if (!CODEX_CAN_RUN_CODES.includes(startError.code)) throw startError;
  await herdrStep(["agent", "get", paneId], "find question session", report);
}

export async function openHerdrQuestionPane(
  input: {
    ownerPaneId: string;
    cwd: string;
    agentName: string;
    kind: string;
    args: readonly string[];
    prompt: string;
  },
  judge: JudgeFirstReply,
): Promise<QuestionPaneOpenResult> {
  const report: HerdrCommandReport = { commands: [] };
  let paneId: string | undefined;
  try {
    const splitArgs = ["pane", "split", input.ownerPaneId, "--direction", "right", "--cwd", input.cwd];
    const split = await herdrStep(splitArgs, "split question pane", report);
    paneId = paneIdFromSplit(split, splitArgs);
    const startArgs = buildHerdrAgentStartArgs({ ...input, paneId });
    const started = await herdrStep(startArgs, "start question session", report, {
      allowFailure: true,
      textArgument: true,
    });
    if (started.code !== 0) {
      const startError = makeHerdrTabStartError(startArgs, "start question session", started);
      report.startError = startFailure(startError);
      if (input.kind === "codex") await findCodexSession(paneId, startError, report);
    }
    const proof = await proveFirstReply(paneId, report, judge);
    return { paneId, proof, report };
  } catch (error) {
    throw failureFromError(error, report, { paneId });
  }
}

interface AgentDetails {
  status: string;
  sessionValue?: string;
}

function agentDetails(result: ChildResult, args: readonly string[], stage: string, paneId: string): AgentDetails {
  const root = parseHerdrJson(result, args, stage);
  const resultObject = isObject(root.result) ? root.result : undefined;
  const agent = isObject(resultObject?.agent) ? resultObject.agent : undefined;
  if (!agent) throw requiredFieldError(args, result, stage, "result.agent", paneId);
  const status = requiredString(agent.agent_status, "result.agent.agent_status", args, result, stage);
  if ("agent_session" in agent && !isObject(agent.agent_session)) {
    throw requiredFieldError(args, result, stage, "result.agent.agent_session", paneId);
  }
  const session = isObject(agent.agent_session) ? agent.agent_session : undefined;
  if (session && "value" in session && typeof session.value !== "string") {
    throw requiredFieldError(args, result, stage, "result.agent.agent_session.value", paneId);
  }
  const sessionValue = session?.value;
  return { status, sessionValue: typeof sessionValue === "string" && sessionValue.trim() ? sessionValue : undefined };
}

function blockedAgentError(
  result: ChildResult,
  args: readonly string[],
  stage: string,
  paneId: string,
): HerdrCommandError {
  return new HerdrCommandError({
    command: commandText(args),
    code: "agent_blocked",
    stage,
    stdout: result.stdout,
    stderr: result.stderr,
    exitCode: result.code,
    signal: result.signal,
    message: "the question session is blocked",
    paneId,
  });
}

function requireReadyStatus(
  status: string,
  result: ChildResult,
  args: readonly string[],
  stage: string,
  paneId: string,
): void {
  if (status === "blocked") throw blockedAgentError(result, args, stage, paneId);
  if (status !== "idle" && status !== "done") {
    throw requiredFieldError(args, result, stage, "result.agent.agent_status equal to idle or done", paneId);
  }
}

export async function reuseHerdrQuestionPane(
  input: { paneId: string; prompt: string },
  judge: JudgeFirstReply,
): Promise<QuestionPaneReuseResult> {
  const report: HerdrCommandReport = { commands: [], readsAfterClear: [] };
  try {
    const waitArgs = ["agent", "wait", input.paneId, "--timeout", "600000"];
    const waited = await herdrStep(waitArgs, "wait for question session", report);
    const waitedAgent = agentDetails(waited, waitArgs, "wait for question session", input.paneId);
    requireReadyStatus(waitedAgent.status, waited, waitArgs, "wait for question session", input.paneId);

    const getArgs = ["agent", "get", input.paneId];
    const oldResult = await herdrStep(getArgs, "read old question session", report);
    const oldAgent = agentDetails(oldResult, getArgs, "read old question session", input.paneId);
    report.oldSessionValue = requiredString(
      oldAgent.sessionValue,
      "result.agent.agent_session.value",
      getArgs,
      oldResult,
      "read old question session",
    );
    requireReadyStatus(oldAgent.status, oldResult, getArgs, "read old question session", input.paneId);

    await sendTextAndEnter(input.paneId, "/clear", report, "clear old question session");
    let newSessionValue: string | undefined;
    let sawNewSessionValue = false;
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      if (attempt > 1) await waitFor(10, `read new question session ${attempt} wait`, report, input.paneId);
      const result = await herdrStep(getArgs, `read new question session ${attempt}`, report);
      const agent = agentDetails(result, getArgs, `read new question session ${attempt}`, input.paneId);
      const sessionValue = agent.sessionValue;
      report.readsAfterClear?.push({ attempt, sessionValue, status: agent.status });
      if (sessionValue !== undefined && sessionValue !== report.oldSessionValue) sawNewSessionValue = true;
      if (agent.status === "blocked") {
        throw blockedAgentError(result, getArgs, `read new question session ${attempt}`, input.paneId);
      }
      if (
        sessionValue !== undefined &&
        sessionValue !== report.oldSessionValue &&
        (agent.status === "idle" || agent.status === "done")
      ) {
        newSessionValue = sessionValue;
        break;
      }
    }
    if (!newSessionValue) {
      const reads = report.readsAfterClear ?? [];
      const message = sawNewSessionValue
        ? `a new session value appeared with status ${reads
            .filter((read) => read.sessionValue !== undefined && read.sessionValue !== report.oldSessionValue)
            .map((read) => read.status)
            .join(", ")}, but no ready session appeared after six reads`
        : `no new session value appeared after six reads; reads had no session value and the old session value`;
      throw new HerdrCommandError({
        command: commandText(getArgs),
        code: sawNewSessionValue ? "session_not_ready" : "session_not_changed",
        stage: "wait for cleared session",
        stdout: report.commands.at(-1)?.stdout ?? "",
        stderr: report.commands.at(-1)?.stderr ?? "",
        exitCode: 0,
        signal: null,
        message,
        paneId: input.paneId,
      });
    }
    report.newSessionValue = newSessionValue;
    await sendTextAndEnter(input.paneId, input.prompt.replace(/\r\n|\r|\n/g, " "), report, "send reuse prompt");
    const proof = await proveFirstReply(input.paneId, report, judge);
    return { paneId: input.paneId, proof, report };
  } catch (error) {
    throw failureFromError(error, report, { paneId: input.paneId });
  }
}

export async function sendHerdrPaneMessage(input: { paneId: string; text: string }): Promise<void> {
  const report: HerdrCommandReport = { commands: [] };
  try {
    await sendTextAndEnter(input.paneId, input.text, report, "send pane message");
  } catch (error) {
    throw failureFromError(error, report, { paneId: input.paneId });
  }
}

export async function closeHerdrQuestionPane(paneId: string): Promise<void> {
  const args = ["pane", "close", paneId];
  const result = await runHerdrCommand(args, "close question pane", { allowFailure: true });
  if (result.code === 0) return;
  if (herdrErrorDetails(result)?.code === "pane_not_found") return;
  throw makeHerdrError(args, "close question pane", result);
}

export async function showHerdrQuestionNotification(input: { title: string }): Promise<void> {
  await runHerdrCommand(["notification", "show", input.title, "--sound", "request"], "show question notification", {
    textArgument: 2,
  });
}
