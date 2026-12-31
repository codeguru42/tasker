import { z } from "zod";
import { isObject } from "../object.js";
import { parseConfigText } from "./load.js";
import { type Config, ConfigError, ownKeysOf, type SessionRole } from "./schema.js";

// The configuration in text after a change of one session role. The loader names only the first missing object of a
// path. As a result, this function adds a line for each missing subagent of the role that the loader does not name.
export function parseSessionRoleText(text: string, path: string, repoKey: string, role: SessionRole): Config {
  try {
    return parseConfigText(text, path);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    const entry = childOf(childOf(childOf(childOf(JSON.parse(text), "repos"), repoKey), "sessions"), role);
    const missing = missingSubagents(z.object(ownKeysOf(role)), entry, `repos.${repoKey}.sessions.${role}`)
      .filter((missingPath) => !error.issues.some((issue) => issue.startsWith(`${missingPath}: `)))
      .map((missingPath) => `${missingPath}: is missing`);
    throw new ConfigError([...error.issues, ...missing]);
  }
}

// The paths of the missing subagents below an entry, at each level. schema is the schema of the entry, and path is its
// path. An undefined entry has no subagent. For a value of a wrong type, the loader names the value, so the function
// gives no path below it.
function missingSubagents(schema: z.ZodObject, entry: unknown, path: string): string[] {
  const subagentsSchema: unknown = schema.shape.subagents;
  const subagents = childOf(entry, "subagents");
  if (!(subagentsSchema instanceof z.ZodObject) || !isObjectOrMissing(entry) || !isObjectOrMissing(subagents)) {
    return [];
  }
  return Object.entries(subagentsSchema.shape).flatMap(([name, subagentSchema]) => {
    const subagent = childOf(subagents, name);
    const subagentPath = `${path}.subagents.${name}`;
    const below = subagentSchema instanceof z.ZodObject ? missingSubagents(subagentSchema, subagent, subagentPath) : [];
    return subagent === undefined ? [subagentPath, ...below] : below;
  });
}

// The value at the key of parent, or undefined if parent is not an object.
function childOf(parent: unknown, key: string): unknown {
  return isObject(parent) && Object.hasOwn(parent, key) ? parent[key] : undefined;
}

function isObjectOrMissing(value: unknown): boolean {
  return value === undefined || isObject(value);
}
