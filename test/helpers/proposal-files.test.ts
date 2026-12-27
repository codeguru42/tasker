import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EMPTY_PROPOSAL_STATES, writeOutsideProposals, writeProposalStates } from "./proposal-files.js";
import { useTempDir } from "./temp.js";

describe("writeProposalStates", () => {
  const readStates = (runFolder: string) => readFileSync(join(runFolder, "proposal-states.md"), "utf8");

  it("writes the head and one row for each pair, and a second call replaces the rows", () => {
    const runFolder = join(useTempDir("tasker-proposal-files-"), "ticket-planner", "1");

    writeProposalStates(runFolder, ["proposals/2.md", "ended"], ["../outside-spec/1/4.md", "posted"]);

    expect(readStates(runFolder)).toBe(
      "| Proposal file | State |\n| --- | --- |\n| proposals/2.md | ended |\n| ../outside-spec/1/4.md | posted |\n",
    );

    writeProposalStates(runFolder);

    expect(readStates(runFolder)).toBe("| Proposal file | State |\n| --- | --- |\n");
    expect(EMPTY_PROPOSAL_STATES).toBe("| Proposal file | State |\n| --- | --- |\n");
  });
});

describe("writeOutsideProposals", () => {
  it("writes the files of each spec planner and links to their folder", () => {
    const milestone = useTempDir("tasker-proposal-files-");
    const links = join(milestone, "ticket-planner", "outside-spec");

    writeOutsideProposals(milestone, 1, { "4.md": "four", "5.md": "five" });
    writeOutsideProposals(milestone, 2, { "4.md": "other" });

    expect(readdirSync(links).sort()).toEqual(["1", "2"]);
    expect(lstatSync(join(links, "1")).isSymbolicLink()).toBe(true);
    expect(realpathSync(join(links, "1"))).toBe(
      realpathSync(join(milestone, "spec-planners", "1", "proposals", "outside-spec")),
    );
    expect(readFileSync(join(links, "1", "4.md"), "utf8")).toBe("four");
    expect(readFileSync(join(links, "1", "5.md"), "utf8")).toBe("five");
    expect(readFileSync(join(links, "2", "4.md"), "utf8")).toBe("other");
  });
});
