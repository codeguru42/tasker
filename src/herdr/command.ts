import { runChild, type ChildResult } from "../process/run-child.js";
import { isObject } from "../object.js";

export interface HerdrErrorDetails {
  code: string;
  message: string;
}

export class HerdrCommandError extends Error {
  readonly command: string;
  readonly code: string;
  readonly stage: string;
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;

  constructor(input: {
    command: string;
    code: string;
    stage: string;
    stdout: string;
    stderr: string;
    exitCode: number | null;
    signal: NodeJS.Signals | null;
    message: string;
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
  }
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

export function commandText(args: readonly string[], textArgument = false): string {
  const shown = [...args];
  if (textArgument && shown.length > 0) shown[shown.length - 1] = "<text>";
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
  options: { textArgument?: boolean; allowFailure?: boolean } = {},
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

export function makeHerdrError(
  args: readonly string[],
  stage: string,
  result: ChildResult,
  textArgument = false,
): HerdrCommandError {
  const details = herdrErrorDetails(result);
  const output = [result.stderr.trim(), result.stdout.trim()].filter(Boolean).join("\n");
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
  });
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
  });
}
