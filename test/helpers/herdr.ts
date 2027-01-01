import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";
import { answerChecks, type FakeAnswer, killLine, logLine, readArgLog, writeFakeCommand } from "./fake-commands.js";
import { shellQuote } from "../../src/shell-quote.js";
import { repoRoot } from "./processes.js";
import { useTempDir } from "./temp.js";

export interface HerdrAnswer extends FakeAnswer {
  // One shell line that the fake runs before it prints its output. The PATH holds only the folder of the fake, so
  // the line names each program by its absolute path.
  runFirst?: string;
}

// The folder of the herdr scripts. This is the expected value of tests, so it does not call packagePath of src/.
export const herdrScriptsDir = join(fileURLToPath(repoRoot), "herdr-scripts");

// An argument of an answer that accepts each value, for example a random name. The number of arguments must still match.
export const ANY_ARG = "<any argument>";

// The arguments that give a session its random session ID. They stand directly after "-n <own name>".
export const SESSION_ID_ARGS: readonly string[] = ["--session-id", ANY_ARG];

// The arguments that give a session its own name and its session ID. Codex has no flag for them.
export function identityArgs(provider: string, ownName: string): string[] {
  return provider === "codex" ? [] : ["-n", ownName, ...SESSION_ID_ARGS];
}

// The value of name_command in the start prompt of a session with a row. Only Codex needs the command.
export function expectedNameCommand(provider: string, ownName: string, sessionId: unknown): string | null {
  return provider === "codex" ? `tasker name-codex-session '${ownName}' --session-id '${String(sessionId)}'` : null;
}

// Each argument of a Codex start before the prompt.
export function codexArgs(model: string, effort: string): string[] {
  return ["--approve-for-me", "--model", model, "-c", `model_reasoning_effort=${effort}`];
}

// The session ID in the arguments of a session start. A Codex start has none.
export function sessionIdOf(call: readonly string[]): string {
  return call[call.indexOf("--session-id") + 1];
}

// The form of a random session ID.
export const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// The arguments of an answer as the expected value for a call of the fake.
export function expectedCall(args: readonly string[]): unknown[] {
  return args.map((arg): unknown => (arg === ANY_ARG ? expect.any(String) : arg));
}

// A fake herdr that consumes answers in order, including repeated commands.
export function fakeHerdr(dir: string, answers: readonly HerdrAnswer[]) {
  const binDir = join(dir, "bin");
  const logPath = join(dir, "herdr.log");
  const indexPath = join(dir, "herdr.index");
  const body = [
    `index=0; if [ -f ${shellQuote(indexPath)} ]; then IFS= read -r index < ${shellQuote(indexPath)}; fi`,
    `call_index=$index; echo $((index + 1)) > ${shellQuote(indexPath)}`,
    logLine(logPath),
  ];
  answers.forEach((answer, index) => {
    body.push(`if [ "$call_index" -eq ${index} ]; then`);
    body.push(
      `  [ "$#" -eq ${answer.args.length} ] || { ${logLine(`${logPath}.unanswered`)}; echo 'unexpected herdr arguments' >&2; exit 98; }`,
    );
    answer.args.forEach((arg, i) => {
      if (arg === ANY_ARG) return;
      body.push(
        `  [ "\${${i + 1}}" = ${shellQuote(arg)} ] || { ${logLine(`${logPath}.unanswered`)}; echo 'unexpected herdr arguments' >&2; exit 98; }`,
      );
    });
    if (answer.runFirst !== undefined) body.push(`  ${answer.runFirst}`);
    body.push(`  printf '%s' ${shellQuote(answer.stdout ?? "")}`);
    body.push(`  printf '%s' ${shellQuote(answer.stderr ?? "")} >&2`);
    if (answer.killWith !== undefined) body.push(`  ${killLine("herdr", answer.killWith)}`);
    body.push(`  exit ${answer.exitCode ?? 0}`, "fi");
  });
  body.push(logLine(`${logPath}.unanswered`), "echo 'no queued herdr response' >&2", "exit 99");
  writeFakeCommand(binDir, "herdr", body.join("\n"));
  const checks = answerChecks("herdr", logPath);
  return {
    env: { ...process.env, PATH: binDir },
    logPath,
    calls: () => readArgLog(logPath),
    unanswered: checks.unanswered,
    assertAnswered: checks.assertAnswered,
  };
}

export function fakeHerdrInTemp(answers: readonly HerdrAnswer[]) {
  return fakeHerdr(useTempDir("tasker-herdr-"), answers);
}

// The JSON text that herdr prints for an error.
export function herdrErrorJson(code: string, message: string): string {
  return JSON.stringify({ error: { code, message } });
}

// The lines that a start command prints for the tab of newTabAnswer().
export const NEW_TAB_ID_LINES = "tab: w1:t2\npane: w1:p2\n";

// The good answer of the call that opens a tab with the label in workspace w1 and in the current folder.
// tab holds the IDs of the new tab.
export function newTabAnswer(label: string, tab = { tabId: "w1:t2", paneId: "w1:p2" }): HerdrAnswer {
  return {
    args: ["tab", "create", "--workspace", "w1", "--cwd", process.cwd(), "--label", label, "--no-focus"],
    stdout: JSON.stringify({ result: { tab: { tab_id: tab.tabId }, root_pane: { pane_id: tab.paneId } } }),
  };
}

// The answer of the read of the tab w1:t2 when the tab has this number of panes.
export function tabWithPanes(paneCount: number): HerdrAnswer {
  return {
    args: ["tab", "get", "w1:t2"],
    stdout: JSON.stringify({ result: { tab: { tab_id: "w1:t2", pane_count: paneCount } } }),
  };
}

// The answer of the read of a pane that is in the tab.
export function paneInTab(paneId: string, tabId: string): HerdrAnswer {
  return {
    args: ["pane", "get", paneId],
    stdout: JSON.stringify({ result: { pane: { pane_id: paneId, tab_id: tabId } } }),
  };
}

// The answer of the call that starts a session in paneId, by default the pane of newTabAnswer(). sessionArgs are the
// arguments before the prompt. fields holds the output of herdr.
export function sessionStartAnswer(
  session: { agentName: string; kind?: string; sessionArgs: readonly string[]; prompt: string; paneId?: string },
  fields: Omit<HerdrAnswer, "args"> = {},
): HerdrAnswer {
  return {
    ...fields,
    args: [
      "agent",
      "start",
      session.agentName,
      "--kind",
      session.kind ?? "claude",
      "--pane",
      session.paneId ?? "w1:p2",
      "--",
      ...session.sessionArgs,
      session.prompt.replaceAll("\n", " "),
    ],
  };
}

// The output of a failed session start with the error code.
export function sessionStartFailure(code: string): Omit<HerdrAnswer, "args"> {
  return { stderr: herdrErrorJson(code, "the start failed"), exitCode: 1 };
}
