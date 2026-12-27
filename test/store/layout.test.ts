import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { milestoneSlug } from "../../src/issue-key/path-slug.js";
import {
  approvedHandoffPath,
  approvedSpecLinkLayout,
  approvedSpecLinkPath,
  approvedSpecPath,
  assistantSchemaPath,
  createDataRoot,
  dataRootLayout,
  doctorProbePath,
  executeTranscriptPath,
  isLayoutTempName,
  layoutTempPath,
  milestoneDir,
  milestonePlannerLayout,
  type MilestonePlannerLayout,
  oldInputFilesDir,
  oldOrchestratorsDir,
  oldPaneProposalsDir,
  oldTempRoot,
  oldTicketPlannerLayout,
  orchestratorLayout,
  outsideSpecLinkLayout,
  outsideSpecLinksDir,
  planRevisionPath,
  plannerRunParents,
  planTranscriptPath,
  questionStatesPath,
  repoFolderEntryPath,
  repoFolderPath,
  reviewTranscriptPath,
  roleDatabasePath,
  taskArtifactsDir,
  taskLogsDir,
  taskPlansDir,
  taskSessionsDir,
  taskTranscriptsDir,
  ticketPlannerRunLayout,
  verifyCommandLogPath,
  verifyRunDir,
} from "../../src/store/layout.js";
import { useTempDir } from "../helpers/temp.js";

const REPO_SLUG = "codeguru42-tasker";
const INITIAL_NAME = "M32 — Initial Planner";
const MILESTONE_SLUG = "m32-initial-planner";
const M = "/data/codeguru42-tasker/m32-initial-planner";

function makeMilestonePlannerLayout(
  dataRoot: string,
  repoSlug: string,
  initialName: string,
  specPlannerNumber: number,
): MilestonePlannerLayout {
  return milestonePlannerLayout(dataRoot, repoSlug, initialName, specPlannerNumber);
}

function makeApprovedSpecPath(dataRoot: string, repoSlug: string, milestoneSlug: string): string {
  return approvedSpecPath(dataRoot, repoSlug, milestoneSlug);
}

function makeRunLayout(dataRoot: string, repoSlug: string, milestoneSlug: string, run: number): unknown {
  return ticketPlannerRunLayout(dataRoot, repoSlug, milestoneSlug, run);
}

function makeOutsideLink(dataRoot: string, repoSlug: string, milestoneSlug: string, number: number): unknown {
  return outsideSpecLinkLayout(dataRoot, repoSlug, milestoneSlug, number);
}

function makeOutsideLinksDir(dataRoot: string, repoSlug: string, milestoneSlug: string): string {
  return outsideSpecLinksDir(dataRoot, repoSlug, milestoneSlug);
}

function makeOldTicketPlanner(dataRoot: string, repoSlug: string, milestoneSlug: string): unknown {
  return oldTicketPlannerLayout(dataRoot, repoSlug, milestoneSlug);
}

function makeOldPaneProposalsDir(dataRoot: string, repoSlug: string, milestoneSlug: string): string {
  return oldPaneProposalsDir(dataRoot, repoSlug, milestoneSlug, 1);
}

function makeOrchestratorLayout(dataRoot: string, repoSlug: string, folderName: string): unknown {
  return orchestratorLayout(dataRoot, repoSlug, folderName);
}

function makeOldOrchestratorsDir(dataRoot: string, repoSlug: string): string {
  return oldOrchestratorsDir(dataRoot, repoSlug);
}

function makeRepoFolder(dataRoot: string, repoFolder: string): string {
  return repoFolderPath(dataRoot, repoFolder);
}

function makeRepoFolderEntry(dataRoot: string, repoFolder: string, name: string): string {
  return repoFolderEntryPath(dataRoot, repoFolder, name);
}

function makeTempPath(target: string): string {
  return layoutTempPath(target);
}

function isTempName(name: string): boolean {
  return isLayoutTempName(name);
}

function makeAssistantSchemaPath(sessionDir: string, sessionId: string): string {
  return assistantSchemaPath(sessionDir, sessionId);
}

type Helper = (dataRoot: string, repoSlug: string, milestone: string) => unknown;

