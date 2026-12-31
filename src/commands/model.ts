import { Option } from "commander";
import type { Io, RegisterCommand } from "../cli.js";
import type { AssistantProviderId, AssistantRole } from "../assistant/provider.js";
import { setAssistantRole } from "../config/edit.js";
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
import { replaceFile } from "../replace-file.js";
import { parseConfigOption } from "./config-option.js";
import { fail, orFail, printJson, repoKeyOrFail } from "./shared.js";

type Role = AssistantRole | SessionRole;

// The session roles that the command prints: the keys of sessions.models that are not subagent roles.
const PRINTED_SESSION_ROLES = SESSION_ROLES.filter((role) => !(SUBAGENT_ROLES as readonly string[]).includes(role));

// The roles in the order of the output.
const ROLES: readonly Role[] = [...ASSISTANT_ROLES, ...PRINTED_SESSION_ROLES];

const ROLE_HELP =
  `The role to print: an assistant role (${ASSISTANT_ROLES.join(", ")}) ` +
  `or a session role (${PRINTED_SESSION_ROLES.join(", ")}). ` +
  `A set accepts only an assistant role (${ASSISTANT_ROLES.join(", ")})`;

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

function isSessionRole(role: Role): role is SessionRole {
  return (SESSION_ROLES as readonly string[]).includes(role);
}

// The output for the given roles of the repo, in the order of roles. A session role with no entry is null. The
// output has a part only if roles holds a role of that part.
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

// The role of a set and the object of --config, which is undefined without the option. It stops the command with exit
// code 1 when a set has a problem in its options. A session role is one problem, whatever the options are. It reports
// each other problem, one line each.
function setConfigOrFail(
  io: Io,
  { role, config }: ModelOptions,
): { role: AssistantRole; config: Record<string, unknown> | undefined } {
  if (role !== undefined && isSessionRole(role)) {
    fail(
      io,
      `the role ${role} is a session role, and tasker model does not change it: edit the configuration file by hand`,
    );
  }
  const problems: string[] = [];
  let value: Record<string, unknown> | undefined;
  if (role === undefined) problems.push("name the role with --role");
  if (config !== undefined) {
    const parsed = parseConfigOption(config);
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
      "Print as JSON the provider, the model, the effort and the config of each assistant role, and the model and the effort of each session role for a repo, or set one assistant role",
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
        "The new effort of the role. An assistant role does not accept xhigh and max",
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
      const change = set ? setConfigOrFail(io, options) : undefined;
      const { path, text, config } = orFail(io, () => loadConfigFile());
      repoKeyOrFail(io, config, repoKey);
      if (change === undefined) {
        printJson(io, roleEntries(config.repos[repoKey], role === undefined ? ROLES : [role]));
        return;
      }
      const next = setAssistantRole(text, repoKey, change.role, {
        provider,
        model: newModel,
        effort,
        config: change.config,
      });
      const updated = orFail(io, () => parseConfigText(next, path));
      orFail(io, () => replaceFile(path, next));
      printJson(io, roleEntries(updated.repos[repoKey], [change.role]));
      io.stderr(NEW_SESSIONS_NOTE);
    });
};
