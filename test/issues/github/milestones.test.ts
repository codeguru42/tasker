import { beforeEach, describe, expect, it, vi } from "vitest";
import { failureOf } from "../../helpers/errors.js";
import {
  type FakeGh,
  fakeGh,
  type FakeGhAnswer,
  type FakeMilestone,
  ghTokenAnswer,
  githubMilestoneCreateAnswer,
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
  ".[] | {title, state} | tojson",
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

const useGh = (answer: FakeGhAnswer): FakeGh => fakeGh(useTempDir("tasker-github-milestones-"), {}, [token, answer]);

describe("milestones of the GitHub provider", () => {
  const readMilestones = async (gh: FakeGh): Promise<unknown> =>
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call
    await providerModule.createGithubProvider({ account: "octo" }).milestones(PROJECT, gh.env);

  it("gives the title and the state of each milestone in the order of the output", async () => {
    const milestones: FakeMilestone[] = [
      { title: "M31 — Orchestrator", state: "closed" },
      { title: 'A "quoted" title', state: "open" },
      { title: "A title with\na line break", state: "open" },
    ];

    expect(await readMilestones(useGh(githubMilestonesAnswer({ project: PROJECT, milestones })))).toEqual(milestones);
  });

  it("gives more milestones than one page holds and asks for all pages of open and closed milestones", async () => {
    const milestones = Array.from({ length: 101 }, (_, i) => ({ title: `M${i + 1} — Title`, state: "open" as const }));
    const gh = useGh(githubMilestonesAnswer({ project: PROJECT, milestones }));

    expect(await readMilestones(gh)).toEqual(milestones);

    expect(gh.calls().map(({ args }) => args)).toEqual([token.args, MILESTONES_ARGS]);
  });

  it("gives no milestone for an empty output", async () => {
    expect(await readMilestones(useGh(githubMilestonesAnswer({ project: PROJECT, milestones: [] })))).toEqual([]);
  });

  it.each(["not json", "7", '"M1"', '{"title":"M1"}', '{"title":"M1","state":"other"}'])(
    "rejects for the output line %s",
    async (line) => {
      const gh = useGh({ args: MILESTONES_ARGS, stdout: `{"state":"open","title":"M0"}\n${line}\n` });

      const error = await failureOf(readMilestones(gh), Error);

      expect(error.message).toBe(
        "gh api gave bad output for the milestones of octo/app: a line is no JSON object with a title and a state",
      );
    },
  );

  it("passes an error of gh on", async () => {
    const gh = useGh({ args: MILESTONES_ARGS, stderr: "HTTP 500\n", exitCode: 1 });

    const error = await failureOf(readMilestones(gh), runModule.GhError);

    expect(error.message).toContain("HTTP 500");
  });
});

describe("createMilestone of the GitHub provider", () => {
  const TITLE = 'M32 — "Initial" Planner';
  const CREATE_ARGS = ["api", "--method", "POST", "repos/octo/app/milestones", "-f", `title=${TITLE}`];

  const createMilestone = async (gh: FakeGh): Promise<unknown> =>
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call
    await providerModule.createGithubProvider({ account: "octo" }).createMilestone(PROJECT, TITLE, gh.env);

  it("makes the milestone with only its title", async () => {
    const gh = useGh(githubMilestoneCreateAnswer({ project: PROJECT, title: TITLE }));

    expect(await createMilestone(gh)).toEqual({ title: TITLE, state: "open" });

    expect(gh.calls().map(({ args }) => args)).toEqual([token.args, CREATE_ARGS]);
  });

  it("gives the title and the state of the answer and no other field", async () => {
    const stdout = JSON.stringify({ number: 7, title: "The returned title", state: "open", description: null });

    expect(await createMilestone(useGh({ args: CREATE_ARGS, stdout }))).toEqual({
      title: "The returned title",
      state: "open",
    });
  });

  it.each(["", "not json", "[]", '{"title":"M32"}'])("rejects for the answer %j", async (stdout) => {
    const error = await failureOf(createMilestone(useGh({ args: CREATE_ARGS, stdout })), Error);

    expect(error.message).toBe("gh api gave bad output for the new milestone of octo/app: the fields do not match");
  });

  it("passes an error of gh on", async () => {
    const gh = useGh({ args: CREATE_ARGS, stderr: "gh: Validation Failed (HTTP 422)\n", exitCode: 1 });

    const error = await failureOf(createMilestone(gh), runModule.GhError);

    expect(error.message).toContain("HTTP 422");
  });
});
