import type { AssistantRole } from "../assistant/provider.js";
import { type AssistantRoleChange, setAssistantRole } from "../config/edit.js";
import { parseConfigText } from "../config/load.js";
import { type Config, ConfigError } from "../config/schema.js";
import { problemLines } from "../problem-lines.js";
import type { Task } from "../store/store.js";

// The values that a run gives for its new assistant session. The configuration file does not change.
export interface SessionOverride {
  change: AssistantRoleChange;
  // The configuration file as the command read it. The change goes into the raw text, because the parsed configuration
  // holds the defaults of the old provider, and the loader refuses them for another provider.
  file: { path: string; text: string };
}

// The assistant session that a run uses: a new one with the values of the role, a stored one that continues, or none.
export type SessionUse =
  | { kind: "new"; role: AssistantRole }
  | { kind: "continued"; session: "plan" | "execute" }
  // next is the command that runs, if one runs.
  | { kind: "none"; next?: string };

// The options of the change, in the order of the error texts.
function givenOptions({ provider, model, effort, config }: AssistantRoleChange): string {
  return Object.entries({ provider, model, effort, config })
    .filter(([, value]) => value !== undefined)
    .map(([name]) => `--${name}`)
    .join(", ");
}

// The configuration of a run: config with the override in the role of its new session. Without an override, it is
// config. It throws when the run starts no new session, and when the resulting values are not valid. A caller calls it
// under the task lock and before its first write, so a refused run changes nothing.
export function configForRun(
  config: Config,
  override: SessionOverride | undefined,
  run: { task: Pick<Task, "repoKey" | "issueKey">; command: string; use: SessionUse },
): Config {
  if (override === undefined) return config;
  const { change, file } = override;
  const { task, use } = run;
  const refusal = `tasker task ${run.command} cannot use ${givenOptions(change)}`;
  if (use.kind === "continued") {
    throw new Error(`${refusal}: the run continues the ${use.session} session of ${task.issueKey}`);
  }
  if (use.kind === "none") {
    throw new Error(
      use.next === undefined
        ? `${refusal}: the run starts no assistant session`
        : `${refusal}: the next command, tasker task ${use.next}, runs no assistant session`,
    );
  }
  try {
    return parseConfigText(setAssistantRole(file.text, task.repoKey, use.role, change), file.path);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    throw new Error(
      `${refusal}: the resulting values of the role ${use.role} are not valid:\n${problemLines(error.issues)}`,
      { cause: error },
    );
  }
}
