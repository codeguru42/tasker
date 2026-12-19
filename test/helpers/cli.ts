import { expect } from "vitest";
import { commands as rootCommands, registerTask, taskCommands } from "../../src/commands/index.js";
import { buildProgram, type Io, type RegisterCommand, run } from "../../src/cli.js";

export { spawnTasker, spawnTaskerWithPathAndHome } from "./processes.js";

export interface CapturedIo extends Io {
  out: string[];
  err: string[];
  questions: string[];
}

// With answers, the io has a prompt that gives the next answer, and rejects when none is left.
export function captureIo(options: { answers?: string[] } = {}): CapturedIo {
  const out: string[] = [];
  const err: string[] = [];
  const questions: string[] = [];
  const answers = options.answers === undefined ? undefined : [...options.answers];
  const io: CapturedIo = {
    out,
    err,
    questions,
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
  };
  if (answers !== undefined) {
    io.prompt = (question) => {
      questions.push(question);
      const answer = answers.shift();
      return answer === undefined ? Promise.reject(new Error("no answer left")) : Promise.resolve(answer);
    };
  }
  return io;
}

export const greet: RegisterCommand = (program) => {
  program.command("greet").description("Say hello").option("--name <name>", "Who to greet");
};

const allProductionRegistrations = [...rootCommands, ...taskCommands];

// The names of the commands in the task group of the production program. The group comes from the same
// builder that production uses, so the names follow the real command tree.
function taskCommandNames(): Set<string> {
  const program = buildProgram(undefined, captureIo());
  const group = program.commands.find((command) => command.name() === "task");
  if (group === undefined) {
    throw new Error("test setup error: the production program has no task group");
  }
  return new Set(group.commands.map((command) => command.name()));
}

const MOVED_COMMANDS = taskCommandNames();

function isProductionRegistration(command: RegisterCommand | readonly RegisterCommand[]): boolean {
  if (command === rootCommands) return true;
  const registrations = Array.isArray(command) ? command : [command];
  return (
    registrations.length > 0 &&
    registrations.every((register) => allProductionRegistrations.includes(register) || register === registerTask)
  );
}

// Runs argv with these commands and gives the exit code and the whole stdout and stderr.
export async function runCommand(
  command: RegisterCommand | readonly RegisterCommand[] | undefined,
  ...argv: string[]
): Promise<{ code: number; out: string; err: string }> {
  const { code, out, err } = await runRouted(command, argv);
  return { code, out, err };
}

export interface CliResult {
  code: number;
  out: string;
  err: string;
  questions: string[];
}

export async function runCli(
  argv: readonly string[],
  options: { commands?: readonly RegisterCommand[]; answers?: string[] } = {},
): Promise<CliResult> {
  const io = captureIo({ answers: options.answers });
  const code = await run(argv, { commands: options.commands, io });
  return { code, out: io.out.join(""), err: io.err.join(""), questions: io.questions };
}

export async function runTaskCommand(...argv: string[]): Promise<CliResult> {
  return runRouted(undefined, argv, true);
}

function runArguments(
  command: RegisterCommand | readonly RegisterCommand[] | undefined,
  argv: readonly string[],
  forceTask = false,
) {
  if (command !== undefined && !isProductionRegistration(command)) {
    return { argv, commands: Array.isArray(command) ? command : [command] };
  }
  const alreadyNested = argv[0] === "task";
  const moved = argv[0] !== undefined && MOVED_COMMANDS.has(argv[0]);
  return { argv: (forceTask && !alreadyNested) || (moved && !alreadyNested) ? ["task", ...argv] : argv };
}

function runRouted(
  command: RegisterCommand | readonly RegisterCommand[] | undefined,
  argv: readonly string[],
  forceTask = false,
): Promise<CliResult> {
  const route = runArguments(command, argv, forceTask);
  return runCli(route.argv, route);
}

export async function runTaskHelp(name: string): Promise<{ code: number; help: string }> {
  const { code, out } = await runTaskCommand(name, "--help");
  return { code, help: out.replace(/\s+/g, " ") };
}

// Runs <name> --help with these commands and gives the exit code and the help text. Commander wraps the long
// lines of the help, so the help joins each run of white space to one space.
export async function runHelp(
  command: RegisterCommand | readonly RegisterCommand[] | undefined,
  name: string,
): Promise<{ code: number; help: string }> {
  const { code, out } = await runRouted(command, [name, "--help"]);
  return { code, help: out.replace(/\s+/g, " ") };
}

// Runs --help with these commands (all commands when none are given) and gives the stdout.
export async function helpText(
  argv: readonly string[] = ["--help"],
  commands?: readonly RegisterCommand[],
): Promise<string> {
  const { code, out } = await runCli(argv, { commands });
  expect(code).toBe(0);
  return out;
}
