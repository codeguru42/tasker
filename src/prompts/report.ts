import { fillTemplate, placeholderNames } from "./template.js";

export interface ReportData {
  name: string;
  template: string;
  values: Readonly<Record<string, string>>;
}

// Fills a report template, which has LF line ends only. Blank lines divide the template into blocks, and a block whose
// placeholders have no value drops out. A value that is empty or only white space is no value.
export function fillReport({ name, template, values }: ReportData): string {
  const known = placeholderNames(template);
  const given = new Map<string, string>();
  for (const [key, value] of Object.entries(values)) {
    if (!known.has(key)) throw new Error(`report ${name} has no {{${key}}} to fill`);
    if (value.trim() !== "") given.set(key, value);
  }

  // The split comes before the fill, so a blank line inside a value makes no new block.
  const blocks = template.replace(/\n+$/, "").split(/\n(?:[ \t]*\n)+/);
  const filled: string[] = [];
  for (const block of blocks) {
    const names = placeholderNames(block);
    const blockValues = Object.fromEntries([...given].filter(([key]) => names.has(key)));
    if (names.size > 0 && Object.keys(blockValues).length === 0) continue;
    filled.push(fillTemplate(name, block, blockValues));
  }
  return filled.map((block) => `${block}\n`).join("\n");
}
