export function commandsInHelp(helpText: string, prefix: readonly string[] = []): string[] {
  const lines = helpText.split("\n");
  const usage = `Usage: tasker${prefix.length === 0 ? "" : ` ${prefix.join(" ")}`}`;
  const scopedLines = lines.slice(
    Math.max(
      0,
      lines.findIndex((line) => line.startsWith(usage)),
    ),
  );
  const start = scopedLines.indexOf("Commands:");
  if (start === -1) {
    return [];
  }
  const names: string[] = [];
  for (const line of scopedLines.slice(start + 1)) {
    if (line.trim() === "") {
      break;
    }
    const name = /^ {2}([^\s|]+)/.exec(line)?.[1];
    if (name !== undefined && name !== "help") {
      names.push(name);
    }
  }
  return names;
}

function entryOf(skillText: string, name: string, prefix: readonly string[] = []): string | undefined {
  const lines = skillText.split("\n");
  const start = lines.findIndex((line) => line.trim() === `### \`tasker ${[...prefix, name].join(" ")}\``);
  if (start === -1) {
    return undefined;
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("#"));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n");
}

export function commandsWithoutReference(
  helpText: string,
  skillText: string,
  readReference: (file: string) => string | undefined,
  prefix: readonly string[] = [],
): string[] {
  return commandsInHelp(helpText, prefix).filter((name) => {
    const fullName = [...prefix, name].join("-");
    const entry = entryOf(skillText, name, prefix);
    const file =
      entry === undefined
        ? undefined
        : new RegExp(`\\]\\((references/[a-z-]+\\.md)#tasker-${fullName}\\)`).exec(entry)?.[1];
    if (file === undefined) {
      return true;
    }
    const reference = readReference(file);
    if (reference === undefined) {
      return true;
    }
    return !reference.split("\n").some((line) => line.trim() === `## \`tasker ${[...prefix, name].join(" ")}\``);
  });
}

export function commandsMissingFromSkill(
  helpText: string,
  skillText: string,
  prefix: readonly string[] = [],
): string[] {
  return commandsInHelp(helpText, prefix).filter((name) => entryOf(skillText, name, prefix) === undefined);
}
