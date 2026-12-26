import { describe, expect, it } from "vitest";
import { taskCommands } from "../../src/commands/index.js";
import type { RegisterCommand } from "../../src/cli.js";
import { captureIo, greet, helpText, runCli, runCommand, runHelp, runTaskCommand, runTaskHelp } from "./cli.js";
import { failureOf } from "./errors.js";

const farewell: RegisterCommand = (program) => {
  program.command("farewell").description("Say goodbye");
};

describe("runCommand", () => {
  it("routes a production task command and a same-name fixture to their own help", async () => {
    const fixtureStatus: RegisterCommand = (program) => {
      program.command("status").description("Fixture status");
    };
    const production = await runCommand(taskCommands, "status", "--help");
    const fixture = await runCommand(fixtureStatus, "status", "--help");
    const productionHelp = await runHelp(taskCommands, "status");
    const fixtureHelp = await runHelp(fixtureStatus, "status");

    expect(production.out).toContain("Usage: tasker task status");
    expect(productionHelp.help).toContain("Usage: tasker task status");
    expect(fixture.out).toContain("Usage: tasker status");
    expect(fixture.out).toContain("Fixture status");
    expect(fixtureHelp.help).toContain("Usage: tasker status");
    expect(fixtureHelp.help).toContain("Fixture status");
  });

  it("routes the task view show-events to the task group", async () => {
    const result = await runCommand(undefined, "show-events", "--help");

    expect(result.code).toBe(0);
    expect(result.out).toContain("Usage: tasker task show-events");
  });

  it("keeps the root command spec-planner at the root", async () => {
    const result = await runCommand(undefined, "spec-planner", "--help");

    expect(result.code).toBe(0);
    expect(result.out).toContain("Usage: tasker spec-planner");
    expect(result.out).not.toContain("Usage: tasker task spec-planner");
  });

  it("does not route a command to the task group for an explicit empty fixture list", async () => {
    const result = await runCommand([], "status");

    expect(result.code).toBe(1);
    expect(result.out).not.toContain("Usage: tasker task status");
    expect(result.err).toContain("status");
  });

  it("runs a command from a list", async () => {
    const result = await runCommand([greet, farewell], "farewell", "--help");

    expect(result.code).toBe(0);
    expect(result.out).toContain("Say goodbye");
  });

  it("gives the help text and code 0 for --help", async () => {
    const result = await runCommand(greet, "greet", "--help");

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    expect(result.out).toContain("Say hello");
    expect(result.out).toContain("Who to greet");
  });

  it("gives code 1 and an error on stderr for an unknown option", async () => {
    const result = await runCommand(greet, "greet", "--bogus");

    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toContain("--bogus");
  });
});

describe("runHelp", () => {
  it("gets help for a command from a list", async () => {
    const { code, help } = await runHelp([greet, farewell], "farewell");

    expect(code).toBe(0);
    expect(help).toContain("Say goodbye");
  });

  it("gives code 0 and the help text of the command", async () => {
    const { code, help } = await runHelp(greet, "greet");

    expect(code).toBe(0);
    expect(help).toContain("Say hello");
    expect(help).toContain("--name <name> Who to greet");
  });

  it("joins a wrapped description to one line", async () => {
    const description =
      "Say hello to the person whose name you give with the name option, and then say goodbye to that same person";
    const longGreet: RegisterCommand = (program) => {
      program.command("greet").description(description);
    };

    const { help } = await runHelp(longGreet, "greet");

    expect(help).toContain(description);
    expect(help).not.toMatch(/\s{2,}|\n/);
  });
});

describe("captureIo", () => {
  it("has no prompt with no options", () => {
    expect(captureIo().prompt).toBeUndefined();
  });

  it("answers each question in turn and records it", async () => {
    const io = captureIo({ answers: ["a", "b"] });
    await expect(io.prompt?.("first? ")).resolves.toBe("a");
    await expect(io.prompt?.("second? ")).resolves.toBe("b");
    expect(io.questions).toEqual(["first? ", "second? "]);
  });

  it("rejects when no answer is left", async () => {
    const io = captureIo({ answers: [] });
    await expect(failureOf(io.prompt?.("more? ") ?? Promise.resolve(""), Error)).resolves.toBeInstanceOf(Error);
    expect(io.questions).toEqual(["more? "]);
  });
});

describe("helpText", () => {
  it("gives the help text of tasker with the given commands", async () => {
    const text = await helpText(["--help"], [greet]);

    expect(text).toContain("greet");
    expect(text).toContain("Say hello");
  });

  it("runs the explicit argv with production commands when registrations are omitted", async () => {
    const result = await runCli(["task", "--help"]);

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    expect(result.questions).toEqual([]);
    expect(result.out).toContain("Commands:");
  });

  it("keeps the result shapes of the task helpers", async () => {
    const result = await runTaskCommand("plan", "--help");
    const help = await runTaskHelp("plan");

    expect(result).toMatchObject({ code: 0, err: "", questions: [] });
    expect(result.out).toContain("Usage: tasker task plan [options] <issue>");
    expect(help.code).toBe(0);
    expect(help.help).toContain("--repo <key>");
  });

  it("captures prompt questions and passes supplied answers", async () => {
    const ask: RegisterCommand = (program, io) => {
      program.command("ask").action(async () => io.stdout(`${(await io.prompt?.("name? ")) ?? ""}\n`));
    };

    const result = await runCli(["ask"], { commands: [ask], answers: ["Ada"] });

    expect(result).toEqual({ code: 0, out: "Ada\n", err: "", questions: ["name? "] });
  });
});
