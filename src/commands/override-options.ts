import { type Command, Option } from "commander";
import type { AssistantProviderId } from "../assistant/provider.js";
import type { Io } from "../cli.js";
import { loadConfigFile } from "../config/load.js";
import { ASSISTANT_EFFORTS, ASSISTANT_PROVIDER_IDS, type Config } from "../config/schema.js";
import type { SessionOverride } from "../tasks/session-override.js";
import { parseJsonOption } from "./json-option.js";
import { fail, orFail } from "./shared.js";

export interface OverrideFlags {
  provider?: AssistantProviderId;
  model?: string;
  effort?: (typeof ASSISTANT_EFFORTS)[number];
  config?: string;
}

const NEW_SESSION_NOTE = "Only for a run that starts a new assistant session";

// Adds the options that change the values of the new assistant session of one run. It gives the command back.
export function addOverrideOptions(command: Command): Command {
  return command
    .addOption(
      new Option("--provider <provider>", `The provider of the new session. ${NEW_SESSION_NOTE}`).choices(
        ASSISTANT_PROVIDER_IDS,
      ),
    )
    .option(
      "--model <model>",
      `The model of the new session. It must pass the model check of the provider. ${NEW_SESSION_NOTE}`,
    )
    .addOption(
      new Option("--effort <effort>", `The effort of the new session. ${NEW_SESSION_NOTE}`).choices(ASSISTANT_EFFORTS),
    )
    .option(
      "--config <json>",
      "A JSON object whose keys go on top of the config of the role. If the provider changes, they are the whole config. " +
        `null as the value of a key removes the key. ${NEW_SESSION_NOTE}`,
    );
}

// The configuration and the override of the options, or no override without an option. A bad --config or a loader error
// stops the command with exit code 1. That comes before the store opens, so it moves no task with a dead run.
export function loadRunConfigOrFail(
  io: Io,
  flags: OverrideFlags,
): { config: Config; override: SessionOverride | undefined } {
  const { provider, model, effort } = flags;
  const parsed = flags.config === undefined ? { value: undefined } : parseJsonOption("--config", flags.config);
  if ("problem" in parsed) fail(io, parsed.problem);
  const change = { provider, model, effort, config: parsed.value };
  const { path, text, config } = orFail(io, () => loadConfigFile());
  const given = Object.values(change).some((value) => value !== undefined);
  return { config, override: given ? { change, file: { path, text } } : undefined };
}
