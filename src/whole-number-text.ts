// True when the text is a whole number of 1 or more, with no sign and no leading zero.
export function isWholeNumberText(text: string): boolean {
  return /^[1-9][0-9]*$/.test(text);
}
