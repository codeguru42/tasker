import { describe, expect, it } from "vitest";
import { relativeSessionFolderReason, untrustedExtensionReason } from "./pi-reasons.js";

describe("relativeSessionFolderReason", () => {
  it("gives the reason of a relative session folder", () => {
    expect(relativeSessionFolderReason("rel/s")).toBe(
      "TASKER_PI_CODING_AGENT_SESSION_DIR must be an absolute path, got rel/s",
    );
  });
});

describe("untrustedExtensionReason", () => {
  it("names the key of the role two times and the details", () => {
    expect(untrustedExtensionReason("review", "builtin:codemode (built-in)")).toBe(
      "pi can load extensions that assistant.review.config.trustedExtensions does not list: builtin:codemode (built-in). If the role has the provider pi, add each key to assistant.review.config.trustedExtensions of the repo. If the run starts a new session with override options, give the whole list as trustedExtensions in --config.",
    );
  });
});
