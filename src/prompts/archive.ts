import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createMissingFile } from "../create-missing-file.js";
import { dataRootLayout } from "../store/layout.js";

// docs/dev/code/assistants.md gives the reasons for the version and the archive.
export function promptVersion(name: string, template: string): string {
  if (name.includes("@")) throw new Error(`prompt name must not hold "@": ${name}`);
  return `${name}@${createHash("sha256").update(template).digest("hex").slice(0, 12)}`;
}

export function archivePrompt(dataRoot: string, name: string, template: string): { version: string; path: string } {
  const version = promptVersion(name, template);
  const dir = dataRootLayout(dataRoot).prompts;
  const path = join(dir, `${version}.md`);
  mkdirSync(dir, { recursive: true });
  createMissingFile(path, template);
  return { version, path };
}
