import { Option } from "commander";
import type { Io, RegisterCommand } from "../cli.js";
import type { AssistantProviderId, AssistantRole } from "../assistant/provider.js";
import { setAssistantRole, setSessionRole, type SessionRoleChange } from "../config/edit.js";
import { loadConfigFile, parseConfigText } from "../config/load.js";
import {
  ASSISTANT_PROVIDER_IDS,
  ASSISTANT_ROLES,
  SESSION_EFFORTS,
  SESSION_PROVIDER_IDS,
  SESSION_ROLES,
  ownKeysOf,
  type RepoConfig,
  type SessionRole,
} from "../config/schema.js";
import { parseSessionRoleText } from "../config/session-role-text.js";
import { replaceFile } from "../replace-file.js";
import { parseJsonOption } from "./json-option.js";
import { fail, orFail, printJson, repoKeyOrFail, wholeNumberProblems } from "./shared.js";

type Role = AssistantRole | SessionRole;

// The roles in the order of the output.
const ROLES: readonly Role[] = [...ASSISTANT_ROLES, ...SESSION_ROLES];

const EACH_ROLE_HELP = `an assistant role (${ASSISTANT_ROLES.join(", ")}) or a session role (${SESSION_ROLES.join(", ")})`;

// The options that only some session roles accept, each with its key of the entry of the role.
const OWN_KEY_OPTIONS = {
  "--subagents": "subagents",
  "--max-task-subagents": "maxTaskSubagents",
  "--max-planner-subagents": "maxPlannerSubagents",
} as const;

type OwnKeyOption = keyof typeof OWN_KEY_OPTIONS;

interface ModelOptions {
  role?: Role;
  provider?: AssistantProviderId;
  model?: string;
  effort?: (typeof SESSION_EFFORTS)[number];
  config?: string;
  subagents?: string;
  maxTaskSubagents?: string;
  maxPlannerSubagents?: string;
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

// The role accepts the option only if it is a session role whose entry has the key of the option.
function acceptsOption(role: Role, option: OwnKeyOption): boolean {
  return isSessionRole(role) && Object.hasOwn(ownKeysOf(role), OWN_KEY_OPTIONS[option]);
}

// The end of the help text of an option that only some session roles accept. The list comes last, with no period.
function onlyRolesHelp(option: OwnKeyOption): string {
  return `Only for these session roles: ${SESSION_ROLES.filter((role) => acceptsOption(role, option)).join(", ")}`;
}

// The role of a set and the values to change. If a set has problems in its options, it reports each problem, one line
// each, and stops the command with exit code 1.
function setOptionsOrFail(io: Io, options: ModelOptions): { role: Role; change: SessionRoleChange } {
  const { role, provider, model: newModel, effort, maxTaskSubagents, maxPlannerSubagents } = options;
  const problems: string[] = [];
  // The object of a JSON option. It is undefined without the option, and also after a problem.
  const jsonObject = (option: string, text: string | undefined): Record<string, unknown> | undefined => {
    if (text === undefined) return undefined;
    const parsed = parseJsonOption(option, text);
    if ("value" in parsed) return parsed.value;
    problems.push(parsed.problem);
    return undefined;
  };
  if (role === undefined) problems.push("name the role with --role");
  const config = jsonObject("--config", options.config);
  const subagents = jsonObject("--subagents", options.subagents);
  if (role !== undefined) {
    for (const option of Object.keys(OWN_KEY_OPTIONS) as OwnKeyOption[]) {
      if (options[OWN_KEY_OPTIONS[option]] !== undefined && !acceptsOption(role, option)) {
        problems.push(`the role ${role} does not accept ${option}`);
      }
    }
  }
  problems.push(
    ...wholeNumberProblems({
      "--max-task-subagents": maxTaskSubagents,
      "--max-planner-subagents": maxPlannerSubagents,
    }),
  );
  if (role === undefined || problems.length > 0) fail(io, problems.join("\n"));
  return {
    role,
    change: {
      provider,
      model: newModel,
      effort,
      config,
      maxTaskSubagents: maxTaskSubagents === undefined ? undefined : Number(maxTaskSubagents),
      maxPlannerSubagents: maxPlannerSubagents === undefined ? undefined : Number(maxPlannerSubagents),
      subagents,
    },
  };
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
    .option(
      "--subagents <json>",
      "A JSON object in the shape of the key subagents of the role. It can name only some subagents, and each value that " +
        `it does not give stays. ${onlyRolesHelp("--subagents")}`,
    )
    .option(
      "--max-task-subagents <count>",
      `The new highest count of task subagents that run at the same time. ${onlyRolesHelp("--max-task-subagents")}`,
    )
    .option(
      "--max-planner-subagents <count>",
      `The new highest count of planner subagents that run at the same time. ${onlyRolesHelp("--max-planner-subagents")}`,
    )
    .action((repoKey: string, options: ModelOptions) => {
      const { role, ...values } = options;
      const isSet = Object.values(values).some((value) => value !== undefined);
      const set = isSet ? setOptionsOrFail(io, options) : undefined;
      const { path, text, config } = orFail(io, () => loadConfigFile());
      repoKeyOrFail(io, config, repoKey);
      if (set === undefined) {
        printJson(io, roleEntries(config.repos[repoKey], role === undefined ? ROLES : [role]));
        return;
      }
      const next = isSessionRole(set.role)
        ? setSessionRole(text, repoKey, set.role, set.change)
        : setAssistantRole(text, repoKey, set.role, set.change);
      const updated = orFail(io, () =>
        isSessionRole(set.role) ? parseSessionRoleText(next, path, repoKey, set.role) : parseConfigText(next, path),
      );
      orFail(io, () => replaceFile(path, next));
      printJson(io, roleEntries(updated.repos[repoKey], [set.role]));
      io.stderr(NEW_SESSIONS_NOTE);
    });
};
