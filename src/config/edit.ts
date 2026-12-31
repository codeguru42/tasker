import type { AssistantRole } from "../assistant/provider.js";
import { isObject } from "../object.js";
import type { SessionRole } from "./schema.js";

export interface RoleChange {
  model?: string;
  effort?: string;
}

export interface AssistantRoleChange extends RoleChange {
  provider?: string;
  // The keys to set in the config of the role. null removes a key.
  config?: Record<string, unknown>;
}

// The text of a configuration file with the given keys of one assistant role changed. It keeps every other key and the
// key order, writes an indent of two spaces and keeps the line end at the end of text.
// The loader requires assistant.plan, .execute and .review, each with provider, model and effort, and the command loads
// the file before the edit. As a result, the role always exists in text. The function throws when the path is not an
// object. It never makes the role, and it never writes a default.
export function setAssistantRole(
  text: string,
  repoKey: string,
  role: AssistantRole,
  change: AssistantRoleChange,
): string {
  return editEntry(text, ["repos", repoKey, "assistant", role], 0, (entry) => {
    // This step compares the old provider, so it comes before the new one is set.
    if (change.config !== undefined) editConfig(entry, change.provider, change.config);
    if (change.provider !== undefined) entry.provider = change.provider;
    setModelAndEffort(entry, change);
  });
}

// Same as setAssistantRole for the model and the effort of a session role or a subagent role. The keys sessions, models
// and the role are optional in a file. The function adds each one that is missing, so a new role gets the keys model
// and effort in this order.
export function setSessionRoleModel(text: string, repoKey: string, role: SessionRole, change: RoleChange): string {
  return editEntry(text, ["repos", repoKey, "sessions", "models", role], 3, (entry) => {
    setModelAndEffort(entry, change);
  });
}

function setModelAndEffort(entry: Record<string, unknown>, change: RoleChange): void {
  if (change.model !== undefined) entry.model = change.model;
  if (change.effort !== undefined) entry.effort = change.effort;
}

// Puts the given keys on top of the old config of the entry. If the provider changes, the given keys are the whole new
// config. A key with the value null goes away, and so does a config with no key.
function editConfig(
  entry: Record<string, unknown>,
  provider: string | undefined,
  given: Record<string, unknown>,
): void {
  const sameProvider = provider === undefined || provider === entry.provider;
  const base = sameProvider && isObject(entry.config) ? entry.config : {};
  // An assignment of each key would lose a key __proto__ without an error. Object.fromEntries keeps it for the loader.
  const kept = Object.entries({ ...base, ...given }).filter(([, value]) => value !== null);
  if (kept.length === 0) delete entry.config;
  else entry.config = Object.fromEntries(kept);
}

// Walks the steps from the root to an entry, calls edit on the entry and gives the new text. The last `created` steps
// are made as empty objects when they are missing.
function editEntry(
  text: string,
  steps: string[],
  created: number,
  edit: (entry: Record<string, unknown>) => void,
): string {
  const raw: unknown = JSON.parse(text);
  const firstCreated = steps.length - created;
  let node = raw;
  let walked = "";
  steps.forEach((step, index) => {
    walked = walked === "" ? step : `${walked}.${step}`;
    if (isObject(node) && !Object.hasOwn(node, step) && index >= firstCreated) node[step] = {};
    if (!isObject(node) || !Object.hasOwn(node, step) || !isObject(node[step])) {
      throw new Error(`the configuration has no object at ${walked}`);
    }
    node = node[step];
  });
  edit(node as Record<string, unknown>);
  return JSON.stringify(raw, null, 2) + (/\r?\n$/.exec(text)?.[0] ?? "");
}