// The helpers of the current layout that take the milestone slug.
const currentSlugHelpers: [string, Helper][] = [
  ["milestoneDir", milestoneDir],
  ["approvedSpecLinkPath", approvedSpecLinkPath],
  ["approvedSpecPath", makeApprovedSpecPath],
  ["approvedHandoffPath", approvedHandoffPath],
  ["approvedSpecLinkLayout", (dataRoot, repo, milestone) => approvedSpecLinkLayout(dataRoot, repo, milestone, 1)],
  ["ticketPlannerRunLayout", (dataRoot, repo, milestone) => makeRunLayout(dataRoot, repo, milestone, 1)],
  ["outsideSpecLinkLayout", (dataRoot, repo, milestone) => makeOutsideLink(dataRoot, repo, milestone, 1)],
  ["outsideSpecLinksDir", makeOutsideLinksDir],
  ["orchestratorLayout", makeOrchestratorLayout],
];
const slugHelpers: [string, Helper][] = [
  ...currentSlugHelpers,
  ["oldTicketPlannerLayout", makeOldTicketPlanner],
  ["oldPaneProposalsDir", makeOldPaneProposalsDir],
];
// The helper that takes the full name of the milestone.
const nameHelper: [string, Helper] = [
  "milestonePlannerLayout",
  (dataRoot, repo, fullName) => makeMilestonePlannerLayout(dataRoot, repo, fullName, 1),
];

// Each string in value, also in a nested object.
function stringsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return Object.values(value as Record<string, unknown>).flatMap(stringsOf);
}

