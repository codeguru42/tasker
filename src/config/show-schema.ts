import { z } from "zod";
import { fillUnsetKeys, schemaEntries } from "./schema-entries.js";
import { type Config, buildConfigSchema } from "./schema.js";

function configJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(buildConfigSchema(process.env, process.env.HOME ?? "/"), {
    io: "input",
    unrepresentable: "any",
  });
}

export function configSchemaEntries(keyPath?: string): ReturnType<typeof schemaEntries> {
  const entries = schemaEntries(configJsonSchema());
  if (keyPath === undefined) return entries;
  const selected = entries.filter((entry) => entry.path === keyPath || entry.path.startsWith(`${keyPath}.`));
  return selected;
}

// config with null for each schema key that it does not hold. An unset object is null, without its inner keys.
export function configWithUnsetKeys(config: Config): { repos: Record<string, unknown> } {
  return fillUnsetKeys(configJsonSchema(), config) as { repos: Record<string, unknown> };
}
