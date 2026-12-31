import * as os from "node:os";
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { detailSuffix } from "../../detail-suffix.js";
import { errorMessage } from "../../error-message.js";
import { type AssistantResult, runAssistant } from "../../process/run-assistant.js";
import { assistantSchemaPath, guardLimitsPath } from "../../store/layout.js";
import { isObject } from "../../object.js";
import { appendEventLine } from "../event-line.js";
import type { AssistantEvent, AssistantProvider, RunInput, RunOutcome, Usage } from "../provider.js";
import { assistantModelCheck } from "../model-check.js";
import { upstreamOf } from "../models.js";
import { piAnswer } from "./answer.js";
import { CORRECTIVE_TEMPLATE_PATH, correctivePrompt, readCorrectiveTemplate } from "./corrective-prompt.js";
import { type PiFiles, piArgs } from "./args.js";
import { piChildEnv } from "./child-env.js";
import { piAuthCheck, piDoctorChecks } from "./doctor.js";
import { piExtensionRefusal } from "./extensions.js";
import { piFolderRefusal } from "./pi-folders.js";
import { trustedExtensionRefusal } from "./trusted-extension-paths.js";
import { runSandboxPrecheck } from "./sandbox-precheck.js";
import { builtInTool, guardLimits, writeGuardLimits, type PiSandboxLimits } from "./guard-limits.js";
import { PI_REVIEW_GIT_TOOL_NAME } from "./review-git-name.js";
import { PI_EXECUTE_TOOL_NAMES, PI_READ_TOOL_NAMES, pinnedRangeOf } from "./args.js";
import { PI_ANSWER_TOOL_NAME } from "./answer-tool.js";
import { piNotInstalled, piProgram } from "./program.js";
import { appendedSessionEntries, piMessages } from "./stream.js";
import { addUsage, piProcessUsage } from "./usage.js";
import { piReportedModel } from "./reported-model.js";
import { guardExtensionPath } from "./guard-start.js";
import { quotaStopOf } from "./quota.js";
import { failed, type Failure } from "./failure.js";

const DEFAULT_FILES: PiFiles = {
  guardFile: guardExtensionPath,
  answerFile: fileURLToPath(new URL("./answer-extension.js", import.meta.url)),
};

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function sessionFile(sessionDir: string, sessionId: string): string | undefined {
  try {
    const entry = readdirSync(sessionDir, { withFileTypes: true }).find(
      (candidate) => candidate.isFile() && candidate.name.endsWith(`_${sessionId}.jsonl`),
    );
    return entry === undefined ? undefined : join(sessionDir, entry.name);
  } catch {
    return undefined;
  }
}

function fileSize(path: string | undefined): number {
  if (path === undefined) return 0;
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
}

interface ProcessOutcome {
  outcome: RunOutcome;
  noAnswerProblems?: string[];
}

