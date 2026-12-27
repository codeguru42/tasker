import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { answerChecks, type FakeAnswer, logLine, readArgLog, writeFakeCommand } from "./fake-commands.js";
import { shellQuote } from "../../src/shell-quote.js";
import { repoRoot } from "./processes.js";
import { useTempDir } from "./temp.js";

export type HerdrAnswer = FakeAnswer;

// The folder of the herdr scripts. This is the expected value of tests, so it does not call packagePath of src/.
export const herdrScriptsDir = join(fileURLToPath(repoRoot), "herdr-scripts");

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
    answer.args.forEach((arg, i) =>
      body.push(
        `  [ "\${${i + 1}}" = ${shellQuote(arg)} ] || { ${logLine(`${logPath}.unanswered`)}; echo 'unexpected herdr arguments' >&2; exit 98; }`,
      ),
    );
    body.push(`  printf '%s' ${shellQuote(answer.stdout ?? "")}`);
    body.push(`  printf '%s' ${shellQuote(answer.stderr ?? "")} >&2`);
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
