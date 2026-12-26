import { beforeEach, describe, expect, it, vi } from "vitest";
import { failureOf } from "../../helpers/errors.js";
import {
  type FakeGh,
  fakeGh,
  type FakeGhAnswer,
  ghTokenAnswer,
  githubMilestonesAnswer,
} from "../../helpers/fake-gh.js";
import { useTempDir } from "../../helpers/temp.js";

const PROJECT = "octo/app";
const token = ghTokenAnswer("octo", "gho_test");
const MILESTONES_ARGS = [
  "api",
  "repos/octo/app/milestones?state=all&per_page=100",
  "--paginate",
  "--jq",
  ".[].title | tojson",
];

// The modules load again before each test, so that each test starts with an empty token cache.
// Never import them at the top of this file: a second copy would have other error classes.
let providerModule: typeof import("../../../src/issues/github/provider.js");
let runModule: typeof import("../../../src/issues/github/run.js");

beforeEach(async () => {
  vi.resetModules();
  providerModule = await import("../../../src/issues/github/provider.js");
  runModule = await import("../../../src/issues/github/run.js");
});

describe("milestoneTitles of the GitHub provider", () => {
  const useGh = (answer: FakeGhAnswer): FakeGh => fakeGh(useTempDir("tasker-github-milestones-"), {}, [token, answer]);

  const readTitles = (gh: FakeGh): Promise<string[]> => {
    const provider = providerModule.createGithubProvider({ account: "octo" }) as unknown as {
      milestoneTitles: (project: string, env: NodeJS.ProcessEnv) => Promise<string[]>;
    };
    return provider.milestoneTitles(PROJECT, gh.env);
  };

  it("gives the titles in the order of the output", async () => {
    const titles = ["M31 — Orchestrator", 'A "quoted" title'];

    expect(await readTitles(useGh(githubMilestonesAnswer({ project: PROJECT, titles })))).toEqual(titles);
  });

  it("gives more titles than one page holds and asks for all pages of open and closed milestones", async () => {
    const titles = Array.from({ length: 101 }, (_, i) => `M${i + 1} — Title`);
    const gh = useGh(githubMilestonesAnswer({ project: PROJECT, titles }));

    expect(await readTitles(gh)).toEqual(titles);

    expect(gh.calls().map(({ args }) => args)).toEqual([token.args, MILESTONES_ARGS]);
  });

  it("gives no title for an empty output", async () => {
    expect(await readTitles(useGh(githubMilestonesAnswer({ project: PROJECT, titles: [] })))).toEqual([]);
  });

  it.each(["not json", "7"])("rejects for the output line %s", async (line) => {
    const error = await failureOf(readTitles(useGh({ args: MILESTONES_ARGS, stdout: `"M1"\n${line}\n` })), Error);

    expect(error.message).toBe("gh api gave bad output for the milestones of octo/app: a line is no JSON string");
  });

  it("passes an error of gh on", async () => {
    const gh = useGh({ args: MILESTONES_ARGS, stderr: "HTTP 500\n", exitCode: 1 });

    const error = await failureOf(readTitles(gh), runModule.GhError);

    expect(error.message).toContain("HTTP 500");
  });
});
