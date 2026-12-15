---
name: start
description: Load this reference when you need to start a task.
---

# Start command

This file describes the command that begins a task. [Shared errors](../SKILL.md#shared-errors) lists the errors that
many commands share. [The Main lifecycle section of docs/statemachine.md](../../../docs/statemachine.md#main-lifecycle)
gives the states.

## `tasker task start`

Makes a task for an issue and takes it to the state `workspace_ready`: `tasker task start <issue>`. The command runs the
doctor checks of the issue tracker first. Then it reads the issue, makes the clone and resolves the base branch. Last,
it makes the worktree and runs bootstrap.

The doctor checks of the issue tracker run for the repo of the issue only. They run on each start, also on a second run
of a task. [The reference of `tasker doctor`](setup.md#tasker-doctor) names these checks.

The command prints each `warn` and `error` result of these checks in the form of `tasker doctor`. It prints no `ok`
result. A `warn` result lets the start go on. An `error` result of a check that is not required also lets the start go
on.

`--base <branch>` sets the base branch of this task only. Give a branch on origin, or `refs/heads/<branch>` for a local
branch of the clone. With `--base`, the command does not read the issue hint (the `base:` label, or the base branch
field of a Jira issue), so a bad hint does not stop the start.

On success, the command prints one line for each field, as `<field>: <value>`, in this order:

- `issue`
- `repo`
- `state`
- `base`
- `base source`
- `branch`
- `worktree`

A run that resolves the base prints these seven lines. The state is `workspace_ready`. If the issue already has an
active task that is past this step, the command changes nothing. It prints `task already started` first, then six lines
with no `base source`.

The field `base source` names the source that gave the base:

- `explicit`: the `--base` option, or the stored base of a second run.
- `hint`: the `base:` label of an issue of a GitHub repo, or the base branch field of an issue of a Jira repo.
- `blocker`: the blocker step.
- `learned`: the default that tasker learned for the repo.
- `config`: the `defaultBaseBranch` of the repo.
- `ask`: your answer to the question.

If a run stops before `workspace_ready`, run the same command again. The second run continues the same task. This holds
for a task that failed in the steps of `tasker task start`. The second run keeps the stored base. A `--base` option sets
a new base. An issue hint also sets a new base, but only when the run has no `--base` option. The task keeps the new
base. A second run with no stored base runs the blocker step. If the blocker step refuses, the task stays as the run
found it. A new base does not move a task branch that already exists.

The command picks the base branch from the first source that has one:

1. The `--base` option of this run.
2. The `base:` label of the issue, for example `base: dev`. The prefix matches without regard to case, for example
   `Base: dev`. The branch name after the prefix keeps its case. tasker reads no `base:` label of a Jira issue. For a
   Jira repo that sets `baseBranchFieldName`, the source is the string value of that field, as it is. A missing value,
   `null` and a blank string give no hint. A value that is not a string stops the command with an error.
3. The stored base of the task, on a second run.
4. The blocker step: the branch of the task of an open blocker, in the form `refs/heads/<branch>`, when that task is
   ready to stack. A task is ready to stack in the states `awaiting_work_review`, `reviewing`, `reviewed`, `accepted`,
   `pushing`, `pushed`, `opening_pr` and `in_peer_review`. A blocker is done when its issue is closed, or when its task
   is in the state `landed`, `finishing`, `cleanup_failed` or `finished`. If the branch of the ready blocker is not in
   the clone, the command goes on with the next source.
5. The default that tasker learned for the repo.
6. The `defaultBaseBranch` of the repo in the configuration.
7. A question to you. The command asks only when stdin is a terminal.

When the blocker step gives the base, the command prints the note `based on <blocker key>'s branch` on stderr, after the
source is known. The `base` line then shows the stored form, for example `base: refs/heads/<parent branch>`.

When the branch of the ready blocker is not in the clone, the command prints this note on stderr at once:
`the branch <branch> of the blocker <blocker key> is not in the clone; <issue key> is not stacked`. The note also prints
when a later source fails. The next source gives the base, so the task has no parent.

A start on the branch of a `cancelled` or `finished` task is not stacked. The `base` line shows `refs/heads/<branch>`,
but the task has no parent.

If you press Ctrl-C at the question, the command stops. The task goes to the state `failed` with the error
`no answer: the question was cancelled`. Run the command again to continue it.

The question and the notes of the base step go to stderr. The results of the doctor checks of the issue tracker also go
to stderr. As a result, stdout holds only the field lines and the lines of the tracker writes.

If `issueTracker.updateOnStart` is `true`, the command writes to the issue tracker after the task reaches
`workspace_ready`. It prints one line on stdout for each write that works, after the field lines:

- `assigned <issue key> to <assignee> on the tracker`
- `marked <issue key> in progress on the tracker`
- `moved the card of <issue key> to "<option>" on the tracker`

If `issueTracker.updateOnStart` is `true` and the configuration has no in-progress label or status, the command assigns
the issue but skips the in-progress write. For GitHub, it prints the warning only when `board.inProgress` is also
absent. It prints this warning on stderr:

- GitHub: `warning: did not mark <issue key> in progress: issueTracker.inProgressLabel is not set`
- Jira: `warning: did not mark <issue key> in progress: issueTracker.inProgressStatus is not set`

The command still exits with code 0. It records no `tracker_update` event with `action: in_progress` and leaves the
tracker mark of the task unset. The early marker check remains label-only for GitHub. A board option does not serve as a
marker. Without an in-progress label or status, the command skips the early check for an existing marker. Another
operator can start an issue that already has the marker. Set the matching target key in the repo configuration, then
mark this issue in progress on the tracker yourself.

A write that fails does not change the exit code, which stays 0, and does not change the task, which stays in
`workspace_ready`. The command prints a warning on stderr at once, with the error of the tracker:

- `warning: cannot assign <issue key> to <assignee> on the tracker: <error>`
- `warning: cannot mark <issue key> in progress on the tracker: <error>`
- `warning: cannot move the card of <issue key> to "<option>" on the tracker: <error>`

The error can span two lines. To finish the write, mark the issue on the tracker yourself.

The command stops with exit code 1 and prints the error on stderr in these cases:

- The configuration or the issue key is not valid. Fix it, then run the command again.
- A required doctor check of the issue tracker gives `error`. The command prints the result of the check, with its fix
  if it has one. Then it prints `a required doctor check of the tracker of <repo> failed`. The command makes no task and
  records no event. Fix the cause, then run the command again.
- The issue is a Jira issue with more comments than `acli` gives. The error is
  `acli gave <n> of <total> comments for <key>`. tasker cannot start this issue, and the command makes no task.
- The issue does not exist, or it is closed and has no task. The error names the issue. Open the issue again or use
  another one.
- The issue has no task, `issueTracker.updateOnStart` is `true`, you did not pass `--reclaim`, and the issue already has
  the in-progress marker (a label or a status). The error is
  `the issue <issue key> already has the in-progress marker <marker>. Pass --reclaim to start it anyway, or remove the marker on the tracker.`
  The command makes no task and no write. Pass `--reclaim`, or remove the marker on the tracker.
- A blocker of the issue is open and its task is not ready to stack, or it has no task. The error is
  `<blocker key>: blocking issue is still open`, one line for each such blocker. The command makes no task. Wait until
  the blocker closes or its task is ready to stack, or pass `--base`.
- More than one blocker is ready to stack. The error is
  `<issue key> has more than one blocker ready to stack: <key> (<branch>), <key> (<branch>); pass --base refs/heads/<branch> to pick one`.
  A blocker with no branch shows as `<key> (no branch)`. The command makes no task. Pass `--base refs/heads/<branch>`
  for the branch that you want.
- The read of the blockers fails. The error is the error of the tracker. The command makes no task. Run the command
  again.
- Another start of the same issue is running. The error says that the lock is busy. Wait until it ends.
- The base branch is not known and stdin is not a terminal. The error is
  `no base branch for <repo>: pass --base <branch> to tasker task start, or set repos.<repo>.defaultBaseBranch`. Pass
  `--base <branch>` or set `defaultBaseBranch` for the repo.
- A step fails. The task goes to the state `failed` with the error. Fix the cause, then run the command again.
- Bootstrap fails. The error names the number and the text of the command, then the exit code, the timeout or the
  signal, and the path of the log. The last 20 lines of the log follow. Fix the cause, then run the command again.

Two starts for different issues of one repo run at the same time. They wait for each other only while one of them uses
the clone or waits for your answer to the question for the base branch. A wait for the clone ends after 5 minutes with
the lock error. The task then stays in the state `provisioning`, with no error. Run the command again to continue it.
