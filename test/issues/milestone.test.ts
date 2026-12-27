import { describe, expect, it } from "vitest";
import { findMilestone, findOrMakeMilestone, type Milestone } from "../../src/issues/milestone.js";
import { failureOf } from "../helpers/errors.js";

const PROJECT = "octo/app";
const INITIAL_NAME = "M32 — Initial Planner";
const ENV = { NAME: "value" };
const READ = ["milestones", PROJECT, ENV];
const MAKE = ["createMilestone", PROJECT, INITIAL_NAME, ENV];

// A provider that records its calls. existing and made are the results of its members, and an Error is a rejection.
function fakeProvider({
  existing,
  made = new Error("the test expects no make"),
}: {
  existing: Milestone[] | Error;
  made?: Milestone | Error;
}) {
  const calls: unknown[][] = [];
  const answer = <T>(value: T | Error): Promise<T> =>
    value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
  return {
    calls,
    milestones: (...args: [string, NodeJS.ProcessEnv]) => {
      calls.push(["milestones", ...args]);
      return answer(existing);
    },
    createMilestone: (...args: [string, string, NodeJS.ProcessEnv]) => {
      calls.push(["createMilestone", ...args]);
      return answer(made);
    },
  };
}

async function find(provider: ReturnType<typeof fakeProvider>): Promise<string> {
  return await findOrMakeMilestone(provider, PROJECT, INITIAL_NAME, ENV);
}

describe("findMilestone", () => {
  it("gives undefined when no milestone matches", async () => {
    const provider = fakeProvider({ existing: [{ title: "M32 — Initial Planner 2", state: "open" }] });

    // eslint-disable-next-line @typescript-eslint/no-unsafe-call
    expect(await findMilestone(provider, PROJECT, INITIAL_NAME, ENV)).toBeUndefined();

    expect(provider.calls).toEqual([READ]);
  });
});

describe("findOrMakeMilestone", () => {
  it("makes a milestone with the initial name when none matches, and gives the returned title", async () => {
    const provider = fakeProvider({
      existing: [{ title: "M32 — Initial Planner 2", state: "open" }],
      made: { title: "The returned title", state: "open" },
    });

    expect(await find(provider)).toBe("The returned title");

    expect(provider.calls).toEqual([READ, MAKE]);
  });

  it("gives the exact title of one open match and makes nothing", async () => {
    const provider = fakeProvider({
      existing: [
        { title: "M31 — Orchestrator", state: "closed" },
        { title: "m32: initial planner", state: "open" },
      ],
    });

    expect(await find(provider)).toBe("m32: initial planner");

    expect(provider.calls).toEqual([READ]);
  });

  it("rejects for one closed match", async () => {
    const provider = fakeProvider({ existing: [{ title: "m32: initial planner", state: "closed" }] });

    const error = await failureOf(find(provider), Error);

    expect(error.message).toBe('the milestone "m32: initial planner" is closed');
    expect(provider.calls).toEqual([READ]);
  });

  it("rejects for more than one match, also when only one is open", async () => {
    const provider = fakeProvider({
      existing: [
        { title: "M32 — Initial Planner", state: "open" },
        { title: "m32: initial planner", state: "closed" },
      ],
    });

    const error = await failureOf(find(provider), Error);

    expect(error.message).toBe(
      "more than one milestone has the slug m32-initial-planner: " +
        '"M32 — Initial Planner" (open), "m32: initial planner" (closed)',
    );
    expect(provider.calls).toEqual([READ]);
  });

  it("passes over a title with no letter and no digit", async () => {
    const provider = fakeProvider({
      existing: [
        { title: "—", state: "open" },
        { title: INITIAL_NAME, state: "open" },
      ],
    });

    expect(await find(provider)).toBe(INITIAL_NAME);
  });

  it("makes nothing when the read fails", async () => {
    const provider = fakeProvider({ existing: new Error("the read failed") });

    const error = await failureOf(find(provider), Error);

    expect(error.message).toBe("the read failed");
    expect(provider.calls).toEqual([READ]);
  });

  it("rejects when the make fails", async () => {
    const provider = fakeProvider({ existing: [], made: new Error("the make failed") });

    const error = await failureOf(find(provider), Error);

    expect(error.message).toBe("the make failed");
    expect(provider.calls).toEqual([READ, MAKE]);
  });
});
