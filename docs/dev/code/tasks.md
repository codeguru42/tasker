---
name: tasks
description: Load this document when you change task commands or task state handling.
---

# The task commands

This page gives the reasons and limits of the task commands. It also explains the result of an assistant run. The
commands are start, abort, plan, refine, approve, unapprove, execute, verify, review, dismiss-review, open-pr, merge,
push, mark-landed, update-branch, finish, retry, resume, approve-credits, accept and reopen. The user reference files
show their output. [SKILL.md](../../../skills/tasker/SKILL.md) links to reference files in `skills/tasker/references/`,
which explain the commands of each phase.

The commands abort, plan, refine, approve, unapprove, execute, accept, reopen, open-pr, resume, approve-credits, merge,
push, mark-landed, update-branch and finish share a preflight rule. Each checks its task guards before its first task-
state write, so a preflight refusal leaves the task and events unchanged.

[Accept](#accept) can update or prune clone refs before refusal. Accept fetches origin before it checks whether the task
branch contains the stored base. The reason for Accept: its guard compares with the fetched base tip. A failure after
reopen or open-pr starts follows its failed-run path.

A refused `tasker task mark-landed` can also update or prune clone refs, because it fetches origin before its
[landing tests](#mark-landed).

A refused approve or unapprove also leaves the plan revisions as they were. Each command that changes a task follows the
no-wait rule of the task lock in [The locks](#the-locks).

## Start

### The purpose of start

`tasker task start` makes a task for an issue and takes it to `workspace_ready`.

It has no option to take over a lock of a live process.

### The order of the steps

The order follows what each step needs and what a failure can leave.

- The doctor checks of the issue tracker run before the issue read. The reason: a broken setup of the issue tracker then
  gives the output of `tasker doctor`, with its fix, before any work.
  [The start command](../../../skills/tasker/references/start.md#tasker-task-start) says which results stop the start.
  [The shared wrapper](doctor.md#the-shared-wrapper) gives the timeout and signal rules of these checks.
- The issue is read, and the closed check runs, before a task exists. As a result, a bad key, a missing issue or a
  closed issue leaves no task.
- The blocker step runs before the task exists, so a refusal leaves no new task. On a second run, a refusal leaves the
  task as the run found it, with no error on record.
- The issue hint (a `base:` label, or the base branch field of a Jira issue) and `--base` win over the blocker step,
  because they come earlier in the source order of [The resolve](workspaces.md#the-resolve). As a result, the step reads
  no blockers then.
- The blocker step writes no learned default. The learned default names a remote branch, because a hint, an answer and
  `defaultBaseBranch` must name a remote branch ([The resolve](workspaces.md#the-resolve), and
  [config.md](../../config.md) for `defaultBaseBranch`). The blocker base is the local branch `refs/heads/<x>` of one
  task.
- The note of a missing blocker branch prints at once, so that it also prints when a later source fails. The `base`
  event holds `blocker` only for the source `blocker`. [The resolve](workspaces.md#the-resolve) gives the source order.
- The base comes before the workspace, because the workspace starts from the base.
- The parent id of a stacked task goes in the same store write as the base. See
  [Stacked task](workspaces.md#stacked-task).
- Only a start that makes a new task branch writes the column `synced_base_tip` and the key `syncedBaseTip` of the
  `workspace` event. The value is the tip of the new branch.
- Bootstrap runs after the repo lock is free. A bootstrap can run for a long time, and it does not use the clone. If
  bootstrap holds the repo lock, one slow bootstrap stops the start of every other task in the repo.

### The locks

Each start and each abort takes the task lock first and the repo lock second. No code takes a task lock while it holds a
repo lock. As a result, two commands cannot wait for each other in a circle, so they cannot deadlock.

For each command that changes a task, the task lock does not wait. A second command for the same issue stops at once,
because otherwise it repeats the work of the first one. The repo lock covers the steps that change the clone and the
question for the base branch. The base step fetches first and asks only after the fetch, so the question falls inside
the lock. The repo lock waits, because another task of the same repo usually holds it only for these short steps. The
wait is long enough for a first fetch of a large repo.

The rule that each command that changes a task takes the task lock has one home:
[the locks table](data-root.md#locks-table).

A person who does not answer the question for the base branch holds the repo lock. Another start of the same repo then
waits, and it stops with the lock error at the end of its wait.

### A second run

A second run continues a task that did not reach `workspace_ready`. It does not make a second task.

- A failure before the clone steps changes no state and records no error. A busy repo lock is one such failure. The task
  stays in `provisioning`.
- A second run of a failed task moves the task from `failed` to `provisioning` after the checks that run before any
  write ([The order of the steps](#the-order-of-the-steps)), and this move is on record. If the repo lock is then busy,
  the task stays in `provisioning` with no error on record. The next start continues it.
- A failure in a clone step or in bootstrap moves the task to `failed` with the error. The next run moves it back and
  continues.
- A task that is past this step keeps its state. After the doctor checks of the issue tracker, the command only prints
  it.
- The stored base stays on a second run. A `--base` option or an issue hint wins and is stored as the new base. A second
  run with no stored base runs the blocker step.
- Each run that writes the base also writes the column `parent_task_id` again, with the rule of
  [Stacked task](workspaces.md#stacked-task).
- A second run that reuses a task branch or a worktree writes neither the column `synced_base_tip` nor the key
  `syncedBaseTip` of the `workspace` event.
- A new base on a second run does not move a task branch that already exists. The stored base can differ from the real
  start point of the branch.
- An issue that closes after its task exists does not stop a second run. The closed check runs only when no task exists.

### Why the events are separate

Each learned value has its own event: the base, the workspace and the bootstrap result. A value is not part of the next
transition. As a result, a failure in a later step still keeps the earlier values on record. The `workspace` event holds
`syncedBaseTip` only when the start made a new task branch.

### Why stderr holds the question and the notes

A task subagent reads stdout. It holds the fields of the task, then the lines of the tracker writes, so the task
subagent can parse it. The warnings of a failed tracker write go to stderr. The question for the base branch and the
notes of the base step go to stderr too. The `warn` and `error` results of the doctor checks of the issue tracker also
go to stderr.

### The tracker writes

If `issueTracker.updateOnStart` is `true`, start assigns the issue. When an in-progress target is set, start also marks
the issue in progress after the task reaches `workspace_ready`. Each tracker write records a `tracker_update` event. The
data is `{ action, result }` when the write works, and `{ action, result: "failed", error }` when it fails. The value of
`action` is `assign`, `in_progress`, `clear_in_progress`, `done`, `abort`, `review`, `board_in_progress`, `board_done`
or `board_abort`.

When no in-progress target is set and GitHub `board.inProgress` is absent, start skips the in-progress write and prints
`warning: did not mark <issue> in progress: issueTracker.<key> is not set` on stderr. The command still exits with code
0 and records no `tracker_update` event with `action: in_progress`. The assignment write still records its event.

A passed `in_progress` write sets `tracker_marked` in the same transaction as its event. A passed `clear_in_progress`
write sets it to 0 in the same transaction as its event. A failed clear keeps it at 1.

Open-pr, and a push that moves the task to `in_peer_review`, write `review` when the repo sets a review target. They can
also write `clear_in_progress` after a successful GitHub review-label add, with the same conditions as the abort below.
See [Open PR](#open-pr) for the rules.

The abort also makes a tracker write. If `issueTracker.updateOnStart` is `true`, the repo sets the in-progress label,
and this GitHub task has `tracker_marked` set, it removes the marker with the action `clear_in_progress`. A failed write
is a warning, the same as for the start. If `issueTracker.updateOnStart` is `true`, the repo sets `abortStatus` and the
task has `tracker_marked` set, the abort of a Jira task moves the issue to that status with the action `abort`. If one
of these is not true, the abort of a Jira task runs no tracker step. If `issueTracker.updateOnStart` is `true`,
`board.abort` is set and `card_marked` is set, the GitHub abort moves the card with `board_abort` after the marker
clear.

The start follows the check-before-write rule in the [intro](#the-task-commands) and the rules in
[The locks](#the-locks). These are the reasons of the tracker writes:

- A failed write is a warning. The reason: the task and the clone are correct, and a person can mark the issue on the
  tracker.
- When the in-progress target is set, the marker check runs before the task exists. The reason: a refused start leaves
  no task, as [The order of the steps](#the-order-of-the-steps) says. Without a target, start skips the check. See
  [the start command](../../../skills/tasker/references/start.md#tasker-task-start).
- The writes of start come after `workspace_ready`. The reason: a start that fails leaves the issue unmarked. tasker
  cannot undo the assign, and only an abort of the task that added the marker removes it.
- The write of finish comes before the move to `finished`. The reason: a second run after a crash runs it again, and the
  writes are safe to repeat. [Writes](issue-trackers.md#writes) gives the facts. For Jira, a transition to the status
  that the issue has now exits with 0 and passes.

## Abort

A dirty worktree needs `--force`, because the abort cannot bring the work back. A refused abort also leaves the worktree
and the branch as they were.

The marker protects an issue against two machines, so a task removes only the marker that it added.
[The tracker writes](#the-tracker-writes) gives the rule for a failed write. The abort of a Jira task moves the issue to
`abortStatus` only if this task marked the issue. See [The abort write](jira.md#the-abort-write). For GitHub, abort
moves the card when `issueTracker.updateOnStart` is `true`, `board.abort` is set and `card_marked` is set. The reason:
another machine can work on an issue that this task did not mark.

A task that is `finished` or `cancelled` is an error, because it has nothing to abort.

A task with a run in progress is an error too. The abort reads the run status after the state check and before its first
write, so a refused abort changes nothing. The error names the state and the pid of the tasker process. A dead run is
not a run in progress. See [A dead run](#a-dead-run).

An abort can stop between two steps, for example after a crash. A second run must finish it. As a result, each step
first checks that its target still exists, and a step with no target does nothing.

The compare of the stored worktree path uses the real path. The data root can go through a symlink, and git lists real
paths.

The abort removes its own worktree entry. It never prunes, because a prune drops the entries of other tasks too.

The worktree goes before the branch. Git refuses to delete a branch that a worktree entry holds, also when the folder of
the entry is gone.

The remove and the delete have one home in `src/tasks/`. Abort and [Finish](#finish) both call it, and the abort keeps
its discard step before that call.

Remote deletion comes first so that a failed deletion leaves local work available for recovery. An explicit keep permits
cancellation with the remote branch intact.

A worktree or a branch that start made but did not store stays after an abort. The abort works only on what the task
stores.

## A dead run

A run is dead when a task is in a spawning state and the tasker process of its run marker is gone.
[The `run_markers` table](data-root.md#run_markers-table) says how a command finds it. A shared step moves the task to
`interrupted` and stops the child of the run if it still runs.

The step exists for these reasons:

- The first command that sees a dead run records it. As a result, `tasker task status` shows the truth, and an
  orchestrator can read it.
- A resume would start a second assistant in the same worktree. So the step stops the child first.
- The read of the run status and the move share one transaction. As a result, two commands at the same time cannot both
  write the move.

The move comes before the checks of the command. It is an exception to the rule of the [intro](#the-task-commands) that
a command makes all its checks before its first write. A command that finds a dead run records it first, even when the
command then refuses the task. See [The locks](#the-locks) for the task lock.

The step takes no task lock. The one transaction of the read and the move is the guard. See
[Writes from more than one process](data-root.md#writes-from-more-than-one-process).

A failed stop of the child is a note on stderr. The task stays in `interrupted`.

The step has these limits:

- A pid can be reused. A reused pid looks live, so the step can miss a dead run or signal the wrong process group.
- The step finds only a run on this machine. A run on another machine is not found.

## The result of an assistant run

One shared step maps the outcome of an assistant run to the next state of the task, or gives the command a quota
warning. Each command that runs the assistant (plan, refine, execute and review) must use it. As a result, each command
moves the task and prints in the same way, and the rule has one home.

The step records the usage of the run first, for every outcome. Then it acts on the outcome. It moves the task only when
the outcome says so below:

- A success with no quota warning causes no move. The command that ran the assistant makes its own checks and its own
  move.
- A success with a quota warning causes no move. This happens only under `overagePolicy: "ask"`, when the use of the
  quota window reaches `quotaApprovalThreshold` in a window that the user did not approve. The step gives the warning to
  the command.
- A failure and a timeout move the task to `failed`. The error goes to the event and to stderr, and the exit code is 1.
- A quota stop moves the task to `quota_blocked`. The event holds the cause and the reset time when it is known. The
  command prints the reset time on stdout, or says that it is unknown, and the exit code is 1.
- An interrupted run moves the task to `interrupted`. This happens when tasker passed SIGINT or SIGTERM to the run, and
  no quota stop shows in the events. The event holds `{ from, to, cause: "signal", signal }`. The command prints
  `<phase> interrupted by <signal>; run tasker task resume <issue key> to continue` on stdout, and the exit code is 1.

After a quota warning, the command pauses the task in `awaiting_quota_approval`. Plan, refine and review pause before
they record the answer. Execute pauses after it records the result of the turn. The event holds the use and the reset
time when it is known. The command prints both on stdout, or says that the reset time is unknown, and the exit code
is 1.

A failed run also spends tokens, so the usage is recorded for a failure too. The record of usage must be complete.

Plan, refine and review read the tip of the task branch on the remote before this step. If the tip moved or the read
fails, this step does not run. The run step of these commands then records the usage itself and fails the task.
[Execute](#execute) gives the reasons, and [the push guard](version-control.md#push-guard) gives the layers.

The answer of a plan, refine or review run is text, and tasker records nothing before the pause. As a result, the pause
drops the answer, and the next run asks again. The commits of an execute turn are already on the branch. As a result,
the todo of that turn counts as done, and the next run starts at the next todo.

After an interrupted run, the answer of a plan, refine or review run is dropped. The todo of an execute turn stays
`in_progress`, because the turn did not end. As a result, `tasker task resume` and the next run continue the session at
that todo.

A quota stop is not a failure. The run can continue after the reset, and the task keeps its session for that.
`tasker task resume` takes the task out of `quota_blocked` (see [Resume](#resume)). `tasker task approve-credits` takes
the task out of `awaiting_quota_approval`, or out of `quota_blocked` after a stop at the overage boundary with a known
window (see [Approve-credits](#approve-credits)). `tasker task abort` leaves either state.

The usage event and the move are two writes, not one. A crash between them leaves the usage event and a task that is
still in its spawning state. The run marker of the task stays, so tasker can find that the run died.

## The commands of each state

`tasker task show`, `tasker task status` and the wrong-state error use one table and one wording, so they name the same
commands for a state. The state check of each command reads the same table. The table and its rules are in
[the commands of each state](../../statemachine.md#the-commands-of-each-state).

## Override options

The options `--provider`, `--model`, `--effort` and `--config` are the override options. The commands `plan`, `execute`,
`review`, `retry`, `resume` and `approve-credits` take them. They change the values of the one new assistant session
that the run starts. They do not change the configuration file, and the task does not store them.

A command accepts the options only if its run starts a new session:

| Command                                 | The run starts a new session                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------ |
| `tasker task plan`                      | If the task has no plan session                                                      |
| `tasker task execute`                   | If the pinned plan revision has no execute session                                   |
| `tasker task review`                    | Always without feedback, never with feedback                                         |
| `tasker task retry`                     | If the next command is `plan`, `review` or `execute`. With `--resume-execute`, never |
| `tasker task resume`, `approve-credits` | If the next command is `review`                                                      |

The command refuses the options in each other case:

- The run continues a session. The session belongs to its provider, its model and its effort, as
  [New and continued sessions](assistants.md#new-and-continued-sessions) says.
- The next command runs no assistant session, for example `tasker task verify`.
- No command runs after the move, for example after the hint of a retry from `refining`.

The command also refuses values that do not fit together, for example a model that the new provider does not accept. The
loader tests the values, so the error holds the lines of the loader.

These reasons explain the rules:

- `configForRun` in `src/tasks/session-override.ts` makes the check under the task lock and before each write of the
  command. The commands `retry`, `resume` and `approve-credits` move the task before the next command runs. If only the
  next command made the check, a refusal would leave the task moved and a stored session deleted.
- The override goes into the raw text of the configuration file, and the loader reads the result. The parsed
  configuration holds the defaults of the old provider, for example `correctiveTurns` of `pi`. Another provider does not
  have these keys, so the loader would refuse them.

A dead run is the exception to the order. The move to `interrupted` comes before the check, as [A dead run](#a-dead-run)
says. A `--config` that is not a JSON object stops the command before it opens the store. So it comes before that move
too, and the task keeps its state.

The options have these limits:

- The lock is free between the move of `retry`, `resume` or `approve-credits` and the next command. If another command
  stores a session in that time, the next command refuses the options after the move.
- An execute run with no turn starts no session. The options then have no effect.

## Plan

`tasker task plan` runs the assistant in plan mode in the worktree of a task in `workspace_ready`, and records the first
plan revision. The task goes to `planning`, then to `awaiting_plan_review`.

The steps run in this order.

1. The command also makes its reads before the first write. A failure in this part leaves the task in `workspace_ready`.
   These reads include the tip of the task branch on the remote, which is layer 3 of
   [the push guard](version-control.md#push-guard).
2. The command records the session of the plan before it starts the assistant.
   [The session id](assistants.md#the-session-id) gives the reason. A task that already has a plan session continues it.
   Before its first read, the command makes sure that the provider accepts the model of that session, with
   `assertSessionModel`. For a `pi` session with a reported model, this is the reported model. Before this check, the
   command applies or refuses the [override options](#override-options).
3. The command moves the task to `planning` and runs the assistant. It appends each event of the run to the transcript
   of the revision. If the outcome of the run holds a sandbox cleanup, the command then writes one `sandbox_cleanup`
   event with it, before it acts on the outcome.
4. The command reads the tip again. If the tip moved or the read fails, the command writes the `usage` event and moves
   the task to `failed`. The next steps then do not run. [Execute](#execute) gives the reasons.
5. The command acts on the outcome as [The result of an assistant run](#the-result-of-an-assistant-run) says. A plan
   that tasker refuses also moves the task to `failed`, and the error lists each problem.
6. The command writes the plan file before it adds the row. [Plan files](data-root.md#plan-files) gives the reason.
7. The row, its event and the move to `awaiting_plan_review` share one transaction.
   [The plan_revisions table](data-root.md#plan_revisions-table) gives the rule.

An error after the start of the run also moves the task to `failed`, with the prefix `planning failed:`. A failed write
of the plan file moves it to `failed` too, with its own message. After a crash of tasker, the next command that reads
the task moves it to `interrupted`. See [A dead run](#a-dead-run).

The plan prompt holds the title, the body and each comment of the issue that the tracker gives. A second
`tasker task plan` works only on a task in `workspace_ready`.

After a successful plan, the command warns when the plan changes files that another active task of the same repo also
changes. [What the plan prompt asks for](assistants.md#what-the-plan-prompt-asks-for) says that tasker compares
`files_changed` with the other tasks in flight. The purpose of the warning is to let a user order the landings before
the approve, because the task that lands second can get merge conflicts and redo its work.

The warning reads the files of the newest plan of the other task and the files that its task branch changes. A task that
already executed has files that its plan did not list, so the plan alone is not enough. If the other task is stacked and
its parent landed, the warning reads its task branch against the base of the parent. The reason: `tasker task finish`
deletes the branch of the parent, and `tasker task update-branch` moves the task to the base of the parent. In a chain
of landed parents, the base is the base that the walk of `tasker task update-branch` ends on.

The warning never refuses. Only a person can decide if an overlap is harmless and which task lands first. A failure
inside the compare prints one note line on stderr and changes neither the exit code nor a state.

The read takes no repo lock. It changes nothing in the clone, and a wait for the repo lock can hold the end of the
command.

`tasker task refine` prints the same warning with the same last line as `tasker task plan`. `tasker task approve` prints
the same warning before its write, with two last lines: `tasker approves the plan anyway.` and
`To take the approval back, run: tasker task unapprove <issue key>`.

## Refine

`tasker task refine` continues the plan session of a task in `awaiting_plan_review` with the feedback of the user, and
records the next plan revision. The task goes to `refining`, then back to `awaiting_plan_review`.

`tasker task refine` also runs on a task in `reviewed`. This is a promotion: the open findings of the latest review go
to the plan session, and the next revision has the source `review`. The feedback is optional in `reviewed`, and it is
required in `awaiting_plan_review`.

`tasker task refine` also runs on a task in `failed` that has a plan revision. A failure that needs a change of the plan
goes through the same loop as a review finding. The context block gives the origin of the failure ([Retry](#retry)
defines the origin) and the error of the failure. The feedback is required, because it is the instruction for the fix.
The revision has the source `refine`.

The steps run in this order.

1. The command checks the state, the moved-base guard, the feedback, the plan revision, the plan session and the model
   of the session before it reads a file. For a `pi` session, this is the reported model, if the session stored one. In
   `reviewed`, it requires a completed latest review with an open finding. A failed latest review is refused with
   `the latest review of <issue key> failed`, before findings are counted. In `failed`, the error for a missing plan
   revision names the origin and `tasker task retry`. A refused refine changes nothing, as the intro says, so the user
   can fix the cause and run the same command again. The branch of a landed parent is no base for a new plan (see
   [Stacked task](workspaces.md#stacked-task)).
2. The command reads the plan file of the newest revision from disk, so an edit by hand counts. It reads the full commit
   IDs of the base revision and of the task branch tip. The refine run reads the commits itself. It then reads the tip
   of the task branch on the remote, which is layer 3 of [the push guard](version-control.md#push-guard).
3. The command fills the prompt, with the open findings in the context block for a promotion, archives the template and
   continues the plan session. [New and continued sessions](assistants.md#new-and-continued-sessions) gives the rule for
   the recorded model and for the reported model of a `pi` session. The session is already recorded, so refine records
   no session.
4. The command moves the task to `refining` and runs the assistant. The move records the feedback in its `transition`
   event, as `{ feedback, from, to }`, so that `tasker task resume` can run the same refine again (see
   [Resume](#resume)). A promotion with no feedback records no `feedback` key. The run step is the one that
   `tasker task plan` uses, with the prefix `refining failed:` for an error. As in `tasker task plan`, the run step
   writes one `sandbox_cleanup` event when the outcome of the run holds a sandbox cleanup. The run step then reads the
   tip again. A moved tip or a failed read fails the task, as in `tasker task plan`.

[The refine prompt](assistants.md#the-refine-prompt) says what the prompt asks for. The new revision is a complete plan.
A question that it leaves out counts as answered by the feedback, and the store computes this. A promotion with no
feedback gives such a question no answer text ([the `plan_revisions` table](data-root.md#plan_revisions-table)). The
next revision goes to the next free version, and its transcript goes to the file of that version.

A promotion keeps the findings out of the feedback and leaves them open:

- The findings go in the context block, because the stored feedback holds only the words of the user. The feedback of a
  revision is the answer of a question ([the `plan_revisions` table](data-root.md#plan_revisions-table)), and
  `tasker task show-questions` prints that answer.
- The promoted findings stay open, because the next review decides if the work fixed them.
  [The review prompt and the findings answer](assistants.md#the-review-prompt-and-the-findings-answer) says how the next
  review reads them.

## Approve

`tasker task approve` approves the newest plan revision of a task in `awaiting_plan_review`. The task goes to
`approved`.

Its checks cover the task, the state, the pinned revision and the newest plan revision. The overlap warning comes after
the checks and before the write.

The write is one transaction. It sets the approval time of the revision, appends one `approved` event with the data
`{ version, openQuestions, from, to }`, and moves the task to `approved`. The `approved` event takes the place of the
`transition` event for this move.

Open questions do not stop an approval. The user decides, and the count in the event and in the output makes the choice
visible.

A plan that is older than the last move of the worktree cannot be approved. `tasker task approve` finds the newest
`branch_updated` event with a `how` other than `none` and the newest `plan_revision` event. If the move is newer, the
command stops. The plan was written against the old tree.

The approval lives on the revision, not on the task. A task has one approved revision for each cycle, and an older
approval stays when a newer revision is approved.

## Unapprove

`tasker task unapprove` takes back the approval of a task in `approved`. The task goes back to `awaiting_plan_review`.
Its checks cover the task, the state and the pinned revision.

The write is one transaction. It clears the approval time of the pinned revision, appends one `unapproved` event with
the data `{ version, from, to }`, and moves the task to `awaiting_plan_review`. The `unapproved` event takes the place
of the `transition` event for this move. An older approved revision stays approved, because the command clears only the
pinned one.

The command works only in `approved`. The state alone sets the limit "before execute starts", because
`tasker task execute` moves the task out of `approved` before it spends anything.

## Execute

`tasker task execute` carries out the pinned plan revision of a task in `approved` in the execute session of the
assistant. The task goes to `executing`, then to `executed`. The command runs one turn for each todo that is not `done`,
in the dependency order. Then it runs the queued fix turn of the revision, when the store has one. The command does not
run the verify commands.

The moved-base guard runs right after the check of the state. The branch of a landed parent is no base to build against
(see [Stacked task](workspaces.md#stacked-task)).

The steps run in this order.

1. The checks cover the state and the pinned revision. Then the command reads the stored execute session and applies or
   refuses the [override options](#override-options). The next checks cover the plan file, the order of the todos, the
   base revision, the branch, the remote tip and the recorded model, or the reported model of a `pi` session. The read
   of the remote tip gives the tip before the run.
2. The command fills the prompts and archives only the prompts that the run sends. It records a new session only when
   the run has a turn.
3. The command moves the task to `executing` and opens the transcript of the revision for append.
4. For each turn, the command sets the state of the todo and runs the assistant. After the turn, it records the result
   and reads the remote tip again.
5. The command acts on each outcome as [The result of an assistant run](#the-result-of-an-assistant-run) says, with the
   phase name `executing`. An error after the start of the run also moves the task to `failed`, with the prefix
   `executing failed:`.
6. After the last turn, the command writes the `permission_denials` event when a turn had a denial. Then it moves the
   task to `executed`.

The move to `executed` appends one `executed` event with the data `{ version, prompts, from, to }`. The `executed` event
takes the place of the `transition` event for this move. `prompts` holds the versions of the prompts that the run sent.

The command also writes `todo_started` and `todo_done` with the data `{ id }`, and `fix_turn_started` and
`fix_turn_done` with no data. It writes one `permission_denials` event with `{ denials }`, one `sandbox_cleanup` event
for each turn that has one, and one `usage` event for each turn.

A second `tasker task execute` works only on a task in `approved`.

The reasons:

- The session belongs to the pinned revision. A later run of the same revision continues the session, so the assistant
  keeps what it learned. A new revision gets a new session.
- The command runs one turn for each todo. As a result, tasker records the state of each todo, and a failed run keeps
  the todos that are done. A done todo stays done, also when a later turn fails. A done turn already committed its work,
  and a later failure does not take the commits back. So the next run must not do that todo again.
- A new session gets the prefix with the plan in its first turn. A continued session gets only the turn prompt, because
  the session already holds the prefix.
- The command reads the remote tip before the run and after each turn. This is layer 3 of
  [the push guard](version-control.md#push-guard). A push from the session moves the tip, and the command fails the
  task. The command reads the tip after each turn, not only at the end of the run. As a result, the run stops at the
  first turn that pushed. No later turn spends tokens or builds on work that already left the machine. A push wins over
  the outcome of the turn. A quota stop with a push ends in `failed`, because a push breaks a rule of tasker and a quota
  stop does not. An interrupted turn with a push also ends in `failed`. Execute prints the line of an interrupted turn
  only after the push guard. After a push, it prints no resume hint.
- A task that is already `failed` is not moved again, because a move from `failed` to `failed` is illegal. In this case
  the command only prints the message on stderr.
- A turn that reports `blocked` or gives no result fails the task. Nobody is present to answer the turn. The user reads
  the error and decides with the next command. The todo stays `in_progress`.
- All turns share one deadline: the value of `executeTimeoutMin`. The command reads the clock once before the first
  turn, and each turn gets the time that is left. It starts no turn when no time is left. `executeTimeoutMin` is the
  limit of one execute run. A limit for each turn multiplies with the count of todos, so a plan with many todos can run
  for many times the configured limit.
- A run with no turn records no execute session and archives no prompt. The rule of
  [the sessions table](data-root.md#sessions-table) says that an id that no conversation holds must not be continued. If
  the run recorded one, a later fix turn from `tasker task retry` continues an empty id and fails.

## Verify

`tasker task verify` runs the verify commands of the repo in the worktree of a task in `executed`. These reasons explain
its rules:

- The worktree must be clean before the commands. If it is not, the commands test code that the branch does not hold.
- The worktree must be clean after the commands. The worktree goes to a person as ready. A dirty tree makes that claim
  false.
- A task whose parent landed is refused by the moved-base guard. Such a run tests a tree without the current base. The
  error tells the user to run `tasker task update-branch` first (see [Stacked task](workspaces.md#stacked-task)).
- Only the exit codes count, because tasker never reads the output of a command. As a result, no output can change a
  result. [phases.md](phases.md#the-verify-phase) gives the rule.
- A failed run is recorded too. `tasker task show-verify` prints the run, and the fix turn gets its log.
- The row of a run and the move of the task share one transaction. The bullet in
  [data-root.md](data-root.md#verify_runs-table) gives the reason.

## Review

`tasker task review` reviews the committed work of a task in `awaiting_work_review`. It runs in this order:

1. Check the state of the task, and apply the [override options](#override-options). Then check the moved-base guard,
   the worktree, the branch and the base revision.
2. Resolve the base and task branch tip to full commit IDs, and make sure both name readable commits. Read the tip of
   the task branch on the remote. This read is layer 3 of [the push guard](version-control.md#push-guard).
3. Read the review rows, next review number, session time for that number, and plan revisions. If a session has no
   review row, keep it. Write a failed review under that session’s number, using its session time. Add the failed review
   to the history.
4. Build the earlier review text and archive the prompt. Prepare a new session for this run. Record the new session
   under the next review number.
5. Move the task to `reviewing`, which writes the run marker. Run the assistant with the captured IDs, and write its
   events to the transcript. The review session reads the exact commit list and net diff, then reads each commit and
   committed file as needed. It reads files from the captured tip, so staged, unstaged and untracked changes are out.
6. Read the tip on the remote again. If the tip moved or the read fails, write the `usage` event and move the task to
   `failed`. Then skip step 7.
7. Check the answer. If `error` is null, record the review, its findings and the `review` event, then move the task. If
   `error` contains a diagnostic, record a failed review and move the task to `failed`. The command prints
   `reviewing failed: the reviewer could not get the diff` and the diagnostic.

The command records the session before the run and writes its events to the transcript. A completed review writes one
`transition` event into `reviewing` and one `usage` event before it records the review. The review row, findings,
`review` event with the data `{ number, revision, findings }`, and transition out of `reviewing` share one transaction.
The failure row, move to `failed`, run marker delete and transition event also share one transaction. The transition
event holds the failure text. A failed row has no `review` event. A run writes a `sandbox_cleanup` event only when its
outcome holds a sandbox cleanup.

A review entry failure after the session write records a failed row for that number but leaves the task in
`awaiting_work_review`. Before the new session write, a failure follows the refusal path and writes no row for that run.
Any recovery row already written stays. A provider failure, timeout, refused answer or remote-tip failure records usage
before the failed-review transaction. If the failed-review transaction fails, its writes roll back and the task keeps
its earlier state. If a pause message throws after the pause move, tasker records a failed review. The transition to
`failed` records the pause as its origin. A successful review stays committed if a later read or output step fails.

If the process dies while the task stays in `reviewing`, dead-run handling moves it to `interrupted`. Resume clears its
session and runs the same review number. A retry after a recorded failed review keeps that row and uses the next review
number.

These reasons explain its rules:

- Each review runs in a new session. The review is then an independent pass that the plan conversation does not bias.
- The review runs in plan mode with read-only access. Its providers limit review tools and shell networking. Claude Code
  also denies writes to the worktree and shared Git folder. Pi gives review the scoped `review_git` tool and no shell.
  [assistants.md](assistants.md#the-plan-and-review-roles) and
  [assistants.md](assistants.md#the-review-prompt-and-the-findings-answer) give the rules.
- The findings rest in `reviewed`, because the user reads them first. A review with no findings moves the task back to
  `awaiting_work_review`.
- The review records the captured full commit ID of the task branch tip, because the findings describe one tree.
  [data-root.md](data-root.md#reviews-table) gives the reason. The review session reads the captured range. A local ref
  move during the run does not change the recorded revision. An uncommitted change or a commit that is not on the task
  branch does not count, as for `tasker task accept`.
- tasker records the review session although no command continues it yet. [assistants.md](assistants.md#the-session-id)
  gives the rule of the session id.

When the task is in `failed`, `tasker task retry` runs the review again in a new session under the next review number
(see [Retry](#retry)). `tasker task resume` runs a stopped review again in a new session under the same number (see
[Resume](#resume)).

### The feedback form of review

`tasker task review <issue> <feedback>` continues the plan session of a task in `awaiting_work_review` with the feedback
of the user on the committed work. The plan session knows the plan and its decisions. The new revision plans only the
work that is still needed: [assistants.md](assistants.md#the-refine-prompt) gives that rule. The task goes through
`refining` to `awaiting_plan_review`.

The command uses the run step of `tasker task refine`, so [the steps of refine](#refine) apply from the plan revision
on. It runs in this order:

1. Take the task lock, and check the state with the row of `review` in the table of
   [the commands of each state](#the-commands-of-each-state). Refuse the [override options](#override-options), because
   the plan session continues.
2. Run the moved-base guard. The branch of a landed parent is no base to judge against (see
   [Stacked task](workspaces.md#stacked-task)).
3. Check that the feedback is not empty. The error is `the feedback is empty`.
4. Check the worktree and the branch, and read the tip of the task branch.
5. Build the context from the tip and the latest verify run, and run the shared refine step with the source
   `review-feedback` and the feedback.

The context names no review, and the command reads no review.

## Dismiss-review

`tasker task dismiss-review` dismisses open findings of the latest review of a task in `reviewed`, with one reason. It
runs in this order:

1. Read the task again, and make sure that it is in `reviewed`.
2. Make sure that the reason is not empty.
3. Read the latest review, and make sure that the task has one. Refuse a failed latest review before checking positions.
4. With `--finding`, make sure that each named position exists and is open. Without it, take every open position, and
   make sure that at least one exists.
5. Write the dismissals and the `review_dismissed` event in one transaction. If no finding is open after that, the move
   to `awaiting_work_review` is part of the same transaction.

The `review_dismissed` event has the data `{ number, positions, reason }`. The command writes a `transition` event only
when the task moves. The event and the move share one transaction.

These links give the rules:

- [data-root.md](data-root.md#review_findings-table) gives the rule for the reason and the rule for an open finding.
- The next review does not report a declined finding again.
  [assistants.md](assistants.md#the-review-prompt-and-the-findings-answer) gives the rule.

The command has these limits:

- A dismissal acts only on the findings of the latest review. The latest review must be completed. If it failed, the
  command refuses before it checks finding positions.

## Retry

`tasker task retry` moves a task in `failed` back to the state before the step that failed, and runs that step again.
The state that the task left when it failed is the origin. A fixed table gives the target and the next command for each
origin. For `provisioning`, retry does not move the task. `tasker task start` moves it from `failed` to `provisioning`.

For `refining`, the origin of the refine picks the row. For `merging`, retry reads the task's stored `merge_origin`
value. For `pushing`, the state that the task left when the command started picks the row. For `quota_blocked`,
`awaiting_quota_approval` and `interrupted`, the origin of the pause picks a row from the direct retry table. The origin
is the `from` value of the last move into that state.

A failure from `accepted`, or from `pushing` after `accepted`, returns to `accepted` and runs `tasker task push`. A
failure from `interrupted` after a push has no retry row and remains refused. A state without a matching row also has no
retry step, so the command refuses it. A failure in `opening_pr` returns to `pushed` and runs `tasker task open-pr`
again.

A failed review keeps its failed row and session when retry moves the task back to `awaiting_work_review`. The review
then runs under the next number. If a failure follows a review pause, tasker prints and records the pause state as the
retry origin. The pause started in `reviewing`, so retry uses the `reviewing` row and moves the task to
`awaiting_work_review`. A pause that remains in `quota_blocked`, `awaiting_quota_approval` or `interrupted` has no
failed review row. Resume or eligible credits approval clears that session and runs the review under the same number.

[Override options](#override-options) says when retry accepts new values for the next session.

The move, the delete of the applicable plan or execute session, the todo marks, the fix turn and one `retry` event share
one transaction. The `retry` event has the data `{ origin, target, resumeExecute, from, to }` and takes the place of the
`transition` event for this move. For the origin `provisioning`, retry writes the `retry` event alone, with
`{ origin, target, resumeExecute }`, because no move takes place.

These reasons explain its rules:

- A plan or execute run can fail before its first turn. Its recorded session id then names no conversation, so retry
  deletes that session before it starts a new one. A failed review keeps its row and session history. Retry does not
  delete the review session, and the next review uses the next number from the stored review rows.
- A verify failure usually belongs to no todo. So `--resume-execute` marks every todo done and queues one fix turn that
  gets the failure. The todos do not run again.
- A refine needs feedback, and tasker can refuse a plan again. A promotion from `reviewed` and a feedback refine from
  `awaiting_work_review` also need you again, because the findings or the feedback can change. So retry runs nothing for
  the origin `refining`. It moves the task back to the state of the origin of the refine and prints a hint, and you
  decide the next step.
- A failed reopen from `accepted`, `pushed` or `in_peer_review` needs new feedback from you, so retry prints a hint
  instead of another assistant run. A pending resync can leave the branch and worktree between revisions. Retry restores
  the recorded starting HEAD before it changes the state. Retry and resume share the restore operation so both recovery
  paths follow the same rules.
- A trunk merge that failed can leave the work on the base of origin. The on-base check of `tasker task merge` finds the
  work on the base, so a second run lands the task with no second push.
- A PR merge can finish before tasker records its result. Retry uses the first status query to detect that completed
  action and prevent another request. See [Merge](#merge) for the PR operation.
- Retry reads the `merge_origin` column because the last event into `failed` says that the merge failed, but does not
  identify whether it started from `accepted` or `in_peer_review`. Only those two saved values give a retry row. NULL or
  another value makes retry refuse without a move and point to `tasker task mark-landed` for an external landing. That
  command tests the landing, unless the operator gives `--skip-landing-tests`. It accepts `accepted`, `pushed`,
  `in_peer_review`, and `failed` after a failure in `opening_pr`. A failure from `merging` does not qualify.
- A push can reach `origin` before tasker records the result. Retry calls the provider again with the stored published
  revision as the lease. If `origin` holds the current local task branch revision, the provider reports it without a
  second push.
- After a turn that pushed, `tasker task execute` moves the task to its pause first, and the push guard then fails the
  task. So the last move into `failed` comes from the pause, and retry reads the origin of the pause.
- The move and the run are two steps with the lock free between them. The next command takes the task lock itself and
  does not wait, so retry must release the lock first.
- The fix turn gets the tail of the log from tasker, not from the sandbox. The log is in the data root, outside the
  worktree, and the sandbox gives the shell only the worktree. The bound of 200 lines and 64 KiB keeps a large log out
  of the prompt.
- The tail comes only from the verify run of this failure. Some verify failures record no run, and then the latest run
  belongs to an earlier verify. Its log gives the fix turn false data, so the fix turn gets no tail.

## Resume

`tasker task resume` moves a task in `quota_blocked` or `interrupted` back to the state before the run that stopped, and
runs the same command again, except for a task that stopped in `updating_branch`. For that task, the command first
restores the worktree, and then it runs nothing. The state that the task left when the run stopped is the origin. Resume
has rows for `planning`, `executing`, `verifying`, `reviewing`, `merging`, `pushing`, `opening_pr`, `finishing` and
`updating_branch`. It also has rows for `refining` when its origin is `awaiting_plan_review`, `failed`, `reviewed` or
`awaiting_work_review`.

The origins `verifying`, `merging`, `pushing`, `opening_pr`, `finishing` and `updating_branch` work only from
`interrupted`. [The Pauses table](../../statemachine.md#pauses) gives their targets and next commands. This page does
not copy that table.

For `refining`, the refine origin picks the row, as in [Retry](#retry). For `merging`, resume reads the task's stored
`merge_origin` column. For `updating_branch`, the update origin picks the row, and the task returns to it. Resume
refuses any other origin, a missing or unsupported merge origin, and an update origin with no row.

An interruption from `opening_pr` returns the task to `pushed`, then runs `tasker task open-pr`. This lets the lookup
find a pull request that the earlier run created before it stored the PR number.

A guard in the shared move refuses a pause that the state machine cannot reach from the origin. The state machine has no
edge from the origin into that pause, so no run stopped that way. As a result, `verifying`, `merging` or `finishing` in
`quota_blocked` get the no-step error, and so does `updating_branch` in `quota_blocked`. `tasker task approve-credits`
calls the same move, so it gets the same guard. The shared move also applies the rules of the
[override options](#override-options).

The command makes all its checks before its first write, as [the intro](#the-task-commands) says. The move, the delete
of the review session and the events share one transaction. The move writes a `transition` event `{ from, to }` with the
pause as `from`. Then it writes a `resume` event `{ origin, target }`. A resume from `updating_branch` writes
`{ origin, target, head }`, with the head that the restore put the worktree back at.

These reasons explain its rules:

- A quota stop and a crash leave a session that holds the work so far. So the resumed plan or execute run continues that
  session. A todo that is `done` gets no new turn.
- A refine needs its feedback, and nobody is present at a resume. So the move into `refining` records the feedback, and
  resume runs the same refine with it.
- A review always runs in a new session. The session row of the stopped review names a conversation that the resumed
  review must not continue, so resume deletes the session of the same review number.
- A verify run has no session, so the verify runs again from the first command.
- A trunk merge that stopped can leave the work on the base of origin. The on-base check of `tasker task merge` finds
  the work on the base, so a second run lands the task with no second push.
- A PR merge can complete before tasker records the result. Resume uses the same prior-completion query as
  [Retry](#retry). The stored origin identifies the path because the pause event only names `merging`. [Merge](#merge)
  gives the reasons for the PR queries.
- A missing or unsupported `merge_origin` makes resume refuse without a recovery move. The error points to
  `tasker task mark-landed` for an external landing. That command tests the landing, unless the operator gives
  `--skip-landing-tests`. It accepts a task in `accepted`, `pushed` or `in_peer_review`, and a task in `failed` whose
  last failure came from `opening_pr`. It cannot run directly from `interrupted`.
- If publication finished before a push stopped, resume runs `tasker task push` again. If `origin` holds the current
  local task branch revision, the provider reports it without another push. Tasker records that revision.
- Each cleanup step of `tasker task finish` skips what is done, so a second run finishes the rest. The target of
  `finishing` is `landed`, also when the task came from `cleanup_failed`, because `tasker task finish` runs from
  `landed` with the same steps.
- A resume from `updating_branch` puts the worktree back at the head from before the update, and then runs nothing. The
  restore comes before the move. If the restore fails, the command stops, the task stays in `interrupted` and nothing is
  written, so `tasker task resume` can run again. The restore loses no work: `tasker task update-branch` refuses a dirty
  worktree before it starts, and no other command runs while the task is in `updating_branch`. The repo lock covers the
  restore, because the move of the branch changes the clone.
- The move and the run are two steps with the lock free between them. The next command takes the task lock itself and
  does not wait (see [The locks](#the-locks)), so resume must release the lock first.

The command has these limits:

- It does not hold the task until the reset time of a quota limit. An orchestrator decides when to resume.
- If the assistant never created the session that the next command continues, the resumed run fails. `tasker task retry`
  then starts a new session.

## Approve-credits

`tasker task approve-credits` moves a task in `awaiting_quota_approval`, or in `quota_blocked` after a stop at the
overage boundary with a known window, back to the state before the run that stopped. It records the approved quota
window and runs the same command again. The move is the move of [Resume](#resume), and this page does not copy it. The
command follows [the intro](#the-task-commands) for its checks and [The locks](#the-locks) for the task lock.
[Override options](#override-options) says when the command accepts new values for the next session. A refusal records
no approval.

The command writes the `resetsAt` of the pause record as a `credits_approved` event. This event shares the transaction
of the move. The run that follows reads it as the approved window.

These reasons explain its rules:

- An approval belongs to one task and one window. The event is on one task and holds the reset time of one window. A
  later window needs a new approval, and the last approval of the task wins.
- A subscription limit cannot be approved. Paid usage does not continue a task that stopped at the subscription limit.
  So the command refuses the stop and points to `tasker task resume`.
- A stop with no window cannot hold an approval. The approval matches a window by its reset time, and a stop with no
  reset time has none to match. So the command refuses it and points to `tasker task resume`.

The command has this limit:

- A change of `overagePolicy` between a pause and its approval is not handled. The approval stores the window of the
  pause, and the new policy reads that window as it would read any approval.

## Accept

`tasker task accept` records that a person accepts the work of a task in `awaiting_work_review`. The task goes to
`accepted`.

It holds the repo lock for the fetch, as [the locks table](data-root.md#locks-table) requires. Its checks cover the
task, the state, the moved-base guard, the worktree, the branch, the stored base revision and the fetch of `origin` with
the read of the base tip. The fetch can still move the refs of `origin` in the clone, also for a refused accept.

The write is one transaction. It appends one `accepted` event with the data `{ revision, baseTip, from, to }`, moves the
task to `accepted` and sets the column `accepted_revision` to the revision. The `accepted` event takes the place of the
`transition` event for this move. [The `tasks` table](data-root.md#tasks-table) describes the column.

These reasons explain its rules:

- The base check runs here and not at the landing. As a result, a base that moved while the task waited in review shows
  before a person lands it.
- The moved-base guard refuses a task whose parent landed. The branch of a landed parent is no base to judge the work
  against (see [Stacked task](workspaces.md#stacked-task)).
- Accept records the decision to approve the reviewed tree. Publication with `tasker task push` and landing with
  `tasker task merge` or `tasker task mark-landed` stay separate decisions.

The base can move after the check of `tasker task accept`. Then `tasker task merge` fails, and nothing moves on
`origin`.

## Reopen

`tasker task reopen <issue> <feedback>` starts a new plan from work in `accepted`, `pushed` or `in_peer_review`. It
requires a stored base, a clean worktree on the task branch, the latest complete plan revision and its recorded plan
session. The landed-parent guard must pass. It resyncs the worktree to the tip of the stored base before it continues
that session with the exact feedback. The new complete plan revision is unapproved and waits in `awaiting_plan_review`.

Resync before the new plan keeps the plan on the current base. A full approval and review cycle follows acceptance
because the work changes. Publication and PR records stay for later explicit commands.

Reopen keeps `accepted_revision` and `published_revision`. The new revision must be approved, executed, verified and
accepted before a later push or other publication. Reopen does not push, open a PR, merge or import comments.

If a reopen stops in `quota_blocked` or `interrupted`, `resume` or eligible `approve-credits` uses the same move that
resumes other pauses. Before that move, it restores the saved start head when resync did not finish. It clears the
recovery head in the transaction that returns the task to `accepted`, `pushed` or `in_peer_review`. Then it runs reopen
again with the feedback recorded when the first run started. If the restore fails, the task stays paused with the
recovery head, and no assistant starts. The repo lock covers the restore, and the caller releases it before the repeated
reopen takes its locks.

See [Retry](#retry) for recovery after a failed reopen.

## Open PR

`tasker task open-pr` connects a published task to external review. Its base rule opens the PR against the stored task
base, because a stacked task and a task on an epic branch need a PR on their own base. The moved-base guard runs right
after the check of the state, because the branch of a landed parent is no base for a PR (see
[Stacked task](workspaces.md#stacked-task)).

Lookup precedes creation so recovery adopts a PR that tasker created before its record failed.

`tasker task open-pr` creates a draft PR when the run has `--draft` or when `forge.draftPr` is true. An adopted PR keeps
its own draft state, and tasker changes no draft flag on it. `tasker task merge` takes a draft PR out of draft before it
merges, as [the landing reference](../../../skills/tasker/references/landing.md#recorded-pr) says.

The PR number and state share one transaction so `in_peer_review` always has its PR record. See
[the tasks table](data-root.md#tasks-table) for storage rules.

After that transaction, `tasker task open-pr` makes the optional review write from `issueTracker.reviewLabel` (`github`)
or `issueTracker.reviewStatus` (`jira`). A push that moves the task to `in_peer_review` makes the same write. After a
successful GitHub review-label add, tasker removes the in-progress marker when `updateOnStart` is true,
`inProgressLabel` is set and the task has `tracker_marked` set. The clear uses the same rule as the abort: a task
removes only the marker that it added. It skips the clear when the label names match, including a case-only difference,
because GitHub treats those names as equal. The add must pass first because the marker protects the issue against a
second start. A passed clear sets `tracker_marked` to 0, so a later abort leaves the label alone. A failed clear keeps
`tracker_marked` at 1. Jira makes no clear call. A failed review write or marker removal warns. It does not undo the PR
record or the move to `in_peer_review`. A failed add keeps the marker, while a failed clear can leave both labels.
`tasker task open-pr` and `tasker task push` still exit with code 0 after either tracker write fails.

The [landing reference](../../../skills/tasker/references/landing.md#tasker-task-open-pr) gives the state path, output,
failures and publication cycle.

## Merge

`tasker task merge` selects a path from the task state. In `accepted`, it lands the work on the base branch of `origin`.
In `in_peer_review`, it merges the recorded PR. Both paths go through `merging` to `landed`. The paths use separate
functions because their operations differ.

### Trunk path

For the trunk path, checks cover the task, the state, the landing guard, the branch, the stored base, the tip of the
branch and the repo lock. The tip check compares the exact ref `refs/heads/<branch>` of the clone with the accepted
revision of the task. [Landing commands](../../../skills/tasker/references/landing.md#tasker-task-merge) gives its
errors.

After the checks, the command takes the repo lock and moves the task to `merging`. Then it fetches `origin` and reads
the tip of the task branch and the tip of the base. If the base does not contain the work, the command pushes it with
[the land operation of the version control provider](version-control.md#land).

The last write is one transaction that appends one `landed` event with the data `{ revision, base, pushed, from, to }`
and moves the task to `landed`. The `landed` event takes the place of the `transition` event for this move. If a step
fails after the move to `merging`, the task goes to `failed` with `merging failed: <reason>`. `tasker task merge` does
not wait for CI.

These reasons explain its rules:

- The landing guard runs right after the check of the state, before the other checks. A stacked task lands only after
  each parent in its chain landed and the task moved, so the work lands on the base of the first task (see
  [Stacked task](workspaces.md#stacked-task)). A stacked task has a local base, so the guard also comes before the error
  for a local base.
- The compare of the tip with the accepted revision: the review and the accept cover one tree, and the land must cover
  the same tree. A commit that reaches the branch after the accept has no review.
- The second compare: no lock covers a commit in the worktree. A commit can reach the branch during the fetch. The
  command compares again with the revision that it reads after the fetch, and it lands only the accepted revision. A
  failed second compare moves the task to `failed`, as any step after the move to `merging` does.
- `tasker task merge` runs no check of its own before the push for the base. The land fails before the push when the
  revision does not build on the tip of the base on origin. The lease refuses the push when the base moves after the
  read. In both cases nothing moves on origin. [version-control.md](version-control.md#land) gives the mechanism.
- The on-base check runs first, so a second run after a crash lands with no second push. The check reads the clone, so a
  missing worktree cannot cause a second push.
- The repo lock covers the fetch and the push, because both change the refs of the clone.
  [The locks table](data-root.md#locks-table) requires it.
- The command takes the repo lock before the move to `merging`, so a busy lock changes no state.

### PR path

For the PR path, the merge request uses the published revision as its expected head. This ties the request to the
revision that was published for review and makes the forge refuse a changed PR head. Tasker checks the PR status before
the request and again after it.

The first query avoids a duplicate request when a previous merge completed before tasker recorded the result. The second
query separates a completed merge from a request that is still waiting in the forge queue. Tasker records `landed` only
after the forge confirms completion. It does not wait for the queue. See the
[landing reference](../../../skills/tasker/references/landing.md#tasker-task-merge) for the exact guards, errors and
output.

## Push

Publication and landing are separate decisions after acceptance. `tasker task push` publishes the accepted task branch
to `origin`. The task goes through `pushing` to `pushed`. It does not land the work on the base branch. If the task has
a recorded PR and the forge reports it as open on the task branch and base, push then moves the task to
`in_peer_review`.

Before it writes, the command compares the exact local task branch tip with the revision that `tasker task accept`
stored. Then it publishes only the task branch. Publication does not need the base branch, an assistant or a forge.

The push already updates the open PR, so an extra `tasker task open-pr` step adds nothing. The PR step of push uses the
base rule and the review write of `tasker task open-pr`. A failed check or a forge error leaves the task in `pushed`.

The review and the accept cover one tree. The push covers the same tree.

These reasons explain its rules:

- A commit after the accept has no review. The command publishes only the accepted revision.
- The provider uses the last published revision as a lease for an update. If `origin` holds the current local task
  branch revision, it reports that result without another push. This lets retry record a push that reached `origin`
  before a store write failed.
- The stored published revision, the move to `pushed` and the `published` event share one transaction. Later runs read
  the revision from the task row.
- If a task has a PR record, publication must preserve it.

If a step fails after the task enters `pushing`, the task goes to `failed`. Retry returns it to `accepted` and runs
`tasker task push` again. A crash during the push leaves the task in `pushing` with a run marker. The dead-run step
moves it to `interrupted`. Resume returns it to `accepted` and runs `tasker task push` again. The provider checks the
remote first. If the remote already has the revision, tasker records it without another push.

## Mark landed

`tasker task mark-landed` moves work that landed outside tasker to `landed`. It accepts `accepted`, `pushed` and
`in_peer_review`. It also accepts a task in `failed` whose last failure came from `opening_pr`. Only `tasker task show`
lists `mark-landed` for this failure origin.

The command checks the task and its state under the task lock. Then git must find the work of the task on its base,
unless the operator gives `--skip-landing-tests`. The command makes no forge query and does not read the metadata of a
parent.

One transaction appends one `marked_landed` event with `{ from, to: "landed" }` and moves the task to `landed`. For a
task in `failed` whose last failure came from `opening_pr`, `from` is `failed`. The event records the source state of
the task and takes the place of the generic `transition` event for the move.

### Reasons for the landing tests

One test that passes is enough, because each test finds a landing that the others can miss:

- The base holds the task tip: a merge commit or a fast-forward.
- The base holds the patch of each task commit, apart from merge commits: a rebase merge.
- A merge of the task changes nothing on the base: the same result through other commits.
- One commit of the base holds the patch of the whole task: a squash merge.

A test with a git error does not stop the others, because another test can still find the work. A refusal names each
different git error. [Git facts of the landing tests](workspaces.md#git-facts-of-the-landing-tests) gives the meaning of
the git output and the reasons for the flags.

A local base `refs/heads/<x>` has two tips: the local branch, and `<x>` on `origin`. The reason: `tasker task open-pr`
opens the PR against `<x>` on `origin`, and a merge there does not move the local branch. One missing tip is no error.

The tests run in the order of the list above. Each test runs for every tip before the next test starts. The patch test
of the whole task comes last, because it reads the full log of the base since the merge base.

The lock of the clone covers the fetch and the tests, because the fetch changes refs and a test can write objects. The
lock is free again before the move of the task.

### Limits of the landing tests

- A test can pass after a later revert of the work on the base.
- If a later commit on the base changes the lines of the task, it is possible that no test finds work that landed.
- A patch ID ignores whitespace. If the base got a patch that differs only in whitespace, the work counts as landed.
- A base with many commits after the merge base makes the patch test of the whole task slow. The lock of the clone stays
  busy for that time. This test runs only when no other test passes for any tip.
- `git cherry` leaves out merge commits. A change that only a merge commit of the task branch holds does not show in
  that test. So the command can say that the work landed although that change is not on the base branch.
- Each test needs the tip of the task branch on the machine.
- The tests read only the stored base. If the PR merged into another branch, the command can refuse work that landed. An
  example is a stacked task whose PR got a new base on the forge after its parent landed. The option
  `--skip-landing-tests` covers this case.
- The tests assume that a task changes only text files, such as code.

The option `--skip-landing-tests` is for work that landed but that the tests cannot find or cannot test. The command
then records the word of the operator as given. It makes no git query, takes no lock of the clone and does not read the
branch or the base of the task.

## Update branch

`tasker task update-branch` brings the task branch current with its copy on origin and brings the worktree of the task
up to date with its base branch. The task goes through `updating_branch` and then to its origin state or to the target
of the demotion table in [the state machine](../../statemachine.md#update-branch).

These reasons explain its rules:

- A failed push can publish the task branch before tasker records its revision. Retry must record that publication
  result before an update changes the task branch.
- The order of the steps: the command makes all its checks before any write, so a refused command changes nothing. The
  command takes the repo lock before the move to `updating_branch`, so a busy lock changes no state.
- The locks: the task lock does not wait, as [The locks](#the-locks) says. The repo lock waits, because the fetch and
  the move of the branch change the clone. [The locks table](data-root.md#locks-table) requires it.
- The `transition` event into `updating_branch` is `{ head, from, to }`. The `head` is a commit id of the task branch:
  the head before any step of the update. It has the same form as `before.head` of the `branch_updated` event.
  `tasker task resume` reads it.
- Without `--base`, the `base` event is `{ base, revision, source: "update" }`. The command writes it only when the head
  moved. The `revision` is the stored base revision, a ref. With `--base`, it writes
  `{ base, revision, source: "explicit" }` before sync, also when the head does not move. After the parent landed, the
  command writes the event with source `parent` and `baseOf`: the issue key of the end task of the walk.
- The synced base tip of a stacked task: the replay is the `rebase` form of the move of a stacked task. It replays the
  commits after the synced base tip of the task onto the new tip. If the head does not build on the synced base tip, or
  the task has none, it replays the commits after the merge base of the task branch and the new tip, and it writes a
  note on stderr. The base is a name, because a move reads the current tip of the base. The synced base tip is a commit
  id, because the replay needs the commit that the task branch builds on. The commits of the parent as they landed
  passed review and were accepted, and the replay keeps them. A replay of the old commits of the parent can stop on a
  conflict.

  The replay can also start after a merge base that is newer than the synced base tip, with a note on stderr. After a
  hand rebase, the head can build on a newer tip. A replay after the synced base tip then takes commits of other
  tickets.

- The strategy of a stacked task: the strategy applies to every task, so it also picks the move of a stacked task. A
  move under `merge` prints a
  [note](../../../skills/tasker/references/keeping-current.md#the-base-step-of-a-stacked-task) on stderr for a task that
  had a parent when the command started. A merge puts the commits of the parent in the history of the task branch, and a
  later replay under `rebase` can still take them.
- The base change after the parent landed: the command walks up the chain of landed parents, from the parent while the
  next parent has landed. The task where the walk stops is the end task. The command switches the base to the base of
  the end task, also when the head does not move. The task must not end on the branch of a parent that landed too,
  because `tasker task finish` can delete that branch. The same store write sets the column `parent_task_id` to the
  parent of the end task, or to NULL when the end task has no parent. The command changes the column in no other case
  (see [Stacked task](workspaces.md#stacked-task)).

  If the task records a PR, the forge step then changes the base of the PR to the new base. The walk stores the base in
  the same write as the move. The PR base changes only after that write, so a failed run changes no PR.

- The `branch_updated` event takes the place of the `transition` event for the move out of `updating_branch`. The `base`
  event, the `branch_updated` event, the move and the writes of the demotion table share one transaction.
- The order of the sync step and the base step: the sync step comes first, so that the base step runs on the new local
  tip.
- With `--base`, the forge step runs after tasker stores the new base and before the sync step. The reason: the stored
  base and the PR base change in one run. If a later step fails, they still change in one run. A failed forge step does
  not fail the command. The reason: the stored base is already new, and the user can fix the PR by hand.

  The walk runs the forge step after the move. The two orders differ because a run with `--base` stores the base before
  the sync step, and the walk stores it in the same write as the move.

- The compare by patch for diverged tips: the command compares the patches of the two sides, because a rebase rewrites
  each commit. As a result, a branch that someone pushed and then rebased does not count as local work at risk.
- A merge commit on the remote side always counts as a commit only on origin: it has no one patch, and it can carry a
  conflict resolution that someone pushed.
- A merge commit on the local side never counts as local work at risk: it is a merge of the base under `merge`, and the
  base step makes it again.
- The move by itself: when origin has a commit only on origin and no local work is at risk, the command moves the branch
  to the remote tip without `--take-remote`, because the move drops no local work.
- The note case: the tips have diverged, with no commit only on origin and local work at risk. In this case, the command
  moves nothing, prints a note and exits with 0. This case is not a failure. `origin` holds no commit that the local
  side lacks, so no commit of `origin` is at risk, and the base step still runs. A refine of a pushed task can replay
  the pushed commits with no change and add new commits. Each such refine puts the branch in this case. If this case is
  a failure, each such update stops until the user rewrites `origin` by hand, for no gain. The next `tasker task push`
  publishes the branch again with its lease. On 2026-10-18, the user chose the exit code 0 with the note.
- `--take-remote` acts only on a divergence: in each other case, a fast-forward or no move is already right, so the flag
  has nothing to take and cannot drop local work there.
- The clean worktree for `--take-remote`: the take drops the local commits that the remote tip does not hold. The
  refusal of a dirty worktree before `updating_branch` makes sure that the take drops no uncommitted change.
- The undo of the sync move: a failed base step also moves the branch and the worktree back to the local tip from before
  the sync step, so that a failed update changes nothing.
- The head of the last move: a rebase rewrites each commit, so the new head does not reach the old head. Only the stored
  head names the commit that the undo goes back to.
- The demotion of an undo: when undo moves the head, the old approval or the old verify result no longer describes the
  tree. A base-only undo does not move the head.
- The base of an undo: after a run with `--base`, undo restores the old base and parent with the head and synced base
  tip. A base-only run also gets an undo record. An undo stores the reverse values, so a second undo returns to the
  explicit base and parent. A run without `--base`, or an old row with NULL base values, keeps the base and parent.
- The synced base tip of an undo: the undo puts the old tip back, because the head builds on that tip. The next replay
  of a stacked task starts after that tip, so it replays only the commits of the task.
- A failed sync after `--base` resolves: the task keeps the new base and parent. The undo record has the start head in
  both head fields, and it keeps the old and new base and parent values.
- The demotion: when the head moved, the old approval or the old verify result no longer describes the tree.
- The demotion of a head that is not the accepted revision: a task in `accepted`, or a task that failed in `merging`,
  goes to `executed` when its head is not the accepted revision, also when the command moved nothing. A commit that
  reaches the branch after the accept moves no base and no copy on origin. Without this demotion, `tasker task merge`
  refuses the tip again and again with an error that names `tasker task update-branch`, and that command does not help.
  This demotion does not change `moved`, because `moved` also decides the `base` event, and the head did not move.
- The restore rule: the task goes back to its origin state when three facts hold. The head is the head of the start, the
  worktree is on the task branch, and the worktree is clean. Otherwise the task goes to `failed`.
- The missing retry row: `tasker task retry` has no row for a task that failed in `updating_branch`. The error of a
  failed restore names the git commands that put the worktree back. After that, `tasker task update-branch` runs from
  `failed`, or `tasker task abort` ends the task.

## Finish

`tasker task finish` cleans up a task in `landed` or `cleanup_failed`. It enters `finishing` before cleanup.

Local cleanup runs first. If it fails, the remote branch stays available for recovery. Finish removes the remote branch
before it updates the tracker, so a moved branch gets a decision before the issue closes. The remote delete uses a lease
on the stored published revision.

A moved revision can hold unpublished work, so finish stops and asks the user to resolve or remove the remote branch
before another run. Another deletion error, including a failed read, does not prove that the revision changed. Finish
records a warning and continues. The task can reach `finished` while its remote branch remains on `origin`.

If `issueTracker.updateOnFinish` is `true`, finish marks the issue done after remote cleanup. The `tracker_update` event
comes before the `finished` event. [The tracker writes](#the-tracker-writes) gives the reason. When
`issueTracker.updateOnFinish` is `true` and `board.done` is set, the card move at finish uses `board_done`. It follows
the done write and comes before the `finished` event.

The completion event, task state and run marker change in one transaction. This prevents a `finished` state without its
event or a cleared marker without a completed record. If this write fails, finish moves the task to `cleanup_failed` and
reports the cleanup results and the failed record. When remote deletion failed, the error names that failure and its
reason. It does not say that external cleanup succeeded. A local cleanup failure also moves the task to `cleanup_failed`
and prints an error that starts with `finishing failed:`.

These links give the rules that finish follows:

- The command makes its checks before its first write, as the [intro](#the-task-commands) says.
- The task lock does not wait, and the repo lock waits. [The locks](#the-locks) gives both rules.
- Each cleanup step skips resources that are already gone, so a second run can finish after a remote delete or a crash.
  [Abort](#abort) gives the local cleanup rule.
- The worktree goes before the branch, for the reason in [Abort](#abort).
- The command takes the repo lock before the move to `finishing`, for the reason in [Merge](#merge).

A cleanup that stops goes to `cleanup_failed` and not to `failed`. The verify run passed and the work landed, so the
failure says nothing about them.
