import { readFileSync } from "node:fs";

// The expected value of tests, so this helper does not use the code under test.
export function packageVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  return pkg.version;
}
