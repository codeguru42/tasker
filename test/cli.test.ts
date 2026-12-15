import { readFileSync } from "node:fs";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { createDefaultIo, type RegisterCommand, run } from "../src/cli.js";
import { captureIo, greet, runCli, runTaskCommand } from "./helpers/cli.js";
import { packageVersion } from "./helpers/package-version.js";
import { eventsOf, latestTaskOf, seedTasks } from "./helpers/store.js";
import { useProcessEnv, useTempDir, writeFileWithParents } from "./helpers/temp.js";

const ROOT_COMMANDS = [
  "show-config",
  "show-config-schema",
  "show-quota",
  "doctor",
  "install-skills",
  "model",
  "plan-spec",
  "task",
];
const TASK_COMMANDS = [
  "start",
  "plan",
  "refine",
  "reopen",
  "approve",
  "unapprove",
  "execute",
  "verify",
  "review",
  "dismiss-review",
  "retry",
  "resume",
  "approve-credits",
  "accept",
  "merge",
  "push",
  "open-pr",
  "mark-landed",
  "update-branch",
  "finish",
  "abort",
];
const TASK_VIEWS = [
  "status",
  "show",
  "show-events",
  "show-bootstrap",
  "show-plan",
  "show-questions",
  "show-review",
  "show-verify",
];

function commandNames(text: string): string[] {
  const section = text.split("Commands:\n")[1]?.split("\n\n")[0] ?? "";
  return section.split("\n").flatMap((line) => /^ {2}([^\s|]+)/.exec(line)?.[1] ?? []);
}

