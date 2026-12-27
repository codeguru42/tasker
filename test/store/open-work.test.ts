import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { proposalProblems, questionProblems } from "../../src/store/open-work.js";
import { EMPTY_PROPOSAL_STATES } from "../helpers/proposal-files.js";
import { EMPTY_STATE_TABLE } from "../helpers/question-files.js";
import { useTempDir, writeFileWithParents } from "../helpers/temp.js";

describe("questionProblems", () => {
  function useStateFile(rows: string): string {
    const path = join(useTempDir("tasker-open-work-"), "question-states.md");
    writeFileSync(path, EMPTY_STATE_TABLE + rows);
    return path;
  }

  it("gives no line when no question is open", () => {
    expect(questionProblems(useStateFile("| tp-1.1 | settled |\n"))).toEqual([]);
  });

  it("gives one line with each open question", () => {
    const path = useStateFile("| tp-1.1 | open |\n| tp-1.2 | settled |\n| tp-1.4 | open |\n");

    expect(questionProblems(path)).toEqual(["these questions are open: tp-1.1, tp-1.4"]);
  });

  it("gives the read error of a missing file", () => {
    const path = join(useTempDir("tasker-open-work-"), "question-states.md");

    expect(questionProblems(path)).toEqual([`cannot read ${path}: ENOENT`]);
  });
});