describe("the milestone paths", () => {
  // Case 1
  it("puts the milestone folder under the repo slug", () => {
    expect(milestoneDir("/data", REPO_SLUG, MILESTONE_SLUG)).toBe(M);
  });

  // Case 5
  it("gives the link path of the approved spec", () => {
    expect(approvedSpecLinkPath("/data", REPO_SLUG, MILESTONE_SLUG)).toBe(`${M}/spec-planners/final`);
  });

  it("gives the path of the approved spec behind its link", () => {
    expect(makeApprovedSpecPath("/data", REPO_SLUG, MILESTONE_SLUG)).toBe(`${M}/spec-planners/final/spec.md`);
  });

  it("gives the path of the handoff note behind the link of the approved spec", () => {
    expect(approvedHandoffPath("/data", REPO_SLUG, MILESTONE_SLUG)).toBe(`${M}/spec-planners/final/handoff.md`);
  });

  // Case 2
  it("gives the paths of a spec planner from the full name of the milestone", () => {
    const root = `${M}/spec-planners/1`;
    expect(makeMilestonePlannerLayout("/data", REPO_SLUG, INITIAL_NAME, 1)).toEqual({
      root: M,
      specPlanners: { root: `${M}/spec-planners`, approvedSpecLink: `${M}/spec-planners/final` },
      specPlanner: {
        root,
        drafts: `${root}/drafts`,
        questions: `${root}/questions`,
        proposals: `${root}/proposals`,
        writer: `${root}/writer`,
        spec: `${root}/spec`,
        workingSpec: `${root}/spec/spec.md`,
        questionStates: `${root}/questions/question-states.md`,
        decisions: `${root}/decisions`,
        final: `${root}/final`,
        finalSpec: `${root}/final/spec.md`,
        finalHandoff: `${root}/final/handoff.md`,
      },
    });
  });

  it("uses the supplied spec planner number", () => {
    expect(makeMilestonePlannerLayout("/data", REPO_SLUG, INITIAL_NAME, 2)).toMatchObject({
      specPlanner: { root: `${M}/spec-planners/2` },
    });
  });

  it("shows the original name when it cannot make a slug", () => {
    expect(() => makeMilestonePlannerLayout("/data", REPO_SLUG, "— —", 1)).toThrow(
      'cannot make a path slug from "— —"',
    );
  });

  // Case 3, the runs
  it.each([1, 2])("gives the paths of run %i of the ticket planner", (run) => {
    const root = `${M}/ticket-planner/${run}`;
    expect(makeRunLayout("/data", REPO_SLUG, MILESTONE_SLUG, run)).toEqual({
      root,
      drafts: `${root}/drafts`,
      questions: `${root}/questions`,
      questionStates: `${root}/questions/question-states.md`,
      proposals: `${root}/proposals`,
      proposalStates: `${root}/proposal-states.md`,
      writer: `${root}/writer`,
      decisions: `${root}/decisions`,
    });
  });

  it("gives the folder of the outside links next to the run folders", () => {
    expect(makeOutsideLinksDir("/data", REPO_SLUG, MILESTONE_SLUG)).toBe(`${M}/ticket-planner/outside-spec`);
  });

  // Case 3, the outside link
  it("gives the outside link of a spec planner next to the run folders", () => {
    expect(makeOutsideLink("/data", REPO_SLUG, MILESTONE_SLUG, 3)).toEqual({
      folder: `${M}/ticket-planner/outside-spec`,
      linkPath: `${M}/ticket-planner/outside-spec/3`,
      relativeTarget: "../../spec-planners/3/proposals/outside-spec",
    });
  });

  it("gives the paths of the orchestrator of a milestone", () => {
    const root = "/data/codeguru42-tasker/m31-orchestrator/orchestrator";
    expect(makeOrchestratorLayout("/data", REPO_SLUG, milestoneSlug("M31 — Orchestrator"))).toEqual({
      root,
      drafts: `${root}/drafts`,
      questions: `${root}/questions`,
      proposals: `${root}/proposals`,
      writer: `${root}/writer`,
      questionStates: `${root}/questions/question-states.md`,
      decisions: `${root}/decisions`,
      handoffs: `${root}/handoffs`,
    });
  });

  it("gives the orchestrator folder of a set scope", () => {
    expect(makeOrchestratorLayout("/data", REPO_SLUG, "qol")).toMatchObject({
      root: "/data/codeguru42-tasker/qol/orchestrator",
    });
  });

  // Case 6
  it.each([...currentSlugHelpers, nameHelper])("%s gives no pane proposal path and no final slash", (name, helper) => {
    const paths = stringsOf(helper("/data", REPO_SLUG, name === nameHelper[0] ? INITIAL_NAME : MILESTONE_SLUG));
    expect(paths).not.toEqual([]);
    for (const path of paths) expect(path).not.toMatch(/pane-proposals$|\/$/);
  });

  // Case 16, each helper
  it.each([...slugHelpers, nameHelper])("%s refuses the milestone ..", (_name, helper) => {
    expect(() => helper("/data", REPO_SLUG, "..")).toThrow('".."');
  });

  // Case 16, the helpers that take a slug
  describe.each(slugHelpers)("%s", (_name, helper) => {
    it.each(["..", "", "a/b", "-m32", "m32--initial", "M32-Initial-Planner", INITIAL_NAME])(
      "refuses the milestone slug %j",
      (value) => {
        expect(() => helper("/data", REPO_SLUG, value)).toThrow(`not a milestone slug: ${JSON.stringify(value)}`);
      },
    );
  });

  // Case 17
  it.each(slugHelpers)("%s refuses the repo slug ..", (_name, helper) => {
    expect(() => helper("/data", "..", MILESTONE_SLUG)).toThrow('not a repo slug: ".."');
  });

  // Case 17, the helper that takes the full name
  it("milestonePlannerLayout refuses the repo slug ..", () => {
    expect(() => makeMilestonePlannerLayout("/data", "..", INITIAL_NAME, 1)).toThrow('not a repo slug: ".."');
  });

  it("accepts a repo slug with an upper case letter", () => {
    expect(milestoneDir("/data", "CodeGuru42-Tasker", MILESTONE_SLUG)).toBe(
      "/data/CodeGuru42-Tasker/m32-initial-planner",
    );
  });

  it.each([...slugHelpers, nameHelper])("%s names the repo value when both values are bad", (_name, helper) => {
    expect(() => helper("/data", "a/b", "..")).toThrow('not a repo slug: "a/b"');
  });

  it("makes no folder and no link", () => {
    const root = useTempDir("tasker-milestone-");
    for (const [, helper] of slugHelpers) helper(root, REPO_SLUG, MILESTONE_SLUG);
    nameHelper[1](root, REPO_SLUG, INITIAL_NAME);
    makeRepoFolderEntry(root, REPO_SLUG, "Spec-Work");
    makeTempPath(join(root, "new", "a.md"));
    expect(readdirSync(root)).toEqual([]);
  });
});