describe("run", () => {
  it("lists the root and nested task command sets", async () => {
    const root = await runCli(["--help"]);
    const task = await runTaskCommand("--help");

    expect(
      commandNames(root.out)
        .filter((name) => name !== "help")
        .sort(),
    ).toEqual([...ROOT_COMMANDS].sort());
    expect(
      commandNames(task.out)
        .filter((name) => name !== "help")
        .sort(),
    ).toEqual([...TASK_COMMANDS, ...TASK_VIEWS].sort());
  });

  it("uses the same help for help task and task --help", async () => {
    const helpTask = await runCli(["help", "task"]);
    const taskHelp = await runTaskCommand("--help");

    expect(helpTask).toMatchObject({ code: 0, err: "" });
    expect(helpTask.out).toBe(taskHelp.out);
  });

  it("prints root leaf help from both help forms", async () => {
    for (const name of ROOT_COMMANDS) {
      const help = await runCli(["help", name]);
      const flag = await runCli([name, "--help"]);
      expect(help).toMatchObject({ code: 0, err: "" });
      expect(help.out).toBe(flag.out);
    }
  });

  it("prints nested plan help", async () => {
    const result = await runTaskCommand("plan", "--help");
    expect(result.code).toBe(0);
    expect(result.out).toContain("Usage: tasker task plan [options] <issue>");
    expect(result.out).toContain("--repo <key>");
  });

  it("keeps measured help behavior for group and unknown names", async () => {
    const bareTask = await runCli(["task"]);
    const unknown = await runTaskCommand("nope");
    const helpPlan = await runCli(["help", "plan"]);

    expect(bareTask.code).toBe(1);
    expect(bareTask.out).toBe("");
    expect(bareTask.err).toContain("Usage: tasker task [options] [command]");
    expect(unknown.code).toBe(1);
    expect(unknown.out).toBe("");
    expect(unknown.err).toContain("unknown command 'nope'");
    expect(helpPlan.code).toBe(1);
    expect(helpPlan.out).toBe("");
    expect(helpPlan.err).toContain("Usage: tasker [options] [command]");
  });

  it("rejects old task command forms without changing the test data root", async () => {
    const dataRoot = useTempDir("tasker-old-command-data-");
    const config = useTempDir("tasker-old-command-config-");
    const configPath = `${config}/config.json`;
    writeFileWithParents(configPath, JSON.stringify({ dataRoot, obsolete: true }));
    seedTasks(dataRoot, [
      {
        issueKey: "codeguru42/tasker#1",
        repoKey: "codeguru42/tasker",
        state: "workspace_ready",
        at: "2026-01-01T00:00:00.000Z",
      },
    ]);
    useProcessEnv({ TASKER_CONFIG: configPath });
    const before = readFileSync(configPath, "utf8");
    const taskBefore = latestTaskOf(dataRoot, "codeguru42/tasker#1");
    const eventsBefore = eventsOf(dataRoot, "codeguru42/tasker#1");
    const args: Record<string, string[]> = Object.fromEntries(
      [...TASK_COMMANDS, ...TASK_VIEWS].map((name) => [
        name,
        name === "status"
          ? []
          : [
              "codeguru42/tasker#1",
              ...(name === "reopen" ? ["feedback"] : name === "dismiss-review" ? ["reason"] : []),
            ],
      ]),
    );

    for (const name of [...TASK_COMMANDS, ...TASK_VIEWS]) {
      const result = await runCli([name, ...(args[name] ?? [])]);
      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain(`unknown command '${name}'`);
      expect(readFileSync(configPath, "utf8")).toBe(before);
      expect(latestTaskOf(dataRoot, "codeguru42/tasker#1")).toEqual(taskBefore);
      expect(eventsOf(dataRoot, "codeguru42/tasker#1")).toEqual(eventsBefore);
    }
  });

  it("shows root help for both help flags after each old task name", async () => {
    for (const name of [...TASK_COMMANDS, ...TASK_VIEWS]) {
      for (const flag of ["--help", "-h"]) {
        const result = await runCli([name, flag]);
        expect(result.code).toBe(0);
        expect(result.out).toContain("Usage: tasker [options] [command]");
        expect(result.err).toBe("");
      }
    }
  });
  it("prints the package version for --version", async () => {
    const io = captureIo();

    const code = await run(["--version"], { commands: [], io });

    expect(code).toBe(0);
    expect(io.out.join("")).toBe(`${packageVersion()}\n`);
  });

  it("gives --version after a command to that command", async () => {
    const sp: RegisterCommand = (program, io) => {
      program
        .command("sp")
        .option("--version <n>", "The plan version")
        .action((options: { version?: string }) => io.stdout(`${String(options.version)}\n`));
    };
    const io = captureIo();

    const code = await run(["sp", "--version", "2"], { commands: [sp], io });

    expect(code).toBe(0);
    expect(io.out.join("")).toBe("2\n");
  });

  it("hands the Io to each command", async () => {
    const say: RegisterCommand = (program, io) => {
      program.command("say").action(() => io.stdout("hi\n"));
    };
    const io = captureIo();

    const code = await run(["say"], { commands: [say], io });

    expect(code).toBe(0);
    expect(io.out.join("")).toBe("hi\n");
  });

  it("lists commands in --help", async () => {
    const io = captureIo();

    const code = await run(["--help"], { commands: [greet], io });

    expect(code).toBe(0);
    expect(io.out.join("")).toContain("greet");
    expect(io.out.join("")).toContain("Say hello");
  });

  it("lists task in root help and open-pr in task help", async () => {
    const io = captureIo();

    const code = await run(["--help"], { io });

    expect(code).toBe(0);
    expect(io.out.join("")).toContain("task");
    const task = await runTaskCommand("--help");
    expect(task.out).toContain("open-pr");
  });

  it("lists the options of a command in <command> --help", async () => {
    const io = captureIo();

    const code = await run(["greet", "--help"], { commands: [greet], io });

    expect(code).toBe(0);
    expect(io.out.join("")).toContain("--name <name>");
    expect(io.out.join("")).toContain("Who to greet");
  });

  it("rejects an unknown option and points to --help", async () => {
    const io = captureIo();

    const code = await run(["--bogus"], { commands: [greet], io });

    expect(code).toBe(1);
    expect(io.err.join("")).toContain("unknown option '--bogus'");
    expect(io.err.join("")).toContain("tasker --help");
  });

  it("rejects an unknown option of a command", async () => {
    const io = captureIo();

    const code = await run(["greet", "--bogus"], { commands: [greet], io });

    expect(code).toBe(1);
    expect(io.err.join("")).toContain("unknown option '--bogus'");
  });

  it("rejects an unknown command", async () => {
    const io = captureIo();

    const code = await run(["bogus"], { commands: [greet], io });

    expect(code).toBe(1);
    expect(io.err.join("")).toContain("unknown command 'bogus'");
  });

  it("rejects an unknown command when no commands exist", async () => {
    const io = captureIo();

    const code = await run(["bogus"], { commands: [], io });

    expect(code).toBe(1);
    expect(io.err.join("")).toContain("bogus");
    expect(io.err.join("")).toContain("tasker --help");
  });

  it("suggests a similar command for a mistyped command", async () => {
    const io = captureIo();

    const code = await run(["gret"], { commands: [greet], io });

    expect(code).toBe(1);
    expect(io.err.join("")).toContain("unknown command 'gret'");
    expect(io.err.join("")).toContain("Did you mean greet?");
  });

  it("reports a mistyped command before the options of that command", async () => {
    const io = captureIo();

    const code = await run(["gret", "--name", "bob"], { commands: [greet], io });

    expect(code).toBe(1);
    expect(io.err.join("")).toContain("unknown command 'gret'");
    expect(io.err.join("")).toContain("Did you mean greet?");
    expect(io.err.join("")).not.toContain("unknown option");
  });

  it.each([
    { label: "no commands", commands: [] },
    { label: "commands", commands: [greet] },
  ])("prints the --help usage to stderr and fails when given no arguments, with $label", async ({ commands }) => {
    const helpIo = captureIo();
    await run(["--help"], { commands, io: helpIo });

    const io = captureIo();
    const code = await run([], { commands, io });

    expect(code).toBe(1);
    expect(io.out.join("")).toBe("");
    expect(io.err.join("")).toBe(helpIo.out.join(""));
  });

  it("does not show the internal operands placeholder in the usage line", async () => {
    const helpIo = captureIo();

    const helpCode = await run(["--help"], { commands: [greet], io: helpIo });

    expect(helpCode).toBe(0);
    expect(helpIo.out.join("")).toContain("Usage: tasker [options] [command]");
    expect(helpIo.out.join("")).not.toContain("operands");

    const bareIo = captureIo();

    await run([], { commands: [greet], io: bareIo });

    expect(bareIo.err.join("")).not.toContain("operands");
  });
});

