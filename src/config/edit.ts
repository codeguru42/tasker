import type { AssistantRole } from "../assistant/provider.js";
import { isObject } from "../object.js";
import type { SessionRole } from "./schema.js";

export interface AssistantRoleChange {
  provider?: string;
  model?: string;
  effort?: string;
  // The keys to set in the config of the role. null removes a key.
  config?: Record<string, unknown>;
}

export interface SessionRoleChange extends AssistantRoleChange {
  maxTaskSubagents?: number;
  maxPlannerSubagents?: number;
  // The values to set in the subagents of the role, at each level. A value that is not here stays. null removes nothing.
  subagents?: Record<string, unknown>;
}

// Whole values of a session role, with nothing left to merge.
export interface SessionRoleValues {
  provider: string;
  model: string;
  effort: string;
  config: Record<string, unknown>;
  subagents: Record<string, unknown>;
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
  return editEntry(text, ["repos", repoKey, "assistant", role], (entry) => {
    editRole(entry, change);
  });
}

// The same change for one session role. If the repo has no key sessions or no entry of the role, the function adds it
// with only the given keys. The loader then refuses an entry that is not complete.
export function setSessionRole(text: string, repoKey: string, role: SessionRole, change: SessionRoleChange): string {
  return editEntry(text, ["repos", repoKey], (repo) => {
    const entry = childObject(childObject(repo, "sessions"), role);
    editRole(entry, change);
    if (change.maxTaskSubagents !== undefined) entry.maxTaskSubagents = change.maxTaskSubagents;
    if (change.maxPlannerSubagents !== undefined) entry.maxPlannerSubagents = change.maxPlannerSubagents;
    if (change.subagents !== undefined) {
      entry.subagents = mergeObjects(isObject(entry.subagents) ? entry.subagents : {}, change.subagents);
    }
  });
}

// The same text with these values of one session role in the place of the old ones. The limits of the role stay. An empty
// config goes away.
export function replaceSessionRoleValues(
  text: string,
  repoKey: string,
  role: SessionRole,
  { provider, model, effort, config, subagents }: SessionRoleValues,
): string {
  return editEntry(text, ["repos", repoKey], (repo) => {
    const entry = childObject(childObject(repo, "sessions"), role);
    Object.assign(entry, { provider, model, effort, config, subagents });
    if (Object.keys(config).length === 0) delete entry.config;
  });
}

// The given values on top of the old values. If both values of a key are objects, the function merges them too. null
// stays in the result, and the loader refuses it.
function mergeObjects(old: Record<string, unknown>, given: Record<string, unknown>): Record<string, unknown> {
  // An assignment of each key would lose a key __proto__ without an error. Object.fromEntries keeps it for the loader.
  const merged = Object.entries(given).map(([key, value]) => {
    const before = Object.hasOwn(old, key) ? old[key] : undefined;
    return [key, isObject(before) && isObject(value) ? mergeObjects(before, value) : value] as const;
  });
  return { ...old, ...Object.fromEntries(merged) };
}

// The object at the key of parent. If parent has no such object, the function adds an empty one.
function childObject(parent: Record<string, unknown>, key: string): Record<string, unknown> {
  const old = parent[key];
  if (isObject(old)) return old;
  const added: Record<string, unknown> = {};
  parent[key] = added;
  return added;
}

// Sets the given keys of the entry of a role. A new entry gets them in the order provider, model, effort, config.
function editRole(entry: Record<string, unknown>, change: AssistantRoleChange): void {
  // This step compares the old provider, so it comes before the new one is set.
  const config = change.config === undefined ? entry.config : newConfig(entry, change.provider, change.config);
  if (change.provider !== undefined) entry.provider = change.provider;
  if (change.model !== undefined) entry.model = change.model;
  if (change.effort !== undefined) entry.effort = change.effort;
  if (config === undefined) delete entry.config;
  else entry.config = config;
}

// The given keys on top of the old config of the entry. If the provider changes, the given keys are the whole new
// config. A key with the value null goes away. A config with no key is undefined.
function newConfig(
  entry: Record<string, unknown>,
  provider: string | undefined,
  given: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const sameProvider = provider === undefined || provider === entry.provider;
  const base = sameProvider && isObject(entry.config) ? entry.config : {};
  // An assignment of each key would lose a key __proto__ without an error. Object.fromEntries keeps it for the loader.
  const kept = Object.entries({ ...base, ...given }).filter(([, value]) => value !== null);
  return kept.length === 0 ? undefined : Object.fromEntries(kept);
}

// Walks the steps from the root to an entry, calls edit on the entry and gives the new text.
function editEntry(text: string, steps: string[], edit: (entry: Record<string, unknown>) => void): string {
  const raw: unknown = JSON.parse(text);
  let node = raw;
  let walked = "";
  steps.forEach((step) => {
    walked = walked === "" ? step : `${walked}.${step}`;
    if (!isObject(node) || !Object.hasOwn(node, step) || !isObject(node[step])) {
      throw new Error(`the configuration has no object at ${walked}`);
    }
    node = node[step];
  });
  edit(node as Record<string, unknown>);
  return JSON.stringify(raw, null, 2) + (/\r?\n$/.exec(text)?.[0] ?? "");
}
