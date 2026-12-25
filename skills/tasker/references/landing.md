---
name: landing
description: Load this reference when you need to accept, publish, merge, or finish task work.
---

# Landing commands

These commands land the work on the base branch, record a landing that happened outside tasker, and clean up.
[Shared errors](../SKILL.md#shared-errors) lists the errors that many commands share.
[The Landing section of docs/statemachine.md](../../../docs/statemachine.md#landing) gives the states.

## `tasker task reopen`

Starts a new plan for a task in `accepted`, `pushed` or `in_peer_review`:
`tasker task reopen <issue> <feedback> [--repo <key>]`. The feedback is required and must not be blank. Use it to
describe the issue and the changes that the new complete plan must cover. The command continues the recorded plan
session.

Before it starts, the task must have a branch, worktree, stored base, latest complete plan revision and recorded plan
session. The base guard must pass. The worktree must be clean, on the stored task branch, and at the same HEAD as that
branch. The command refuses a detached worktree or another branch. It fetches the stored base and resyncs the worktree
to its tip with the configured update strategy before the assistant runs.

The command records the worktree HEAD and feedback as it enters `refining`. On success, it records a complete,
unapproved plan revision and moves the task to `awaiting_plan_review`. It prints this form on stdout, with the plan's
todo lines between `todos:` and `questions:`:

```text
reopened <issue key> as revision v<N>
plan: <plan path>
prompt: <prompt path>
todos:
- <todo id>: <todo title>
questions: <count>
state: awaiting_plan_review
```

The revision does not approve or publish the changed work. Approve it, execute it, verify it, review it and accept it
before another push or publication. Reopen keeps the accepted revision, published revision and PR number.

If the task had an open PR, `tasker task push` updates the same task branch after acceptance. It uses the saved
published revision as the lease for that update. Then push asks the forge about the recorded PR. If the PR is still open
on the task branch and base, push returns the task to `in_peer_review` and the PR number stays the same. You run
`tasker task open-pr` only when push leaves the task in `pushed`.

Before the task enters `refining`, a refusal exits with code 1 and writes no task or worktree changes. The error names
the failed guard. It can report blank feedback, a missing branch, worktree, base, plan revision or plan session, a dirty
worktree, a detached worktree, another branch, or a task branch HEAD that differs from the worktree HEAD. A task lock or
repo lock refusal also happens before the start write.

After the task enters `refining`, a fetch, resync or completion-record failure moves it to `failed`, starts no
assistant, and prints `reopening failed: <reason>` on stderr. If Git moved the task branch but the completion record
failed, the error also gives the resulting HEAD. An assistant or plan failure moves the task to `failed` and reports the
refining error. A stopped run can continue through `tasker task resume` or eligible `tasker task approve-credits`; both
restore an unfinished resync before they run reopen again with the recorded feedback. See
[tasker task retry](recovery.md#tasker-task-retry) for recovery after a failed reopen.

## `tasker task push`

Publishes the work of a task in `accepted` to its branch on `origin`: `tasker task push <issue>`. Publication and
landing are separate choices. The task goes through `pushing` to `pushed`. Publication does not need a base branch, an
assistant or a forge. The PR step after publication uses the forge.

Before it writes anything, the command reads the exact local task branch tip and compares it with the accepted revision.
It publishes only that task branch. It uses the last published revision as the lease for an update. If tasker has not
published the branch, it uses an empty lease. It does not change the base branch.

On success, the command prints one of these forms on stdout:

- After a push:

  ```text
  pushed <branch> at <revision>
  state: pushed
  ```

- When origin already has that revision:

  ```text
  <branch> is already on origin at <revision>
  state: pushed
  ```

After publication, push can move the task straight to `in_peer_review`. This step needs a recorded PR number and a
`forge` in the configuration of the repo. It also needs the base rule of `tasker task open-pr`: the stored base of the
task must not have moved because its parent landed. Push asks the forge for the recorded PR. The PR must be open, come
from the same repository, have the task branch as its head and have the stored base of the task as its base. If all of
these hold, push records the PR as adopted. Push then makes the same review write as `tasker task open-pr`. The tracker
lines of this write come first on stdout, before the push line. After them come the push line and this form:

```text
PR #<number> is open: <url>
state: in_peer_review
```

If one condition fails, the task stays in `pushed`. Push prints the push line, then one reason line, then
`state: pushed` on stdout. The reason ends with `so the task stays in pushed`. It names the closed or merged PR, the
other repository, the other head, the other base, or the error of the base rule.

If the forge read or the record fails, push prints `warning: <reason>` on stderr, then the push line and `state: pushed`
on stdout. If no PR number or no forge configuration exists, push makes no forge call and prints the forms above.

Each of these results exits with code 0. After a stay or a warning, you can run `tasker task open-pr`. It adopts an open
PR of the task branch on the stored base, or it opens a new PR when the branch has no open PR.
[Its section](#tasker-task-open-pr) gives the other results.

The command stops with exit code 1 and prints the error on stderr in these cases. Before the move to `pushing`, the task
keeps its state and no event or run marker is written. The shared errors of no task, of
[the wrong state](../SKILL.md#shared-errors), of the task lock and of the clone lock belong to this group:

- The task has no branch. The error is `the task of <issue key> has no branch`.
- The task has no accepted revision. The error is `the task of <issue key> has no accepted revision`.
- The local tip differs from the accepted revision. The error names both revisions and says to run
  `tasker task update-branch` and review the work again. The command makes this check before it moves the task to
  `pushing`.

The task goes to `failed` when a step fails after the move to `pushing`. The command prints the error on stderr and
exits with code 1. The error starts with `pushing failed: <reason>`. The provider refuses publication when the task
branch on origin moved from the last published revision. A remote move between the provider's read and push also makes
its lease fail, so the provider does not replace that remote tip.

If the remote push succeeds but tasker cannot record the result, the reason is
`pushed <revision> to origin/<branch>, but tasker cannot record the result: <error>`. If origin already had the
revision, the reason is the store error. Retry the failed task with `tasker task retry`. When origin already has the
revision, the provider reports that fact and tasker records it without another push.

A crash during publication leaves the task in `pushing` with its run marker. The next command that reads the task moves
it to `interrupted`. Run `tasker task resume` to continue publication. See
[tasker task resume](recovery.md#tasker-task-resume).

Do not change tasker-owned worktrees or branch refs outside tasker. tasker does not protect publication against those
concurrent changes.

## `tasker task open-pr`

Opens or adopts a pull request (PR) for a task in `pushed`: `tasker task open-pr <issue> [--repo <key>] [--draft]`. A PR
asks for external review. The repo must have a configured forge. The task must have a branch, worktree and stored base.

`tasker task open-pr` refuses a stacked task whose parent landed. It does this before it reads `origin`, with
`the parent <parent key> of <issue key> has landed; run tasker task update-branch <issue key> to move the task onto <base that the walk ends on> first`.
The task keeps its state and its events. For the loop error and the local-base error, see
[The base step of a stacked task](keeping-current.md#the-base-step-of-a-stacked-task).

tasker maps the stored task base to a branch on `origin`. A base of the form `refs/heads/<branch>` gives `<branch>`. Any
other base is already the name of a branch on `origin`. tasker reads that branch on `origin` before it enters
`opening_pr`. If the branch is not on `origin`, or the read fails, the command exits with code 1 and the error names the
branch. The task stays in `pushed`, the events stay as they were, and no clone ref changes.

After the task enters `opening_pr`, tasker lists open origin PRs for the exact task branch. A PR on that base branch
takes precedence, even when another open PR uses a different base. tasker adopts the matching PR and does not edit its
title or body. If no PR matches and an open PR exists on another base, tasker exits with code 1 and names its number,
URL and actual base. Correct that PR base and run `tasker task retry`.

An empty successful lookup means that no open origin PR exists, so tasker creates one with title
`<summary> (<issue key>)` and body `Task: <issue key>`, a blank line, then the summary. The summary is the stored task
title, or the issue key when the title is missing. A lookup error is a failure, not an empty result.

If you give `--draft`, tasker creates the PR as a draft. Without the option, the key `forge.draftPr` decides, and its
default is `false`. A `tasker task retry` or `tasker task resume` runs this command without `--draft`, so the key
decides. An adopted PR keeps its own draft state, and tasker changes no draft flag on it. The output lines do not
change. `tasker task merge` takes a draft PR out of draft before it merges, as [Recorded PR](#recorded-pr) says.

On success, tasker prints one of these forms on stdout:

```text
opened PR #<number>: <url>
state: in_peer_review
```

```text
adopted PR #<number>: <url>
state: in_peer_review
```

If the repo sets `issueTracker.reviewLabel` for GitHub or `issueTracker.reviewStatus` for Jira, tasker updates the issue
after it records the PR and moves the task to `in_peer_review`. The review target is optional. Successful tracker lines
appear before the PR and state lines. For GitHub, tasker prints:

```text
added the label "<label>" to <issue key> on the tracker
```

When `updateOnStart` is true, `inProgressLabel` is set, this task added the in-progress marker, and the name of that
label differs from the review label, a successful clear also prints:

```text
cleared the in-progress marker of <issue key> on the tracker
```

After this successful clear, a later `tasker task abort` of this task does not remove the label again.

These tracker lines come before the PR and state lines:

```text
opened PR #<number>: <url>
state: in_peer_review
```

For an adopted PR, the first line starts with `adopted PR` instead of `opened PR`. For Jira, tasker prints
`moved <issue key> to the status "<status>" on the tracker` before the PR and state lines. Jira makes no marker-clear
call. If the GitHub review and in-progress label names are equal, ignoring case, tasker keeps the review label and skips
the clear.

If the review write fails, tasker prints a warning to stderr and still exits with code 0. The PR stays open, and the
task stays in `in_peer_review`. A failed GitHub review-label add keeps the in-progress marker and prevents the clear
step. A failed marker removal also warns. Both labels can remain on the issue. The warning names the failed target or
marker step.

The PR number, `pr_opened` event and move to `in_peer_review` share one database transaction. The task stores the PR
number for later use. A later push keeps that number. Push then moves the task to `in_peer_review` when the forge
reports that PR as open on the task branch and base. Otherwise it moves the task to `pushed`. Each time tasker records a
PR, it writes the configured review target. This includes a new PR, an adopted PR, and an adopted PR after a later push,
whether `tasker task open-pr` or `tasker task push` adopts it. It also includes an open-pr run after retry or resume
from an `opening_pr` failure. tasker does not change the title or body of an adopted PR.

A lookup, create, other-base conflict or record failure after `opening_pr` moves the task to `failed`, clears its run
marker and exits with code 1. The error starts with the exact text `opening_pr failed: <reason>`. If tasker created a PR
but could not record it, the reason includes the PR number, URL and store error. Run `tasker task retry` to look up and
adopt the existing PR.

The command does not push the branch, start an assistant, wait for CI or merge the PR. `in_peer_review` records that an
external PR is open. It does not mean that someone approved it or that CI passed.

## `tasker task merge`

Merges work by state: `tasker task merge <issue> [--repo <key>]`. For a task in `accepted`, it lands the accepted work
on the base branch of `origin`. For a task in `in_peer_review`, it merges the recorded PR. Both paths go through
`merging` and end in `landed`. The command does not wait for CI.

### Accepted work

The task must have a branch, a base and an accepted revision. It must not have an unlanded parent. A local base is not
allowed. Before the task enters `merging`, the command reads the exact local task branch ref, `refs/heads/<branch>`, and
checks that it matches the accepted revision. This check makes no fetch and writes no event or run marker.

The command takes the repo lock, then moves the task to `merging`. It fetches `origin` and checks the task branch again
because a commit can happen in the worktree while the command waits. It reads the base tip on `origin`. If that tip
already contains the task branch, the command pushes nothing. Otherwise it pushes the task branch to the base on
`origin` with one publish token. On success, tasker records `landed` and clears the run marker and merge origin.

On success, the command prints the line `merged <issue key>` on stdout. Then it prints one of these lines:

- `landed: <revision> on origin/<base>` after a push.
- `already on origin/<base>: <revision>. Nothing pushed.` when the work was on the base already.

Before the task enters `merging`, the command stops with exit code 1 and prints the error on stderr. The task keeps its
state and no event or run marker is written. The shared errors of no task, of
[the wrong state](../SKILL.md#shared-errors), of the task lock and of the repo lock belong to this group:

- The task is stacked, so it has a parent task. The error depends on the parent:
  - The parent landed. The error is
    `the parent <parent key> of <issue key> has landed; run tasker task update-branch <issue key> to move the task onto <base that the walk ends on> first`.
    Run `tasker task update-branch <issue key>`.
  - The chain of parents has a loop. The error is the loop error of
    [`tasker task update-branch`](keeping-current.md#errors).
  - The end task of the walk has a local base and no parent. The error is the local-base error of
    [`tasker task update-branch`](keeping-current.md#errors).
  - The parent is cancelled. The error is
    `the parent <parent key> of <issue key> is cancelled; <issue key> cannot land on it`.
  - The parent is in any other state. The error is
    `the parent <parent key> of <issue key> has not landed; land the parent first, then run tasker task update-branch <issue key>`.
- The task has no branch. The error is `the task of <issue key> has no branch`.
- The task has no base. The error is `the task of <issue key> has no base`.
- The task has no parent, and the base is a local branch of the clone. The error is
  `the base of <issue key> is a local branch of the clone: <base>; tasker task merge pushes only to a branch on origin`.
- The task has no accepted revision. The error is `the task of <issue key> has no accepted revision`.
  `tasker task update-branch` recovers this task, as the paragraph after this list says.
- The tip of the task branch is not the accepted revision. The error is
  `the tip of <branch> (<tip>) is not the accepted revision (<accepted revision>); run tasker task update-branch and review the work again`.
  The accepted revision is the revision that the last `tasker task accept` stored.

The first branch check happens before the move to `merging`. A commit after `tasker task accept` has no review, so the
command lands only the accepted revision. To recover a stale or changed branch, run `tasker task update-branch`. It
moves the task to `executed`, as [the demotion table](keeping-current.md#the-state-after-the-command) says. Then run
`tasker task verify`, `tasker task review`, `tasker task accept` and `tasker task merge` again.

The task goes to `failed` with the error `merging failed: <reason>` when one of these steps fails after the move to
`merging`. The command prints the same error on stderr and stops with exit code 1:

- The fetch or the read of a ref.
- The compare of the tip with the accepted revision, which the command makes again after the fetch, because no lock
  covers a commit in the worktree. The reason is the same error as above. The full error is
  `merging failed: the tip of <branch> (<tip>) is not the accepted revision (<accepted revision>); run tasker task update-branch and review the work again`.
  `tasker task update-branch` recovers this task. `tasker task retry` does not, because it gives the same refusal.
- The land. The reason is the error of the land.
- The record of the result after a push. The reason is
  `pushed <revision> to origin/<base>, but tasker cannot record the result: <error>`. The push happened, so the work is
  on `origin`.

The base can move on `origin` after `tasker task accept`. Then the land fails, nothing moves on `origin`, and the task
goes to `failed` from `merging`. The landed event records the revision, base, whether tasker pushed, and the move to
`landed`.

### Recorded PR

For a task in `in_peer_review`, the command needs a branch, a remote base, a configured forge, a recorded PR number and
a published revision. It needs no worktree and reads no worktree HEAD. A recorded parent refuses before the local-base
guard. The parent must land, then the task must move with `tasker task update-branch` before PR merging.

Each guard runs before `merging`. A refusal keeps the task and events unchanged and sends no forge request:

- A missing branch reports `the task of <issue key> has no branch`.
- A missing base reports `the task of <issue key> has no base`.
- A local base reports
  `the base of <issue key> is a local branch of the clone: <base>; tasker task merge requires a remote base for a PR`.
- A missing PR number or published revision reports
  `cannot merge <issue key>: recorded PR number and published revision are required. If the work merged externally, run tasker task mark-landed <issue key>`.
- A missing forge configuration reports `repo "<repo key>" has no forge configuration at repos.<repo key>.forge`.

For a parent that has not landed, the error is
`the parent <parent key> of <issue key> has not landed; land the parent first, then run tasker task update-branch <issue key> before merging its PR`.
For a cancelled parent, the error is
`the parent <parent key> of <issue key> is cancelled; this PR needs a landed parent and an updated base before it can be merged`.
The cancelled-parent text describes prerequisites. It does not offer an executable recovery step for that parent. For a
landed parent that still requires a base move, the accepted-work landed-parent error applies.

After both locks are held, tasker stores the origin and enters `merging`. It asks the configured forge whether the
recorded PR is merged. If the PR is already merged, tasker sends no merge request.

If the PR is not merged, tasker asks the forge whether the PR is a draft. If it is a draft, tasker marks the PR ready
for review. Then it prints `took PR #<number> out of draft` on stdout. The `tasker task merge` command is the decision
to take the PR out of draft, so tasker asks no other question. An already merged PR gets no draft query.

Otherwise, tasker requests `forge.mergeMethod` at the stored published SHA, then asks whether the PR merged. The forge
refuses a different head atomically. A failed query fails the operation. tasker lands only after a merged result. It
does not wait for CI or a forge queue. Forge authentication uses `forge.account` independently of the issue tracker
account.

The completion transaction moves the task to `landed`, clears `merge_origin` and the run marker, and appends `merged`.
Its data is exactly `{ forge, number, method, expectedHead, requested, from: "merging", to: "landed" }`. `forge` is the
configured provider id, `number` is the recorded PR number, and `expectedHead` is the published SHA. `requested` is true
only when this invocation sent a merge request. tasker keeps the PR number and published SHA.

If the PR remains unmerged, including after queue acceptance, the operation fails with
`merging failed: PR #<number> is not merged. Retry after the merge completes. CAUTION: tasker task abort deletes the PR head branch`.
A query or merge-request failure preserves its reason after `merging failed: `. A failed draft query or a failed ready
step fails the operation before any merge request. The error of the ready step is
`merging failed: could not take pull request <number> out of draft: <cause>`. If tasker took the PR out of draft before
a later failure, it keeps the printed line, and `tasker task retry` prints no second line. If the forge confirms a merge
but tasker cannot record it, the error is
`merging failed: PR #<number> is merged, but tasker cannot record the result: <error>`. The task fails from `merging`
with its origin preserved. Run `tasker task retry <issue key>` after a failure. Its first query detects a completed PR
and prevents another merge request.

PR success prints these lines for a new request and for an already completed merge. A PR that was a draft first prints
`took PR #<number> out of draft`:

```text
merged <issue key>
landed PR #<number> through <forge>
state: landed
```

A crash during either path leaves the run marker and stored origin. Dead-run collection moves the task to `interrupted`.
Run `tasker task resume <issue key>` after an interruption. Recovery returns a PR task to `in_peer_review` and asks the
forge for its status before it can send another request.

## `tasker task mark-landed`

Moves a task in `accepted`, `pushed` or `in_peer_review` to `landed` after Git finds its work on the base branch:
`tasker task mark-landed <issue> [--skip-landing-tests]`. Use it for work that landed outside tasker. The command also
accepts a task in `failed` whose last failure came from `opening_pr`. For this case, the `marked_landed` event records
`{ from: "failed", to: "landed" }`. Only `tasker task show` lists `mark-landed` for this failure origin.

The command takes the clone lock, fetches `origin` and runs the landing tests. It makes no forge call. One test that
passes is enough:

- The base holds the tip of the task branch.
- The base holds the patch of each task commit, apart from merge commits.
- A merge of the task branch into the base changes nothing on the base.
- One commit of the base holds the patch of the whole task.

For a base `<x>`, the tests read the branch `<x>` on `origin`. For a local base `refs/heads/<x>`, they read the local
branch and also the branch `<x>` on `origin`. If only one of these two branches exists, the tests use that branch.

A test can still pass after a later revert of the work. The patch test of each commit does not see merge commits. If
only a merge commit of the task branch holds a change, the command can record a landing without that change on the base.

If you know that the work landed, `--skip-landing-tests` records your word for it. With this option, the command makes
no Git call and takes no clone lock. Use the option in these cases:

- The task has no branch or no base.
- The task branch is not on this machine.
- A later commit on the base changed the same lines, and no test finds the work.
- The PR merged into another branch.

On success, the command prints `marked <issue key> landed\n` on stdout. The command records the landing and moves the
task in one transaction.

If no test finds the work, the command stops with exit code 1 and prints this error on stderr:

```text
no test finds the work of <issue key> on <base>; tasker task mark-landed needs work that landed on the base branch; to skip the tests, use --skip-landing-tests
```

If Git failed in a test, the other tests still run. When no test passes, the error then has one more line for each
different Git error:

```text
a test gave no answer: <git error>
```

If the tests cannot start, the command stops with exit code 1 and prints this error on stderr:

```text
cannot test the landing of <issue key>: <reason>; to skip the tests, use --skip-landing-tests
```

The reason can be a missing branch or base of the task, a failed fetch, or a base branch that no longer exists. If the
clone lock is busy, the command gives [the shared error](../SKILL.md#shared-errors) of the clone lock.

For a task in `failed` with another failure origin, or with no valid failure origin, the command stops with exit code 1
and prints this error on stderr:

```text
the task of <issue key> is in failed; tasker task mark-landed needs accepted, pushed or in_peer_review. next: tasker task retry <issue key> (also: tasker task refine <issue key>, tasker task update-branch <issue key>, tasker task abort <issue key>)
```

The command also stops with exit code 1 when the task does not exist or another process holds the task lock. It gives
the same exit code for a task in another state that it does not accept. A refusal leaves the task and its events
unchanged. The fetch can still move the refs of `origin` in the clone.

## `tasker task finish`

Cleans up a task in the state `landed` or `cleanup_failed`: `tasker task finish <issue>`. The command moves the task to
`finishing` while it cleans up. It moves the task to `finished` when completion succeeds.

The command removes the worktree of the task. Then it deletes the local task branch. If the task has a published
revision, it then deletes the task branch on `origin`. The delete uses a lease on the stored published revision, so it
cannot delete a branch that moved after tasker published it.

The command prints one line on stdout for each step that ran: `removed the worktree <path>` and
`deleted the branch <branch>`. A step with nothing to do prints no line. The remote delete has no success line. After
remote cleanup, if `issueTracker.updateOnFinish` is `true`, the command marks the issue done on the tracker and prints
`marked <issue key> done on the tracker`. When `issueTracker.updateOnFinish` is `true` and `issueTracker.board.done` is
set, it then moves the card and prints `moved the card of <issue key> to "<option>" on the tracker`. The board move
follows the done write and comes before `finished <issue key>`, which the command prints at the end.

If the remote branch moved from the stored published revision, the command stops before the tracker update. It moves the
task to `cleanup_failed`, exits with code 1, and prints this form on stderr:
`finishing failed: the task branch <branch> moved on origin: tasker published <published>, origin has <actual>; local cleanup already occurred; decide what to do with the extra commits, then run tasker task finish <issue key> again`.
The local worktree and branch can already be gone. Inspect the branch on `origin`. If you resolve or remove it, run
`tasker task finish` again.

If another remote deletion error occurs, the command records a `remote_cleanup_warning` event, prints a warning on
stderr, and continues to the tracker update and completion. The warning is
`warning: cannot delete the task branch <branch> on origin: <reason>`. This includes a failed read of the remote branch.
The task can finish while its remote branch remains on `origin`.

If the write to the tracker fails, the exit code stays 0 and the task still goes to `finished`. The command prints the
warning `warning: cannot mark <issue key> done on the tracker: <error>` on stderr. The error can span two lines. To
finish the write, mark the issue done on the tracker yourself. If the board move fails, the exit code also stays 0 and
the task still goes to `finished`. The command prints this warning on stderr:
`warning: cannot move the card of <issue key> to "<option>" on the tracker: <error>`.

The command stops with exit code 1 and prints the error on stderr in these cases. In each case, the task keeps its state
and nothing is written. The shared errors of no task, of the wrong state, of the task lock and of the clone lock apply
to this command.

The task goes to `cleanup_failed` when local cleanup fails after the move to `finishing`. The error is
`finishing failed: <reason>`. The command prints the same error on stderr and stops with exit code 1. For example, git
refuses to remove a worktree with uncommitted changes. If the completion record fails after a remote deletion warning,
the error names the successful local cleanup, the failed remote deletion and reason, and the failed completion record.
It does not say that external cleanup succeeded. After successful remote cleanup, the error names that outcome and the
failed completion record.

To recover from an interrupted finish, run `tasker task resume`. Resume returns the task to `landed` and runs finish
again. To recover from a cleanup failure, fix the cause and run `tasker task finish` again. A second run skips local or
remote resources that are already gone.

The command keeps the files under `artifacts/`. A crash during the command leaves the task in `finishing` with its run
marker. The next command that reads the task moves it to `interrupted`.
