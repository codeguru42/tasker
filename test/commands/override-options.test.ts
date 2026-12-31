import { describe, expect, it } from "vitest";
import { approveCredits } from "../../src/commands/approve-credits.js";
import { execute } from "../../src/commands/execute.js";
import { plan } from "../../src/commands/plan.js";
import { resume } from "../../src/commands/resume.js";
import { retry } from "../../src/commands/retry.js";
import { review } from "../../src/commands/review.js";
import { runHelp } from "../helpers/cli.js";

const NEW_SESSION_NOTE = "Only for a run that starts a new assistant session";

// Each command that takes the override options.
const COMMANDS = [
  ["plan", plan],
  ["execute", execute],
  ["review", review],
  ["retry", retry],
  ["resume", resume],
  ["approve-credits", approveCredits],
] as const;

describe("the override options", () => {
  it.each(COMMANDS)("are in the help of %s, each with the note about a new session", async (name, command) => {
    const { code, help } = await runHelp(command, name);

    expect(code).toBe(0);
    for (const option of ["--provider <provider>", "--model <model>", "--effort <effort>", "--config <json>"]) {
      expect(help).toContain(option);
    }
    expect(help.split(NEW_SESSION_NOTE)).toHaveLength(5);
  });
});
