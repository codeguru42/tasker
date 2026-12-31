import { readdirSync, rmSync } from "node:fs";
import { delimiter, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { doctor } from "../../src/commands/doctor.js";
import { repoPaths } from "../../src/vcs/git/repo-paths.js";
import { createVcsProvider } from "../../src/vcs/provider.js";
import { runCommand } from "../helpers/cli.js";
import { mixedAssistant, validConfig, writeTempConfig } from "../helpers/config.js";
import { useFakeClaude } from "../helpers/fake-claude.js";
import { usePathWithout, writeFakeSandboxPrograms } from "../helpers/fake-commands.js";
import {
  AUTH_STATUS_ARGS,
  AUTH_STATUS_CALLS,
  type FakeAcli,
  fakeAcli,
  MEASURED_AUTH_STATUS,
} from "../helpers/fake-acli.js";
import { fakeGh, ghTokenAnswer, type FakeGhAnswer } from "../helpers/fake-gh.js";
import { makeProviderFixture } from "../helpers/git.js";
import { packageVersion } from "../helpers/package-version.js";
import { treeSnapshot, useProcessEnv, useTempDir } from "../helpers/temp.js";

const VERSION = { args: ["--version"], stdout: "gh version 2.101.0 (2026-09-15)\n" };
const LOGIN = { args: ["api", "user", "--jq", ".login"], stdout: "codeguru42\n" };
const PROJECT = { args: ["repo", "view", "codeguru42/tasker", "--json", "nameWithOwner"], stdout: "{}" };
const GOOD_GH: FakeGhAnswer[] = [VERSION, ghTokenAnswer("codeguru42", "gho_test"), LOGIN, PROJECT];
const BOARD_FIELDS: FakeGhAnswer = {
  args: ["project", "field-list", "3", "--owner", "octo", "--format", "json", "--limit", "100"],
  stdout: JSON.stringify({
    fields: [
      {
        id: "PVTSSF_lADOB9",
        name: "Status",
        type: "ProjectV2SingleSelectField",
        options: [{ id: "option-0", name: "In progress" }],
      },
    ],
    totalCount: 1,
  }),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RawConfig = Record<string, any>;

async function setUp(answers: readonly FakeGhAnswer[], change: (raw: RawConfig) => void = () => {}, withClaude = true) {
  const fixture = await makeProviderFixture();
  onTestFinished(fixture.remove);
  const dir = useTempDir("tasker-doctor-");
  const fake = fakeGh(dir, {}, answers);
  writeFakeSandboxPrograms(join(dir, "bin"));
  const raw = validConfig();
  raw.dataRoot = fixture.context.dataRoot;
  raw.dataRootMinFreeBytes = 1;
  raw.repos.tasker.remote = fixture.origin.path;
  raw.repos.tasker.issueTracker.project = "codeguru42/tasker";
  change(raw);
  const written = writeTempConfig(raw);
  onTestFinished(() => rmSync(written.dir, { recursive: true, force: true }));
  const hostPath = process.env.PATH ?? "";
  const toolPath = withClaude
    ? [useFakeClaude({ version: { stdout: "2.1.299 (Claude Code)\n" } }).binDir, hostPath]
    : [usePathWithout("claude", hostPath)];
  useProcessEnv({
    ...fixture.origin.env,
    PATH: [join(dir, "bin"), ...toolPath].join(delimiter),
    TASKER_GH_BIN: fake.env.TASKER_GH_BIN,
    TASKER_CONFIG: written.path,
  });
  return { fixture, fake, dir };
}

const OTHER_PROJECT = { ...PROJECT, args: ["repo", "view", "codeguru42/other", "--json", "nameWithOwner"] };

const setUpTwoRepos = () =>
  setUp([...GOOD_GH, OTHER_PROJECT], (raw) => {
    raw.repos.other = {
      ...raw.repos.tasker,
      issueTracker: { ...raw.repos.tasker.issueTracker, project: "codeguru42/other" },
    };
  });

const statusLines = (out: string) => out.split("\n").filter((line) => line !== "" && !line.startsWith(" "));

const versionLine = () => `ok    tasker version: ${packageVersion()}`;

// A fake acli that answers the site guard, and TASKER_ACLI_BIN set to it for the test.
function useFakeAcli(dir: string): FakeAcli {
  const acli = fakeAcli(dir, {}, [{ args: AUTH_STATUS_ARGS, stdout: MEASURED_AUTH_STATUS }]);
  useProcessEnv({ TASKER_ACLI_BIN: join(dir, "bin", "acli") });
  return acli;
}

describe("doctor", () => {
  it("gives 0 and one ok line for each check in order for a good setup", async () => {
    await setUp(GOOD_GH);

    const { code, out, err } = await runCommand(doctor, "doctor");

    expect(err).toBe("");
    expect(code).toBe(0);
    const names = [
      "tasker version",
      "data root",
      "free space",
      "git version",
      "git identity: tasker",
      "git connection: tasker",
      "git lock files: tasker",
      "gh version",
      "gh auth: codeguru42",
      "gh project: tasker",
      "gh labels: tasker",
      "claude version",
      "claude login",
      ...(process.platform === "linux" ? ["sandbox: bwrap", "sandbox: socat"] : []),
    ];
    const lines = statusLines(out);
    expect(lines).toHaveLength(names.length);
    expect(lines[0]).toBe(versionLine());
    names.forEach((name, index) => expect(lines[index]).toMatch(new RegExp(`^ok    ${name}`)));
  });

  it("runs gh version and gh auth once for two repos of the github tracker", async () => {
    const { fake } = await setUpTwoRepos();

    const { out } = await runCommand(doctor, "doctor");

    const lines = statusLines(out);
    expect(lines.filter((line) => line.includes(" gh version"))).toHaveLength(1);
    expect(lines.filter((line) => line.includes(" gh auth: codeguru42"))).toHaveLength(1);
    expect(fake.calls().filter((call) => call.args[0] === "--version")).toHaveLength(1);
    const ghVersionAt = lines.findIndex((line) => line.includes(" gh version"));
    const gitAfterGh = lines.slice(ghVersionAt).filter((line) => line.includes(" git "));
    expect(gitAfterGh).toEqual([]);
  });

  it("shows the git version check once for two git repos", async () => {
    await setUpTwoRepos();

    const { out } = await runCommand(doctor, "doctor");

    const lines = statusLines(out);
    expect(lines.filter((line) => line.includes(" git version"))).toHaveLength(1);
    const versionAt = lines.findIndex((line) => line.includes(" git version"));
    for (const name of ["identity", "connection", "lock files"]) {
      for (const key of ["tasker", "other"]) {
        const matching = lines.filter((line) => line.includes(` git ${name}: ${key}`));
        expect(matching).toHaveLength(1);
        expect(versionAt).toBeLessThan(lines.indexOf(matching[0]));
      }
    }
  });

  it("gives 1 and the fix when claude is not on PATH", async () => {
    await setUp(GOOD_GH, () => {}, false);

    const { code, out } = await runCommand(doctor, "doctor");

    expect(code).toBe(1);
    const lines = out.split("\n");
    const at = lines.findIndex((line) => line.startsWith("error claude version"));
    expect(at).toBeGreaterThan(-1);
    expect(lines[at + 1]).toMatch(/^ {6}.*Install Claude Code and put claude on PATH\./);
    expect(statusLines(out).filter((line) => line.startsWith("ok "))).toHaveLength(
      process.platform === "linux" ? 13 : 11,
    );
  });

  it("runs the claude checks, then the pi checks, for a claude role and a pi role of one repo", async () => {
    await setUp(GOOD_GH, (raw) => {
      const assistant = mixedAssistant();
      raw.repos.tasker.assistant = { ...assistant, review: assistant.plan };
    });
    // The missing program makes sure that the test starts no real pi.
    useProcessEnv({ TASKER_PI_BIN: "/missing/pi" });

    const { out } = await runCommand(doctor, "doctor");

    const linux = process.platform === "linux";
    const names = [
      "claude version",
      "claude login",
      ...(linux ? ["sandbox: bwrap", "sandbox: socat"] : []),
      "pi version",
      ...(linux ? ["sandbox: bwrap"] : []),
      "pi-auth:openrouter",
      "superpowers:pi",
      "simple-english:pi",
    ];
    const lines = statusLines(out);
    const assistantLines = lines.slice(lines.findIndex((line) => line.includes(" claude version")));
    expect(assistantLines).toHaveLength(names.length);
    names.forEach((name, index) => expect(assistantLines[index]).toMatch(new RegExp(`^(ok   |error) ${name}:`)));
  });

  it("gives 1, prints the loader error and runs no check when the configuration does not load", async () => {
    const { fake } = await setUp(GOOD_GH, (raw) => {
      delete raw.dataRoot;
    });

    const { code, out, err } = await runCommand(doctor, "doctor");

    expect(code).toBe(1);
    expect(out).toBe(`${versionLine()}\n`);
    expect(err).toContain("Invalid configuration");
    expect(fake.calls()).toEqual([]);
  });

  it.each(["claude-code", "copilot"])(
    "gives 1, prints the loader error and runs no check for a %s repo",
    async (id) => {
      const { fake } = await setUp(GOOD_GH, (raw) => {
        raw.repos.tasker.assistant.provider = id;
      });

      const { code, out, err } = await runCommand(doctor, "doctor");

      expect(code).toBe(1);
      expect(out).toBe(`${versionLine()}\n`);
      expect(err).toContain('repos.tasker.assistant.provider: Invalid option: expected one of "claude"|"pi"|"codex"');
      expect(fake.calls()).toEqual([]);
    },
  );

  it("gives 1 when a required check gives error, and still runs the later checks", async () => {
    await setUp([{ ...VERSION, stdout: "gh version 2.39.0 (2023-11-01)\n" }, ...GOOD_GH.slice(1)]);

    const { code, out } = await runCommand(doctor, "doctor");

    expect(code).toBe(1);
    const lines = out.split("\n");
    const at = lines.findIndex((line) => line.startsWith("error gh version"));
    expect(at).toBeGreaterThan(-1);
    expect(lines[at + 1]).toBe(
      "      Set PATH to the directories for child programs. Make sure that TASKER_GH_BIN selects gh 2.40.0 or newer.",
    );
    for (const name of ["gh auth", "gh project", "gh labels"]) {
      expect(out).toContain(name);
    }
  });

  it("gives 0 when the results hold only a warn", async () => {
    await setUp(GOOD_GH, (raw) => {
      raw.dataRootMinFreeBytes = Number.MAX_SAFE_INTEGER;
    });

    const { code, out } = await runCommand(doctor, "doctor");

    expect(code).toBe(0);
    expect(statusLines(out).find((line) => line.includes("free space"))).toMatch(/^warn /);
  });

  it("warns for missing github start and finish targets in each repo", async () => {
    await setUp([...GOOD_GH, OTHER_PROJECT], (raw) => {
      raw.repos.tasker.issueTracker.updateOnStart = true;
      raw.repos.tasker.issueTracker.updateOnFinish = true;
      raw.repos.other = {
        ...raw.repos.tasker,
        issueTracker: {
          ...raw.repos.tasker.issueTracker,
          project: "codeguru42/other",
          updateOnStart: true,
          updateOnFinish: true,
        },
      };
    });

    const { code, out } = await runCommand(doctor, "doctor");

    expect(code).toBe(0);
    for (const repo of ["tasker", "other"]) {
      expect(out).toContain(`repos.${repo}.issueTracker.inProgressLabel`);
      expect(out).toContain(`repos.${repo}.issueTracker.doneLabel`);
    }
    const warnings = statusLines(out).filter((line) => line.startsWith("warn "));
    expect(warnings).toHaveLength(4);
    expect(warnings.filter((line) => line.includes("inProgressLabel"))).toHaveLength(2);
    expect(warnings.filter((line) => line.includes("doneLabel"))).toHaveLength(2);
    expect(
      warnings.filter((line) => line.includes("doneLabel")).every((line) => /close.*issue|issue.*close/i.test(line)),
    ).toBe(true);
  });

  it("does not warn for a missing label when board.inProgress is set", async () => {
    await setUp([...GOOD_GH, BOARD_FIELDS], (raw) => {
      raw.repos.tasker.issueTracker.updateOnStart = true;
      raw.repos.tasker.issueTracker.board = { owner: "octo", number: 3, inProgress: "In progress" };
    });

    const { code, out } = await runCommand(doctor, "doctor");

    expect(code).toBe(0);
    expect(statusLines(out).some((line) => line.startsWith("warn ") && line.includes("inProgressLabel"))).toBe(false);
  });

  it("warns for missing Jira start and finish targets in each repo", async () => {
    const { dir } = await setUp([], (raw) => {
      const tracker = { provider: "jira", project: "TEST", updateOnStart: true, updateOnFinish: true };
      raw.repos.tasker.issueTracker = tracker;
      raw.repos.work = { ...raw.repos.tasker, issueTracker: { ...tracker } };
    });
    useFakeAcli(dir);

    const { code, out } = await runCommand(doctor, "doctor");

    expect(code).toBe(0);
    for (const repo of ["tasker", "work"]) {
      expect(out).toContain(`repos.${repo}.issueTracker.inProgressStatus`);
      expect(out).toContain(`repos.${repo}.issueTracker.doneStatus`);
    }
    const warnings = statusLines(out).filter((line) => line.startsWith("warn "));
    expect(warnings.filter((line) => line.includes("inProgressStatus"))).toHaveLength(2);
    expect(warnings.filter((line) => line.includes("doneStatus"))).toHaveLength(2);
  });

  it("does not warn when the github and Jira targets are configured", async () => {
    const { dir } = await setUp(
      [
        ...GOOD_GH,
        { args: ["api", "repos/codeguru42/tasker/labels/in%20progress"], stdout: "{}" },
        { args: ["api", "repos/codeguru42/tasker/labels/done"], stdout: "{}" },
      ],
      (raw) => {
        raw.repos.tasker.issueTracker.updateOnStart = true;
        raw.repos.tasker.issueTracker.updateOnFinish = true;
        raw.repos.tasker.issueTracker.inProgressLabel = "in progress";
        raw.repos.tasker.issueTracker.doneLabel = "done";
        raw.repos.work = {
          ...raw.repos.tasker,
          issueTracker: {
            provider: "jira",
            project: "TEST",
            updateOnStart: true,
            updateOnFinish: false,
            inProgressStatus: "In Progress",
            doneStatus: "Done",
          },
        };
      },
    );
    useFakeAcli(dir);

    const { code, out } = await runCommand(doctor, "doctor");

    expect(code).toBe(0);
    expect(statusLines(out).filter((line) => line.startsWith("warn ") && line.includes("issueTracker."))).toEqual([]);
  });

  it("gives 0 and an ok acli auth line for one jira repo, and runs no gh check", async () => {
    const { dir } = await setUp([], (raw) => {
      raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST" };
    });
    useFakeAcli(dir);

    const { code, out } = await runCommand(doctor, "doctor");

    expect(code).toBe(0);
    const lines = statusLines(out);
    expect(lines.some((line) => /^ok {4}acli auth/.test(line))).toBe(true);
    expect(lines.some((line) => line.includes("gh "))).toBe(false);
  });

  it("runs the checks of the github repos before the checks of a jira repo", async () => {
    const { dir } = await setUp(GOOD_GH, (raw) => {
      raw.repos.work = { ...raw.repos.tasker, issueTracker: { provider: "jira", project: "TEST" } };
    });
    useFakeAcli(dir);

    const { out } = await runCommand(doctor, "doctor");

    const lines = statusLines(out);
    const first = lines.findIndex((line) => line.startsWith("ok    gh version"));
    const names = [
      "gh version",
      "gh auth: codeguru42",
      "gh project: tasker",
      "gh labels: tasker",
      "acli auth",
      "claude version",
      "claude login",
    ];
    expect(first).toBeGreaterThanOrEqual(0);
    names.forEach((name, index) => expect(lines[first + index]).toMatch(new RegExp(`^ok    ${name}`)));
  });

  it("gives 1 and one acli auth line for all the jira repos when one site differs", async () => {
    const { dir } = await setUp([], (raw) => {
      raw.repos.tasker.issueTracker = { provider: "jira", project: "TEST" };
      raw.repos.work = {
        ...raw.repos.tasker,
        issueTracker: { provider: "jira", project: "TEST", site: "other.atlassian.net" },
      };
    });
    const acli = useFakeAcli(dir);

    const { code, out } = await runCommand(doctor, "doctor");

    expect(code).toBe(1);
    expect(statusLines(out).filter((line) => line.includes("acli auth"))).toHaveLength(1);
    expect(out).toContain("work");
    expect(acli.calls()).toEqual(AUTH_STATUS_CALLS);
  });

  it("changes nothing at the remote, GitHub or the clone", async () => {
    const { fixture, fake } = await setUp(GOOD_GH);
    await createVcsProvider({
      remote: fixture.origin.path,
      vcs: { provider: "git", config: {} },
    }).provision(fixture.context);
    const clone = repoPaths(fixture.context.dataRoot, "tasker").clone;
    const originBefore = treeSnapshot(fixture.origin.path);
    const cloneBefore = treeSnapshot(clone);

    await runCommand(doctor, "doctor");

    expect(treeSnapshot(fixture.origin.path)).toEqual(originBefore);
    expect(treeSnapshot(clone)).toEqual(cloneBefore);
    const allowed = GOOD_GH.map((answer) => answer.args);
    for (const call of fake.calls()) {
      expect(allowed).toContainEqual(call.args);
    }
    expect(readdirSync(fixture.context.dataRoot).sort()).toEqual(["artifacts", "clones", "prompts"]);
  });
});
