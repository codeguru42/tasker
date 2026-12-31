import { describe, expect, it } from "vitest";
import { assistantDoctorChecks, createAssistantProvider, createSessionProvider } from "../../src/assistant/provider.js";
import { parseConfig } from "../../src/config/schema.js";
import { checkSummaries } from "../helpers/doctor.js";
import { mixedAssistant, validConfig } from "../helpers/config.js";
import { REPORTED_PI_MODEL, ROUTER_PI_MODEL } from "../helpers/pi-provider.js";

type Id = "claude" | "codex" | "pi";

function repoWith(provider: Id) {
  const raw = validConfig();
  const { assistant } = raw.repos.tasker;
  for (const role of ["plan", "execute", "review"]) assistant[role].provider = provider;
  if (provider === "pi") {
    assistant.plan.model = "openrouter/auto";
    assistant.execute.model = "openrouter/auto";
    assistant.review.model = "openrouter/review";
  }
  return parseConfig(raw, {}, "/home/me").repos.tasker;
}

describe("createAssistantProvider", () => {
  it("gives the claude provider with the model and the effort of the role", () => {
    const selected = createAssistantProvider(repoWith("claude"), "execute");

    expect(selected.provider.id).toBe("claude");
    expect({ model: selected.model, effort: selected.effort }).toEqual({ model: "sonnet", effort: "medium" });
  });

  it("gives the codex provider", () => {
    const selected = createAssistantProvider(repoWith("codex"), "plan");

    expect(selected.provider.id).toBe("codex");
  });

  it("gives the pi provider with the model and effort of the role", () => {
    const selected = createAssistantProvider(repoWith("pi"), "review");

    expect(selected.provider.id).toBe("pi");
    expect({ model: selected.model, effort: selected.effort }).toEqual({ model: "openrouter/review", effort: "high" });
  });
});

describe("createSessionProvider", () => {
  it("gives the claude provider with the recorded model and effort", () => {
    const selected = createSessionProvider({
      provider: "claude",
      model: "opus[1m]",
      effort: "low",
      trustedExtensions: [],
    });

    expect(selected.provider.id).toBe("claude");
    expect({ model: selected.model, effort: selected.effort }).toEqual({ model: "opus[1m]", effort: "low" });
  });
});

it("gives the codex provider for a recorded session", () => {
  const selected = createSessionProvider({
    provider: "codex",
    model: "gpt-5",
    effort: "low",
    trustedExtensions: [],
  });

  expect(selected.provider.id).toBe("codex");
});

it("gives the pi provider for a recorded session", () => {
  const selected = createSessionProvider({
    provider: "pi",
    model: "openrouter/auto",
    effort: "low",
    trustedExtensions: [],
  });

  expect(selected.provider.id).toBe("pi");
  expect({ model: selected.model, effort: selected.effort }).toEqual({ model: "openrouter/auto", effort: "low" });
});

describe("createSessionProvider with a reported model", () => {
  const recorded = (provider: "claude" | "codex" | "pi", model: string, reportedModel?: string) => ({
    provider,
    model,
    effort: "low" as const,
    trustedExtensions: [],
    ...(reportedModel === undefined ? {} : { reportedModel }),
  });

  it("gives pi the reported model", () => {
    expect(createSessionProvider(recorded("pi", ROUTER_PI_MODEL, REPORTED_PI_MODEL)).model).toBe(REPORTED_PI_MODEL);
  });

  it("gives pi the recorded model when pi reported none", () => {
    expect(createSessionProvider(recorded("pi", ROUTER_PI_MODEL)).model).toBe(ROUTER_PI_MODEL);
  });

  it.each([
    ["claude", "opus"],
    ["codex", "gpt-5"],
  ] as const)("gives %s the recorded model", (provider, model) => {
    expect(createSessionProvider(recorded(provider, model, "other-model")).model).toBe(model);
  });
});

function configWith(providers: Record<string, Id>) {
  const config = parseConfig(validConfig(), {}, "/home/me");
  return {
    ...config,
    repos: Object.fromEntries(Object.entries(providers).map(([key, id]) => [key, repoWith(id)])),
  };
}

describe("assistantDoctorChecks", () => {
  it("gives the claude checks once for two claude repos", () => {
    const checks = assistantDoctorChecks(configWith({ a: "claude", b: "claude" }));

    expect(checks.map((check) => check.name)).toEqual([
      "claude version",
      "claude login",
      ...(process.platform === "linux" ? ["sandbox: bwrap", "sandbox: socat"] : []),
    ]);
  });

  it.each<Record<string, Id>>([{ a: "codex" }, { a: "codex", b: "codex" }])(
    "gives the codex checks once for %j",
    (providers) => {
      const checks = assistantDoctorChecks(configWith(providers));

      expect(checks.map((check) => check.name)).toEqual(["codex version", "codex login"]);
    },
  );

  it("selects pi checks and keeps each upstream in first-use order", () => {
    const checks = assistantDoctorChecks(configWith({ a: "pi", b: "pi" }));

    expect(checkSummaries(checks)).toEqual([
      { name: "pi version", required: true, timeoutMs: 5000 },
      ...(process.platform === "linux" ? [{ name: "sandbox: bwrap", required: true, timeoutMs: 1000 }] : []),
      { name: "pi-auth:openrouter", required: true, timeoutMs: 10000 },
      { name: "superpowers:pi", required: true, timeoutMs: 5000 },
      { name: "simple-english:pi", required: true, timeoutMs: 1000 },
    ]);
  });

  it("groups the roles of two repos by provider in the order of first use", () => {
    const { plan: claude, execute: pi, review: codex } = mixedAssistant();
    const raw = validConfig();
    const repo = raw.repos.tasker;
    raw.repos = {
      first: { ...repo, assistant: { plan: claude, execute: pi, review: claude } },
      second: { ...repo, assistant: { plan: codex, execute: claude, review: { ...pi, model: "anthropic/opus" } } },
    };

    const checks = assistantDoctorChecks(parseConfig(raw, {}, "/home/me"));

    const linux = process.platform === "linux";
    expect(checks.map((check) => check.name)).toEqual([
      "claude version",
      "claude login",
      ...(linux ? ["sandbox: bwrap", "sandbox: socat"] : []),
      "pi version",
      ...(linux ? ["sandbox: bwrap"] : []),
      "pi-auth:openrouter",
      "pi-auth:anthropic",
      "superpowers:pi",
      "simple-english:pi",
      "codex version",
      "codex login",
    ]);
  });

  it("gives no checks for a configuration with no repo", () => {
    expect(assistantDoctorChecks(configWith({}))).toEqual([]);
  });
});