describe("the paths of the layout steps", () => {
  it("gives the old paths of the ticket planner", () => {
    expect(makeOldTicketPlanner("/data", REPO_SLUG, MILESTONE_SLUG)).toEqual({
      root: `${M}/ticket-planner`,
      proposals: `${M}/ticket-planner/proposals`,
      outsideSpec: `${M}/ticket-planner/proposals/outside-spec`,
    });
  });

  it("gives the old folder of the pane proposal files of a run", () => {
    expect(makeOldPaneProposalsDir("/data", REPO_SLUG, MILESTONE_SLUG)).toBe(`${M}/ticket-planner/1/pane-proposals`);
  });

  it("gives the parent of the old orchestrator folders", () => {
    expect(makeOldOrchestratorsDir("/data", REPO_SLUG)).toBe("/data/codeguru42-tasker/orchestrators");
  });

  it("refuses the repo slug .. for the parent of the old orchestrator folders", () => {
    expect(() => makeOldOrchestratorsDir("/data", "..")).toThrow('not a repo slug: ".."');
  });

  it("gives a repo folder and an entry of it with no change of a name", () => {
    expect(makeRepoFolder("/data", "CodeGuru42-Tasker")).toBe("/data/CodeGuru42-Tasker");
    expect(makeRepoFolderEntry("/data", "CodeGuru42-Tasker", "My Notes")).toBe("/data/CodeGuru42-Tasker/My Notes");
  });

  it("puts the temporary file in the folder of its target", () => {
    const path = makeTempPath("/data/new/a.md");
    expect(dirname(path)).toBe("/data/new");
    expect(basename(path)).toMatch(/^\.tasker-layout-[0-9a-f]{64}\.tmp$/);
  });

  it("gives one temporary name for each target name", () => {
    expect(makeTempPath("/data/new/a.md")).toBe(makeTempPath("/data/new/a.md"));
    expect(makeTempPath("/data/new/a.md")).not.toBe(makeTempPath("/data/new/b.md"));
  });

  it("fits the limit of a file name for a target name of 255 bytes", () => {
    const name = basename(makeTempPath(`/data/${"a".repeat(255)}`));
    expect(Buffer.byteLength(name)).toBeLessThanOrEqual(255);
  });

  it("finds a temporary name", () => {
    expect(isTempName(basename(makeTempPath("/data/new/a.md")))).toBe(true);
    expect(isTempName("a.md")).toBe(false);
  });
});

describe("oldTempRoot", () => {
  it.each<[string, NodeJS.ProcessEnv, string]>([
    ["unset", {}, "/tmp/tasker"],
    ["blank", { TASKER_OLD_TEMP_DIR: " " }, "/tmp/tasker"],
    ["set", { TASKER_OLD_TEMP_DIR: "/t/x" }, "/t/x"],
  ])("gives the old temporary folder for a variable that is %s", (_name, env, expected) => {
    expect(oldTempRoot(env)).toBe(expected);
  });
});

describe("the paths of the input file step", () => {
  it("gives the old folder of the input files", () => {
    expect(oldInputFilesDir("/t", "m36-a")).toBe("/t/m36-a/drafts");
  });

  it("gives the parents of the numbered role folders", () => {
    expect(plannerRunParents("/data", REPO_SLUG, MILESTONE_SLUG)).toEqual({
      specPlanners: `${M}/spec-planners`,
      ticketPlanner: `${M}/ticket-planner`,
    });
  });

  it("gives the state table of a questions folder", () => {
    expect(questionStatesPath("/q")).toBe("/q/question-states.md");
  });
});

describe("dataRootLayout", () => {
  it("puts the folders and the database directly under the data root", () => {
    expect(dataRootLayout("/d")).toEqual({
      root: "/d",
      clones: "/d/clones",
      artifacts: "/d/artifacts",
      prompts: "/d/prompts",
      database: "/d/tasker.db",
    });
  });
});

describe("roleDatabasePath", () => {
  it("puts the role database directly under the data root", () => {
    expect(roleDatabasePath("/d")).toBe("/d/roles.db");
  });
});

describe("taskArtifactsDir", () => {
  it("puts the files of an attempt under the slug of the issue key", () => {
    expect(taskArtifactsDir("/d", { issueKey: "codeguru42/tasker#10", attempt: 2 })).toBe(
      "/d/artifacts/codeguru42-tasker-10/attempt-2",
    );
  });

  it("keeps an issue key that has no unsafe character", () => {
    expect(taskArtifactsDir("/d", { issueKey: "PROJ-7", attempt: 1 })).toBe("/d/artifacts/PROJ-7/attempt-1");
  });

  it("makes no folder", () => {
    const root = useTempDir("tasker-data-");
    const path = taskArtifactsDir(root, { issueKey: "PROJ-7", attempt: 1 });
    expect(existsSync(path)).toBe(false);
    expect(existsSync(dataRootLayout(root).artifacts)).toBe(false);
  });
});

