import { describe, expect, it } from "vitest";
import { replaceSessionRoleValues, setAssistantRole } from "../../src/config/edit.js";
import { sessionRole, validConfig } from "../helpers/config.js";
import { thrownBy } from "../helpers/errors.js";

// The raw configuration with extra keys in a non-default order, and a second repo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rawConfig(): Record<string, any> {
  const raw = validConfig();
  raw.repos.other = structuredClone(raw.repos.tasker);
  return { retentionDays: 7, ...raw, zeta: true };
}

function pretty(raw: unknown, end = "\n"): string {
  return `${JSON.stringify(raw, null, 2)}${end}`;
}

describe("setAssistantRole", () => {
  it("changes the model and the effort of one role only", () => {
    const expected = rawConfig();
    expected.repos.tasker.assistant.plan = { provider: "claude", model: "claude-opus-5-5", effort: "low" };

    const result = setAssistantRole(pretty(rawConfig()), "tasker", "plan", {
      model: "claude-opus-5-5",
      effort: "low",
    });

    expect(result).toBe(pretty(expected));
  });

  it("keeps the model when only the effort is given", () => {
    const expected = rawConfig();
    expected.repos.tasker.assistant.review.effort = "low";

    const result = setAssistantRole(pretty(rawConfig()), "tasker", "review", { effort: "low" });

    expect(result).toBe(pretty(expected));
  });

  it("keeps the effort when only the model is given", () => {
    const expected = rawConfig();
    expected.repos.tasker.assistant.execute.model = "haiku";

    const result = setAssistantRole(pretty(rawConfig()), "tasker", "execute", { model: "haiku" });

    expect(result).toBe(pretty(expected));
  });

  it("keeps a text without a final line end without one", () => {
    const result = setAssistantRole(pretty(rawConfig(), ""), "tasker", "plan", { effort: "low" });

    expect(result.endsWith("}")).toBe(true);
  });

  it("keeps a final line end of \\r\\n", () => {
    const result = setAssistantRole(pretty(rawConfig(), "\r\n"), "tasker", "plan", { effort: "low" });

    expect(result.endsWith("}\r\n")).toBe(true);
  });

  it("adds no default key", () => {
    const text = pretty(validConfig());

    const result = JSON.parse(setAssistantRole(text, "tasker", "plan", { effort: "low" }));

    expect(Object.keys(result)).toEqual(Object.keys(validConfig()));
    expect(result.repos.tasker.assistant.plan).not.toHaveProperty("config");
    expect(result).not.toHaveProperty("bootstrap");
    expect(result).not.toHaveProperty("retentionDays");
  });

  it("does not change the other repos", () => {
    const result = JSON.parse(
      setAssistantRole(pretty(rawConfig()), "tasker", "plan", { model: "haiku", effort: "low" }),
    );

    expect(result.repos.other).toEqual(rawConfig().repos.other);
  });

  it("throws for a repo key that has no repo", () => {
    const error = thrownBy(() => setAssistantRole(pretty(rawConfig()), "missing", "plan", { effort: "low" }));

    expect(error).toEqual(new Error("the configuration has no object at repos.missing"));
  });
});

describe("replaceSessionRoleValues", () => {
  const values = {
    provider: "claude",
    model: "opus",
    effort: "low",
    config: {},
    subagents: { write: { model: "haiku", effort: "low" } },
  };
  // The entry of the role after the edit of an entry on pi with a config.
  const replaced = (config: Record<string, unknown>): unknown => {
    const raw = validConfig();
    const old = { ...sessionRole("ticket-planner", "pi"), config: { correctiveTurns: 3 }, maxPlannerSubagents: 7 };
    raw.repos.tasker.sessions = { "ticket-planner": old };
    const text = replaceSessionRoleValues(pretty(raw), "tasker", "ticket-planner", { ...values, config });
    return JSON.parse(text).repos.tasker.sessions["ticket-planner"];
  };

  it("sets whole values, removes an empty config and keeps the limit", () => {
    const { provider, model, effort, subagents } = values;
    // toStrictEqual also refuses a key config with no value.
    expect(replaced({})).toStrictEqual({ provider, model, effort, subagents, maxPlannerSubagents: 7 });
  });

  it("merges no key of the old config", () => {
    expect(replaced({ trustedExtensions: [] })).toEqual({
      ...values,
      config: { trustedExtensions: [] },
      maxPlannerSubagents: 7,
    });
  });
});
