import { Option } from "commander";
import type { RegisterCommand } from "../cli.js";
import type { AssistantRole } from "../assistant/provider.js";
import { setAssistantRole, setSessionRoleModel } from "../config/edit.js";
import { loadConfigFile, parseConfigText } from "../config/load.js";
import {
  ASSISTANT_ROLES,
  SESSION_EFFORTS,
  SESSION_ROLES,
  SUBAGENT_ROLES,
  type RepoConfig,
  type SessionRole,
} from "../config/schema.js";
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

interface ModelOptions {
  role?: Role;
  model?: string;
  effort?: (typeof SESSION_EFFORTS)[number];
}

const NEW_SESSIONS_NOTE =
  "note: the new model and effort apply only to new sessions. A continued session keeps the model and the effort that it started with. A continued pi session runs on the model that pi reported, if pi reported one.\n";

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

export const model: RegisterCommand = (program, io) => {
  program
    .command("model")
    .description(
      "Print as JSON, or set, the model and the effort of each assistant role, each session role and each subagent role for a repo",
    )
    .argument("<repo>", "The key of a repo in repos of the configuration, for example codeguru42/tasker")
    .addOption(new Option("--role <role>", ROLE_HELP).choices(ROLES))
    .option("--model <model>", "The new model of the role. It must pass the model check of the provider")
    .addOption(
      new Option(
        "--effort <effort>",
        "The new effort of the role. xhigh and max are for a session role or a subagent role only",
      ).choices(SESSION_EFFORTS),
    )
    .action((repoKey: string, options: ModelOptions) => {
      const { role, model: newModel, effort } = options;
      const set = newModel !== undefined || effort !== undefined;
      if (set && role === undefined) fail(io, "name the role with --role");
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
        : setAssistantRole(text, repoKey, role, change);
      const updated = orFail(io, () => parseConfigText(next, path));
      orFail(io, () => replaceFile(path, next));
      printJson(io, roleEntries(updated.repos[repoKey], [role]));
      io.stderr(NEW_SESSIONS_NOTE);
    });
};
