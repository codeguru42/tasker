import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { type FakeAppServer, type FakeAppServerOptions, useFakeCodexAppServer } from "./fake-codex-app-server.js";

const INITIALIZE = { id: 1, method: "initialize", params: {} };
const SET = { id: 2, method: "thread/name/set", params: { threadId: "t-1", name: "x y'z" } };
const READ = { id: 3, method: "thread/read", params: { threadId: "t-1", includeTurns: false } };

// Gives the messages to one run of the fake and then closes its stdin.
function run(fake: FakeAppServer, messages: readonly object[], args = ["app-server"]) {
  const input = messages.map((message) => `${JSON.stringify(message)}\n`).join("");
  const { status, stdout, stderr } = spawnSync("codex", args, { env: fake.env, input, encoding: "utf8" });
  const answers = stdout
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as unknown);
  return { status, answers, stderr };
}

const runWith = (options: FakeAppServerOptions, messages: readonly object[] = [INITIALIZE, SET, READ]) =>
  run(useFakeCodexAppServer(options), messages);

describe("useFakeCodexAppServer", () => {
  it("keeps the name of a thread, gives no answer to initialized and ends with 0 after stdin closes", () => {
    const fake = useFakeCodexAppServer();
    const messages = [INITIALIZE, { method: "initialized" }, SET, READ];

    expect(run(fake, messages)).toEqual({
      status: 0,
      answers: [
        { id: 1, result: { userAgent: "fake" } },
        { id: 2, result: {} },
        { id: 3, result: { thread: { id: "t-1", name: "x y'z" } } },
      ],
      stderr: "",
    });
    expect(fake.messages()).toEqual(messages);
    expect(fake.calls()).toEqual([["app-server"]]);
  });

  it("gives no call and no message before its first start", () => {
    const fake = useFakeCodexAppServer();

    expect([fake.calls(), fake.messages()]).toEqual([[], []]);
  });

  it("gives an error for a message before initialize", () => {
    expect(runWith({}, [READ]).answers).toEqual([{ id: 3, error: { code: -32600, message: "Not initialized" } }]);
  });

  it("gives the error of errors for its method only", () => {
    const { answers } = runWith({ errors: { "thread/name/set": "no rollout found" } });

    expect(answers).toEqual([
      expect.objectContaining({ id: 1, result: expect.anything() as unknown }),
      { id: 2, error: { code: -32600, message: "no rollout found" } },
      { id: 3, result: { thread: { id: "t-1", name: null } } },
    ]);
  });

  it.each([
    [{ readName: "other" }, { id: "t-1", name: "other" }],
    [{ readId: "t-2" }, { id: "t-2", name: "x y'z" }],
  ])("gives with %j another thread in the read", (options, thread) => {
    expect(runWith(options).answers.at(-1)).toEqual({ id: 3, result: { thread } });
  });

  it("ends at the method of exitAt with its code and its stderr", () => {
    const result = runWith({ exitAt: { method: "thread/name/set", code: 3, stderr: "bad news\n" } });

    expect(result).toMatchObject({ status: 3, stderr: "bad news\n" });
    expect(result.answers).toHaveLength(1);
  });

  it("gives no answer to the method of silentAt", () => {
    expect(runWith({ silentAt: "thread/name/set" }).answers).toMatchObject([{ id: 1 }, { id: 3 }]);
  });

  it("prints the warning on stderr and still answers", () => {
    const result = runWith({ warning: "a warning\n" });

    expect(result).toMatchObject({ status: 0, stderr: "a warning\n" });
    expect(result.answers).toHaveLength(3);
  });

  it("sends notifications with no id before each answer", () => {
    const answers = runWith({ notifications: true }).answers as { id?: number; method?: string }[];

    expect(answers.map(({ id, method }) => id ?? method)).toEqual(
      [1, 2, 3].flatMap((id) => ["remoteControl/status/changed", "thread/name/updated", id]),
    );
  });

  it("refuses other arguments", () => {
    const fake = useFakeCodexAppServer();

    expect(run(fake, [], ["exec"])).toMatchObject({ status: 2, answers: [] });
    expect(fake.calls()).toEqual([["exec"]]);
  });
});
