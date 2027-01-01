import { randomUUID } from "node:crypto";
import { basename, resolve } from "node:path";
import type { Io } from "../cli.js";
import type { SessionRoleChange } from "../config/edit.js";
import type { SessionRole } from "../config/schema.js";
import { packagePath } from "../package-path.js";
import { fillTemplate } from "../prompts/template.js";
import { readPromptTemplate } from "../prompts/template-file.js";
import { cannotRead, readTextFile } from "../read-text-file.js";
import type { PlannerStore } from "../store/planner-store.js";
import { type RoleStart, sessionArgs, startSessionInNewTab } from "./role-start.js";
import { orFail } from "./shared.js";
import { startValuesOrFail } from "./start-values.js";

// The name of a handoff file. The group is the number.
const HANDOFF_FILE_NAME = /^([1-9]\d*)\.md$/;

export interface HandoffFile {
  path: string; // absolute
  number: string;
}

// Finds the handoff file, or gives its problem. It reads the file only to make sure that the new session can read it.
export function handoffFile(file: string): { file: HandoffFile } | { problem: string } {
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

export interface RoleHandoff {
  role: Exclude<SessionRole, "question">;
  roleId: number;
  ownName: string;
  file: HandoffFile;
  change: SessionRoleChange;
  // The start prompt as <family>/<name>, for example "start/ticket-planner-handoff". The family is its folder in
  // prompt-templates/.
  template: string;
  // The placeholders that only the prompt of this role has.
  fields: Record<string, string | null>;
}

// Starts a new session of the role in a new tab. It uses the start values of the newest session with the change on top,
// and stores the result with the new session.
export async function handOffRole(io: Io, store: PlannerStore, start: RoleStart, handoff: RoleHandoff): Promise<void> {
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
