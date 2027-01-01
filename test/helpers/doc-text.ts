/** Helpers for the text of a doc, used by the tests of the planner prompt templates. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import { packagePath } from "../../src/package-path.js";

/** Give the text of the file of the package at the path. The path starts at the package root. */
export function readDoc(path: string): string {
  return readFileSync(packagePath(path), "utf8");
}

/** Give the relative path of each file under a folder of the package, found by a recursive read. */
export function filesUnder(folder: string): string[] {
  const found: string[] = [];
  const walk = (relative: string): void => {
    for (const entry of readdirSync(packagePath(relative), { withFileTypes: true })) {
      const child = join(relative, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) found.push(child);
    }
  };
  walk(folder);
  return found;
}

/** Assert that the text holds each of the words, each one after the end of the one before it. */
export function expectOrder(text: string, steps: readonly string[]): void {
  let from = 0;
  for (const step of steps) {
    const place = text.indexOf(step, from);
    expect(place, `"${step}" is missing or has the wrong place`).toBeGreaterThanOrEqual(0);
    from = place + step.length;
  }
}

/** Give the text with each run of white space turned into one space, so that wrapped lines match. */
export function flat(text: string | undefined): string {
  return (text ?? "").replace(/\s+/g, " ");
}

/**
 * Give the lines after the line `## <heading>`, up to the next line that starts with `#`
 * or up to the end of the text. Blank lines at the start and at the end are removed.
 * Give `undefined` if the heading is missing.
 */
export function markdownSection(text: string, heading: string): string | undefined {
  const lines = text.split("\n");
  const start = lines.indexOf(`## ${heading}`);
  if (start === -1) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("#"));
  const section = end === -1 ? rest : rest.slice(0, end);
  let first = 0;
  let last = section.length;
  while (first < last && section[first]?.trim() === "") first += 1;
  while (last > first && section[last - 1]?.trim() === "") last -= 1;
  return section.slice(first, last).join("\n");
}

/** Give the text after the line `## <heading>` up to the next `## ` line, with its subsections. */
export function markdownSectionWithParts(text: string, heading: string): string | undefined {
  const [, ...sections] = `\n${text}`.split("\n## ");
  const section = sections.find((part) => part.split("\n", 1)[0] === heading);
  return section?.slice(heading.length).trim();
}

/** Give the `### <heading>` subsection through the next heading with one to three `#` marks or end of text. */
export function markdownSubsection(text: string, heading: string): string {
  const marker = `### ${heading}`;
  const lines = text.split("\n");
  const startLine = lines.findIndex((line) => line === marker);
  if (startLine < 0) return "";
  const start = lines.slice(0, startLine).join("\n").length + (startLine > 0 ? 1 : 0);
  const rest = text.slice(start + marker.length);
  const boundary = /\n#{1,3} /.exec(rest)?.index;
  return text.slice(start, boundary === undefined ? undefined : start + marker.length + boundary);
}

/** Give each doc path in the text, in order, with no duplicates. */
export function docPaths(text: string): string[] {
  const matches = text.match(/docs\/[A-Za-z0-9_./-]+\.md/g) ?? [];
  return [...new Set(matches)];
}

/** Give the words of the text, split on white space, with no empty word. */
export function words(text: string): string[] {
  return text.split(/\s+/).filter((word) => word !== "");
}

/**
 * Give each run of `size` words of `body` that also occurs as a run in `doc`.
 * Line breaks count as white space. Each run has one space between its words
 * and occurs one time in the result.
 */
export function sharedWordRuns(body: string, doc: string, size = 8): string[] {
  const docWords = words(doc);
  const docRuns = new Set<string>();
  for (let i = 0; i + size <= docWords.length; i += 1) {
    docRuns.add(docWords.slice(i, i + size).join(" "));
  }
  const bodyWords = words(body);
  const shared = new Set<string>();
  for (let i = 0; i + size <= bodyWords.length; i += 1) {
    const run = bodyWords.slice(i, i + size).join(" ");
    if (docRuns.has(run)) shared.add(run);
  }
  return [...shared];
}

const START_BLOCK_FIRST = "Do the start steps in the folder where your session starts";
const START_BLOCK_LAST = "After a pull that passed";

/**
 * Give the start steps of an issue prompt: the lines from the first line that starts with
 * the start line to the first later line that starts with the last line, both included.
 * Give `undefined` if either line is missing.
 */
export function startBlock(body: string): string | undefined {
  const lines = body.split("\n");
  const first = lines.findIndex((line) => line.startsWith(START_BLOCK_FIRST));
  if (first === -1) return undefined;
  const offset = lines.slice(first + 1).findIndex((line) => line.startsWith(START_BLOCK_LAST));
  if (offset === -1) return undefined;
  return lines.slice(first, first + 1 + offset + 1).join("\n");
}
