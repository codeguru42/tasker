import { readFile, rename, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { z } from "zod";
import { errnoCode } from "../errno.js";
import { buildHerdrAgentStartArgs, commandText, HerdrCommandError } from "./command.js";
import {
  closeHerdrQuestionPane,
  openHerdrQuestionPane,
  reuseHerdrQuestionPane,
  sendHerdrPaneMessage,
  showHerdrQuestionNotification,
  type JudgeFirstReply,
} from "./question-panes.js";
import { closeOwnHerdrTab, openHerdrTab, startHerdrSessionWithScreen, waitForHerdrSessionName } from "./tabs.js";

const text = z.string();
const nonempty = z.string().min(1);
const stringList = z.array(z.string());
const openInput = z.object({
  ownerPaneId: nonempty,
  cwd: nonempty,
  agentName: nonempty,
  kind: nonempty,
  args: stringList,
  prompt: text,
  decisionDir: nonempty,
});
const reuseInput = z.object({ paneId: nonempty, prompt: text, decisionDir: nonempty });
const startInput = z.object({
  cwd: nonempty,
  label: nonempty,
  agentName: nonempty,
  kind: nonempty,
  args: stringList,
  prompt: text,
  decisionDir: nonempty,
});

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function failureReport(error: unknown): Record<string, unknown> {
  if (error instanceof HerdrCommandError) {
    return {
      name: error.name,
      message: error.message,
      code: error.code,
      stage: error.stage,
      command: error.command,
      paneId: error.paneId,
      tabId: error.tabId,
      stdout: error.stdout,
      stderr: error.stderr,
      exitCode: error.exitCode,
      signal: error.signal,
      commandResults: error.commandResults,
      screen: error.screen,
      startError: error.startError,
      oldSessionValue: error.oldSessionValue,
      newSessionValue: error.newSessionValue,
      readsAfterClear: error.readsAfterClear,
    };
  }
  const value = error as { name?: unknown; code?: unknown; stage?: unknown; command?: unknown } | null;
  return {
    name: typeof value?.name === "string" ? value.name : "Error",
    message: errorText(error),
    ...(typeof value?.code === "string" ? { code: value.code } : {}),
    ...(typeof value?.stage === "string" ? { stage: value.stage } : {}),
    ...(typeof value?.command === "string" ? { command: value.command } : {}),
  };
}

function readInput<Schema extends z.ZodType>(args: readonly string[], schema: Schema): z.infer<Schema> {
  if (args.length !== 1) throw new Error("expected one JSON argument");
  let value: unknown;
  try {
    value = JSON.parse(args[0]);
  } catch (error) {
    throw new Error(`the JSON argument is invalid: ${errorText(error)}`, { cause: error });
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new Error(
      `the JSON argument has invalid fields: ${parsed.error.issues.map((issue) => issue.path.join(".") || "input").join(", ")}`,
    );
  return parsed.data;
}

function withCreatedTabContext(error: unknown, tab: { tabId: string; paneId: string }): HerdrCommandError {
  const source = error instanceof HerdrCommandError ? error : undefined;
  const message = source?.message ?? errorText(error);
  const wrapped = new HerdrCommandError({
    command: source?.command ?? "start-tab.js",
    code: source?.code ?? "unknown",
    stage: source?.stage ?? "run start-tab script",
    stdout: source?.stdout ?? "",
    stderr: source?.stderr ?? message,
    exitCode: source?.exitCode ?? null,
    signal: source?.signal ?? null,
    message,
    paneId: tab.paneId,
    tabId: tab.tabId,
    commandResults: source?.commandResults,
    screen: source?.screen,
    startError: source?.startError,
    oldSessionValue: source?.oldSessionValue,
    newSessionValue: source?.newSessionValue,
    readsAfterClear: source?.readsAfterClear,
  });
  wrapped.message = message;
  return wrapped;
}

async function writeAtomic(path: string, value: unknown, suffix: string): Promise<void> {
  const tempPath = `${path}.${process.pid}.${suffix}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(value)}\n`, { mode: 0o600 });
  await rename(tempPath, path);
}

async function waitForDecision(decisionDir: string, attempt: number): Promise<boolean> {
  const path = join(decisionDir, `decision-${attempt}.json`);
  while (true) {
    let contents: string;
    try {
      contents = await readFile(path, "utf8");
    } catch (error) {
      if (errnoCode(error) !== "ENOENT") {
        throw new Error(`could not read decision ${attempt}: ${errorText(error)}`, { cause: error });
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
      continue;
    }
    let decision: unknown;
    try {
      decision = JSON.parse(contents);
    } catch {
      throw new Error(`decision ${attempt} is not valid JSON`);
    }
    if (typeof decision !== "boolean") throw new Error(`decision ${attempt} must contain JSON true or false`);
    return decision;
  }
}

function firstReplyJudge(decisionDir: string): JudgeFirstReply {
  return async (observation) => {
    await writeAtomic(
      join(decisionDir, `observation-${observation.attempt}.json`),
      {
        ...observation,
        proofRequired: "A screen read shows a first reply from the requested session.",
      },
      `observation-${observation.attempt}`,
    );
    return waitForDecision(decisionDir, observation.attempt);
  };
}

function output(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

async function runStartTab(input: z.infer<typeof startInput>, workspaceId: string): Promise<void> {
  const tab = await openHerdrTab({ workspaceId, cwd: input.cwd, label: input.label });
  try {
    const startArgs = buildHerdrAgentStartArgs({
      agentName: input.agentName,
      kind: input.kind,
      paneId: tab.paneId,
      args: input.args,
      prompt: input.prompt,
    });
    const start = await startHerdrSessionWithScreen({
      agentName: input.agentName,
      kind: input.kind,
      paneId: tab.paneId,
      args: input.args,
      prompt: input.prompt,
    });
    const startReturnedAt = Date.now();
    if (start.status === "started") {
      output({ tabId: tab.tabId, paneId: tab.paneId, startReturnedAt });
      return;
    }
    const observation = {
      attempt: 1,
      tabId: tab.tabId,
      paneId: tab.paneId,
      code: start.code,
      error: start.error,
      screen: start.screen,
      proofRequired: "A screen read shows that the requested session runs in this pane.",
    };
    await writeAtomic(join(input.decisionDir, "observation-1.json"), observation, "observation-1");
    const accepted = await waitForDecision(input.decisionDir, 1);
    if (!accepted) {
      throw new HerdrCommandError({
        command: commandText(startArgs, true),
        code: start.code,
        stage: "judge recovered tab start",
        stdout: "",
        stderr: start.error,
        exitCode: null,
        signal: null,
        paneId: tab.paneId,
        tabId: tab.tabId,
        message: start.error,
        screen: start.screen,
      });
    }
    output({
      tabId: tab.tabId,
      paneId: tab.paneId,
      startReturnedAt,
      startError: { code: start.code, error: start.error },
    });
  } catch (error) {
    throw withCreatedTabContext(error, tab);
  }
}

async function run(name: string, args: readonly string[]): Promise<void> {
  switch (name) {
    case "open-question-pane.js": {
      const input = readInput(args, openInput);
      output(await openHerdrQuestionPane(input, firstReplyJudge(input.decisionDir)));
      return;
    }
    case "reuse-question-pane.js": {
      const input = readInput(args, reuseInput);
      output(await reuseHerdrQuestionPane(input, firstReplyJudge(input.decisionDir)));
      return;
    }
    case "send-pane-message.js": {
      const input = readInput(args, z.object({ paneId: nonempty, text }));
      await sendHerdrPaneMessage(input);
      output({ paneId: input.paneId, sent: true });
      return;
    }
    case "close-question-pane.js": {
      const input = readInput(args, z.object({ paneId: nonempty }));
      await closeHerdrQuestionPane(input.paneId);
      output({ paneId: input.paneId, closed: true });
      return;
    }
    case "show-question-notification.js": {
      const input = readInput(args, z.object({ title: text }));
      await showHerdrQuestionNotification(input);
      output({ shown: true });
      return;
    }
    case "start-tab.js": {
      const input = readInput(args, startInput);
      const workspaceId = process.env.HERDR_WORKSPACE_ID;
      if (typeof workspaceId !== "string" || workspaceId.trim() === "") {
        throw new Error("HERDR_WORKSPACE_ID is required before opening a herdr tab");
      }
      await runStartTab(input, workspaceId);
      return;
    }
    case "wait-session-name.js": {
      const input = readInput(args, z.object({ paneId: nonempty, expectedName: nonempty, deadlineAt: z.number() }));
      await waitForHerdrSessionName(input);
      output({ paneId: input.paneId, expectedName: input.expectedName, matched: true });
      return;
    }
    case "close-own-tab.js": {
      const input = readInput(args, z.object({ ownName: nonempty }));
      const tabId = process.env.HERDR_TAB_ID;
      const paneId = process.env.HERDR_PANE_ID;
      if (!tabId?.trim() || !paneId?.trim())
        throw new Error("HERDR_TAB_ID and HERDR_PANE_ID are required before closing a tab");
      await closeOwnHerdrTab({ ownName: input.ownName, tabId, paneId });
      return;
    }
    default:
      throw new Error(`unknown herdr script entry point: ${name}`);
  }
}

export async function runHerdrScript(
  name = basename(process.argv[1] ?? ""),
  args = process.argv.slice(2),
): Promise<void> {
  try {
    await run(name, args);
  } catch (error) {
    process.stderr.write(`${JSON.stringify({ ok: false, error: failureReport(error) })}\n`);
    process.exitCode = 1;
  }
}
