// The first two cells of each table row of a state file, without the spaces around them. It skips a line without these
// two cells. The head of the table and the line below it are rows too.
export function stateRows(text: string): { id: string; state: string }[] {
  return text.split("\n").flatMap((line) => {
    const cells = line.split("|").map((cell) => cell.trim());
    return cells.length < 3 ? [] : [{ id: cells[1], state: cells[2] }];
  });
}

// The question IDs with exactly this state, in the order of the rows.
export function questionIdsWithState(text: string, state: string): string[] {
  return stateRows(text)
    .filter((row) => row.state === state)
    .map(({ id }) => id);
}
