import { Option } from "commander";
import type { Io, RegisterCommand } from "../cli.js";
import type { AssistantProviderId, AssistantRole } from "../assistant/provider.js";
import { setAssistantRole, setSessionRoleModel } from "../config/edit.js";
import { loadConfigFile, parseConfigText } from "../config/load.js";
import {
  ASSISTANT_PROVIDER_IDS,
  ASSISTANT_ROLES,
  SESSION_EFFORTS,
  SESSION_ROLES,
  SUBAGENT_ROLES,
  type RepoConfig,
  type SessionRole,
} from "../config/schema.js";
import { errorMessage } from "../error-message.js";
import { isObject } from "../object.js";
import { replaceFile } from "../replace-file.js";
import { fail, orFail, printJson, repoKeyOrFail } from "./shared.js";

type Role = AssistantRole | SessionRole;

// The roles in the order of the output: the assistant roles, then the keys of sessions.models.
const ROLES: readonly Role[] = [...ASSISTANT_ROLES, ...SESSION_ROLES];

// The session roles that are not subagent roles, for the help of --role.
const SESSION_ONLY_ROLES = SESSION_ROLES.filter((role) => !(SUBAGENT_ROLES as readonly string[]).includes(role));
const ROLE_HELP =
  `The role to print or to set: an assistant role (${ASSISTANT_ROLES.join(", ")}), ` +
  `a session role (${SESSION_ONLY_ROLES.join(", ")}) or a subagent role (${SUBAGENT_ROLES.join(", ")})`;

const ASSISTANT_ONLY_HELP = `Only for an assistant role (${ASSISTANT_ROLES.join(", ")})`;

interface ModelOptions {
  role?: Role;
  provider?: AssistantProviderId;
  model?: string;
  effort?: (typeof SESSION_EFFORTS)[number];
  config?: string;
}

const NEW_SESSIONS_NOTE =
  "note: the new provider, model and effort apply only to new sessions. A continued session keeps the provider, the model and the effort that it started with. A continued pi session runs on the model that pi reported, if pi reported one. A continued pi session still trusts the extensions that it started with, even if you remove them from the config of the role.\n";

// A key of sessions.models: a session role or a subagent role.
function isSessionRole(role: Role): role is SessionRole {
  return (SESSION_ROLES as readonly string[]).includes(role);
}

// The output for the given roles of the repo, in the order of roles. A session role or a subagent role with no entry is
// null. The output has a part only if roles holds a role of that part.
function roleEntries(repo: RepoConfig, roles: readonly Role[]): Record<string, unknown> {
  const assistantRoles = roles.filter((role) => !isSessionRole(role));
  const sessionRoles = roles.filter(isSessionRole);
  const assistant = Object.fromEntries(assistantRoles.map((role) => [role, repo.assistant[role]]));
  const models = Object.fromEntries(sessionRoles.map((role) => [role, repo.sessions.models[role] ?? null]));
  return {
    ...(assistantRoles.length === 0 ? {} : { assistant }),
    ...(sessionRoles.length === 0 ? {} : { sessions: { models } }),
  };
}

// The object that the text of --config holds, or the problem of the text.
function parseConfigOption(text: string): { value: Record<string, unknown> } | { problem: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { problem: `--config is not valid JSON: ${errorMessage(error)}` };
  }
  return isObject(value) ? { value } : { problem: "--config must be a JSON object" };
}

// The object of --config, or undefined without the option. It stops the command with exit code 1 when a set has a
// problem in its options. It reports each problem, one line each.
function setConfigOrFail(io: Io, { role, provider, config }: ModelOptions): Record<string, unknown> | undefined {
  const problems: string[] = [];
  let value: Record<string, unknown> | undefined;
  if (role === undefined) problems.push("name the role with --role");
  if (role !== undefined && isSessionRole(role)) {
    const given = { "--provider": provider, "--config": config };
    for (const [name, option] of Object.entries(given)) {
      if (option !== undefined) problems.push(`${name} is only for an assistant role, not for the role ${role}`);
    }
  } else if (config !== undefined) {
    const parsed = parseConfigOption(config);
    if ("problem" in parsed) problems.push(parsed.problem);
    else value = parsed.value;
  }
  if (problems.length > 0) fail(io, problems.join("\n"));
  return value;
}

export const model: RegisterCommand = (program, io) => {
  program
    .command("model")
    .description(
      "Print as JSON the provider, the model, the effort and the config of each assistant role, and the model and the effort of each session role and each subagent role for a repo, or set one role",
    )
    .argument("<repo>", "The key of a repo in repos of the configuration, for example codeguru42/tasker")
    .addOption(new Option("--role <role>", ROLE_HELP).choices(ROLES))
    .addOption(
      new Option("--provider <provider>", `The new provider of the role. ${ASSISTANT_ONLY_HELP}`).choices(
        ASSISTANT_PROVIDER_IDS,
      ),
    )
    .option("--model <model>", "The new model of the role. It must pass the model check of the provider")
    .addOption(
      new Option(
        "--effort <effort>",
        "The new effort of the role. xhigh and max are for a session role or a subagent role only",
      ).choices(SESSION_EFFORTS),
    )
    .option(
      "--config <json>",
      "A JSON object whose keys go into the config of the role. If the provider changes, they are the whole new config. " +
        `null as the value of a key removes the key. ${ASSISTANT_ONLY_HELP}`,
    )
    .action((repoKey: string, options: ModelOptions) => {
      const { role, provider, model: newModel, effort } = options;
      const set = [provider, newModel, effort, options.config].some((option) => option !== undefined);
      const newConfig = set ? setConfigOrFail(io, options) : undefined;
      const { path, text, config } = orFail(io, () => loadConfigFile());
      repoKeyOrFail(io, config, repoKey);
      if (role === undefined || !set) {
        printJson(io, roleEntries(config.repos[repoKey], role === undefined ? ROLES : [role]));
        return;
      }
      if (isSessionRole(role) && config.repos[repoKey].sessions.models[role] === undefined) {
        if (newModel === undefined || effort === undefined) {
          fail(io, `the role ${role} has no entry: give --model and --effort`);
        }
      }
      const change = { model: newModel, effort };
      const next = isSessionRole(role)
        ? setSessionRoleModel(text, repoKey, role, change)
        : setAssistantRole(text, repoKey, role, { ...change, provider, config: newConfig });
      const updated = orFail(io, () => parseConfigText(next, path));
      orFail(io, () => replaceFile(path, next));
      printJson(io, roleEntries(updated.repos[repoKey], [role]));
      io.stderr(NEW_SESSIONS_NOTE);
    });
};
