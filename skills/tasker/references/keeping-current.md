---
name: keeping-current
description: Load this reference when you need to update a task branch.
---

# Keeping current

This command brings the task branch current with its copy on origin and brings the worktree of the task up to date with
its base branch. [Shared errors](../SKILL.md#shared-errors) lists the errors that many commands share.
[The Update branch section of docs/statemachine.md](../../../docs/statemachine.md#update-branch) gives the states.

## `tasker task update-branch`

Brings the task branch current with its copy on origin and brings the worktree of the task up to date with its base
branch: `tasker task update-branch <issue> [--base <branch>] [--strategy rebase|merge] [--take-remote] [--undo]`. The
task goes through the state `updating_branch`. The command accepts a task in `workspace_ready`, `awaiting_plan_review`,
`approved`, `executed`, `awaiting_work_review`, `reviewed`, `accepted`, `pushed`, `in_peer_review`, `cleanup_failed` or
`failed`.

The strategy is the value of `--strategy`. If the option is absent, the strategy is `updateBranchStrategy` of the repo,
which is `rebase` by default. The option overrides `updateBranchStrategy` for one run.

With `--base`, the command resolves only that branch before it enters `updating_branch`. A failed resolve writes no task
state, base, parent or event. After a successful resolve, the command stores the new base and runs
[the forge step](#the-forge-step). The command then fetches `origin`, runs the sync step and runs the base step on the
new local tip.

### The forge step

The forge step runs only when the task records a PR number. It asks the forge of the repo to change the base of the
recorded PR to the target branch. The target branch is the new stored base, as a branch name on `origin`. A stored base
`<x>` gives `<x>`, and a stored base `refs/heads/<x>` gives `<x>`. The step does not create, close, reopen or merge a
PR.

With `--base`, the step runs when the resolve succeeds. It runs right after tasker stores the new base and before the
sync step. With no `--base`, the step runs after the parent landed, when the command makes
[the walk](#the-base-step-of-a-stacked-task). It runs right after the write that stores the new base and the new parent,
also when the head does not move. If the sync step, the base step or that write fails, the run makes no forge call.

If the forge changes the base, the command prints `changed the base of PR #<number> to <target branch>` on stdout. If a
later step of a run with `--base` fails, the command prints this line on stderr, before its error.

If the forge step cannot change the base, the command prints this note on stderr:

```text
note: tasker could not change the base of PR #<number> to <target branch>: <reason>; the operator must change it on the forge
```

`<reason>` is the error text of the failure. The choice of the forge provider fails when the repo has no forge
configuration. The forge call can fail, for example when the new base has no branch on `origin`. The note changes no
exit code and no task state. In the note, `operator` means the user who runs the tasker commands. After a walk, a later
run makes no walk and no forge call, so the operator must change a refused base on the forge.

### The sync step

The sync step compares two tips. The local tip is the head of the task branch in the clone. The remote tip is the copy
of the task branch on `origin` that the fetch wrote. When the local tip is an ancestor of the remote tip, the step moves
the task branch to the remote tip by a fast-forward. For tips that have diverged, the step compares the patches of the
two sides, because a rebase rewrites each commit. As a result, a branch that someone pushed and then rebased does not
count as local work at risk.

Neither tip contains the other when the tips have diverged. These terms apply to a divergence:

- The remote side is the commits that only the remote tip reaches.
- The local side is the commits that only the local tip reaches.
- The same patch is the same git patch id, as
  [the patch check](../../../docs/dev/task-subagent/rebase-conflicts.md#the-patch-check) describes.
- A commit only on origin is a remote-side commit with no same-patch commit on the local side. A remote-side merge
  commit always counts as one.
- Local work at risk is a local-side commit that is not a merge commit, has no same-patch commit on the remote side, and
  that the base tip does not reach. A local-side merge commit never counts.

| Case                                                                            | Without `--take-remote`                                                                                                                  | With `--take-remote`                                     |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| The remote tip is absent                                                        | Nothing moves. The note `note: origin/<task branch> does not exist; nothing to sync from` goes to stderr.                                | The same as without the option.                          |
| The two tips are equal                                                          | Nothing moves.                                                                                                                           | Nothing moves.                                           |
| The local tip is an ancestor of the remote tip                                  | The task branch and the worktree move to the remote tip by a fast-forward.                                                               | The same as without the option.                          |
| The remote tip is an ancestor of the local tip                                  | Nothing moves.                                                                                                                           | Nothing moves.                                           |
| The tips have diverged, with no commit only on origin and no local work at risk | Nothing moves.                                                                                                                           | The task branch and the worktree move to the remote tip. |
| The tips have diverged, with a commit only on origin and no local work at risk  | The task branch and the worktree move to the remote tip.                                                                                 | The task branch and the worktree move to the remote tip. |
| The tips have diverged, with no commit only on origin and local work at risk    | Nothing moves. The note `note: <task branch> and origin/<task branch> have diverged; reconcile the two branches by hand` goes to stderr. | The task branch and the worktree move to the remote tip. |
| The tips have diverged, with a commit only on origin and local work at risk     | Nothing moves. The command fails with the at-risk error.                                                                                 | The task branch and the worktree move to the remote tip. |

The at-risk error comes when the tips have diverged, local work is at risk, a commit is only on origin, and you do not
use `--take-remote`. The error lists each commit at risk, oldest first, with the first 7 characters of its hash and its
subject:

```
<task branch> and origin/<task branch> have diverged, and origin/<task branch> has no copy of these commits:
<short hash> <subject>
run tasker task update-branch <issue key> --take-remote to take origin/<task branch> and drop them
```

The rule of a failure after the move applies as it is: the task goes back to its origin state, with the `branch_updated`
event with `error`.

`--take-remote` acts only on a divergence. In each other case, a fast-forward or no move is already right, so the flag
has nothing to take. When the flag moves the task branch, it drops the local commits that the remote tip does not hold.
The command refuses a worktree with uncommitted changes before the move to `updating_branch`. As a result, the take
drops no uncommitted change.

The compare by patch has limits. The message, the author and whitespace do not count. A commit that differs from its
copy only in these is the same patch.

A task that nobody pushed gets the note on each run.

### The base step

The base step reads the tip of the base. If the task branch contains the tip, the head does not move. If not, the
command moves the worktree onto the tip with a fast-forward, a rebase or a merge. A conflict restores the worktree to
its start.

If the base step fails after a move of the sync step, the command also moves the task branch and the worktree back to
the local tip from before the sync step. Without `--base`, a failed update changes nothing. After `--base` resolves, the
new base, parent and undo record stay stored when a later step fails.

The `branch_updated` event has the key `sync`. Its value is `absent`, `none`, `fast-forward` or `take-remote`.
`before.head` is the local tip before the sync step. `before.syncedBaseTip` and `after.syncedBaseTip` are the synced
base tip of the task before and after the command. The synced base tip is the base tip that the task branch was last
built on. The key `how` has the value `undo` for an undo.

After the parent landed, the event of a successful run also has `landedParents`: the issue keys of each landed parent on
the walk, the direct parent first.

When the sync step or the base step moves the head without `--base`, the command writes a `base` event
`{ base, revision, source: "update" }`. The `base` is the stored base. The `revision` is the stored base revision, a
ref, for example `refs/remotes/origin/main`. The command writes no such event when the head does not move. A task whose
parent landed is the exception: [The base step of a stacked task](#the-base-step-of-a-stacked-task) gives its `base`
event. With `--base`, the command writes `{ base, revision, source: "explicit" }` before sync, even when the head does
not move.

On success, the command prints these lines on stdout:

- `changed the base of PR #<number> to <target branch>` first, only when [the forge step](#the-forge-step) changed the
  base of the PR.
- `synced <task branch> from origin/<task branch> at <remote tip> by <sync>` only when the sync step moved the head. The
  value of `<sync>` is `fast-forward` or `take-remote`.
- `<issue key> is current with <base> at <base tip>; nothing moved` when the base step did not move the head. The line
  describes only the base step.
- `moved <issue key> onto <base> at <base tip> by <how>: <head before> to <head after>` when the base step moved the
  head. `<head before>` is the head at the start of the base step. The value of `<how>` is `fast-forward`, `rebase` or
  `merge`.
- `demoted <issue key> from <origin> to <target>` only when the target differs from the origin state.
- `previous HEAD was <head before>; run tasker task update-branch <issue key> --undo to restore it` after a run without
  `--base` that moved the head, and after each run with `--base`. This includes an undo of an explicit-base record.
  `<head before>` is the head before the run.
- `the plan is stale; run tasker task refine <issue key> before tasker task approve` only when the head moved and the
  task stays in `awaiting_plan_review`.
- `state: <state>`.
- The commands of that state as the last lines, in the form of `tasker task show`. A state with a primary command gets
  `next: tasker task <primary command> <issue key>` and `also: <the other commands>`. A state with no primary command
  gets `commands: <all commands>`.

When the head moved and the task stays in `failed`, the command also writes the warning
`warning: tasker task retry runs the old session and plan against the moved tree` on stderr.

### The base step of a stacked task

A stacked task is a task with a stored parent. `tasker task start` stores the parent with the base. For a base
`refs/heads/<x>`, the parent is the newest task of the same repo whose branch is `<x>`. The state of that task is not
`cancelled` or `finished`. The parent has landed when its task is in `landed`, `finishing`, `cleanup_failed` or
`finished`.

A stacked task whose parent landed must move first. `tasker task merge`, `tasker task refine`, `tasker task execute`,
`tasker task verify`, `tasker task review`, `tasker task accept` and `tasker task open-pr` refuse it with
`the parent <parent key> of <issue key> has landed; run tasker task update-branch <issue key> to move the task onto <base that the walk ends on> first`.
These commands print the loop error or the local-base error of [Errors](#errors) when the walk fails. A cancelled parent
stops `tasker task merge`. For trunk merge, its error is
`the parent <parent key> of <issue key> is cancelled; <issue key> cannot land on it`. For the PR error, see
[Merge a pull request](landing.md#tasker-task-merge).

The new tip depends on the parent:

- While the parent is in flight, the new tip is the tip of `refs/heads/<parent branch>`.
- After the parent landed, the command makes the walk. The walk starts at the parent and goes up to each parent that
  landed too. The task where it stops is the end task. The new tip is the tip of the base that the walk ends on, on
  `origin`, read after the fetch. The task is then no longer stacked, or it stays stacked on the parent of the end task
  when that parent has not landed.

The strategy picks the move.

Under `rebase`, the command replays the commits of the task branch after the synced base tip of the task onto the new
tip, with a rebase. This holds for both new tips: the branch of the parent in flight, and the base that the walk ends on
after the parent landed. The `how` is `rebase`. On success, the command prints
`replayed the commits of <issue key> after the synced base tip <synced base tip>` on stdout, right after the `moved`
line. A commit that git cannot replay is an ordinary rebase conflict, and the rule of a failure after the move applies
as it is.

The replay can also start after the merge base of the task branch and the new tip. It prints no `replayed` line then. It
writes one of these notes on stderr before the rebase:

- `note: the synced base tip <synced base tip> of <issue key> is not an ancestor of HEAD; tasker replays the commits after the merge base <merge base>`
  when the head does not build on the synced base tip.
- `note: tasker could not check the synced base tip <synced base tip> of <issue key> (git exit code <exit code>); tasker replays the commits after the merge base <merge base>`
  when git cannot make the check.
- `note: <issue key> has no synced base tip; tasker replays the commits after the merge base <merge base>` when the task
  has no synced base tip.
- `note: the merge base <merge base> of <issue key> is newer than the synced base tip <synced base tip>; tasker replays the commits after the merge base <merge base>`
  when the merge base is newer than the synced base tip.

Under `merge`, the command makes a fast-forward when the head is an ancestor of the new tip, and the `how` is
`fast-forward`. Otherwise it merges the new tip into the task branch, and the `how` is `merge`. If the task has a parent
when the command starts, a `merge` move writes
`note: tasker merged <base> into <issue key>, so the commits of the parent are now in its history; use --strategy rebase for a stacked task that has no merge move yet`
on stderr after each note of the sync step. The `<base>` is `refs/heads/<parent branch>` while the parent is in flight,
and the base that the walk ends on after the parent landed.

If the task branch already contains the new tip, nothing moves: the head and the worktree stay as they are.

The `revision` of each `base` event is a ref, never a commit id:

- While the parent is in flight, a move writes
  `{ base: "refs/heads/<parent branch>", revision: "refs/heads/<parent branch>", source: "update" }`. The command writes
  no `base` event when nothing moved and the run has no `--base`.
- With `--base`, the command writes `{ base, revision, source: "explicit" }` before sync, also when the head does not
  move. It stores the matching active task as the parent, or NULL when no task matches.
- After the parent landed, the command always writes
  `{ base: <base that the walk ends on>, revision: <base revision of that base>, source: "parent", baseOf: <end task key> }`,
  also when the head does not move. The task row gets the new base and the new parent, or no parent. The `revision` is a
  ref such as `refs/remotes/origin/main`.

After the parent landed, the command prints `<issue key> is no longer stacked on <parent key>` when the task has no
parent after the walk. The line names the direct parent. When the task stays stacked, the command prints
`<issue key> is now stacked on <new parent key>` in its place. The line comes after the current line or the moved line
and before the demoted line.

If the task records a PR, the command then runs [the forge step](#the-forge-step) with the base that the walk ends on.

A later run of a task with no parent uses the plain base step with the new base. A task that stays stacked uses the base
step of a stacked task. The stale-plan rule applies only when the head moved. The demotion applies when the head moved
and in the one case that [The state after the command](#the-state-after-the-command) gives.

### The state after the command

A move of the sync step counts as a moved head. If the head did not move, the task goes back to its origin state. One
exception: a task in `accepted`, or a task that failed in `merging`, whose head is not the accepted revision goes to
`executed`, also when the head did not move. [The state machine](../../../docs/statemachine.md#update-branch) gives the
reason. If the head moved, the old approval or the old verify result no longer describes the tree, so the task goes to
the target of this table:

| Origin state                                                                         | Target                 |
| ------------------------------------------------------------------------------------ | ---------------------- |
| `approved`                                                                           | `awaiting_plan_review` |
| `awaiting_work_review`, `reviewed`, `accepted`, `pushed`, `in_peer_review`           | `executed`             |
| `failed`, when the task failed in `reviewing`, `accepted`, `opening_pr` or `merging` | `executed`             |
| Each other origin state                                                              | The origin state       |

For the origin `approved`, the command clears the approval of the pinned plan revision. It writes no `unapproved` event.

After a move of the head, also a move of the sync step, `tasker task approve` refuses a plan that is older than the
move. The error is
`the plan v<N> of <issue key> is older than the last move of the worktree; run tasker task refine <issue key> "<feedback>" first`.

### Undo the last update

`tasker task update-branch <issue> --undo` puts the task branch and the worktree back at the head from before the last
run that moved the head. It also puts the synced base tip back. After a run with `--base`, it restores the old base and
parent too. A base-only run with `--base` can be undone. The command reads these values from the task row. It fetches
nothing and runs no sync step and no base step.

The command makes these checks, in this order, before it moves anything:

1. The task is in a state that the command accepts.
2. The task did not fail in `pushing`. If it did, the command refuses with the error below.
3. The worktree is clean.
4. The task has a stored move. If not, the error is `nothing to undo for <issue key>`.
5. `HEAD` and the task branch both name the head that the last run left. If not, the command stops with an error and
   undoes nothing.

The `HEAD` error is
`the worktree of <issue key> moved since the last update (HEAD <head>, branch <branch tip>, last update <head of the last run>); nothing undone`.
A failed read of `HEAD` or of the branch stops the command with the error of the read.

When undo restores a different head, it counts as a head move. The demotion table and the stale-plan rule then apply. A
base-only undo does not count as a head move. An undo record from `--base` restores the saved base and parent. It stores
the reverse values, so a second `--undo` goes back again. A record from a run without `--base`, or an old row with NULL
base values, keeps the base and parent. When the base changes, undo writes a `base` event with `source: "undo"`. Each
undo writes a `branch_updated` event with `how: "undo"` and `sync: "none"`.

On success, the command prints these lines on stdout:

- `undid the last update of <issue key>: <head before the undo> back to <head after the undo>`.
- `demoted <issue key> from <origin> to <target>` only when the target differs from the origin state.
- `the plan is stale; run tasker task refine <issue key> before tasker task approve` only when the task stays in
  `awaiting_plan_review`.
- `state: <state>`, then the commands of that state, as for a plain run.

The command prints no `previous HEAD was` line after an undo of a record without base values. It prints the hint after
an undo of a record from `--base`, so a second undo is available.

If the move fails, the restore rule of a plain run applies. The worktree goes back to the head from before the undo, and
the task goes back to its origin state. The stored undo values stay as they were. The same holds when the last write
fails.

These cases are out of scope:

- A move that `tasker task update-branch` did not make.
- The run that unstacked the task after its parent landed, or moved it onto a new parent.
- The next plain run after an undo of a sync move.

### Errors

The command stops with exit code 1 and prints the error on stderr in these cases. In each case, the task keeps its state
and nothing is written. The shared errors of no task, of [the wrong state](../SKILL.md#shared-errors), of the task lock
and of the clone lock belong to this group:

- The task has no branch, no worktree or no base.
- The task failed in `pushing`. The error is
  `the task of <issue key> failed in pushing; run tasker task retry <issue key> first, so that tasker records what the push published`.
  Run `tasker task retry <issue key>` to record the result of the push.
- The value of `--strategy` is not `rebase` or `merge`. The error is `--strategy must be rebase or merge: <value>`.
- The options are `--undo` with `--base`, `--strategy` or `--take-remote`. With `--base`, the error is
  `--undo cannot be combined with --base, --strategy or --take-remote`. Without `--base`, the error is
  `--undo cannot be combined with --strategy or --take-remote`.
- The explicit base does not exist. The error is `the base branch does not exist: <base> (from --base)`.
- The option `--undo` finds no stored move or a moved worktree. [Undo the last update](#undo-the-last-update) gives the
  errors.
- The chain of parents has a loop. This is the loop error. The error is
  `the chain of parents of <issue key> has a loop at <issue key of that task>; nothing moved`.
- The end task of the walk has a local base and no parent. This is the local-base error. The error is
  `the base <base> of <end task key> is a local branch with no parent task; nothing moved`.
- The worktree has uncommitted changes. The error has the line `the worktree has uncommitted changes: <path>`, then one
  line for each change, and the last line `tasker task update-branch needs a clean worktree`.

When a step fails after the move to `updating_branch`, the command prints the error on stderr and stops with exit
code 1. The step can be the fetch, the sync step, the move of the branch, a conflict, a failed restore or a failed
write. Local work at risk next to a commit only on origin in a divergence is one such failure. A conflict message names
each path in conflict. A failed restore names the git commands that put the worktree back. The state after the failure
depends on the worktree:

- The worktree is back at the start when three facts hold: the head is the head of the start, the worktree is on the
  task branch, and the worktree is clean. Then the task goes back to its origin state. The command writes a
  `branch_updated` event with `error`, `how: "none"` and `after` equal to `before`, in place of a `transition` event.
  After `--base` resolves, the stored base and parent stay. Its undo record has the start head in both head fields and
  keeps the old and new base and parent. The error on stderr and in the event is the bare message.
- In each other case, the task goes to `failed` with the error `updating branch failed: <message>`. The command prints
  the same error on stderr.

A stacked task fails in the same way when the branch of its parent is gone from the clone. The parent is the direct
parent while it is in flight, or the new parent after the walk:
`the branch of the parent <parent key> is gone: refs/heads/<new parent branch>`.

A failed read of the state of the worktree counts as not back at the start. `tasker task retry` has no row for a task
that failed in `updating_branch`. After a failed restore, run the git commands that the error names. Then run
`tasker task update-branch` again from `failed`, or run `tasker task abort` to end the task.

A crash during the command leaves the task in `updating_branch` with its run marker. The next command that reads the
task moves it to `interrupted`.

Run `tasker task resume` for a task in `interrupted` that stopped in `updating_branch`. The command moves the task back
to its origin state and prints `run tasker task update-branch <issue key> again`. Before the move, `tasker task resume`
first puts the worktree back at the head from before the update. [`tasker task resume`](recovery.md#tasker-task-resume)
gives the details.
