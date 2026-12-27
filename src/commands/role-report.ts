import { type Command, Option } from "commander";
import type { Io } from "../cli.js";
import { packagePath } from "../package-path.js";
import { fillReport } from "../prompts/report.js";
import { readPromptTemplate } from "../prompts/template-file.js";
import { collectOptionValue, fail } from "./shared.js";

/** An option that only the report of one role has. The command needs its value. */
export interface RequiredReportOption {
  // The long flag and its value, for example "--topic <text>".
  flags: `--${string}`;
  description: string;
  // The placeholder of the report template that the value fills, for example "TOPIC".
  placeholder: string;
}

interface CommonOptions {
  action?: string[];
  fact?: string[];
  question?: string[];
  handoff?: string[];
  reason?: string[];
}

// The options that can repeat, with an empty list for an absent option.
type RepeatingValues = Required<Pick<CommonOptions, "action" | "fact" | "question">>;

const HANDOFFS: readonly string[] = ["hand off now", "not yet"];
const HANDOFF_CHOICE = HANDOFFS.map((handoff) => JSON.stringify(handoff)).join(" or ");

function isEmpty(value: string): boolean {
  return value.trim() === "";
}

// The problem of an option that takes one value, or undefined. A repeated option gets only the line about its count.
function singleValueProblem(flag: string, values: string[] | undefined, missing: string): string | undefined {
  if (values === undefined) return missing;
  if (values.length > 1) return `${flag} given more than once; give it one time`;
  return isEmpty(values[0]) ? missing : undefined;
}

function handoffProblem(values: string[] | undefined): string | undefined {
  const problem = singleValueProblem("--handoff", values, `--handoff needs a value: ${HANDOFF_CHOICE}`);
  if (problem !== undefined) return problem;
  const handoff = values![0];
  return HANDOFFS.includes(handoff) ? undefined : `--handoff must be ${HANDOFF_CHOICE}: ${JSON.stringify(handoff)}`;
}

function repeatingProblems({ action, fact, question }: RepeatingValues): string[] {
  const problems: string[] = [];
  const lists = { "--action": action, "--fact": fact, "--question": question };
  for (const [flag, values] of Object.entries(lists)) {
    if (values.some(isEmpty)) problems.push(`${flag} has an empty value`);
  }
  if (Object.values(lists).every((values) => values.length === 0)) {
    problems.push("one of --action, --fact and --question needs a value");
  }
  return problems;
}

/** Add the command report to the group of a role. It prints the filled report template and changes nothing. */
export function registerReport(
  group: Command,
  io: Io,
  report: { description: string; requiredOptions: readonly RequiredReportOption[] },
): void {
  const command = group.command("report").description(report.description);
  const required = report.requiredOptions.map(({ flags, description, placeholder }) => {
    const option = new Option(flags, description).argParser(collectOptionValue);
    command.addOption(option);
    return { option, placeholder };
  });
  command
    // An option with <text...> stops at a value that starts with -. For this reason, these three options repeat.
    .option("--action <text>", "One action with its result. The option can repeat", collectOptionValue)
    .option("--fact <text>", "One other fact. The option can repeat", collectOptionValue)
    .option("--question <id>", "The id of one open question. The option can repeat", collectOptionValue)
    .option(
      "--handoff <recommendation>",
      `The handoff recommendation: ${HANDOFF_CHOICE}. Give it one time`,
      collectOptionValue,
    )
    .option(
      "--reason <text>",
      "The reason for the recommendation, in full sentences. Give it one time",
      collectOptionValue,
    )
    .action((options: CommonOptions & Record<string, unknown>) => {
      const roleValues = required.map(({ option, placeholder }) => ({
        flag: option.long!,
        placeholder,
        values: options[option.attributeName()] as string[] | undefined,
      }));
      const { action = [], fact = [], question = [], handoff, reason } = options;
      // Commander stops at the first missing requiredOption, so the command finds the missing values itself.
      const problems = [
        ...roleValues.map(({ flag, values }) => singleValueProblem(flag, values, `${flag} needs a value`)),
        ...repeatingProblems({ action, fact, question }),
        handoffProblem(handoff),
        singleValueProblem("--reason", reason, "--reason needs a value"),
      ].filter((problem) => problem !== undefined);
      if (problems.length > 0) fail(io, problems.join("\n"));

      const template = readPromptTemplate(packagePath("prompt-templates/report/session-report.md"));
      // The checks above leave one value in each option that takes one value.
      const text = fillReport({
        name: template.name,
        template: template.body,
        values: {
          ...Object.fromEntries(roleValues.map(({ placeholder, values }) => [placeholder, values![0]])),
          ACTIONS: action.join("\n\n"),
          FACTS: fact.join("\n\n"),
          QUESTION_IDS: question.map((id, index) => `${index + 1}. ${id}`).join("\n"),
          HANDOFF: handoff![0],
          REASON: reason![0],
        },
      });
      io.stdout(text);
    });
}
