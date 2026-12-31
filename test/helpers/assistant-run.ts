import { onTestFinished, vi } from "vitest";
import type { RunInput } from "../../src/assistant/provider.js";
import * as assistantRun from "../../src/tasks/assistant-run.js";

type PrepareName = "prepareTaskPlanModeRun" | "prepareTaskExecuteRun";
type PreparedPlanModeRun = Awaited<ReturnType<typeof assistantRun.prepareTaskPlanModeRun>>;
type PreparedExecuteRun = Awaited<ReturnType<typeof assistantRun.prepareTaskExecuteRun>>;
type PlanModeStartInput = Parameters<PreparedPlanModeRun["start"]>[0];
type ExecuteStartInput = Parameters<PreparedExecuteRun["start"]>[0];

// Calls change on each prepared run that the function name gives, before the caller gets the run. After the test, it
// restores the function.
function changePreparedRuns(name: PrepareName, change: (prepared: PreparedPlanModeRun | PreparedExecuteRun) => void) {
  const prepareOriginal = assistantRun[name].bind(assistantRun) as (
    request:
      | Parameters<typeof assistantRun.prepareTaskPlanModeRun>[0]
      | Parameters<typeof assistantRun.prepareTaskExecuteRun>[0],
  ) => Promise<PreparedPlanModeRun | PreparedExecuteRun>;
  const spy = vi
    .spyOn(assistantRun, name)
    .mockImplementation(
      async (
        request: Parameters<typeof assistantRun.prepareTaskPlanModeRun>[0] &
          Parameters<typeof assistantRun.prepareTaskExecuteRun>[0],
      ) => {
        const prepared = await prepareOriginal(request);
        change(prepared);
        return prepared;
      },
    );
  onTestFinished(() => spy.mockRestore());
}

export function captureAssistantStartInputs(name: "prepareTaskPlanModeRun"): PlanModeStartInput[];
export function captureAssistantStartInputs(name: "prepareTaskExecuteRun"): ExecuteStartInput[];
export function captureAssistantStartInputs(name: PrepareName): (PlanModeStartInput | ExecuteStartInput)[] {
  const inputs: (PlanModeStartInput | ExecuteStartInput)[] = [];
  changePreparedRuns(name, (prepared) => {
    const start = prepared.start.bind(prepared);
    prepared.start = (input: PlanModeStartInput | ExecuteStartInput) => {
      inputs.push(input);
      return start(input);
    };
  });
  return inputs;
}

// Replaces the provider run of each prepared run, so no program of a provider starts. Each run succeeds with
// structuredOutput. It gives the inputs of the runs in order. The session record of the command stays real.
// Call it inside a test.
export function stubAssistantRuns(name: PrepareName, structuredOutput: unknown): RunInput[] {
  const inputs: RunInput[] = [];
  changePreparedRuns(name, (prepared) => {
    prepared.provider.run = async (input) => {
      inputs.push(input);
      return {
        kind: "success",
        sessionId: input.sessionId,
        events: [],
        permissionDenials: [],
        usage: "unavailable",
        structuredOutput,
      };
    };
  });
  return inputs;
}
