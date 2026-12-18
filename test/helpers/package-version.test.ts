import { describe, expect, it } from "vitest";
import { readVersion } from "../../src/version.js";
import { packageVersion } from "./package-version.js";

describe("packageVersion", () => {
  it("gives the version of package.json", () => {
    expect(packageVersion()).toBe(readVersion());
  });
});
