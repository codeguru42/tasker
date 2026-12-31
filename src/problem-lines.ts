// The problems as a list in an error text, one line each.
export function problemLines(problems: readonly string[]): string {
  return problems.map((problem) => `  - ${problem}`).join("\n");
}
