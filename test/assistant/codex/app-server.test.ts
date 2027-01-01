import { describe, expect, it } from "vitest";
import { codexThreadId, nameCodexThread } from "../../../src/assistant/codex/app-server.js";
import { CommandNotFoundError } from "../../../src/process/run-child.js";
import { type FakeAppServerOptions, useFakeCodexAppServer } from "../../helpers/fake-codex-app-server.js";
import { packageVersion } from "../../helpers/package-version.js";
import { useTempDir } from "../../helpers/temp.js";

const THREAD_ID = "019b2c11-7a52-7e10-9a3c-5f0d1e2b3c4d";
const NAME = "x y'z";

describe("codexThreadId", () => {
  it("gives the value of CODEX_THREAD_ID", () => {
    expect(codexThreadId({ CODEX_THREAD_ID: THREAD_ID })).toBe(THREAD_ID);
  });

  it.each([{}, { CODEX_THREAD_ID: "" }, { CODEX_THREAD_ID: " \t" }])("gives undefined for %j", (env) => {
    expect(codexThreadId(env)).toBeUndefined();
  });
});

describe("nameCodexThread", () => {
  // Names the thread with a fake app server.
  function nameWith(options: FakeAppServerOptions = {}, timeoutMs?: number) {
    const fake = useFakeCodexAppServer(options);
    return { fake, named: nameCodexThread({ threadId: THREAD_ID, name: NAME, env: fake.env, timeoutMs }) };
  }

  it("sends the four messages in their order and proves the name", async () => {
    const { fake, named } = nameWith();

    await expect(named).resolves.toBeUndefined();

    expect(fake.calls()).toEqual([["app-server"]]);
    const messages = fake.messages();
    // toStrictEqual() refuses each other field, for example jsonrpc.
    expect(messages.map((message) => ({ ...message, id: typeof message.id }))).toStrictEqual([
      {
        id: "number",
        method: "initialize",
        params: { clientInfo: { name: "tasker", title: "tasker", version: packageVersion() } },
      },
      { id: "undefined", method: "initialized" },
      { id: "number", method: "thread/name/set", params: { threadId: THREAD_ID, name: NAME } },
      { id: "number", method: "thread/read", params: { threadId: THREAD_ID, includeTurns: false } },
    ]);
    expect(new Set(messages.map(({ id }) => id)).size).toBe(4);
  });

  it("skips the notifications between the answers and a warning on stderr", async () => {
    const { named } = nameWith({ notifications: true, warning: "a warning\n" });

    await expect(named).resolves.toBeUndefined();
  });

  it.each([
    ["initialize", "no client"],
    ["thread/name/set", `no rollout found for thread id ${THREAD_ID}`],
    ["thread/read", "thread not loaded"],
  ])("rejects with the method and the message of an error answer to %s", async (method, message) => {
    const { fake, named } = nameWith({ errors: { [method]: message } });

    await expect(named).rejects.toThrow(`codex app-server: ${method} failed: ${message}`);

    expect(fake.messages().at(-1)?.method).toBe(method);
  });

  it("rejects with both names when the read gives another name", async () => {
    const { named } = nameWith({ readName: "other" });

    await expect(named).rejects.toThrow(
      `Codex gives the name "other" for the session ${THREAD_ID}, not ${JSON.stringify(NAME)}`,
    );
  });

  it("rejects with both IDs when the read gives another ID", async () => {
    const { named } = nameWith({ readId: "another-id" });

    await expect(named).rejects.toThrow(new RegExp(`another-id.*${THREAD_ID}|${THREAD_ID}.*another-id`));
  });

  it("rejects with the stderr when the app server ends early", async () => {
    const stderr = "Read-only file system (os error 30)\n";
    const { named } = nameWith({ exitAt: { method: "thread/name/set", code: 1, stderr } });

    await expect(named).rejects.toThrow(/exit code 1.*Read-only file system \(os error 30\)/);
  });

  it("rejects at the time limit", async () => {
    const { named } = nameWith({ silentAt: "thread/read" }, 1000);

    await expect(named).rejects.toThrow(/1000 ms/);
  });

  it("rejects with CommandNotFoundError when codex is not installed", async () => {
    const env = { PATH: useTempDir("tasker-no-codex-") };

    await expect(nameCodexThread({ threadId: THREAD_ID, name: NAME, env })).rejects.toThrow(
      new CommandNotFoundError("codex", "not-on-path"),
    );
  });
});
