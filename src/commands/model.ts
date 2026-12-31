import { Option } from "commander";
import type { Io, RegisterCommand } from "../cli.js";
import type { AssistantProviderId, AssistantRole } from "../assistant/provider.js";
import { setAssistantRole, setSessionRole } from "../config/edit.js";
import { loadConfigFile, parseConfigText } from "../config/load.js";
import {
  ASSISTANT_PROVIDER_IDS,
  ASSISTANT_ROLES,
  SESSION_EFFORTS,
  SESSION_PROVIDER_IDS,
  SESSION_ROLES,
  type RepoConfig,
  type SessionRole,
} from "../config/schema.js";
import { replaceFile } from "../replace-file.js";
import { parseJsonOption } from "./json-option.js";
import { fail, orFail, printJson, repoKeyOrFail } from "./shared.js";

type Role = AssistantRole | SessionRole;

// The roles in the order of the output.
const ROLES: readonly Role[] = [...ASSISTANT_ROLES, ...SESSION_ROLES];

const EACH_ROLE_HELP = `an assistant role (${ASSISTANT_ROLES.join(", ")}) or a session role (${SESSION_ROLES.join(", ")})`;

interface ModelOptions {
  role?: Role;
  provider?: AssistantProviderId;
  model?: string;
  effort?: (typeof SESSION_EFFORTS)[number];
  config?: string;
}

const NEW_SESSIONS_NOTE =
  "note: the new provider, model and effort apply only to new sessions. A continued session keeps the provider, the model and the effort that it started with. A continued pi session runs on the model that pi reported, if pi reported one. A continued pi session still trusts the extensions that it started with, even if you remove them from the config of the role.\n";

function isSessionRole(role: Role): role is SessionRole {
  return (SESSION_ROLES as readonly string[]).includes(role);
}

// The output for the given roles of the repo, in the order of roles. A session role with no entry is null. The
// output has a part only if roles holds a role of that part.
function roleEntries(repo: RepoConfig, roles: readonly Role[]): Record<string, unknown> {
  const assistantRoles = roles.filter((role) => !isSessionRole(role));
  const sessionRoles = roles.filter(isSessionRole);
  const assistant = Object.fromEntries(assistantRoles.map((role) => [role, repo.assistant[role]]));
  const sessions = Object.fromEntries(sessionRoles.map((role) => [role, repo.sessions?.[role] ?? null]));
  return {
    ...(assistantRoles.length === 0 ? {} : { assistant }),
    ...(sessionRoles.length === 0 ? {} : { sessions }),
  };
}

// The role of a set and the object of --config, which is undefined without the option. If a set has problems in its
// options, it reports each problem, one line each, and stops the command with exit code 1.
function setOptionsOrFail(
  io: Io,
  { role, config }: ModelOptions,
): { role: Role; config: Record<string, unknown> | undefined } {
  const problems: string[] = [];
  let value: Record<string, unknown> | undefined;
  if (role === undefined) problems.push("name the role with --role");
  if (config !== undefined) {
    const parsed = parseJsonOption("--config", config);
    if ("problem" in parsed) problems.push(parsed.problem);
    else value = parsed.value;
  }
  if (role === undefined || problems.length > 0) fail(io, problems.join("\n"));
  return { role, config: value };
}

export const model: RegisterCommand = (program, io) => {
  program
    .command("model")
    .description(
      "Print as JSON the provider, the model, the effort and the config of each assistant role and each session role for a repo, with the limits and the subagents of each session role, or set one role",
    )
    .argument("<repo>", "The key of a repo in repos of the configuration, for example codeguru42/tasker")
    .addOption(new Option("--role <role>", `The role to print or to set: ${EACH_ROLE_HELP}`).choices(ROLES))
    .addOption(
      new Option(
        "--provider <provider>",
        `The new provider of the role. A session role accepts only ${SESSION_PROVIDER_IDS.join(" and ")}. For ${EACH_ROLE_HELP}`,
      ).choices(ASSISTANT_PROVIDER_IDS),
    )
    .option("--model <model>", "The new model of the role. It must pass the model check of the provider")
    .addOption(
      new Option(
        "--effort <effort>",
        "The new effort of the role. An assistant role does not accept xhigh and max",
      ).choices(SESSION_EFFORTS),
    )
    .option(
      "--config <json>",
      "A JSON object whose keys go into the config of the role. If the provider changes, they are the whole new config. " +
        `null as the value of a key removes the key. For ${EACH_ROLE_HELP}`,
    )
    .action((repoKey: string, options: ModelOptions) => {
      const { role, provider, model: newModel, effort } = options;
      const set = [provider, newModel, effort, options.config].some((option) => option !== undefined);
      const change = set ? setOptionsOrFail(io, options) : undefined;
      const { path, text, config } = orFail(io, () => loadConfigFile());
      repoKeyOrFail(io, config, repoKey);
      if (change === undefined) {
        printJson(io, roleEntries(config.repos[repoKey], role === undefined ? ROLES : [role]));
        return;
      }
      const values = { provider, model: newModel, effort, config: change.config };
      const next = isSessionRole(change.role)
        ? setSessionRole(text, repoKey, change.role, values)
        : setAssistantRole(text, repoKey, change.role, values);
      const updated = orFail(io, () => parseConfigText(next, path));
      orFail(io, () => replaceFile(path, next));
      printJson(io, roleEntries(updated.repos[repoKey], [change.role]));
      io.stderr(NEW_SESSIONS_NOTE);
    });
};
