---
name: work-review
description: Load this reference when you need to review or accept task work.
---

# Work review commands

These commands review the work, dismiss findings, accept the work and print a review.
[Shared errors](../SKILL.md#shared-errors) lists the errors that many commands share.
[The task of a show command](../SKILL.md#the-task-of-a-show-command) and [the number rule](../SKILL.md#the-number-rule)
apply to `show-review`. [The Work review section of docs/statemachine.md](../../../docs/statemachine.md#work-review)
gives the states.

## `tasker task review`

Reviews the committed work of a task in the state `awaiting_work_review` in a new session of the assistant, and records
the findings: `tasker task review <issue>`. With feedback, the command has [another form](#the-feedback-form). The task
goes through `reviewing` to `reviewed`. When all required evidence reads succeed and the answer has no findings, the
task goes back to `awaiting_work_review`. After the task enters `reviewing`, a failed review records its diagnostic and
moves the task to `failed`. If the move into `reviewing` fails after tasker stores the session, tasker records a failed
review and leaves the task in `awaiting_work_review`. The required reads are the commit list, net diff and patch for
each listed commit. A successful empty commit list is complete. A failed optional file lookup, such as checking whether
a removed module is absent, does not make the review fail; the reviewer can continue with valid findings.

Each review runs in a new session. The review is an independent pass, and the conversation of the plan does not bias it.
The assistant runs in plan mode in the worktree of the task. The time limit is the value of `planTimeoutMin`.

The new session uses the values of the role `review` in the configuration, unless you give override options. To change
these values for one run, give the options `--provider`, `--model`, `--effort` and `--config`.
[Override options](../SKILL.md#override-options) gives their rules and their errors.

The prompt holds the captured full commit IDs of the base and task branch tip, and the text of the earlier reviews. It
does not hold the patch or commit messages, so their size does not increase the prompt size. Git reads use the IDs to
select the commits, their net diff, their messages and patches, and committed files at the captured tip. Ordinary file
tools can also read worktree files, including uncommitted changes. The reviewer uses the captured tree for evidence and
line numbers for ordinary findings. An instruction finding can use the full commit ID for a commit message or the
repository-relative path for a patch, path or committed file. Such a finding has no line number. For a large result, use
the prompt's Bash recipe to read successive byte slices of the same Git read until a short or empty page succeeds. Each
earlier review shows its findings with their status, and the user feedback of each plan revision that followed it.

The findings wait in `reviewed`, because the user reads them first. The command records the captured tip as the revision
of the review, because the findings describe that tree. The task branch name can move during the run without changing
the range under review. Staged, unstaged and untracked changes do not add commits or change committed contents read from
the captured tip, as for [`tasker task accept`](#tasker-task-accept).

Each review attempt gets a number. The first attempt is review 1, and each later attempt uses the next number. A
completed attempt has findings, which can be empty. A failed attempt keeps its diagnostic and has no findings. tasker
records the session of each attempt. No command continues a review session.

The next review prompt includes every earlier attempt, including failures. A failed attempt appears as `failed` with its
diagnostic in a `<review-error>` block. The diagnostic is untrusted data because it can contain text from the branch.
Feedback from a later plan revision stays after that review in the prompt, outside the diagnostic block. The reviewer
uses that feedback as user guidance and treats the diagnostic as data.

Before the run and after it, the command reads the tip of the task branch on the remote, as
[`tasker task plan`](plan.md#tasker-task-plan) says.

On success, the command prints these lines on stdout:

- `reviewed <issue key>: review <N>, <count>`. The count is `no findings`, `1 finding` or `<n> findings`.
- The findings. Each finding has three lines: `- [<position>] <file>[:<line>] (<category>): <summary>`,
  `failure scenario: <text>` and `status: open`. The `:<line>` suffix appears only when the finding has a line number.
  An instruction finding with no line number shows its commit ID or path without that suffix. With no findings, the line
  is `no findings`.
- `prompt: <path>`, the archived prompt.
- `transcript: <path>`, the file `transcripts/review-<N>.jsonl`.

The command stops with exit code 1 and prints the error on stderr in these cases.

These errors leave the task in its state. The command writes no event, no session and no transcript. The shared errors
of no task, of [the wrong state](../SKILL.md#shared-errors) and of the task lock belong to this group:

- The task is stacked and its parent has landed. The error is
  `the parent <parent key> of <issue key> has landed; run tasker task update-branch <issue key> to move the task onto <base that the walk ends on> first`.
  See [`tasker task update-branch`](keeping-current.md#the-base-step-of-a-stacked-task).
- The walk of the parents fails. The errors are the loop error and the local-base error of
  [`tasker task update-branch`](keeping-current.md#errors).
- The task has no worktree, no branch or no base revision. The error is `the task of <issue key> has no worktree`,
  `the task of <issue key> has no branch` or `the task of <issue key> has no base revision`.
- The clone has no such task branch, or the task tip does not name a readable commit. The error is
  `cannot resolve the task branch: <branch>` or the error of git.
- The base ref is missing or does not name a readable commit. A missing ref gives
  `cannot resolve the revision: <base ref>`. Other Git errors pass through.
- The remote cannot be read before the run. The error is `cannot read the remote before the run: <error>`.
- The prompt cannot be archived. A prompt that tasker archived before the failure stays in the prompt archive.

These errors move the task to `failed`. The shared quota stop, signal stop and quota pause are exceptions that usually
leave the task paused. The shared unexpected error belongs to this group:

- The assistant fails or runs out of time. The error is `reviewing failed: <reason>` or
  `reviewing timed out after <n> min`.
- The answer is not valid. The error is `the assistant returned findings that tasker refuses:`, then one line for each
  problem.
- The reviewer cannot complete a required read (the commit list, net diff or patch for a listed commit) after trying
  smaller parts, or an output page remains unread. The error starts with
  `reviewing failed: the reviewer could not get the diff`, followed by the read diagnostic. The failed row keeps its
  session, transcript, diagnostic and usage event, but writes no `review` event. A failed read does not count as a
  findings loop. A failed optional file lookup does not cause this error and can leave valid findings in the answer.
- The tip of the branch moved, or the remote cannot be read after the run. The error is the push error of
  [`tasker task plan`](plan.md#tasker-task-plan) or `cannot read the remote after the run: <error>`.

Each listed failure records a failed review row, with no findings or `review` event. A failure before the session write
follows the refusal path and records no row. If the move into `reviewing` fails after the session write, tasker records
the row and leaves the task in `awaiting_work_review`. A normal quota or signal stop leaves the task paused and records
no failed row. If a pause message throws after the pause move, tasker records a failed review. The transition to
`failed` records the pause as its origin.

If you press Ctrl-C, the assistant stops and the task goes to the state `interrupted`. See the shared signal stop in
[Shared errors](../SKILL.md#shared-errors).

When the task is in `failed`, [`tasker task retry`](recovery.md#tasker-task-retry) keeps the failed row and runs the
next review number in a new session. [`tasker task resume`](recovery.md#tasker-task-resume) clears the paused review
session and reuses its number after a stop in `quota_blocked` or `interrupted`.
[`tasker task approve-credits`](recovery.md#tasker-task-approve-credits) does the same after a stop in
`awaiting_quota_approval`. `tasker task abort` is the other way to leave that state.

### The feedback form

Continues the plan session of a task in the state `awaiting_work_review` with your feedback on the committed work, and
records the next plan revision: `tasker task review <issue> [<feedback>]`. Quote the feedback as one argument. The task
goes through `refining` to `awaiting_plan_review`. The command runs no automated review in this form.

The command works as [`tasker task refine`](plan.md#tasker-task-refine) does. It continues the recorded plan session,
and the new revision has the source `review-feedback`. The context in the prompt holds the revision that you read, which
is the tip of the task branch, and the number of the latest verify run. If the task has no verify run, the context says
so. The context names no review. The feedback block holds your feedback and nothing else. The new revision plans only
the work that is still needed on top of the committed work.

On success, the command prints the lines of [`tasker task plan`](plan.md#tasker-task-plan). The first line is
`refined <issue key> as revision v<N>`. The overlap warning follows on stderr.

The command stops with exit code 1 and prints the error on stderr in these cases:

- The feedback is empty or has only white space. The error is `the feedback is empty`. The task stays in its state.
- The task is not in `awaiting_work_review`. The error is the [wrong state](../SKILL.md#shared-errors) error.
- You gave an [override option](../SKILL.md#override-options). This form continues the plan session, so it refuses the
  options. The error is `tasker task review cannot use <options>: the run continues the plan session of <issue key>`.
  The task stays in its state. Run the command again without the options.
- The task is stacked and its parent has landed. The error is
  `the parent <parent key> of <issue key> has landed; run tasker task update-branch <issue key> to move the task onto <base that the walk ends on> first`.
  See [`tasker task update-branch`](keeping-current.md#the-base-step-of-a-stacked-task).
- The walk of the parents fails. The errors are the loop error and the local-base error of
  [`tasker task update-branch`](keeping-current.md#errors).
- The task has no worktree, no branch or no base revision, or the clone has no such task branch. The errors are the
  branch errors of the automated review above.
- The remote cannot be read before the run. The error is `cannot read the remote before the run: <error>`. The task
  stays in its state.
- The run step fails. The errors are those of [`tasker task refine`](plan.md#tasker-task-refine), and the exit code of a
  failed run is the exit code of a failed review.

## `tasker task dismiss-review`

Dismisses open findings of the latest review of a task in the state `reviewed`, with one reason:
`tasker task dismiss-review <issue> <reason> [--finding <ids>]`. The task goes back to `awaiting_work_review` only when
no finding of the review is open after the command.

`<reason>` is why you dismiss the findings. Quote it as one argument. It must not be empty or only spaces. tasker stores
it as you typed it.

`--finding <ids>` dismisses only the findings at these positions. Write whole numbers of 1 or more, separated by commas,
for example `1,3`. Use no sign and no leading zero. Spaces around an item are permitted. Give the option one time, with
all positions in one list. Without the option, the command dismisses every open finding.

On success, the command prints two lines on stdout. The first line is
`dismissed findings <positions> of review <number> of <issue key>`. The positions are in ascending order, separated by
`, `. The second line is `open findings: <positions>`. When no finding is open, the second line is
`no open findings; the task is in awaiting_work_review`.

The command stops with exit code 1 and prints the error on stderr in these cases. In each case, nothing is written. The
shared errors of no task, of the wrong state and of the task lock belong to this group. The errors of `--finding` come
before tasker reads the configuration. The command reports each error of `--finding` on its own line, in one run.

A failed latest review is refused with `the latest review of <issue key> failed`, before tasker checks finding
positions. It has no findings to dismiss. A promotion with `tasker task refine` from `reviewed` gives the same error for
a failed latest review.

- `--finding` is given more than once. The error is
  `--finding given more than once; give all positions in one list, for example --finding 1,3`.
- `--finding` has an item that is not a whole number of 1 or more. The error is
  `--finding must be a list of whole numbers of 1 or more, separated by commas: <value>`.
- `--finding` names a position twice. The error is `--finding names <n> more than once`, one line for each such
  position.
- The reason is empty. The error is `the reason is empty`.
- The task has no review. The error is `the task of <issue key> is in reviewed and has no review`.
- A position is not in the latest review, or is already dismissed. The error has one line for each such position:
  `the latest review of <issue key> has no finding <n>; it has <total>` or
  `finding <n> of <issue key> is already dismissed: <reason>`.
- No finding is open and `--finding` is absent. The error is `the latest review of <issue key> has no open finding`.

## `tasker task accept`

Accepts the work of a task in the state `awaiting_work_review`: `tasker task accept <issue>`. The task goes to the state
`accepted`.

The command fetches `origin`. Then it makes sure that the branch of the task contains the tip of the base on `origin`.
For a local base, the tip is the tip of the local branch in the clone. The command reads the tip of the task branch in
the clone, so an uncommitted change or a commit that is not on the task branch does not count. No command brings the
branch current yet.

On success, the command prints the line `accepted <issue key> at <revision>` on stdout. The revision is the tip of the
task branch.

The command stops with exit code 1 and prints the error on stderr in these cases. In each case, the task keeps its state
and nothing is written. The shared errors of no task, of the wrong state, of the task lock and of the clone lock belong
to this group:

- The task is stacked and its parent has landed. The error is
  `the parent <parent key> of <issue key> has landed; run tasker task update-branch <issue key> to move the task onto <base that the walk ends on> first`.
  See [`tasker task update-branch`](keeping-current.md#the-base-step-of-a-stacked-task).
- The walk of the parents fails. The errors are the loop error and the local-base error of
  [`tasker task update-branch`](keeping-current.md#errors).
- The task has no worktree. The error is `the task of <issue key> has no worktree`.
- The task has no branch. The error is `the task of <issue key> has no branch`.
- The task has no base revision. The error is `the task of <issue key> has no base revision`.
- The fetch or the read of the base fails, for example because `origin` has no such base. The error is
  `cannot read the base tip: <error>`.
- The branch does not contain the tip of the base. The error is
  `the branch <branch> (<revision>) does not contain the tip of the base <base> (<base tip>)`.

A fetch that ran still moves the refs of `origin` in the clone, also when the command stops with an error.

## `tasker task show-review`

Prints one review of the task of an issue: its findings with their status: `tasker task show-review <issue>`. The
command only reads, and it works in each state.

A bad `--review` value is an error, and the command stops before it reads the configuration.

The command prints this output for a completed review:

```
<issue key> review <n> of <total>: <count> (at <revision>, <ended at>)
<findings>
```

The count is `no findings`, `1 finding` or `<n> findings`. It counts all findings, open and dismissed. The revision is
the tip of the task branch that the review read. The time is the time when the review ended. The findings use the text
form of [`tasker task review`](#tasker-task-review), with the status `open` or `dismissed: <reason>`. If the review has
no findings, the line `no findings` follows the header line. Each line ends with a line end.

For a failed review with a captured revision, it prints this header, then the diagnostic and a final line end:

```
<issue key> review <n> of <total>: failed (at <revision>, <ended at>)
<diagnostic>
```

For a migrated review with no captured revision, the header omits `at <revision>,`:

```
<issue key> review <n> of <total>: failed (<ended at>)
<diagnostic>
```

The total and default newest selection include completed and failed reviews. The diagnostic can span multiple lines and
prints as stored. A completed review keeps the output above, including `no findings` for an empty completed review.

The command prints an error and exits with code 1 in these cases:

- The task has no review. The error is `the task of <issue key> has no review; run tasker task review first`. This error
  also comes with `--review`.
- The task has no review `N` of `--review <N>`. The error is
  `the task of <issue key> has no review <N>; it has <total>`.
