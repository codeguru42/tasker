import { runChild, type ChildResult } from "../process/run-child.js";
import { isObject } from "../object.js";

export interface HerdrErrorDetails {
  code: string;
  message: string;
}

export interface HerdrCommandReportItem {
  command: string;
  stage: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
}

export interface HerdrSessionReadReport {
  attempt: number;
  sessionValue?: string;
  status: string;
}

export class HerdrCommandError extends Error {
  readonly command: string;
  readonly code: string;
  readonly stage: string;
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly paneId?: string;
  readonly tabId?: string;
  readonly commandResults?: readonly HerdrCommandReportItem[];
  readonly startError?: HerdrErrorDetails & { command: string };
  readonly oldSessionValue?: string;
  readonly newSessionValue?: string;
  readonly readsAfterClear?: readonly HerdrSessionReadReport[];
  readonly screen?: string;
  readonly details?: HerdrErrorDetails;

  constructor(input: {
    command: string;
    code: string;
    stage: string;
    stdout: string;
    stderr: string;
    exitCode: number | null;
    signal: NodeJS.Signals | null;
    message: string;
    paneId?: string;
    tabId?: string;
    commandResults?: readonly HerdrCommandReportItem[];
    startError?: HerdrErrorDetails & { command: string };
    oldSessionValue?: string;
    newSessionValue?: string;
    readsAfterClear?: readonly HerdrSessionReadReport[];
    screen?: string;
    details?: HerdrErrorDetails;
  }) {
    super(`${input.stage}: herdr ${input.command} failed (${input.code}): ${input.message}`);
    this.name = "HerdrCommandError";
    this.command = input.command;
    this.code = input.code;
    this.stage = input.stage;
    this.stdout = input.stdout;
    this.stderr = input.stderr;
    this.exitCode = input.exitCode;
    this.signal = input.signal;
    this.paneId = input.paneId;
    this.tabId = input.tabId;
    this.commandResults = input.commandResults;
    this.startError = input.startError;
    this.oldSessionValue = input.oldSessionValue;
    this.newSessionValue = input.newSessionValue;
    this.readsAfterClear = input.readsAfterClear;
    this.screen = input.screen;
    this.details = input.details;
  }
}

// True when the error of a session start proves that no session runs. herdr refuses a taken agent name before it starts an
// agent. Each other error can come after the start, so a session can run.
export function provesNoSession(error: unknown): boolean {
  return error instanceof HerdrCommandError && error.code === "agent_name_taken";
}

function errorFromText(text: string): HerdrErrorDetails | undefined {
  try {
    const value: unknown = JSON.parse(text);
    if (!isObject(value)) return undefined;
    const nested = isObject(value.error) ? value.error : value;
    if (typeof nested.code !== "string" || nested.code.trim() === "") return undefined;
    return {
      code: nested.code,
      message: typeof nested.message === "string" ? nested.message : text.trim(),
    };
  } catch {
    return undefined;
  }
}

export function herdrErrorDetails(result: Pick<ChildResult, "stdout" | "stderr">): HerdrErrorDetails | undefined {
  return errorFromText(result.stderr) ?? errorFromText(result.stdout);
}

// The text that herdr prints for a start timeout when it gives no JSON error.
const START_TIMEOUT_TEXT = "timed out waiting for agent startup";

function outputText(result: Pick<ChildResult, "stdout" | "stderr">): string {
  return [result.stderr.trim(), result.stdout.trim()].filter(Boolean).join("\n");
}

