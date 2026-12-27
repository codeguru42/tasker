// The order of two texts by their UTF-16 code units, as the default sort of an array gives it. No locale rule applies.
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// Compares two numbers that are digit strings, without a conversion to Number, so that a very long number stays exact.
export function compareDigits(a: string, b: string): number {
  const x = a.replace(/^0+(?=\d)/, "");
  const y = b.replace(/^0+(?=\d)/, "");
  return x.length !== y.length ? x.length - y.length : compareText(x, y);
}