function outcomeOfRun(
  input: RunInput,
  run: Extract<AssistantResult, { started: true }>,
  events: AssistantEvent[],
  sessionPath: string | undefined,
  startSize: number,
): ProcessOutcome {
  const messages = piMessages(events, sessionPath, startSize);
  const lastAssistant = messages
    .filter((message): message is Record<string, unknown> => isObject(message) && message.role === "assistant")
    .at(-1);
  const reportedModel = piReportedModel(messages);
  const base = {
    sessionId: input.sessionId,
    events,
    permissionDenials: [],
    usage: piProcessUsage(events, appendedSessionEntries(sessionPath, startSize)),
    ...(reportedModel === undefined ? {} : { reportedModel }),
    ...(sessionPath !== undefined && isFile(sessionPath) ? { transcriptPath: sessionPath } : {}),
  };
  const fail = (reason: string): Failure => ({
    ...base,
    kind: "failure",
    exitCode: run.code,
    signal: run.signal,
    reason,
  });

  const quotaStop = quotaStopOf(lastAssistant);
  if (run.passedSignal !== null) {
    if (quotaStop) return { outcome: { ...base, kind: "quota", cause: "rate_limit", ...quotaStop } };
    return { outcome: { ...base, kind: "interrupted", signal: run.passedSignal } };
  }
  if (run.timedOut) return { outcome: { ...base, kind: "timeout" } };
  if (quotaStop) return { outcome: { ...base, kind: "quota", cause: "rate_limit", ...quotaStop } };
  if (run.signal !== null)
    return { outcome: fail(`pi was killed by ${run.signal}${detailSuffix(run.stderrTail.trim())}`) };
  if (lastAssistant?.stopReason === "error" || lastAssistant?.stopReason === "aborted") {
    const message = typeof lastAssistant.errorMessage === "string" ? lastAssistant.errorMessage.slice(0, 500) : "";
    return { outcome: fail(message || `pi ended its turn with ${lastAssistant.stopReason}`) };
  }
  if (run.code !== 0) return { outcome: fail(`pi exited ${String(run.code)}${detailSuffix(run.stderrTail.trim())}`) };
  if (lastAssistant === undefined) return { outcome: fail("the assistant ended with no result") };
  if (input.jsonSchema !== undefined) {
    const checked = piAnswer(messages, input.checkAnswer!);
    if (!checked.ok) {
      return {
        outcome: fail(
          ["the assistant gave no structured answer:", ...checked.problems.map((problem) => `  - ${problem}`)].join(
            "\n",
          ),
        ),
        noAnswerProblems: checked.problems,
      };
    }
    return { outcome: { ...base, kind: "success", structuredOutput: checked.answer } };
  }
  return { outcome: { ...base, kind: "success" } };
}

type PiChildEnv = NodeJS.ProcessEnv & { PI_CODING_AGENT_DIR: string };

