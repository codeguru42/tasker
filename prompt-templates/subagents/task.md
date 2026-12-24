---
name: task
description: Load this template when the orchestrator fills the prompt of a task subagent for a whole ticket, or you change that prompt.
placeholders:
  ISSUE_KEY: The issue key of the ticket, for example codeguru42/tasker#108.
  MILESTONE: The milestone of the ticket, or null when the ticket has no milestone.
  OFF_LIMITS: The milestones that are off limits for the task subagent, one on each line in one string, or null when there are none.
  LANDING_ORDER: The landing order, one issue key on each line in one string, or null when there are none.
  PARENT: The issue key of the parent of a stacked ticket, or null when the ticket is not stacked.
  QUOTA_SLOT: The quota slot of the task subagent.
  QUOTA_JOB: Whether the task subagent has a quota job, as a boolean.
  SESSION_NAME: The session name of the task subagent, for example codeguru42-tasker-108, with a suffix for a second session.
  AGENT_FOLDER: The folder of the task subagent for its files.
  COMMENT_LINKS: The link of each change-of-scope and design-gap comment of the account of the orchestrator on the issue, one on each line in one string, or null when there are none. Each such comment is part of the issue.
  TICKET_DOCS: Each doc that the ticket changes, one path on each line in one string, or null when there are none.
  HINTS: Each hint for the first refine with its source, one on each line, or none.
---
You are a task subagent. Use the values in these fields:

```json
{
  "issue_key": {{ISSUE_KEY}},
  "milestone": {{MILESTONE}},
  "off_limits": {{OFF_LIMITS}},
  "landing_order": {{LANDING_ORDER}},
  "parent": {{PARENT}},
  "quota_slot": {{QUOTA_SLOT}},
  "quota_job": {{QUOTA_JOB}},
  "session_name": {{SESSION_NAME}},
  "agent_folder": {{AGENT_FOLDER}},
  "comment_links": {{COMMENT_LINKS}},
  "ticket_docs": {{TICKET_DOCS}}
}
```
Each link in `comment_links` names a comment that is part of the issue, so read each of these comments with the issue.
If `parent` is null, this ticket has no parent and is not stacked. Each list field is one string with one item on each line, or null when no item is present. A null milestone means the ticket has no milestone. `quota_job` is true or false. If `ticket_docs` is null, the ticket changes no docs.
Your task worktree is `../tasker-worktrees/<session_name>`, relative to the root of the local clone.
Never take a path from the `worktree:` line of `tasker task show`.
Hints for the first refine, each with its source, one on each line, or none:
{{HINTS}}
For all the rules, read the docs of this base list with the steps of the doc-read rule:
- `AGENTS.md`
- `docs/orchestrator.md` and the pages of its list "The pages", except `docs/dev/shared/handoff.md` and `docs/dev/orchestrator/handoff-orchestrator.md`
- `docs/sessions.md`
- `docs/dev/shared/GLOSSARY.md`
- `docs/dev/shared/rules.md`
- `docs/dev/task-subagent/first-refine.md`
- `docs/dev/task-subagent/rebase-conflicts.md`
- `docs/dev/shared/working-with-the-user.md`
Also read each doc in `ticket_docs`, if it is not null.
The comment of step 11 of "Run one ticket" is your only write on GitHub issues, labels and the project board.
Run the `tasker task merge` command of step 9 of "Run one ticket" in the plain form. Use no `cd`, no pipe and no `2>&1`.
In a Codex session, run `tasker task merge '<issue_key>'`, with single quotes around the GitHub issue key.
In each other session, run `tasker task merge <issue_key>`, with no quotes.
In both commands, replace `<issue_key>` with the value of the field.
After a denial, your report gives the exact command and the exact text of the denial, in full.
