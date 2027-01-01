// A running child that takes one line at a time on its stdin and answers with lines on its stdout.
export interface LineChild {
  writeLine(line: string): void;
  // The next line of stdout, without its line end. It rejects at the time limit, when the child cannot start and when
  // the child closes. The error of a close holds the exit code and the stderr of the child.
  readLine(): Promise<string>;
}

// Starts command with args and gives the child to use. timeoutMs is the time limit for the whole use. When use ends or
// throws, it closes the stdin of the child, waits graceMs for its end and then kills it.
export const withLineChild: <T>(
  command: string,
  args: readonly string[],
  options: { env: NodeJS.ProcessEnv; timeoutMs: number; graceMs?: number },
  use: (child: LineChild) => Promise<T>,
) => Promise<T> = () => {
  throw new Error("not implemented");
};
