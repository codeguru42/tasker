// True when the text is a whole number of 1 or more, with no sign and no leading zero.
export function isWholeNumberText(text: string): boolean {
  return /^[1-9][0-9]*$/.test(text);
}

// The number in a file name <number>.md, as text. Each other name gives undefined.
export function fileNumberText(name: string): string | undefined {
  if (!name.endsWith(".md")) return undefined;
  const text = name.slice(0, -".md".length);
  return isWholeNumberText(text) ? text : undefined;
}
