import { describe, expect, it } from "vitest";
import { questionIdsWithState, stateRows } from "../../src/store/question-states.js";
import { EMPTY_STATE_TABLE } from "../helpers/question-files.js";

function rowsOf(text: string): unknown {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds stateRows.
  return stateRows(text);
}

function idsWithState(text: string, state: string): unknown {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- The next commit adds questionIdsWithState.
  return questionIdsWithState(text, state);
}

describe("stateRows", () => {
  it("gives the first two cells of each row without the spaces around them", () => {
    expect(rowsOf("|tp-1.1|open|\n|  tp-1.2   |  in spec | more |\r\n| tp-1.3 | settled")).toEqual([
      { id: "tp-1.1", state: "open" },
      { id: "tp-1.2", state: "in spec" },
      { id: "tp-1.3", state: "settled" },
    ]);
  });

  it("skips a line without two cells", () => {
    expect(rowsOf("# Title\n\ntp-1.1 open\n| tp-1.2 open\n| tp-1.3 | open |\n")).toEqual([
      { id: "tp-1.3", state: "open" },
    ]);
  });
});

describe("questionIdsWithState", () => {
  it("gives the IDs with the exact state in the order of the rows", () => {
    const text = `${EMPTY_STATE_TABLE}| tp-1.2 | open |\n| tp-1.1 | settled |\n| tp-1.3 | opened |\n| tp-1.4 | open |\n`;

    expect(idsWithState(text, "open")).toEqual(["tp-1.2", "tp-1.4"]);
  });

  it("gives no ID for a table without a row", () => {
    expect(idsWithState(EMPTY_STATE_TABLE, "open")).toEqual([]);
  });
});