export function createPiProvider(
  files: PiFiles = DEFAULT_FILES,
  correctiveTemplatePath: string = CORRECTIVE_TEMPLATE_PATH,
): AssistantProvider {
  return {
    id: "pi",
    async run(input) {
      const checkBeforeSpawn = (
        processInput: RunInput,
      ): { failure: Failure } | { childEnvironment: PiChildEnv; previousSession?: string } => {
        if (os.platform() !== "linux") {
          return { failure: failed(input, `the pi assistant runs only on Linux; this host is ${os.platform()}`) };
        }

        const childEnvironment = piChildEnv(processInput.env);
        if ("reason" in childEnvironment) return { failure: failed(input, childEnvironment.reason) };
        const extensionReason = piExtensionRefusal(
          childEnvironment.env.PI_CODING_AGENT_DIR,
          processInput.cwd,
          processInput.trustedExtensions,
          processInput.role,
        );
        if (extensionReason !== undefined) return { failure: failed(input, extensionReason) };

        const previousSession = processInput.resume
          ? sessionFile(processInput.sessionDir, processInput.sessionId)
          : undefined;
        if (processInput.resume && previousSession === undefined) {
          return {
            failure: failed(
              input,
              `the pi session ${processInput.sessionId} has no session file, so the run cannot continue it`,
            ),
          };
        }
        if (!isFile(files.guardFile)) {
          return { failure: failed(input, `pi guard extension is not a file: ${files.guardFile}`) };
        }
        if (!isFile(files.answerFile)) {
          return { failure: failed(input, `pi answer extension is not a file: ${files.answerFile}`) };
        }
        if (processInput.jsonSchema !== undefined && processInput.checkAnswer === undefined) {
          return { failure: failed(input, "a run with a JSON Schema needs RunInput.checkAnswer") };
        }
        return { childEnvironment: childEnvironment.env, previousSession };
      };

      const initialCheck = checkBeforeSpawn(input);
      if ("failure" in initialCheck) return initialCheck.failure;
      let correctiveTemplate: string | undefined;
      if (input.jsonSchema !== undefined && input.correctiveTurns > 0) {
        try {
          correctiveTemplate = readCorrectiveTemplate(correctiveTemplatePath);
        } catch (error) {
          return failed(input, errorMessage(error));
        }
      }

      const execute = input.access === "workspace-write";
      if (execute && pinnedRangeOf(input) !== undefined) {
        return failed(input, "a pinned review range needs read-only access");
      }
      const schemaPath =
        input.jsonSchema === undefined ? undefined : assistantSchemaPath(input.sessionDir, input.sessionId);
      let limitsPath = guardLimitsPath(input.sessionDir, input.sessionId);
      if (!execute) {
        try {
          const tools = PI_READ_TOOL_NAMES.map(builtInTool);
          if (pinnedRangeOf(input) !== undefined) {
            tools.push({ name: PI_REVIEW_GIT_TOOL_NAME, path: guardExtensionPath, source: "cli" });
          }
          if (schemaPath !== undefined) {
            tools.push({ name: PI_ANSWER_TOOL_NAME, path: files.answerFile, source: "cli" });
          }
          limitsPath = writeGuardLimits(
            input,
            guardLimits(input, tools, initialCheck.childEnvironment.PI_CODING_AGENT_DIR),
          );
          if (schemaPath !== undefined) writeFileSync(schemaPath, JSON.stringify(input.jsonSchema), { mode: 0o600 });
        } catch (error) {
          return failed(input, errorMessage(error));
        }
      }

      let program: string;
      try {
        program = piProgram(input.env);
      } catch (error) {
        return failed(input, errorMessage(error));
      }

      let args: string[];
      let continuedArgs: string[];
      try {
        args = piArgs(input, files, limitsPath, schemaPath);
        continuedArgs = piArgs({ ...input, resume: true }, files, limitsPath, schemaPath);
      } catch (error) {
        return failed(input, errorMessage(error));
      }

      // Steps 3 and 4 of an execute start: the pi folders, the trusted extensions, then the limits and the schema.
      const prepareExecuteStart = (
        processInput: RunInput,
        sandbox: PiSandboxLimits,
        agentDir: string,
      ): Failure | undefined => {
        const folderReason = piFolderRefusal(agentDir, processInput.env.HOME, sandbox);
        if (folderReason !== undefined) return failed(input, folderReason);
        const extensionReason = trustedExtensionRefusal(
          agentDir,
          processInput.trustedExtensions,
          sandbox,
          processInput.env.HOME,
        );
        if (extensionReason !== undefined) return failed(input, extensionReason);
        try {
          const tools = [
            ...PI_EXECUTE_TOOL_NAMES.filter((name) => name !== "bash").map(builtInTool),
            { name: "bash", path: files.guardFile, source: "cli" },
            ...(schemaPath === undefined ? [] : [{ name: PI_ANSWER_TOOL_NAME, path: files.answerFile, source: "cli" }]),
          ];
          writeGuardLimits(processInput, { ...guardLimits(processInput, tools, agentDir), sandbox });
          if (schemaPath !== undefined) writeFileSync(schemaPath, JSON.stringify(input.jsonSchema), { mode: 0o600 });
        } catch (error) {
          return failed(input, errorMessage(error));
        }
        return undefined;
      };

      const deadline = Date.now() + input.timeoutMs;
      const allEvents: AssistantEvent[] = [];
      const permissionDenials = [] as RunOutcome["permissionDenials"];
      const cleanupErrors: string[] = [];
      let path = initialCheck.previousSession;
      let corrections = 0;
      let prompt = input.prompt;
      let priorOutcome: RunOutcome | undefined;
      let childEnvironment = initialCheck.childEnvironment;
      let reportedModel: string | undefined;
      let runUsage: Usage = "unavailable";

      const cleanupOutcome = (outcome: RunOutcome): RunOutcome => ({
        ...outcome,
        ...(cleanupErrors.length > 0 ? { sandboxCleanup: { error: cleanupErrors.join("\n") } } : {}),
      });
      const combined = (chosen: RunOutcome): RunOutcome =>
        cleanupOutcome({
          ...chosen,
          sessionId: input.sessionId,
          events: allEvents,
          permissionDenials,
          usage: runUsage,
          ...(reportedModel === undefined ? {} : { reportedModel }),
          ...(path !== undefined && isFile(path) ? { transcriptPath: path } : {}),
        });

      while (true) {
        const processInput = corrections === 0 ? input : { ...input, resume: true };
        if (corrections > 0) {
          const check = checkBeforeSpawn(processInput);
          if ("failure" in check) return combined(priorOutcome!);
          childEnvironment = check.childEnvironment;
          path = check.previousSession;
        }
        const processArgs = corrections === 0 ? args : continuedArgs;

        const startSize = fileSize(path);
        const processEvents: AssistantEvent[] = [];
        const launch = async (): Promise<{ run: AssistantResult } | { error: unknown }> => {
          try {
            return {
              run: await runAssistant(program, processArgs, {
                cwd: input.cwd,
                env: childEnvironment,
                prompt,
                deadline,
                onLine: (line) => appendEventLine(line, processEvents, input.onEvent),
                onSpawn: input.onSpawn ?? (() => {}),
              }),
            };
          } catch (error) {
            return { error };
          }
        };
        let launched: { run: AssistantResult } | { error: unknown };
        let startCleanup: RunOutcome["sandboxCleanup"];
        if (!execute) {
          launched = await launch();
        } else {
          let started: typeof launched | undefined;
          const wrapped = await runSandboxPrecheck(processInput, async (sandbox, markSpawned) => {
            const refusal = prepareExecuteStart(processInput, sandbox, childEnvironment.PI_CODING_AGENT_DIR);
            if (refusal !== undefined) return refusal;
            markSpawned();
            started = await launch();
            return failed(input, "pi started");
          });
          if (started === undefined) {
            if (corrections > 0) return combined(priorOutcome!);
            return wrapped;
          }
          launched = started;
          startCleanup = wrapped.sandboxCleanup;
        }
        if (startCleanup !== undefined && "error" in startCleanup) cleanupErrors.push(startCleanup.error);

        if ("error" in launched) {
          const failedProcess = cleanupOutcome(failed(input, errorMessage(launched.error)));
          return priorOutcome === undefined
            ? failedProcess
            : cleanupOutcome({ ...priorOutcome, events: [...allEvents, ...processEvents], permissionDenials });
        }
        const run = launched.run;

        allEvents.push(...processEvents);
        path ??= sessionFile(input.sessionDir, input.sessionId);
        if (!run.started) {
          const failedProcess = failed(input, run.notFound ? piNotInstalled(program) : run.error);
          return priorOutcome === undefined
            ? cleanupOutcome({ ...failedProcess, events: allEvents, permissionDenials })
            : cleanupOutcome({ ...priorOutcome, events: allEvents, permissionDenials });
        }

        const processResult = outcomeOfRun(input, run, processEvents, path, startSize);
        const current = processResult.outcome;
        reportedModel ??= current.reportedModel;
        runUsage = addUsage(runUsage, current.usage);
        permissionDenials.push(...current.permissionDenials);

        if (processResult.noAnswerProblems === undefined) {
          if (corrections > 0 && (current.kind === "failure" || current.kind === "timeout")) {
            return combined(priorOutcome!);
          }
          return combined(current);
        }

        priorOutcome = combined(current);
        if (corrections >= input.correctiveTurns || Date.now() >= deadline) return priorOutcome;
        corrections += 1;
        prompt = correctivePrompt(correctiveTemplate!, processResult.noAnswerProblems, input.jsonSchema!);
      }
    },
    doctorChecks: (models) => piDoctorChecks(models, os.platform()),
    modelChecks: (model) => [assistantModelCheck("pi", `pi model: ${model}`, model)],
    continuedModel: (session) => session.reportedModel ?? session.model,
    reportedModelChecks: (recordedModel, model) => {
      const upstream = upstreamOf(model);
      return upstream === undefined || upstream === upstreamOf(recordedModel) ? [] : [piAuthCheck(upstream)];
    },
    detectQuotaApprovalWarning: () => undefined,
    isQuotaEvent: () => false,
    shouldSuppressQuotaApprovalPause: () => false,
  };
}
