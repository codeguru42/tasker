import { type Command, Option } from "commander";
import { z } from "zod";
import type { AssistantProviderId } from "../assistant/provider.js";
import type { Io } from "../cli.js";
import {
  replaceSessionRoleValues,
  type SessionRoleChange,
  type SessionRoleValues,
  setSessionRole,
} from "../config/edit.js";
import { parseConfigText } from "../config/load.js";
import { ASSISTANT_PROVIDER_IDS, ConfigError, SESSION_EFFORTS, type SessionRole } from "../config/schema.js";
import { errorMessage } from "../error-message.js";
import { problemLines } from "../problem-lines.js";
import { shellQuote } from "../shell-quote.js";
import { formatIssues } from "../zod-issues.js";
import { parseJsonOptions } from "./json-option.js";
import { type RepoTarget, type SessionEntry, startEntryOrFail } from "./role-start.js";
import { fail } from "./shared.js";

// The values that a start gives its session and stores.
export interface StartValues extends SessionEntry {
  config: Record<string, unknown>; // with no default. {} if there is none
  subagents: Record<string, unknown>; // complete entries of both levels
}

export interface StartOverrideFlags {
  provider?: AssistantProviderId;
  model?: string;
  effort?: (typeof SESSION_EFFORTS)[number];
  config?: string;
  subagents?: string;
}

// The options that only a new session can use, in the order of an error.
const SESSION_FLAGS = ["provider", "model", "effort", "config"] as const;

const ONE_START_NOTE = "Applies only to this start and does not change the configuration file";

// The note for the commands of a role whose handoff uses the stored start values.
export const HANDOFF_KEEPS_NOTE = "A later handoff keeps the value. The option does not change the configuration file";

// Adds the options that change the start values of a session. sessionNote goes to the help of each option that only a
// new session can use. note goes to the help of each option and says how long its value holds. It gives the command
// back.
export function addStartOverrideOptions(
  command: Command,
  { sessionNote, note = ONE_START_NOTE }: { sessionNote?: string; note?: string } = {},
): Command {
  const sessionHelp = (text: string) => [text, ...(sessionNote === undefined ? [] : [sessionNote]), note].join(". ");
  return command
    .addOption(
      new Option("--provider <provider>", sessionHelp("The provider of the session and its subagents")).choices(
        ASSISTANT_PROVIDER_IDS,
      ),
    )
    .option("--model <model>", sessionHelp("The model of the session. It must pass the model check of the provider"))
    .addOption(new Option("--effort <effort>", sessionHelp("The effort of the session")).choices(SESSION_EFFORTS))
    .option(
      "--config <json>",
      sessionHelp(
        "A JSON object whose keys go on top of the config of the role. If the provider changes, they are the whole config. " +
          "null as the value of a key removes the key. tasker tests and stores the config, but it has no effect on the " +
          "session yet",
      ),
    )
    .option(
      "--subagents <json>",
      "A JSON object in the shape of the key subagents of the role. It can name only some subagents, and each value that " +
        `it does not give stays. ${note}`,
    );
}

// The change that the override options ask for. It reports each problem of the options, one line each, and stops the
// command with exit code 1. With noSession, the start makes no session, so it refuses the options of a new session.
// problems holds the problems that the command found before, and they come first.
export function startChangeOrFail(
  io: Io,
  flags: StartOverrideFlags,
  { noSession = false, problems: earlier = [] }: { noSession?: boolean; problems?: string[] } = {},
): SessionRoleChange {
  const { values, problems } = parseJsonOptions({ "--config": flags.config, "--subagents": flags.subagents });
  const refused = noSession ? SESSION_FLAGS.filter((flag) => flags[flag] !== undefined) : [];
  if (refused.length > 0) {
    const names = refused.map((flag) => `--${flag}`).join(", ");
    problems.unshift(`--no-session does not accept ${names}: the current session goes on with its own values`);
  }
  problems.unshift(...earlier);
  if (problems.length > 0) fail(io, problems.join("\n"));
  const { provider, model, effort } = flags;
  return { provider, model, effort, config: values["--config"], subagents: values["--subagents"] };
}

