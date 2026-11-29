import type { ReviewRange } from "./provider.js";
import { reviewCommit, reviewCommits, reviewDiff, reviewFile } from "./git/review.js";

const FULL_REVISION = /^[0-9a-f]{40}$/u;
const PAGE_SIZE = 16_384;

export type WorkspaceReviewRequest =
  | { operation: "log"; offset?: number }
  | { operation: "diff"; offset?: number }
  | { operation: "show"; revision: string; path?: string; offset?: number }
  | { operation: "file"; path: string; offset?: number };

export type WorkspaceReviewPage = { output: string; nextOffset: number } | { output: string; end: true };

export type WorkspaceReviewReader = (request: unknown, signal?: AbortSignal) => Promise<WorkspaceReviewPage>;

export function validReviewRange(value: unknown): value is ReviewRange {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, ["baseRevision", "tipRevision"]) &&
    typeof value.baseRevision === "string" &&
    FULL_REVISION.test(value.baseRevision) &&
    typeof value.tipRevision === "string" &&
    FULL_REVISION.test(value.tipRevision)
  );
}

export function readWorkspaceReview(
  worktree: string,
  range: ReviewRange,
  request: unknown,
  env: NodeJS.ProcessEnv,
  signal?: AbortSignal,
): Promise<WorkspaceReviewPage> {
  return createWorkspaceReviewReader(worktree, range, env)(request, signal);
}

export function createWorkspaceReviewReader(
  worktree: string,
  range: ReviewRange,
  env: NodeJS.ProcessEnv,
): WorkspaceReviewReader {
  interface CommitList {
    ordered: string[];
    membership: Set<string>;
  }
  interface CachedOutput {
    key: string;
    promise: Promise<string>;
  }

  let lastOutput: CachedOutput | undefined;
  let commitList: { promise: Promise<CommitList> } | undefined;

  const readOutput = async (key: string, read: () => Promise<string>, signal?: AbortSignal) => {
    assertNotAborted(signal);
    let entry = lastOutput;
    if (entry?.key !== key) {
      entry = { key, promise: Promise.resolve().then(read) };
      lastOutput = entry;
      const pending = entry;
      pending.promise.catch(() => {
        if (lastOutput === pending) lastOutput = undefined;
      });
    }
    try {
      const output = await entry.promise;
      assertNotAborted(signal);
      return { entry, output };
    } catch (error) {
      if (lastOutput === entry) lastOutput = undefined;
      throw error;
    }
  };

  const readCommitList = async (signal?: AbortSignal): Promise<CommitList> => {
    assertNotAborted(signal);
    let entry = commitList;
    if (entry === undefined) {
      entry = {
        promise: reviewCommits({ worktree, range, env, signal }).then((ordered) => ({
          ordered,
          membership: new Set(ordered),
        })),
      };
      commitList = entry;
      const pending = entry;
      pending.promise.catch(() => {
        if (commitList === pending) commitList = undefined;
      });
    }
    try {
      const result = await entry.promise;
      assertNotAborted(signal);
      return result;
    } catch (error) {
      if (commitList === entry) commitList = undefined;
      throw error;
    }
  };

  return async (requestValue, signal) => {
    if (!validReviewRange(range)) throw new Error("the pinned review range is invalid");
    const request = validateRequest(requestValue);
    const revision =
      request.operation === "show"
        ? request.revision
        : request.operation === "file"
          ? range.tipRevision
          : `${range.baseRevision}...${range.tipRevision}`;
    const path = request.operation === "show" || request.operation === "file" ? (request.path ?? null) : null;
    const key = JSON.stringify([request.operation, revision, path]);

    let cached: Awaited<ReturnType<typeof readOutput>> | undefined;
    try {
      switch (request.operation) {
        case "log":
          cached = await readOutput(key, async () => (await readCommitList(signal)).ordered.join("\n"), signal);
          break;
        case "diff":
          cached = await readOutput(key, () => reviewDiff({ worktree, range, env, signal }), signal);
          break;
        case "show":
          cached = await readOutput(
            key,
            async () => {
              const commits = await readCommitList(signal);
              if (!commits.membership.has(request.revision)) {
                throw new Error("the commit is outside the pinned review range");
              }
              return reviewCommit({ worktree, revision: request.revision, path: request.path, env, signal });
            },
            signal,
          );
          break;
        case "file":
          cached = await readOutput(
            key,
            () => reviewFile({ worktree, tipRevision: range.tipRevision, path: request.path, env, signal }),
            signal,
          );
          break;
      }
      return page(cached.output, request.offset ?? 0);
    } catch (error) {
      if (cached !== undefined && lastOutput === cached.entry) lastOutput = undefined;
      throw error;
    }
  };
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    if (signal.reason !== undefined) throw signal.reason;
    const error = new Error("the review Git read was cancelled");
    error.name = "AbortError";
    throw error;
  }
}

function validateRequest(value: unknown): WorkspaceReviewRequest {
  if (!isRecord(value) || typeof value.operation !== "string") throw new Error("the review Git request is invalid");
  const operation = value.operation;
  const common = ["operation", "offset"];
  if (operation === "log" || operation === "diff") {
    if (!hasOnlyKeys(value, common)) throw new Error("the review Git request has extra fields");
    return { operation, ...(offsetOf(value.offset) === undefined ? {} : { offset: offsetOf(value.offset) }) };
  }
  if (operation === "show") {
    if (!hasOnlyKeys(value, [...common, "revision", "path"]))
      throw new Error("the review Git request has extra fields");
    if (typeof value.revision !== "string" || !FULL_REVISION.test(value.revision)) {
      throw new Error("the review Git request needs a full commit ID");
    }
    if (value.path !== undefined && !validRepoPath(value.path)) throw new Error("the review Git path is invalid");
    return {
      operation,
      revision: value.revision,
      ...(value.path === undefined ? {} : { path: value.path }),
      ...(offsetOf(value.offset) === undefined ? {} : { offset: offsetOf(value.offset) }),
    };
  }
  if (operation === "file") {
    if (!hasOnlyKeys(value, [...common, "path"])) throw new Error("the review Git request has extra fields");
    if (!validRepoPath(value.path)) throw new Error("the review Git path is invalid");
    return {
      operation,
      path: value.path,
      ...(offsetOf(value.offset) === undefined ? {} : { offset: offsetOf(value.offset) }),
    };
  }
  throw new Error("the review Git operation is not allowed");
}

function offsetOf(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error("the review Git offset is invalid");
  }
  return value;
}

function validRepoPath(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.includes("\0") || value.includes("\\")) return false;
  if (value.startsWith("/") || /^[A-Za-z]:/u.test(value)) return false;
  const parts = value.split("/");
  return parts.every((part) => part !== "" && part !== "." && part !== "..");
}

function page(value: string, offset: number): WorkspaceReviewPage {
  if (offset > value.length) throw new Error("the review Git offset is past the end of the output");
  if (offset > 0 && isLowSurrogate(value.charCodeAt(offset)) && isHighSurrogate(value.charCodeAt(offset - 1))) {
    throw new Error("the review Git offset splits a character");
  }
  let end = Math.min(offset + PAGE_SIZE, value.length);
  if (end < value.length && isHighSurrogate(value.charCodeAt(end - 1))) end -= 1;
  const output = value.slice(offset, end);
  return end < value.length ? { output, nextOffset: end } : { output, end: true };
}

function isHighSurrogate(value: number): boolean {
  return value >= 0xd800 && value <= 0xdbff;
}

function isLowSurrogate(value: number): boolean {
  return value >= 0xdc00 && value <= 0xdfff;
}

function hasOnlyKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).every((key) => keys.includes(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