describe("taskSessionsDir", () => {
  it("puts the sessions in the sessions folder of the files of the attempt", () => {
    const task = { issueKey: "codeguru42/tasker#10", attempt: 2 };
    expect(taskSessionsDir("/d", task)).toBe(join(taskArtifactsDir("/d", task), "sessions"));
  });

  it("makes no folder", () => {
    const root = useTempDir("tasker-data-");
    const path = taskSessionsDir(root, { issueKey: "PROJ-7", attempt: 1 });
    expect(existsSync(path)).toBe(false);
    expect(existsSync(dataRootLayout(root).artifacts)).toBe(false);
  });
});

describe("taskLogsDir", () => {
  it("puts the logs in the logs folder of the files of the attempt", () => {
    const task = { issueKey: "codeguru42/tasker#10", attempt: 2 };
    expect(taskLogsDir("/d", task)).toBe(join(taskArtifactsDir("/d", task), "logs"));
  });

  it("makes no folder", () => {
    const root = useTempDir("tasker-data-");
    const path = taskLogsDir(root, { issueKey: "PROJ-7", attempt: 1 });
    expect(existsSync(path)).toBe(false);
    expect(existsSync(dataRootLayout(root).artifacts)).toBe(false);
  });
});

describe("verifyRunDir", () => {
  it("puts the logs of one verify run in their own folder of the logs folder", () => {
    expect(verifyRunDir("/d", { issueKey: "codeguru42/tasker#10", attempt: 2 }, 3)).toBe(
      "/d/artifacts/codeguru42-tasker-10/attempt-2/logs/verify-run-3",
    );
  });

  it("makes no folder", () => {
    const root = useTempDir("tasker-data-");
    verifyRunDir(root, { issueKey: "PROJ-7", attempt: 1 }, 1);
    expect(existsSync(dataRootLayout(root).artifacts)).toBe(false);
  });
});

describe("verifyCommandLogPath", () => {
  it("puts the log of a command in the folder of its verify run", () => {
    expect(verifyCommandLogPath("/d", { issueKey: "codeguru42/tasker#10", attempt: 2 }, 3, 2)).toBe(
      "/d/artifacts/codeguru42-tasker-10/attempt-2/logs/verify-run-3/verify-2.log",
    );
  });

  it("makes no file", () => {
    const root = useTempDir("tasker-data-");
    verifyCommandLogPath(root, { issueKey: "PROJ-7", attempt: 1 }, 1, 1);
    expect(existsSync(dataRootLayout(root).artifacts)).toBe(false);
  });
});

describe("taskPlansDir", () => {
  it("puts the plan files in the plans folder of the files of the attempt", () => {
    expect(taskPlansDir("/d", { issueKey: "codeguru42/tasker#10", attempt: 2 })).toBe(
      "/d/artifacts/codeguru42-tasker-10/attempt-2/plans",
    );
  });

  it("makes no folder", () => {
    const root = useTempDir("tasker-data-");
    const path = taskPlansDir(root, { issueKey: "PROJ-7", attempt: 1 });
    expect(existsSync(path)).toBe(false);
    expect(existsSync(dataRootLayout(root).artifacts)).toBe(false);
  });
});

describe("planRevisionPath", () => {
  it("names the file of a revision v<N>.md in the plans folder", () => {
    const task = { issueKey: "codeguru42/tasker#10", attempt: 2 };
    expect(planRevisionPath("/d", task, 3)).toBe(join(taskPlansDir("/d", task), "v3.md"));
  });

  it("makes no file and no folder", () => {
    const root = useTempDir("tasker-data-");
    const path = planRevisionPath(root, { issueKey: "PROJ-7", attempt: 1 }, 1);
    expect(existsSync(path)).toBe(false);
    expect(existsSync(dataRootLayout(root).artifacts)).toBe(false);
  });
});

describe("taskTranscriptsDir", () => {
  it("puts the transcripts in the transcripts folder of the files of the attempt", () => {
    expect(taskTranscriptsDir("/d", { issueKey: "codeguru42/tasker#10", attempt: 2 })).toBe(
      "/d/artifacts/codeguru42-tasker-10/attempt-2/transcripts",
    );
  });

  it("makes no folder", () => {
    const root = useTempDir("tasker-data-");
    const path = taskTranscriptsDir(root, { issueKey: "PROJ-7", attempt: 1 });
    expect(existsSync(path)).toBe(false);
    expect(existsSync(dataRootLayout(root).artifacts)).toBe(false);
  });
});

