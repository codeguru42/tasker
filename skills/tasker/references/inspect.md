---
name: inspect
description: Load this reference when you need to inspect task state or saved output.
---

# Inspect commands

These commands print the state of tasks, the events of a task and the last quota event of each repo. They change no
task, except that a task with a dead run moves to `interrupted`. In that case, the command prints the notes of the dead
run on stderr. See [A dead run](../SKILL.md#a-dead-run). [Shared errors](../SKILL.md#shared-errors) lists the errors
that many commands share. [The task of a show command](../SKILL.md#the-task-of-a-show-command) says which task `show`,
`show-bootstrap` and `show-events` use.

## `tasker task`

Lists the task commands and views.

## `tasker task status`

Lists the tasks by issue key and state. With no option, it lists the active tasks of all repos. A task is active when
its state is not `finished` and not `cancelled`.

Before it lists, the command moves each task with a dead run to `interrupted`, also a task that the options hide. It
prints the notes on stderr. See [A dead run](../SKILL.md#a-dead-run).

If you give more than one option, a task must match all of them. With `--state finished` or `--state cancelled`, the
command lists those tasks too.

The command prints one table with the columns `ISSUE`, `REPO`, `STATE`, `UPDATED` and `NEXT`. `UPDATED` is the time of
the last change of the task. The task with the newest change comes first. `NEXT` holds the commands of the state. For a
state with a primary command, the cell is `<primary> (also: <other>, ...)`, for example `plan (also: abort)`. For a
state with no primary command, the cell lists the commands, for example `refine, approve, abort`. For `finished` and
`cancelled`, the cell is empty. [The commands of each state](../../../docs/statemachine.md#the-commands-of-each-state)
gives the table.

If no task matches, the command prints `no tasks` and exits with code 0.

The command prints an error and exits with code 1 in these cases:

- The repo key does not exist. The error names the key.
- The state does not exist. The error lists the states.

## `tasker show-quota`

Prints the last quota event of each repo. It needs no task.

The command prints a JSON list. The list has one entry for each repo that has a record. Each entry has these fields, in
this order:

- `repo`: the repo key.
- `provider`: the id of the assistant, for example `claude-code`.
- `receivedAt`: the time when tasker got the event, as an ISO time.
- `event`: the quota event, as the assistant sent it.

In the event, `utilization` is a fraction from 0 to 1. `resetsAt` is a time in Unix seconds.

With `--repo <key>`, the list holds only the entry of that repo. The key is the repo key of the configuration.

If no repo has a record, the command prints `[]` and exits with code 0.

If the repo key does not exist, the command prints an error that names the key and exits with code 1.

## `tasker task show`

Prints the details of the task of an issue: `tasker task show <issue>`. If the run of the task is dead, the command
moves the task to `interrupted` first and prints the notes on stderr. See [A dead run](../SKILL.md#a-dead-run).

The command prints one line for each field, as `<field>: <value>`, in this order:

- `issue`
- `repo`
- `title`
- `state`
- `attempt`
- `base`
- `synced base tip`
- `branch`
- `pr`
- `published`
- `worktree`
- `clone`
- `created`
- `updated`
- `last event`

`clone` is the absolute path of the bare clone of the repo of the task. The command prints it for each task, in each
state.

`synced base tip` is the commit id of the base tip that the task branch was last built on. A task with no stored tip
prints no such field, because an agent reads a missing field as "no stored tip".

`pr` is the number of the pull request that tasker recorded for the task. When tasker stored the link, `pr` shows it
after the number, for example `pr: #12 https://github.com/owner/repo/pull/12`. `published` is the last revision of the
task branch that tasker recorded on `origin`. A task with no stored value prints no such field. These lines show in each
state while the task records the values.

A field with no value prints `-`. The `last event` line holds the time, the type and the data of the last event of the
task, as one line of JSON text: `last event: <time> <type> <data>`. An event with no data prints `null`.

If the task is in the state `failed`, the command prints two more lines. `failed in` gives the state that the task left
when it failed. `error` gives the error of the failure.

If the task is in one of the states of this table, the command prints the lines of its row after the `last event` line.
The facts come from the data of the last move into that state.

| State                     | Lines                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------- |
| `quota_blocked`           | `paused from: <origin>`, `cause: <rate_limit or overage>`, `resets at: <ISO time>` |
| `awaiting_quota_approval` | `paused from: <origin>`, `utilization: <number>`, `resets at: <ISO time>`          |
| `interrupted`             | `paused from: <origin>`, `cause: <dead_run or signal>`                             |

`paused from` gives the state that the task left. `resets at` gives the reset time of the quota window as ISO 8601 text
in UTC, as the output of a quota stop does. It prints `-` when the pause has no reset time. `utilization` prints the
value as the event holds it, for example `0.95`. The cause `signal` prints as `cause: signal <name>`, for example
`cause: signal SIGTERM`. In each other state, the command prints none of these lines.

Then the command prints the commands of the state, after the fields, the `failed` lines and the pause lines, and before
the todo block. For a state with a primary command, it prints `next: tasker task <primary> <issue key>` and
`also: tasker task <other> <issue key>, ...`. For a state with no primary command, it prints one line,
`commands: tasker task <a> <issue key>, ...`. For `finished` and `cancelled`, it prints no line.
[The commands of each state](../../../docs/statemachine.md#the-commands-of-each-state) gives the table.

If the pinned plan revision has at least one todo with a recorded state, the command prints a todo block after the
fields. The pinned revision is the approved revision with the highest version. The block starts with the line
`todos (approved v<N>):`. Then it prints one line for each todo of the revision, in the order of the plan:
`<state>  <id>  <title>`. The state is `done`, `in progress` or `not started`. The command pads the state and the id to
the longest value of the revision, and two spaces separate the columns.

If the revision has a fix turn, the line `fix turn: queued` or `fix turn: done` follows the block. If the task has no
pinned revision, or no todo has a recorded state, the command prints no block and no fix turn line.

If the task is in `reviewed` and its latest review is completed, the command prints the line
`review findings (review <n>, at <revision>):` after all other lines. Then it prints the findings of the latest review
in [the text form of `tasker task review`](work-review.md#tasker-task-review). If the latest review is failed or
missing, it prints no findings block. In every other state, the command prints nothing more.

Each field and each todo title stays on one line. A line end in a value prints as the two characters `\n`. The findings
use [the text form of `tasker task review`](work-review.md#tasker-task-review), so a line end in a finding starts a new
line with the indent of its block.

## `tasker task show-events`

Prints each event of the task of an issue, oldest first: `tasker task show-events <issue>`. An event is the stored
record of one step of a task.

The command prints one line for each event, as `<time> <type> <data>`:

- `<time>` is the ISO time of the event, as tasker stored it.
- `<type>` is the type of the event, for example `created`.
- `<data>` is the data of the event, as JSON on one line. A line break in a text prints as `\n` or `\r`.

An event with no data has no third field, and its line ends after `<type>`. Each task has a `created` event, so the
output has at least one line.

If the run of the task is dead, the command moves the task to `interrupted` first and prints the notes on stderr. The
last line is then the event of that move. See [A dead run](../SKILL.md#a-dead-run). In each other case, the command
writes no event and changes no task.

If the issue has no task, the command prints an error that names the issue and the repo, and exits with code 1. See
[Shared errors](../SKILL.md#shared-errors).

## `tasker task show-bootstrap`

Prints the bootstrap log of the task of an issue: `tasker task show-bootstrap <issue>`.

The command prints the log as it is, with no change. The log holds every bootstrap run of the attempt of the task, in
order. Each run starts with a line `=== bootstrap run <time> ===`. An empty log prints nothing.

The command prints an error and exits with code 1 in these cases:

- The task has no bootstrap log. The error is `no bootstrap log for <issue key>`.
- tasker cannot read the bootstrap log. The error is `cannot read the bootstrap log for <issue key>: <error>`. `<error>`
  is the error code, for example `EISDIR`, or else the error message.
