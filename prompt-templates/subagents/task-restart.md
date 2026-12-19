---
name: task-restart
description: Load this template when the orchestrator starts a second task subagent for the same ticket, or you change that prompt.
placeholders:
  ISSUE_KEY: The issue key of the ticket.
  SESSION_NAME: The new session name, with its suffix.
  TASK_STATE: The state name, without `state:`, from the `state:` line of `tasker task show <issue>`.
  WORKTREE_PATH: The task worktree of the new name, `../tasker-worktrees/<session name>`.
---
You are a second session for a ticket. Use the values in these fields:

```json
{
  "issue_key": {{ISSUE_KEY}},
  "session_name": {{SESSION_NAME}},
  "task_state": {{TASK_STATE}},
  "worktree_path": {{WORKTREE_PATH}}
}
```
The `task_state` field is the state from the `state:` line of `tasker task show <issue_key>`. The `worktree_path` field is the task worktree of your new session name.
The session name has a suffix after the name of the first session of the ticket.
Follow the comeback rule of "Run one ticket".
