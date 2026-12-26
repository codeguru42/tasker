import { KEY_PARSERS } from "../../issue-key/resolve.js";
import { baseBranchHint, inProgressMarker } from "../issue.js";
import type { IssueProvider } from "../provider.js";
import { authStatus } from "./auth.js";
import { readGithubBlockers } from "./blockers.js";
import { githubDoctorChecks } from "./doctor.js";
import { readGithubIssue } from "./issue.js";
import { createGithubMilestone, readGithubMilestones } from "./milestones.js";
import {
  assignGithubIssue,
  clearGithubInProgress,
  markGithubDone,
  markGithubInProgress,
  markGithubReview,
  moveGithubCard,
} from "./write.js";

// Maps the neutral names of IssueProvider to the GitHub functions. It adds no behavior.
export function createGithubProvider({ account }: { account: string }): IssueProvider {
  return {
    id: "github",
    account,
    parse: KEY_PARSERS.github,
    fetchIssue: (ref, env) => readGithubIssue(ref, account, env),
    authStatus: (env, options) => authStatus(account, env, options),
    baseBranchHint,
    blockingIssues: (ref, env) => readGithubBlockers(ref, account, env),
    milestones: (project, env) => readGithubMilestones(project, account, env),
    createMilestone: (project, title, env) => createGithubMilestone(project, title, account, env),
    assign: (ref, assignee, env) => assignGithubIssue(ref, assignee, account, env),
    moveCard: (ref, board, option, configKey, env) => moveGithubCard(ref, board, option, configKey, account, env),
    transitionStatus: (ref, target, env) => markGithubInProgress(ref, target, account, env),
    inProgressMarker,
    clearInProgress: (ref, target, env) => clearGithubInProgress(ref, target, account, env),
    markDone: (ref, target, env) => markGithubDone(ref, target, account, env),
    markReview: (ref, target, env) => markGithubReview(ref, target, account, env),
    markAborted: () => Promise.reject(new Error("the github tracker has no abortStatus")),
    doctorChecks: githubDoctorChecks,
  };
}
