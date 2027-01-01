import { randomUUID } from "node:crypto";
import { basename, resolve } from "node:path";
import type { Command } from "commander";
import type { Io } from "../cli.js";
import type { SessionRoleChange } from "../config/edit.js";
import type { SessionRole } from "../config/schema.js";
import { packagePath } from "../package-path.js";
import { fillTemplate } from "../prompts/template.js";
import { readPromptTemplate } from "../prompts/template-file.js";
import { cannotRead, readTextFile } from "../read-text-file.js";
import { openPlannerStore, type PlannerStore } from "../store/planner-store.js";
import {
  resolveRoleStart,
  type RoleStart,
  type RoleStartOptions,
  sessionArgs,
  startEntryOrFail,
  startSessionInNewTab,
} from "./role-start.js";
import { orFail, orFailAsync } from "./shared.js";
import {
  addStartOverrideOptions,
  HANDOFF_KEEPS_NOTE,
  startChangeOrFail,
  type StartOverrideFlags,
  startValuesOrFail,
} from "./start-values.js";

// The options of a handoff command.
export type HandoffOptions = RoleStartOptions & StartOverrideFlags;

// The name of a handoff file. The group is the number.
const HANDOFF_FILE_NAME = /^([1-9]\d*)\.md$/;

interface HandoffFile {
  path: string; // absolute
  number: string;
}

// Finds the handoff file, or gives its problem. It reads the file only to make sure that the new session can read it.
function handoffFile(file: string): { file: HandoffFile } | { problem: string } {
  const number = HANDOFF_FILE_NAME.exec(basename(file))?.[1];
  if (number === undefined) {
    return {
      problem: `the name of the handoff file must be <number>.md, with a number from 1 and no leading zero: ${JSON.stringify(file)}`,
    };
  }
  const path = resolve(file);
  const read = readTextFile(path);
  if (read.text !== undefined) return { file: { path, number } };
  const name = `the handoff file ${path}`;
  return { problem: read.missing ? `${name} does not exist` : cannotRead(name, read.error) };
}

// The data of the open role that the handoff needs. Each command finds it in its own way.
interface OpenRole {
  roleId: number;
  ownName: string;
  // The start prompt as <family>/<name>, for example "start/ticket-planner-handoff". The family is its folder in
  // prompt-templates/.
  template: string;
  // The placeholders that only the prompt of this role has.
  fields: Record<string, string | null>;
}

interface RoleHandoff extends OpenRole {
  role: Exclude<SessionRole, "question">;
  file: HandoffFile;
  change: SessionRoleChange;
}

// Starts a new session of the role in a new tab. It uses the start values of the newest session with the change on top,
// and stores the result with the new session.
async function handOffRole(io: Io, store: PlannerStore, start: RoleStart, handoff: RoleHandoff): Promise<void> {
  const { role, roleId, ownName, file, change, template, fields } = handoff;
  const { repoKey, currentPane, reportPaneId } = start;
  const stored = orFail(io, () => store.newestStartValues(roleId));
  const values = startValuesOrFail(io, start, role, change, stored);
  const sessionId = randomUUID();
  const args = orFail(io, () => sessionArgs(ownName, values, sessionId));
  const prompt = orFail(io, () =>
    fillTemplate(template, readPromptTemplate(packagePath(`prompt-templates/${template}.md`)).body, {
      ...fields,
      REPO_KEY: repoKey,
      OWN_NAME: ownName,
      REPORT_PANE_ID: reportPaneId,
      SCRIPTS_DIR: packagePath("herdr-scripts"),
      SESSION_HANDOFF_PATH: file.path,
      SUBAGENT_OVERRIDES: JSON.stringify(values.subagents),
    }),
  );
  await startSessionInNewTab(io, {
    workspaceId: currentPane.workspaceId,
    ownName,
    agentNameSuffix: `-${file.number}`,
    kind: values.provider,
    args,
    prepare: ({ tabId, paneId }) => {
      const startValues = { sessionId, ...values };
      const sessionRowId = store.addRoleSession({
        roleId,
        tabId,
        paneId,
        reportPaneId,
        orchestratorOwnName: role === "orchestrator" ? ownName : undefined,
        startValues,
      });
      return {
        prompt,
        rows: {
          remove: () => store.removeRoleSession(sessionRowId),
          removalError: "cannot remove the new session from the role database",
        },
      };
    },
  });
}

// Does all steps of a handoff command. Only the search for the open role differs between the roles.
export async function runRoleHandoff(
  io: Io,
  handoff: {
    role: RoleHandoff["role"];
    initialName: string;
    file: string;
    options: HandoffOptions;
    // Finds the open role, or stops the command.
    openRole: (store: PlannerStore, start: RoleStart) => OpenRole | Promise<OpenRole>;
  },
): Promise<void> {
  const { role, initialName, options, openRole } = handoff;
  const found = handoffFile(handoff.file);
  if ("problem" in found) {
    // This call always stops the command. It adds the problems of the options.
    startChangeOrFail(io, options, { problems: [found.problem] });
    return;
  }
  const change = startChangeOrFail(io, options);
  const start = await resolveRoleStart(io, initialName, options);
  // The role database does not exist after a stop for a missing entry, so this check comes before the store opens.
  startEntryOrFail(io, start, role);

  const store = await orFailAsync(io, () => openPlannerStore(start.config, process.env));
  try {
    const open = await openRole(store, start);
    await handOffRole(io, store, start, { ...open, role, file: found.file, change });
  } finally {
    store.close();
  }
}

// Adds the command handoff to the group of a role.
export function registerHandoff(
  group: Command,
  io: Io,
  handoff: {
    description: string;
    initialNameDescription: string;
    handOff: (io: Io, initialName: string, file: string, options: HandoffOptions) => Promise<void>;
  },
): void {
  const command = group
    .command("handoff")
    .description(handoff.description)
    .argument("<initial name>", handoff.initialNameDescription)
    .argument("<file>", "The handoff file of the old session, with the name <number>.md")
    .option("--repo <key>", "Use the repo with this key")
    .option("--report-to <pane-id>", "Send the ack to this herdr pane");
  addStartOverrideOptions(command, { note: HANDOFF_KEEPS_NOTE }).action(
    async (initialName: string, file: string, options: HandoffOptions) =>
      handoff.handOff(io, initialName, file, options),
  );
}
