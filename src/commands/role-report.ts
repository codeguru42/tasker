import { type Command, Option } from "commander";
import type { Io } from "../cli.js";
import { packagePath } from "../package-path.js";
import { fillReport } from "../prompts/report.js";
import { readPromptTemplate } from "../prompts/template-file.js";
import { fail } from "./shared.js";

/** An option that only the report of one role has. The command needs its value. */
export interface RequiredReportOption {
  // For example "--topic <text>".
  flags: string;
  description: string;
  // The placeholder of the report template that the value fills, for example "TOPIC".
  placeholder: string;
}

interface CommonOptions {
  action: string[];
  fact: string[];
  question: string[];
  handoff?: string;
  reason?: string;
}

const HANDOFFS: readonly string[] = ["hand off now", "not yet"];
const HANDOFF_CHOICE = HANDOFFS.map((handoff) => JSON.stringify(handoff)).join(" or ");

// Collects the values of an option that can repeat. An option with <text...> stops at a value that starts with -.
function collect(value: string, earlier: string[]): string[] {
  return [...earlier, value];
}

function isEmpty(value: string | undefined): boolean {
  return value === undefined || value.trim() === "";
}

function commonProblems({ action, fact, question, handoff, reason }: CommonOptions): string[] {
  const problems: string[] = [];
  const lists = { "--action": action, "--fact": fact, "--question": question };
  for (const [flag, values] of Object.entries(lists)) {
    if (values.some(isEmpty)) problems.push(`${flag} has an empty value`);
  }
  if (Object.values(lists).every((values) => values.length === 0)) {
    problems.push("one of --action, --fact and --question needs a value");
  }
  if (handoff === undefined || isEmpty(handoff)) problems.push(`--handoff needs a value: ${HANDOFF_CHOICE}`);
  else if (!HANDOFFS.includes(handoff)) {
    problems.push(`--handoff must be ${HANDOFF_CHOICE}: ${JSON.stringify(handoff)}`);
  }
  if (isEmpty(reason)) problems.push("--reason needs a value");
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
    const option = new Option(flags, description);
    command.addOption(option);
    return { option, placeholder };
  });
  command
    .option("--action <text>", "One action with its result. The option can repeat", collect, [])
    .option("--fact <text>", "One other fact. The option can repeat", collect, [])
    .option("--question <id>", "The id of one open question. The option can repeat", collect, [])
    .option("--handoff <recommendation>", `The handoff recommendation: ${HANDOFF_CHOICE}. Give it one time`)
    .option("--reason <text>", "The reason for the recommendation, in full sentences. Give it one time")
    .action((options: CommonOptions & Record<string, unknown>) => {
      const roleValues = required.map(({ option, placeholder }) => ({
        flag: option.long ?? option.flags,
        placeholder,
        value: options[option.attributeName()] as string | undefined,
      }));
      // Commander stops at the first missing requiredOption, so the command finds the missing values itself.
      const problems = [
        ...roleValues.filter(({ value }) => isEmpty(value)).map(({ flag }) => `${flag} needs a value`),
        ...commonProblems(options),
      ];
      if (problems.length > 0) fail(io, problems.join("\n"));

      const template = readPromptTemplate(packagePath("prompt-templates/report/session-report.md"));
      const text = fillReport({
        name: template.name,
        template: template.body,
        values: {
          ...Object.fromEntries(roleValues.map(({ placeholder, value }) => [placeholder, value])),
          ACTIONS: options.action.join("\n\n"),
          FACTS: options.fact.join("\n\n"),
          QUESTION_IDS: options.question.map((id, index) => `${index + 1}. ${id}`).join("\n"),
          HANDOFF: options.handoff,
          REASON: options.reason,
        },
      });
      io.stdout(text);
    });
}
