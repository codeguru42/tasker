import { describe, expect, it } from "vitest";
import {
  hasMilestoneSlug,
  isPathSlug,
  milestoneFirstWord,
  milestoneSlug,
  pathSlug,
} from "../../src/issue-key/path-slug.js";

function slugOfMilestone(fullName: string): string {
  return milestoneSlug(fullName);
}

function acceptsAsSlug(value: string): boolean {
  return isPathSlug(value);
}

function matchesSlug(title: string, slug: string): boolean {
  return hasMilestoneSlug(title, slug);
}

describe("pathSlug", () => {
  it.each([
    ["lower case", "abc", "abc"],
    ["upper case", "ABC", "ABC"],
    ["a digit", "a1b", "a1b"],
    ["-", "a-b", "a-b"],
    ["_", "a_b", "a-b"],
    ["/", "a/b", "a-b"],
    ["#", "a#b", "a-b"],
    [".", "a.b", "a-b"],
    ["a space", "a b", "a-b"],
    ["a multi-byte character", "aäb", "a-b"],
    ["an emoji", "a😀b", "a-b"],
    ["a run of several", "a._/# -b", "a-b"],
    ["a start with one", "/a", "a"],
    ["an end with one", "a#", "a"],
    ["both ends", "-.a.-", "a"],
    ["a .lock end", "x.lock", "x-lock"],
    ["a mixed-case repo key", "CodeGuru42/Tasker", "CodeGuru42-Tasker"],
    ["an issue key", "codeguru42/tasker#10", "codeguru42-tasker-10"],
    ["a dot in a name", "my repo.v2", "my-repo-v2"],
    ["a Jira key with a site", "jira.example.com/browse/PROJ_X-12", "jira-example-com-browse-PROJ-X-12"],
  ])("gives the slug for %s", (_label, input, expected) => {
    expect(pathSlug(input)).toBe(expected);
  });

  it.each(["", "///", "._-", "ä😀"])("throws for %j", (value) => {
    expect(() => pathSlug(value)).toThrow(`cannot make a path slug from ${JSON.stringify(value)}`);
  });

  it("keeps the case of the full name of a milestone", () => {
    expect(pathSlug("M32 — Initial Planner")).toBe("M32-Initial-Planner");
  });
});

describe("milestoneSlug", () => {
  it.each([
    ["M32 — Initial Planner", "m32-initial-planner"], // Case 1, the slug
    ["Say hi now", "say-hi-now"],
  ])("gives the slug of %j in lower case", (fullName, expected) => {
    expect(slugOfMilestone(fullName)).toBe(expected);
  });

  it("throws the error of pathSlug for a name with no letter and no digit", () => {
    expect(() => slugOfMilestone("— —")).toThrow(`cannot make a path slug from ${JSON.stringify("— —")}`);
  });
});

describe("hasMilestoneSlug", () => {
  it.each(["M32 — Initial Planner", "m32: initial planner"])("is true for the title %j", (title) => {
    expect(matchesSlug(title, "m32-initial-planner")).toBe(true);
  });

  it("is false for a title with more text than the slug", () => {
    expect(matchesSlug("M32 — Initial Planner 2", "m32-initial-planner")).toBe(false);
  });

  // The empty slug is no milestone slug, so a title with no letter and no digit does not match it.
  it.each([
    ["", "m32-initial-planner"],
    ["—", "m32-initial-planner"],
    ["", ""],
    ["—", ""],
  ])("is false for the title %j and the slug %j", (title, slug) => {
    expect(matchesSlug(title, slug)).toBe(false);
  });
});

describe("milestoneFirstWord", () => {
  it.each([
    ["M31 — Orchestrator", "m31"],
    ["  Docs  fix", "docs"],
  ])("gives the first word of %j in lower case", (title, expected) => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call
    expect(milestoneFirstWord(title)).toBe(expected);
  });
});

describe("isPathSlug", () => {
  it.each(["m32-initial-planner", "M32-Initial-Planner", "codeguru42-tasker", "adhoc-857"])(
    "is true for %j",
    (value) => {
      expect(acceptsAsSlug(value)).toBe(true);
    },
  );

  it.each(["", "..", "a/b", "-m32", "m32--initial", "M32 — Initial Planner"])("is false for %j", (value) => {
    expect(acceptsAsSlug(value)).toBe(false);
  });
});