// The value of SUBAGENT_OVERRIDES in a start prompt: the JSON text of the given subagent values, or null without them.
export function subagentOverrides({ subagents }: SessionRoleChange): string | null {
  return subagents === undefined ? null : JSON.stringify(subagents);
}

// The values of the entry of the role with the change on top. With stored, these values take the place of the values of
// the entry. The change exists only in memory. The values come from the text of the configuration file, because the
// parsed configuration holds the defaults of config.
export function startValuesOrFail(
  io: Io,
  target: Pick<RepoTarget, "repoKey" | "repo" | "file">,
  role: Exclude<SessionRole, "question">,
  change: SessionRoleChange,
  stored?: SessionRoleValues,
): StartValues {
  // setSessionRole adds a missing entry, so this check comes first.
  startEntryOrFail(io, target, role);
  const { repoKey, file } = target;
  const base = stored === undefined ? file.text : replaceSessionRoleValues(file.text, repoKey, role, stored);
  const text = setSessionRole(base, repoKey, role, change);
  loadableOrFail(io, { path: file.path, text }, `the start values of the role ${role} are not valid`);
  // The loader accepted this text, and the entry exists.
  const raw = JSON.parse(text) as {
    repos: Record<string, { sessions: Record<string, Omit<StartValues, "config"> & Partial<StartValues>> }>;
  };
  const { provider, model, effort, config = {}, subagents } = raw.repos[repoKey].sessions[role];
  return { provider, model, effort, config, subagents };
}

// Stops the command when the loader refuses the text of the configuration file. problem is the first line of the error.
function loadableOrFail(io: Io, { path, text }: RepoTarget["file"], problem: string): void {
  try {
    parseConfigText(text, path);
  } catch (error) {
    if (!(error instanceof ConfigError)) fail(io, errorMessage(error));
    fail(io, `${problem}:\n${problemLines(error.issues)}`);
  }
}

const START_VALUES_OPTION = "--start-values";

// The object of --start-values. The loader makes sure that the model, the config and the subagents fit.
const StartValuesSchema = z.strictObject({
  session_id: z.uuid(),
  provider: z.enum(ASSISTANT_PROVIDER_IDS),
  model: z.string(),
  effort: z.enum(SESSION_EFFORTS),
  config: z.record(z.string(), z.unknown()),
  subagents: z.record(z.string(), z.unknown()),
});

export interface SessionStartValues extends StartValues {
  sessionId: string;
}

// The value of --start-values as one quoted shell argument. A session copies it from its start prompt to
// tasker ticket-planner name.
export function startValuesArgument(values: StartValues, sessionId: string): string {
  const { provider, model, effort, config, subagents } = values;
  return shellQuote(
    JSON.stringify({
      session_id: sessionId,
      provider,
      model,
      effort,
      config,
      subagents,
    }),
  );
}

// Reads the text of --start-values. It gives the values or the problems of their form. It does not stop the command, so
// the command can report these problems together with other ones.
export function parseStartValuesOption(text: string): { values: SessionStartValues } | { problems: string[] } {
  const { values, problems } = parseJsonOptions({ [START_VALUES_OPTION]: text });
  if (problems.length > 0) return { problems };
  const parsed = StartValuesSchema.safeParse(values[START_VALUES_OPTION]);
  if (!parsed.success) {
    const issues = formatIssues(parsed.error.issues, "(object)");
    return { problems: [`${START_VALUES_OPTION} is not valid:\n${problemLines(issues)}`] };
  }
  const { session_id: sessionId, ...others } = parsed.data;
  return { values: { sessionId, ...others } };
}

// Stops the command when the values of --start-values do not fit the role. The entry of the role must exist.
export function fittingStartValuesOrFail(
  io: Io,
  { repoKey, file }: Pick<RepoTarget, "repoKey" | "file">,
  role: Exclude<SessionRole, "question">,
  values: StartValues,
): void {
  const text = replaceSessionRoleValues(file.text, repoKey, role, values);
  loadableOrFail(io, { path: file.path, text }, `the values of ${START_VALUES_OPTION} are not valid`);
}
