import { delimiter } from "node:path";
import { commands } from "../../src/commands/index.js";
import { runCommand } from "./cli.js";
import { writeFakeCommand } from "./fake-commands.js";
import { fakeGh, type FakeGhAnswer, ghTokenAnswer } from "./fake-gh.js";
import { fakeHerdrInTemp, type HerdrAnswer } from "./herdr.js";
import { useProcessEnv, useTempDir } from "./temp.js";

// Runs a start command one time in pane w1:p1, with a fake gh and a fake herdr. env goes on top of the environment.
// binDirs are the folders of other fake programs. The calls are only the calls of this run. The token call of gh runs
// once for each process, so ghCalls leaves it out.
export async function runStartCommand(
  answers: {
    gh?: readonly FakeGhAnswer[];
    herdr?: readonly HerdrAnswer[];
    env?: NodeJS.ProcessEnv;
    binDirs?: readonly string[];
  },
  ...argv: string[]
) {
  const gh = fakeGh(useTempDir("tasker-start-command-gh-"), {}, [
    ghTokenAnswer("codeguru42", "gho_main"),
    ...(answers.gh ?? []),
  ]);
  const herdr = fakeHerdrInTemp(answers.herdr ?? []);
  // A pane message waits with timeout before it sends Enter. The fake takes no time.
  writeFakeCommand(herdr.env.PATH, "timeout", "exit 0");
  useProcessEnv({
    HERDR_PANE_ID: "w1:p1",
    HERDR_TAB_ID: "w1:t1",
    PATH: [herdr.env.PATH, ...(answers.binDirs ?? [])].join(delimiter),
    TASKER_GH_BIN: gh.env.TASKER_GH_BIN,
    ...answers.env,
  });
  const result = await runCommand(commands, ...argv);
  return {
    result,
    herdrCalls: herdr.calls(),
    ghCalls: gh
      .calls()
      .map((call) => call.args)
      .filter(([subcommand]) => subcommand !== "auth"),
  };
}