describe("createDefaultIo", () => {
  function streams(isTTY: boolean, ttyOutput = false) {
    const stdin = Object.assign(new PassThrough(), { isTTY });
    const stdout = new PassThrough();
    const stderr = Object.assign(new PassThrough(), { isTTY: ttyOutput });
    return { stdin, stdout, stderr };
  }

  it("has no prompt when stdin is not a terminal", () => {
    expect(createDefaultIo(streams(false)).prompt).toBeUndefined();
  });

  it("writes the question to stderr and resolves the line", async () => {
    const s = streams(true);
    const io = createDefaultIo(s);
    const chunks: string[] = [];
    s.stderr.on("data", (chunk) => chunks.push(String(chunk)));

    const answer = io.prompt?.("Base branch: ");
    s.stdin.write("dev\n");

    await expect(answer).resolves.toBe("dev");
    expect(chunks.join("")).toContain("Base branch: ");
    expect(s.stdin.isPaused()).toBe(true);
  });

  it("holds no input listener until a prompt runs", () => {
    const s = streams(true);
    createDefaultIo(s);

    expect(s.stdin.listenerCount("data")).toBe(0);
    expect(s.stdin.listenerCount("keypress")).toBe(0);
  });

  it("rejects when the input closes with no line", async () => {
    const s = streams(true);
    const answer = createDefaultIo(s).prompt?.("Base branch: ");
    s.stdin.end();

    await expect(answer).rejects.toThrow("no answer: the input closed");
  });

  it("rejects when the question is cancelled with Ctrl-C", async () => {
    // A terminal output puts readline in terminal mode, where Ctrl-C is a key.
    const s = streams(true, true);
    const answer = createDefaultIo(s).prompt?.("Base branch: ");
    // The test writes the raw byte to stdin.
    s.stdin.write("\x03");
    const unsettled = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("the prompt did not settle")), 1000).unref();
    });

    await expect(Promise.race([answer, unsettled])).rejects.toThrow("no answer: the question was cancelled");
    expect(s.stdin.isPaused()).toBe(true);
  });
});