describe("planTranscriptPath", () => {
  it("names the transcript of a plan version plan-v<N>.jsonl in the transcripts folder", () => {
    expect(planTranscriptPath("/d", { issueKey: "codeguru42/tasker#10", attempt: 2 }, 3)).toBe(
      "/d/artifacts/codeguru42-tasker-10/attempt-2/transcripts/plan-v3.jsonl",
    );
  });

  it("makes no file and no folder", () => {
    const root = useTempDir("tasker-data-");
    const path = planTranscriptPath(root, { issueKey: "PROJ-7", attempt: 1 }, 1);
    expect(existsSync(path)).toBe(false);
    expect(existsSync(dataRootLayout(root).artifacts)).toBe(false);
  });
});

describe("reviewTranscriptPath", () => {
  it("names the transcript of a review review-<N>.jsonl in the transcripts folder", () => {
    expect(reviewTranscriptPath("/d", { issueKey: "codeguru42/tasker#10", attempt: 2 }, 3)).toBe(
      "/d/artifacts/codeguru42-tasker-10/attempt-2/transcripts/review-3.jsonl",
    );
  });

  it("makes no file and no folder", () => {
    const root = useTempDir("tasker-data-");
    const path = reviewTranscriptPath(root, { issueKey: "PROJ-7", attempt: 1 }, 1);
    expect(existsSync(path)).toBe(false);
    expect(existsSync(dataRootLayout(root).artifacts)).toBe(false);
  });
});

describe("executeTranscriptPath", () => {
  it("names the transcript of a plan version execute-v<N>.jsonl in the transcripts folder", () => {
    expect(executeTranscriptPath("/d", { issueKey: "codeguru42/tasker#10", attempt: 2 }, 3)).toBe(
      "/d/artifacts/codeguru42-tasker-10/attempt-2/transcripts/execute-v3.jsonl",
    );
  });

  it("makes no file and no folder", () => {
    const root = useTempDir("tasker-data-");
    const path = executeTranscriptPath(root, { issueKey: "PROJ-7", attempt: 1 }, 1);
    expect(existsSync(path)).toBe(false);
    expect(existsSync(dataRootLayout(root).artifacts)).toBe(false);
  });
});

describe("createDataRoot", () => {
  let dir: string;

  beforeEach(() => {
    dir = useTempDir("tasker-data-");
  });

  it("creates a missing root, clones, artifacts and prompts", () => {
    const root = join(dir, "root");
    const layout = createDataRoot(root);
    expect(layout).toEqual(dataRootLayout(root));
    for (const path of [root, layout.clones, layout.artifacts, layout.prompts]) {
      expect(statSync(path).isDirectory()).toBe(true);
    }
    expect(existsSync(join(root, "worktrees"))).toBe(false);
  });

  it("keeps a top worktrees folder that exists", () => {
    const root = join(dir, "root");
    mkdirSync(join(root, "worktrees"), { recursive: true });
    writeFileSync(join(root, "worktrees", "keep.txt"), "kept");
    createDataRoot(root);
    expect(readFileSync(join(root, "worktrees", "keep.txt"), "utf8")).toBe("kept");
  });

  it("does not throw on a second call and keeps existing content", () => {
    const root = join(dir, "root");
    const layout = createDataRoot(root);
    mkdirSync(join(layout.clones, "repo"));
    writeFileSync(join(layout.clones, "keep.txt"), "kept");
    expect(() => createDataRoot(root)).not.toThrow();
    expect(readFileSync(join(layout.clones, "keep.txt"), "utf8")).toBe("kept");
    expect(statSync(join(layout.clones, "repo")).isDirectory()).toBe(true);
  });
});

describe("doctorProbePath", () => {
  it("puts a file with the pid and a uuid in its name directly under the data root", () => {
    const path = doctorProbePath("/d");
    expect(dirname(path)).toBe("/d");
    expect(basename(path)).toMatch(new RegExp(`^\\.doctor-probe-${process.pid}-[0-9a-f-]{36}$`));
  });

  it("gives a different path for each call", () => {
    expect(doctorProbePath("/d")).not.toBe(doctorProbePath("/d"));
  });

  it("makes no file", () => {
    const dir = useTempDir("tasker-probe-path-");
    doctorProbePath(dir);
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("the assistant schema file", () => {
  it("puts the schema file in the session folder", () => {
    expect(makeAssistantSchemaPath("/s", "id")).toBe(join("/s", "id.schema.json"));
  });
});