describe("proposalProblems", () => {
  // The folders of a ticket planner with an empty proposals/ folder, and with no state file and no outside link.
  function useProposals() {
    const root = useTempDir("tasker-open-work-");
    const paths = {
      proposals: join(root, "1", "proposals"),
      proposalStates: join(root, "1", "proposal-states.md"),
      outsideSpecLinks: join(root, "outside-spec"),
    };
    mkdirSync(paths.proposals, { recursive: true });
    return {
      paths,
      addOwn: (name: string) => writeFileSync(join(paths.proposals, name), "text"),
      // Makes the link with this name to a new folder that holds the files.
      addLink: (link: string, names: readonly string[]) => {
        const target = join(root, "targets", link);
        mkdirSync(target, { recursive: true });
        for (const name of names) writeFileWithParents(join(target, name), "text");
        mkdirSync(paths.outsideSpecLinks, { recursive: true });
        symlinkSync(target, join(paths.outsideSpecLinks, link));
        return target;
      },
      writeStates: (rows: string) => writeFileSync(paths.proposalStates, EMPTY_PROPOSAL_STATES + rows),
      problems: () => proposalProblems(paths),
    };
  }

  it("gives no line with no file, no state file and no folder of the outside links", () => {
    expect(useProposals().problems()).toEqual([]);
  });

  it.each(["ended", "in spec"])("counts an own file with the state %s as done", (state) => {
    const { addOwn, writeStates, problems } = useProposals();
    addOwn("4.md");
    writeStates(`| proposals/4.md | ${state} |\n`);

    expect(problems()).toEqual([]);
  });

  it.each(["waiting", "posted", "duplicate", "dropped", ""])("lists an own file with the state %j", (state) => {
    const { addOwn, writeStates, problems } = useProposals();
    addOwn("4.md");
    writeStates(`| proposals/4.md | ${state} |\n`);

    expect(problems()).toEqual(["these proposal files wait: proposals/4.md"]);
  });

  it.each(["duplicate", "in spec", "posted", "dropped"])(
    "counts a file behind a link with the state %s as done",
    (state) => {
      const { addLink, writeStates, problems } = useProposals();
      addLink("2", ["7.md"]);
      writeStates(`| ../outside-spec/2/7.md | ${state} |\n`);

      expect(problems()).toEqual([]);
    },
  );

  it.each(["waiting", "ended", ""])("lists a file behind a link with the state %j", (state) => {
    const { addLink, writeStates, problems } = useProposals();
    addLink("2", ["7.md"]);
    writeStates(`| ../outside-spec/2/7.md | ${state} |\n`);

    expect(problems()).toEqual(["these proposal files wait: ../outside-spec/2/7.md"]);
  });

  it("lists each file with no row in one line, with any name", () => {
    const { addOwn, addLink, writeStates, problems } = useProposals();
    addOwn("4.md");
    addOwn("notes.txt");
    addLink("2", ["7.md"]);
    writeStates("");

    expect(problems()).toEqual([
      "these proposal files wait: proposals/4.md, proposals/notes.txt, ../outside-spec/2/7.md",
    ]);
  });

  it("lists the waiting files and the outside links in the order of their numbers", () => {
    const { addOwn, addLink, problems } = useProposals();
    addOwn("2.md");
    addOwn("10.md");
    addLink("2", ["9.md", "10.md"]);
    addLink("10", ["1.md"]);

    expect(problems()).toEqual([
      "these proposal files wait: proposals/2.md, proposals/10.md, " +
        "../outside-spec/2/9.md, ../outside-spec/2/10.md, ../outside-spec/10/1.md",
    ]);
  });

  it("lists each file with another name after the numbered files", () => {
    const { addOwn, problems } = useProposals();
    for (const name of ["02.md", "2.md", "10.md", "notes.txt"]) addOwn(name);

    expect(problems()).toEqual([
      "these proposal files wait: proposals/2.md, proposals/10.md, proposals/02.md, proposals/notes.txt",
    ]);
  });

  it("lists each file when the state file is missing", () => {
    const { addOwn, addLink, problems } = useProposals();
    addOwn("4.md");
    addLink("2", ["7.md"]);

    expect(problems()).toEqual(["these proposal files wait: proposals/4.md, ../outside-spec/2/7.md"]);
  });

  it("lists a file whose row cannot be read", () => {
    const { addOwn, writeStates, problems } = useProposals();
    addOwn("4.md");
    writeStates("| proposals/4.md ended\n");

    expect(problems()).toEqual(["these proposal files wait: proposals/4.md"]);
  });

  it.each([
    ["ended", "waiting"],
    ["waiting", "ended"],
  ])("lists a file with a row %s and a row %s", (first, second) => {
    const { addOwn, writeStates, problems } = useProposals();
    addOwn("4.md");
    writeStates(`| proposals/4.md | ${first} |\n| proposals/4.md | ${second} |\n`);

    expect(problems()).toEqual(["these proposal files wait: proposals/4.md"]);
  });

  it("gives only the read error when the state file cannot be read", () => {
    const { paths, addOwn, problems } = useProposals();
    addOwn("4.md");
    mkdirSync(paths.proposalStates);

    expect(problems()).toEqual([`cannot read ${paths.proposalStates}: EISDIR`]);
  });

  it("gives the read error of a missing proposals folder and the waiting file behind a link", () => {
    const { paths, addLink, problems } = useProposals();
    rmSync(paths.proposals, { recursive: true });
    addLink("2", ["7.md"]);

    expect(problems()).toEqual([
      "these proposal files wait: ../outside-spec/2/7.md",
      `cannot read ${paths.proposals}: ENOENT`,
    ]);
  });

  it("gives the read error of a broken link and the waiting files", () => {
    const { paths, addOwn, addLink, problems } = useProposals();
    addOwn("4.md");
    rmSync(addLink("2", []), { recursive: true });
    addLink("3", ["7.md"]);

    expect(problems()).toEqual([
      "these proposal files wait: proposals/4.md, ../outside-spec/3/7.md",
      `cannot read ${join(paths.outsideSpecLinks, "2")}: ENOENT`,
    ]);
  });

  it("ignores a folder in the proposals folder and in the target of a link", () => {
    const { paths, addLink, problems } = useProposals();
    mkdirSync(join(paths.proposals, "old"));
    mkdirSync(join(addLink("2", []), "old"));

    expect(problems()).toEqual([]);
  });

  it.each(["final", "02", "0"])("ignores the link name %s, which is no whole number", (link) => {
    const { addLink, problems } = useProposals();
    addLink(link, ["7.md"]);

    expect(problems()).toEqual([]);
  });
});
