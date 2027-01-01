/** Tests of the doc rules for the handoff of an orchestrator. */
import { describe, expect, it } from "vitest";
import { flat, markdownSection, markdownSubsection, readDoc } from "../../helpers/doc-text.js";

describe("tasker orchestrator handoff in the docs of the commands", () => {
  const config = flat(markdownSection(readDoc("docs/config.md"), "`sessions`"));
  const dataRootDoc = readDoc("docs/dev/code/data-root.md");
  const roleDatabase = flat(markdownSection(dataRootDoc, "The role database"));
  const trackers = readDoc("docs/dev/code/issue-trackers.md");
  const specPlanner = readDoc("skills/tasker/references/spec-planner.md");

  it.each(["The change from `planner.db`", "The layout migration"])(
    "is in the list of the commands that open the role database: %s",
    (heading) => {
      expect(flat(markdownSection(specPlanner, heading))).toContain(
        "`tasker ticket-planner name`, `tasker orchestrator start` and `tasker orchestrator handoff` also",
      );
    },
  );

  it.each([
    "In a handoff, `tasker orchestrator handoff` starts the new orchestrator.",
    "A handoff of a ticket planner or of an orchestrator uses the stored start values of the old session in place of the values of the entry.",
    "The user starts the new session of a topic handoff by hand with the prompt of its handoff file, except a ticket planner.",
  ])("has its start values in docs/config.md: %s", (words) => {
    expect(config).toContain(words);
  });

  it.each([
    "The user still starts an orchestrator with the prompt of a handoff file by hand.",
    "In a handoff, the old orchestrator starts the new orchestrator.",
  ])("takes the place of the old text in docs/config.md: %s", (old) => {
    expect(config).not.toContain(old);
  });

  it("is in the row of roles.db", () => {
    const row = dataRootDoc.split("\n").find((line) => line.startsWith("| `<dataRoot>/roles.db` "));
    expect(row).toContain("`tasker orchestrator start` and `tasker orchestrator handoff` make it and its parent folders.");
  });

  it.each([
    // The row of a handoff
    "A handoff of an orchestrator keeps the row in `roles` and adds one row to `role_sessions`.",
    "After the code `agent_name_taken`, `tasker orchestrator handoff` removes only the new row.",
    "`tasker orchestrator handoff` needs an open row. If it finds none, it stops.",
    "The command makes no folder.",
    // The own name
    "The column `orchestrator_own_name` holds the own name of the session of an orchestrator.",
    "It is NULL for each other role and for a row that an older schema version stored.",
    "Schema version 7 adds the column `orchestrator_own_name` to `role_sessions`.",
  ])("has its rows in docs/dev/code/data-root.md: %s", (words) => {
    expect(roleDatabase).toContain(words);
  });

  it.each(["A handoff adds no row", "starts the new one without the command"])(
    "takes the place of the old text in docs/dev/code/data-root.md: %s",
    (old) => {
      expect(roleDatabase).not.toContain(old);
    },
  );

  it("stores its row in one transaction", () => {
    expect(flat(markdownSection(dataRootDoc, "Writes from more than one process"))).toContain(
      "`tasker ticket-planner handoff` and `tasker orchestrator handoff` each store their one row in the same way.",
    );
  });

  it("searches the milestones only for a row with no own name", () => {
    const search = flat(markdownSubsection(trackers, "The search for a milestone"));
    expect(search).toContain(
      "`tasker orchestrator handoff` searches the milestones only if the newest row of the orchestrator has no own name.",
    );
    expect(search).toContain("This search also accepts a closed milestone.");
  });

  it("makes no milestone", () => {
    expect(flat(markdownSubsection(trackers, "The make of a milestone"))).toContain(
      "`tasker ticket-planner handoff` and `tasker orchestrator handoff` make none.",
    );
  });
});
