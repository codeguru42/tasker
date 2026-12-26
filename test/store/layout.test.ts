import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  approvedSpecLinkPath,
  assistantSchemaPath,
  createDataRoot,
  dataRootLayout,
  doctorProbePath,
  executeTranscriptPath,
  milestoneDir,
  milestonePlannerLayout,
  type MilestonePlannerLayout,
  planRevisionPath,
  planTranscriptPath,
  reviewTranscriptPath,
  taskArtifactsDir,
  taskLogsDir,
  taskPlansDir,
  ticketPlannerPaneProposalsDir,
  ticketPlannerQuestionsDir,
  taskSessionsDir,
  taskTranscriptsDir,
  verifyCommandLogPath,
  verifyRunDir,
} from "../../src/store/layout.js";
import { pathSlug } from "../../src/issue-key/path-slug.js";
import { repoSlug } from "../../src/issue-key/path-slug.js";
import { useTempDir } from "../helpers/temp.js";

function makeTicketPlannerQuestionsDir(dataRoot: string, slug: string, plannerSlug: string): string {
  return ticketPlannerQuestionsDir(dataRoot, slug, plannerSlug);
}

function makeTicketPlannerPaneProposalsDir(dataRoot: string, slug: string, plannerSlug: string): string {
  return ticketPlannerPaneProposalsDir(dataRoot, slug, plannerSlug);
}

function makeMilestoneDir(dataRoot: string, slug: string, plannerSlug: string): string {
  return milestoneDir(dataRoot, slug, plannerSlug);
}

function makeApprovedSpecLinkPath(dataRoot: string, slug: string, plannerSlug: string): string {
  return approvedSpecLinkPath(dataRoot, slug, plannerSlug);
}

function makeMilestonePlannerLayout(
  dataRoot: string,
  slug: string,
  initialName: string,
  specPlannerNumber: number,
): MilestonePlannerLayout {
  return milestonePlannerLayout(dataRoot, slug, initialName, specPlannerNumber);
}

function makeAssistantSchemaPath(sessionDir: string, sessionId: string): string {
  return assistantSchemaPath(sessionDir, sessionId);
}

describe("milestoneDir", () => {
  it("puts the planner folder under the repo slug", () => {
    const repoKey = "codeguru42/tasker";
    const initialName = "M32 — Initial Planner";
    const slug = repoSlug(repoKey);
    const plannerSlug = pathSlug(initialName);

    expect(slug).toBe("codeguru42-tasker");
    expect(plannerSlug).toBe("M32-Initial-Planner");
    expect(makeMilestoneDir("/data", slug, plannerSlug)).toBe("/data/codeguru42-tasker/M32-Initial-Planner");
  });
});

describe("approvedSpecLinkPath", () => {
  it("gives the approved spec link path from the milestone slugs", () => {
    expect(makeApprovedSpecLinkPath("/data", repoSlug("codeguru42/tasker"), pathSlug("M32 — Initial Planner"))).toBe(
      "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/final",
    );
  });
});

describe("ticketPlannerQuestionsDir", () => {
  it("gives the ticket planner questions folder from the milestone slugs", () => {
    expect(
      makeTicketPlannerQuestionsDir("/data", repoSlug("codeguru42/tasker"), pathSlug("M32 — Initial Planner")),
    ).toBe("/data/codeguru42-tasker/M32-Initial-Planner/ticket-planner/questions");
  });
});

describe("ticketPlannerPaneProposalsDir", () => {
  it("gives the ticket planner pane proposals folder from the milestone slugs", () => {
    expect(
      makeTicketPlannerPaneProposalsDir("/data", repoSlug("codeguru42/tasker"), pathSlug("M32 — Initial Planner")),
    ).toBe("/data/codeguru42-tasker/M32-Initial-Planner/ticket-planner/pane-proposals");
  });

  it("makes no folder", () => {
    const root = useTempDir("tasker-milestone-");
    makeTicketPlannerPaneProposalsDir(root, repoSlug("codeguru42/tasker"), pathSlug("M32 — Initial Planner"));
    expect(readdirSync(root)).toEqual([]);
  });
});

describe("milestonePlannerLayout", () => {
  it("builds all planner paths from the initial name", () => {
    expect(makeMilestonePlannerLayout("/data", "codeguru42-tasker", "M32 — Initial Planner", 1)).toEqual({
      root: "/data/codeguru42-tasker/M32-Initial-Planner",
      specPlanners: {
        root: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners",
        approvedSpecLink: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/final",
      },
      specPlanner: {
        root: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/1",
        spec: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/1/spec",
        drafts: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/1/drafts",
        proposals: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/1/proposals",
        questions: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/1/questions",
        decisions: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/1/decisions",
        questionStates: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/1/questions/question-states.md",
        final: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/1/final",
      },
      ticketPlanner: {
        root: "/data/codeguru42-tasker/M32-Initial-Planner/ticket-planner",
        questions: "/data/codeguru42-tasker/M32-Initial-Planner/ticket-planner/questions",
        paneProposals: "/data/codeguru42-tasker/M32-Initial-Planner/ticket-planner/pane-proposals",
      },
    });
  });

  it("uses the supplied spec planner number", () => {
    expect(makeMilestonePlannerLayout("/data", "codeguru42-tasker", "M32 — Initial Planner", 2)).toMatchObject({
      specPlanner: { root: "/data/codeguru42-tasker/M32-Initial-Planner/spec-planners/2" },
    });
  });

  it("shows the original name when it cannot make a slug", () => {
    expect(() => makeMilestonePlannerLayout("/data", "codeguru42-tasker", "— —", 1)).toThrow(
      'cannot make a path slug from "— —"',
    );
  });

  it("makes no folder or link", () => {
    const root = useTempDir("tasker-milestone-");
    makeMilestonePlannerLayout(root, "codeguru42-tasker", "M32 — Initial Planner", 1);
    expect(readdirSync(root)).toEqual([]);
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