export function commandText(args: readonly string[], textArgument: boolean | number = false): string {
  const shown = [...args];
  const textIndex = typeof textArgument === "number" ? textArgument : textArgument ? shown.length - 1 : -1;
  if (textIndex >= 0 && textIndex < shown.length) shown[textIndex] = "<text>";
  return shown.map((part) => (/[\s'"\\]/.test(part) ? JSON.stringify(part) : part)).join(" ");
}

export function buildHerdrAgentStartArgs(input: {
  agentName: string;
  kind: string;
  paneId: string;
  args: readonly string[];
  prompt: string;
}): string[] {
  const prompt = input.prompt.replace(/\r\n|\r|\n/g, " ");
  return ["agent", "start", input.agentName, "--kind", input.kind, "--pane", input.paneId, "--", ...input.args, prompt];
}

export async function runHerdrCommand(
  args: readonly string[],
  stage: string,
  options: { textArgument?: boolean | number; allowFailure?: boolean } = {},
): Promise<ChildResult> {
  const command = commandText(args, options.textArgument);
  let result: ChildResult;
  try {
    result = await runChild("herdr", args, { env: process.env });
  } catch (error) {
    throw new HerdrCommandError({
      command,
      code: "unknown",
      stage,
      stdout: "",
      stderr: error instanceof Error ? error.message : String(error),
      exitCode: null,
      signal: null,
      message: error instanceof Error ? error.message : String(error),
    });
  }
  if (result.code !== 0 && !options.allowFailure) throw makeHerdrError(args, stage, result, options.textArgument);
  return result;
}

function buildHerdrError(
  args: readonly string[],
  stage: string,
  result: ChildResult,
  textArgument: boolean | number,
  details: HerdrErrorDetails | undefined,
): HerdrCommandError {
  const output = outputText(result);
  const code = details?.code ?? "unknown";
  return new HerdrCommandError({
    command: commandText(args, textArgument),
    code,
    stage,
    stdout: result.stdout,
    stderr: result.stderr,
    exitCode: result.code,
    signal: result.signal,
    message: details?.message ?? (output || "no error text"),
    details,
  });
}

export function makeHerdrError(
  args: readonly string[],
  stage: string,
  result: ChildResult,
  textArgument: boolean | number = false,
): HerdrCommandError {
  return buildHerdrError(args, stage, result, textArgument, herdrErrorDetails(result));
}

// Builds the error of a failed `herdr agent start` of a tab. herdr can print a timeout as plain text, with no JSON
// error. The question pane does not use this function.
export function makeHerdrTabStartError(args: readonly string[], stage: string, result: ChildResult): HerdrCommandError {
  const details =
    herdrErrorDetails(result) ??
    (outputText(result) === START_TIMEOUT_TEXT ? { code: "timeout", message: START_TIMEOUT_TEXT } : undefined);
  return buildHerdrError(args, stage, result, true, details);
}

export function parseHerdrJson(result: ChildResult, args: readonly string[], stage: string): Record<string, unknown> {
  const text = result.stdout.trim();
  let value: unknown;
  let syntaxError = false;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    syntaxError = true;
    value = undefined;
  }
  if (isObject(value)) return value;
  throw new HerdrCommandError({
    command: commandText(args),
    code: "invalid_json",
    stage,
    stdout: result.stdout,
    stderr: result.stderr,
    exitCode: result.code,
    signal: result.signal,
    message: syntaxError
      ? `stdout is not valid JSON: ${result.stdout.trim() || "empty output"}`
      : `stdout is not a JSON object: ${result.stdout.trim() || "empty output"}`,
  });
}

export function requiredString(
  value: unknown,
  field: string,
  args: readonly string[],
  result: ChildResult,
  stage: string,
): string {
  if (typeof value === "string" && value.trim() !== "") return value;
  throw requiredFieldError(args, result, stage, field);
}

export function requiredFieldError(
  args: readonly string[],
  result: ChildResult,
  stage: string,
  field: string,
  paneId?: string,
): HerdrCommandError {
  return new HerdrCommandError({
    command: commandText(args),
    code: "invalid_field",
    stage,
    stdout: result.stdout,
    stderr: result.stderr,
    exitCode: result.code,
    signal: result.signal,
    message: `required field ${field} is missing or invalid`,
    paneId,
  });
}
