// One move of a file, a link or a folder with all files in it. Both paths are absolute. linkTarget is only for a move
// whose from is a link: the link at to gets this text as its target text.
export interface LayoutMove {
  from: string;
  to: string;
  linkTarget?: string;
}

// The moves of one change of the folder layout. The step only reads the data root, and it moves nothing itself.
export type LayoutStep = (dataRoot: string) => LayoutMove[];

// The number of a step is its place in the list, from 1. The planner database records a step that ran by its number.
// Append a new step at the end. Never change or move an old one.
export const layoutSteps: readonly LayoutStep[] = [];
