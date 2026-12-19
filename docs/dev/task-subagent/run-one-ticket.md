---
name: run-one-ticket
description: Load this document when you run one task ticket.
---

# Run one ticket

The reader of this page is the task subagent of a ticket. A task subagent for one task change runs only its command and
no step of this page, as [the orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule)
says. [The base rule](#the-base-rule) covers each command of this page that uses `origin/<base branch>`.

## Run one ticket

The task subagent of the ticket runs steps 1 to 11. A task subagent for one task change runs none of them. Each step
gives the state of the task after its command succeeds.

1. Run `tasker doctor`. A timeout line is a line of the output of `tasker doctor` that starts with `error` and ends with
   `the check did not finish in <n> ms`. `<n>` is a number. If the output of the first run has a timeout line, run
   `tasker doctor` one more time. On #562 (2026-10-25), the first run printed
   `error gh project: codeguru42/tasker: the check did not finish in 15000 ms`, and the second run printed no error. If
   the output of the second run has no timeout line, go on with this step. If it has a timeout line,
   [stop](../shared/limits.md#the-answer-wait-rule), and give the output of both runs in the report. The two runs of
   `tasker doctor` change no task. Run `tasker doctor` at most two times in this step. After the stop, the answer of the
   orchestrator can say otherwise. Then read the issue with `gh issue view <number>`, and compare the issue body with
   the prompt of the task subagent. If the body differs from the prompt, report each change to the orchestrator. The
   body can change while the task subagent works. Each `tasker` command of steps 1 to 11 follows
   [the command rules](../shared/tasker-commands.md#the-command-rules).
2. If `tasker task status --issue <issue>` already lists a task for the ticket, for example a parked task that came back
   (see [the defer rule](../orchestrator/pick-the-tickets.md#the-defer-rule)), follow
   [the comeback rule](#the-comeback-rule) instead of this step. Run `tasker task start <issue>`. The task goes to
   `workspace_ready`. Read the output of `tasker task start`, also stderr. The note `based on <key>'s branch` confirms a
   stacked task. If the note and the prompt do not agree (the prompt names a parent and the note is missing, or the note
   is present and the prompt names no parent), [stop](../shared/limits.md#the-answer-wait-rule). If `tasker task start`
   refuses with `blocking issue is still open`, stop. No task exists. Then make the task worktree as
   [the own-worktree rule](../shared/limits.md#the-own-worktree-rule) says. If the make fails, stop. The make changes no
   task. Then run `tasker task plan <issue>`. The task goes to `awaiting_plan_review`.
3. Read the plan with `tasker task show-plan` and `tasker task show-questions`. Compare the plan with the Requirements
   and the Docs sections of the issue. Then apply [the stop rule](plan-review.md#the-stop-rule) and do
   [the quote check](plan-review.md#the-quote-check).
4. If the plan needs changes, run `tasker task refine <issue> "<feedback>"`. Add
   [the repo-files rule](plan-review.md#the-repo-files-rule) to the feedback text. Before the first refine, do
   [the fact test](plan-review.md#the-fact-test) and [the issue check](plan-review.md#the-issue-check). The task goes to
   `awaiting_plan_review` again. Then do steps 3 and 4 again until the plan needs no changes. Put the answers to the
   plan questions in the feedback text. `tasker task plan` takes no feedback. If no refine runs before the first
   `tasker task approve`, do the fact test and the issue check before it.
5. Run `tasker task approve <issue>`. Use its exit status to decide if approval succeeded. If it succeeds, the task goes
   to `approved`. Read stderr and apply the fourth case of [the stop rule](plan-review.md#the-stop-rule) to every
   overlap warning and compare note. Follow the stop rule's unapprove path before its answer-wait path. If a stop
   applies, send the report under [Land the work](../orchestrator/land-the-work.md#land-the-work), end the turn in
   `approved`, and follow [the answer-wait rule](../shared/limits.md#the-answer-wait-rule). After an answer, use the
   state-read steps in the stop rule before you execute, unapprove or refine. If no stop applies, send the plan file
   list under [Land the work](../orchestrator/land-the-work.md#land-the-work) before you run `tasker task execute`. The
   task goes to `executed`.

   If `tasker task approve` fails, run `tasker task show <issue>`. If it reports `approved`, follow
   [the comeback rule](#the-comeback-rule). If the read fails or reports another state, or if `tasker task execute` or
   `tasker task verify` fails, follow [the verify-failure rule](verify-failures.md#the-verify-failure-rule). For an
   execute timeout, follow [The run times](../shared/tasker-commands.md#the-run-times). For a possible Codex limit,
   follow [A Codex limit](../orchestrator/quota.md#a-codex-limit).

   On 2026-11-26, the orchestrator relayed two task-subagent reports. The first said it approved plans v5 and v7 before
   it read the milestones of two tasks in the warning. Both tasks were in `M31 — Orchestrator`, and the report came
   late. The second said it sent its plan file list late after approval. This session did not measure these reports
   again. The source issue records them: [#1076](https://github.com/codeguru42/tasker/issues/1076),
   [#1023](https://github.com/codeguru42/tasker/issues/1023), [#947](https://github.com/codeguru42/tasker/issues/947),
   and [#1053](https://github.com/codeguru42/tasker/issues/1053).

   If you have no job, send [the run-start report](../orchestrator/quota.md#when-there-is-no-reset-time-yet) to the
   orchestrator before you run `tasker task verify`. Run `tasker task verify`. If the verify commands pass, the task
   goes to `awaiting_work_review`. If they fail, follow the verify-failure rule above. Run `tasker task review`. If the
   review fails because required evidence is incomplete, follow the paragraph "If a command fails" of
   [the verify-failure rule](verify-failures.md#the-verify-failure-rule). This review adds zero loops, as
   [Review findings](review-findings.md#review-findings) says. For a successful review, when it has findings, the task
   goes to `reviewed`. When it has none, the task stays in `awaiting_work_review`, and you go to step 9.

6. Read the findings with `tasker task show-review`. Decide for each finding if it is real. Then do
   [the quote check](plan-review.md#the-quote-check).
7. Dismiss each finding that is not real, with a reason: `tasker task dismiss-review <issue> --finding N "<reason>"`.
   The task stays in `reviewed` while a finding is still open. If you dismiss all the findings, the task goes to
   `awaiting_work_review`, and you go to step 9.

   Before each `tasker task dismiss-review`, test each statement of the reason about the code, the docs or the history
   of the repo. A judgment is not such a statement, for example that the finding is an edge case outside the issue. Read
   the task worktree for the work of the ticket. Read the base commit of the task for the state before the ticket, not
   `origin/<base branch>`. The reason: `origin/<base branch>` can hold commits that are not under the task branch. These
   are the tickets that landed after `tasker task start` or after the last `tasker task update-branch`.

   The base commit of the task is the base commit of step 4 of [the commit check](verify-failures.md#the-commit-check).
   Read the `base:` line of `tasker task show <issue>`. If the line has the form `refs/heads/<parent branch>`, the task
   is stacked, as [the same-patch rule](review-findings.md#review-findings) says. Otherwise the task has a plain base.
   For a plain base, find the base commit with the fetch and the `git merge-base` command of
   [the issue check](plan-review.md#the-issue-check). For a stacked task, the base commit is the start base of the last
   read.

   The same-patch rule defines the start base. Run no `git merge-base` for a stacked task. For the reads at the base
   commit, the start base wins over steps 2 to 4 of [the base rule](#the-base-rule). After each
   `tasker task update-branch`, find the base commit again before the next read of this step.

   Before the first read at each new base commit, run `git cat-file -e <base commit>^{commit}` in the local clone. Exit
   code 0 means that the local clone holds that commit. The reason: `git show` at a hash that is not in the clone exits
   with 128. A missing path gives the same exit code. A start base that is not in the clone then reads as an answer.

   Then read files at the base commit with the `git show`, `git ls-tree` and `git grep` commands of the issue check. The
   issue check gives the answer case of a missing path and of no match. This answer holds only after the `git cat-file`
   read. A failed file read also covers a failed read of the `base:` line, the fetch, `git merge-base` or
   `git cat-file`. A read at the base commit that fails is also a failed file read, except such an answer. For a stacked
   task with no start base, the file read also fails.

   The issue check asks for a list of the files that the task subagent read from the base commit. The reads of this step
   need no such list. If a statement is false or a file read fails, change the reason, or take the finding as real.

   On #857 (2026-11-11), a reason said wrongly that the gap of a test fixture came before the ticket. It said this for
   each state that `tasker reopen` accepts. #857 itself added the state `in_peer_review` to `tasker reopen`, with the
   same gap. A second comment had to correct the comment of step 11.

8. If real findings are still open, run one `tasker task refine <issue> "<feedback>"`. It acts on all the open findings.
   Add the repo-files rule to the feedback text. The task goes to `awaiting_plan_review`. After the refine, do steps 3
   and 4 for the new plan. Then do steps 5 to 8 again, starting with `tasker task approve`. The
   ["Review findings"](review-findings.md#review-findings) section limits the number of loops. After review 5,
   [the leftover exception](review-findings.md#review-findings) says which steps follow the refine.
9. Run each `tasker` command of this step as [the plain-form rule](../shared/tasker-commands.md#the-plain-form-rule)
   says. The rule also covers the `tasker` commands that change a task in the other steps. Before each
   `tasker task accept` of this step, also the one after `tasker task update-branch`, do
   [the diff read](#the-diff-read), except after [the docs-only update](review-findings.md#the-docs-only-update). Run
   `tasker task accept`. The task goes to `accepted`. `tasker task accept` refuses when the branch does not contain the
   tip of `origin/main`. In that case, run `tasker task update-branch`. The task goes to `executed`. Then run
   `tasker task verify` and `tasker task review` again as in step 5, except that the task subagent can skip
   `tasker task review` after [the docs-only update](review-findings.md#the-docs-only-update). If `tasker task verify`
   fails, follow the verify-failure rule. If the review fails because required evidence is incomplete, follow the
   paragraph "If a command fails" of [the verify-failure rule](verify-failures.md#the-verify-failure-rule). This review
   adds zero loops, as [Review findings](review-findings.md#review-findings) says. If a successful review has findings,
   go to step 6. If the review succeeds with no findings, or the docs-only update lets you skip the review, run
   `tasker task accept` again. Right after `tasker task accept`, run `tasker task merge`. The task goes to `landed`. If
   `tasker task merge` fails, the task goes to `failed` from `merging`, and nothing lands. `tasker task show <issue>`
   then prints `tasker task retry` as the next command. To find the cause, run `git fetch --multiple tasker origin`.
   Then run `git merge-base --is-ancestor origin/<base branch> tasker/<task branch>`. If the exit code is 1, the base
   branch moved. In that case, do not run `tasker task retry`, because the land fails again on the moved base. Before
   `tasker task update-branch`, do each read of [the same-patch rule](review-findings.md#review-findings) that belongs
   to that update, for example the first patch id. Run `tasker task update-branch`. The task goes to `executed`. Then
   continue this step as it says after the first `tasker task update-branch`. On #286 (2026-10-18), #283 landed between
   `tasker accept` and `tasker merge`, so `origin` refused the push as non-fast-forward, and the task went to `failed`.
   If the exit code is 0, `tasker task merge` failed for another reason. In that case, follow the paragraph "If a
   command fails" of [the verify-failure rule](verify-failures.md#the-verify-failure-rule). If `git fetch` or
   `git merge-base` fails, or the exit code is not 0 and not 1, [stop](../shared/limits.md#the-answer-wait-rule). This
   stop does not cover the reads of the same-patch rule. That rule gives the result of a failed read. After a
   `tasker task merge` that succeeds, do [the CI wait](ci-wait.md#the-ci-wait). The task stays in `landed`. If the CI
   wait passes, run `tasker task finish`. The task goes to `finished`, and the issue closes. If a run failed, step 12 of
   the CI wait runs `tasker task finish`. If the CI wait stops and never passes, do not run `tasker task finish` or do
   steps 10 and 11.
10. After `tasker task finish`, make sure that `origin` has no task branch of the ticket. Do not rely on
    `tasker task finish` for this. Do this step after each `tasker task finish`. At the end of this step, whatever its
    result, run `git fetch --prune tasker` in the local clone of the orchestrator. The fetch deletes each ref
    `tasker/<branch>` whose branch is no longer in the tasker clone. This also deletes the refs of other tasks. If the
    fetch fails, name the error in the report to the orchestrator. Then, also after a failed fetch, remove the task
    worktree as [the own-worktree rule](../shared/limits.md#the-own-worktree-rule) says. Each "then do step 11" of this
    step comes after that remove. The remove changes no task, and the task keeps its state, for example `finished`. In
    each case of this step that says "delete nothing" or "delete nothing more", report to the orchestrator, and then do
    step 11. In such a case, unless the case says otherwise, the task branch on `origin` can still exist, and the task
    keeps its state. If the task subagent followed [docs/dev/task-subagent/rebase-conflicts.md](rebase-conflicts.md) and
    did not do its steps 15 to 20 yet, it does those steps first. If a step of that page stops before step 21, do not do
    the rest of this step. The shared failure paragraph before step 15 of that page names what stays behind, with the
    difference that the step names, and the task keeps its state. Report to the orchestrator. Then do step 11. After
    steps 15 to 20, step 21 of that page sends the task subagent back to this step. The task subagent then does the rest
    of this step and does not do steps 15 to 20 again. Run each command of this step in the local clone of the
    orchestrator. Run `tasker task show <issue>`. It prints the task branch on the `branch:` line and the base branch on
    the `base:` line. If `tasker task show` fails, delete nothing. If `tasker task show` does not print the line
    `state: finished`, delete nothing. For example, the task is in `cleanup_failed`. In each case that follows, the task
    stays in `finished`. Run `git fetch origin`. If the fetch fails, delete nothing. Find out if `origin` has the task
    branch, with a read-only command: `git ls-remote --exit-code --heads origin refs/heads/<task branch>`. Give the full
    ref, because a short name also matches a longer branch name that ends with it. For example, `x` matches `feature/x`.
    The command exits with 0 when `origin` has the task branch. It exits with 2 when `origin` does not have the task
    branch. It exits with 128 when git cannot reach `origin`, for example when the path of `origin` does not exist. If
    the exit code is 2, the step is complete, and the task stays in `finished`. If the exit code is not 0 and not 2,
    delete nothing. While `origin` has the task branch, `git fetch origin` updates `origin/<task branch>`. A fetch
    without `--prune` keeps `origin/<task branch>` after `origin` deleted the branch. For this reason, the read of the
    tip and the next check run only after the exit code 0 of `git ls-remote`. If the exit code is 0, read the tip of the
    task branch on `origin`: `git rev-parse --verify origin/<task branch>`. The command prints the full hash of 40
    characters of the tip. This step calls it `<commit>`. If the command fails, delete nothing. Then read the tip of the
    base branch: `git rev-parse --verify origin/<base branch>`. This step calls the hash `<base>`. If the command fails,
    delete nothing. Make sure that the base branch contains `<commit>`: `git merge-base --is-ancestor <commit> <base>`.
    This is [the ancestor check](rebase-conflicts.md#the-ancestor-check) of
    [docs/dev/task-subagent/rebase-conflicts.md](rebase-conflicts.md), with `<commit>` as `<tip>`. That check gives the
    exit codes and the meaning of exit code 1. If the exit code is 1, do
    [the patch check](rebase-conflicts.md#the-patch-check) of that page, with `<commit>` as `<tip>` and the same
    `<base>`. Do only the patch check and the take check, and do not do step 17 itself or steps 18 to 21 of that page.
    If `git cherry` exits with 0 and a line starts with `+`, and the task subagent followed
    [docs/dev/task-subagent/rebase-conflicts.md](rebase-conflicts.md) for this task, do
    [the take check](rebase-conflicts.md#the-take-check) of that page. The task subagent is then the driver of that page
    and recorded `<taken>` at its step 11. Use `<commit>` as the pushed tip, the same `<base>` and the landed commit
    that `tasker task merge` printed. Use only the two facts of the take check. Step 17 of that page already compared
    the local tip before step 20 deleted the local task branch. If the task subagent did not follow that page for this
    task, do not do the take check. If the patch check fails and the take check does not pass, delete nothing. For
    example, a fact does not hold, or a command of the take check fails. The task branch on `origin` stays. If the exit
    code is not 0 and not 1, delete nothing. The task branch on `origin` stays. If the exit code is 0, or the exit code
    is 1 and the patch check or the take check passes, delete the task branch on `origin` with a lease:
    `git push --force-with-lease=refs/heads/<task branch>:<commit> origin --delete <task branch>`. With the lease, git
    deletes the branch only when the branch on `origin` is still at `<commit>`. As a result, the delete cannot remove a
    commit that someone pushed to the task branch after the check. If the push succeeds, it exits with 0, and git prints
    `- [deleted] <task branch>`. The step is complete, and the task stays in `finished`. If the push fails, for any
    reason, delete nothing more. For example, if someone pushed a new commit to the task branch after the check, the
    push exits with 1, and git prints `! [rejected] (delete) -> <task branch> (stale info)`. The task branch on `origin`
    stays with the new commit. If someone deleted the branch after the check, the push exits with 1, and git prints
    `error: unable to delete '<task branch>': remote ref does not exist`. For another failure, the task branch on
    `origin` can still exist.
11. After `tasker task finish`, post a comment on the issue that starts with `## Decisions made during implementation`.
    List the choices that the issue did not state, with the reasons. Name each detail that the issue did not give. If
    the issue asks to remove or keep doc passages, the comment also lists each kept and removed passage. It gives the
    reason for each kept passage. A list item of the comment has no bold text at its start. The task subagent writes the
    comment in its final form. Before the post, it follows [the self-check rule](../shared/rules.md#docs) of rules.md.

### The final report

At the end of its work on the ticket, the task subagent gives a final report to the orchestrator. The task subagent
gives the final report as its final answer, not with `SendMessage`, except after a
[refused `SubagentHandback` call](../shared/limits.md#the-answer-wait-rule). The work of the task subagent on the ticket
ends after step 11, or when the orchestrator tells the task subagent to end its work, for example in step 1 of
[the defer rule](../orchestrator/pick-the-tickets.md#the-defer-rule). The report gives these items:

- The result: the landed commit, the number of review loops, the files that landed and, for each doc that landed, the
  sections that changed. If the work of the task subagent ended before `tasker task finish`, for example after the
  orchestrator told the task subagent to end its work, the result gives the state of the task and the reason for the end
  of the work. In that case, for a stacked task, the result also gives the start base of the last read, or says that the
  task subagent holds no start base.
- Each finding that the task subagent dismissed, with its reason.
- For a task subagent with an entry of [the task list](../orchestrator/handoff-orchestrator.md#the-task-list) in its
  prompt: the report carries into it the dismissed findings, the edge cases, the false claims and each
  `tasker task retry` of the verify-failure rule that the entry names. The new task subagent does not lose them.
- For a stopping-point report, the files that the work of the task changed so far, as
  [the task list](../orchestrator/handoff-orchestrator.md#the-task-list) needs them.
- Each leftover that the task subagent fixed under [the leftover exception](review-findings.md#review-findings). For
  each one, the item gives the finding and the false text. It also gives the earlier loop or other step of the ticket
  that made the text false. The item also says that no sixth review ran.
- The edge cases that the task subagent left out (see ["Review findings"](review-findings.md#review-findings)).
- Each claim of the issue that was no longer true and each conflict (see
  [the issue check](plan-review.md#the-issue-check)). For a false claim, the bullet gives the current fact and the
  command that shows it. For a conflict, it gives the requirement, the conflicting rule or decision, the command or the
  doc that shows it, and the resolution: the change in the feedback text of the refine of step 4, the text of the plan
  that already resolves the conflict, or the answer of the user. If the task branch already held commits at the issue
  check, also the files that the task subagent read from the base commit and how. The bullet also gives each claim that
  the task subagent cannot test, because the issue names no ticket and no date for an output of the installed tasker.
- Each fact of `docs/dev/shared/tasker-commands.md` that names the installed tasker, that the ticket depends on, and
  that the task subagent cannot test (see
  [the facts of the installed tasker](../shared/tasker-commands.md#the-facts-of-the-installed-tasker)). For each such
  fact, the bullet gives the fact and the reason that the task subagent cannot test it. The bullet covers only a fact
  that the issue does not state. The bullet of the issue check covers a fact that the issue states.
- Each measure that changes [the state of the user](plan-review.md#the-state-of-the-user) and that the user declined,
  with the fact that stays untested.
- Each task worktree or local task branch that stays, with its path.
  [The own-worktree rule](../shared/limits.md#the-own-worktree-rule) says when one stays.
- Each `tasker task retry <issue>` that the task subagent ran under
  [the verify-failure rule](verify-failures.md#the-verify-failure-rule). For each such retry, the bullet gives the place
  that ran the failed `tasker task verify`, for example step 5 of [Run one ticket](#run-one-ticket). It also gives the
  cause of the failure that the task subagent found, as the verify-failure rule says. If nobody measured the cause, the
  report marks it as not measured, as for a lesson. The bullet covers no other `tasker task retry`, for example the
  retry after a timeout of `tasker task execute`.
- The lessons. For each fact of a lesson, the report names the command or the read that measured it. The report marks
  each cause or claim that nobody measured as not measured.

The orchestrator sorts the lessons. A lesson that is a rule for the repo or for task subagents goes where the new-rule
bullet of ["The prompt of a task subagent"](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) says.

A final answer that the task subagent gives before the end of its work is an interim report, not the final report. That
final answer gives the state of the task, says if the task subagent stopped, and says that the task subagent waits.
Examples are the final answer of [the answer-wait rule](../shared/limits.md#the-answer-wait-rule) and the end of the
turn after a quota stop in
["What the task subagent does" in "Quota"](../orchestrator/quota.md#what-the-task-subagent-does).

### The comeback rule

This rule covers a ticket that already has a task in flight when its task subagent starts, for example a parked task
that came back (see [the defer rule](../orchestrator/pick-the-tickets.md#the-defer-rule)). The task already exists, so
the task subagent does not run `tasker task start` or `tasker task plan`. If the prompt gives an entry of
[the task list](../orchestrator/handoff-orchestrator.md#the-task-list) with a start base, that start base counts as the
start base of the last read. It wins over each `## Parked task` comment. If the prompt gives no entry, or the entry
gives no start base, the rest of this rule holds as written. If the issue has a comment that starts with
`## Parked task` (step 6 of the defer rule), the task subagent reads the last such comment. Then it runs
`tasker task show <issue>`. If the `base:` line has the form `refs/heads/<parent branch>`, the task is stacked. Then the
task subagent takes the start base only from the last `## Parked task` comment of the orchestrator account,
`codeguru42`. A comment of another account does not count, because any GitHub user can post a comment, as for
[the issue check](plan-review.md#the-issue-check). An earlier `## Parked task` comment of that account does not count
either. The value from the comment is the start base of the last read. It lives until the next read of the start base
that [the same-patch rule](review-findings.md#review-findings) names. If that last comment gives no start base, or no
such comment of that account exists, the task subagent holds no start base. Then each step that uses the start base does
what it says for a task subagent that holds no start base. For example, the diff read and the commit check stop. Then
the task subagent does [the remote setup](#the-diff-read). Then the task subagent makes the task worktree as
[the own-worktree rule](../shared/limits.md#the-own-worktree-rule) says. The branch-exists case can apply. The make
changes no task. If the task is in `quota_blocked`, `interrupted` or `awaiting_quota_approval`, the task subagent
follows ["What the task subagent does" in "Quota"](../orchestrator/quota.md#what-the-task-subagent-does), and it does
not do the rest of this rule. Otherwise, the task subagent runs
`git merge-base --is-ancestor origin/<base branch> tasker/<task branch>`. If the exit code is 1, the base branch moved.
In that case, if `tasker task show <issue>` lists `update-branch`, the task subagent runs `tasker task update-branch`.
If `tasker task show <issue>` does not list `update-branch`, the task subagent does not run it. The diff read before
`tasker task accept` finds the move later. If `tasker task update-branch` reports a rebase conflict, the task subagent
follows [docs/dev/task-subagent/rebase-conflicts.md](rebase-conflicts.md), as
["Land the work"](../orchestrator/land-the-work.md#land-the-work) says. If a step of that page stops, a command fails,
or the exit code is not 0 and not 1, the task subagent [stops](../shared/limits.md#the-answer-wait-rule). Otherwise, the
task subagent continues ["Run one ticket"](#run-one-ticket) from the state that `tasker task show <issue>` prints. After
`tasker task update-branch`, "Land the work" gives the next commands for the states that it names. For another state,
for example `failed`, the task subagent follows the commands that `tasker task show <issue>` prints.

If `tasker task show` reports `approved`, use this step 5 recovery path whether the task returned or
`tasker task approve` refused. Do not run `tasker task approve` again. Use the saved output of a successful approval or
an existing step 5 stop report as evidence. Apply [the stop rule](plan-review.md#the-stop-rule) to that evidence and any
answer or clearance in the prompt. If a stop applies and no report was sent, send the report under
[Land the work](../orchestrator/land-the-work.md#land-the-work) before waiting for an answer. If the report was already
sent, wait for an answer to it. Keep the task in `approved` while you wait. Apply the stop rule's unapprove path for an
unnecessary edit. After an answer or clearance, follow the stop rule's state-read steps before you execute, unapprove or
refine.

If the saved approval output shows no stop and no earlier stop report remains open, send the plan file list under
[Land the work](../orchestrator/land-the-work.md#land-the-work), then run `tasker task execute` without waiting for a
reply. A `tasker task show` hint to run `execute` does not clear a stop. If the approval output is missing but the
prompt gives an answer or clearance, apply it through the stop rule and use its state-read steps before acting. When
clearance leaves no stop open, send the plan file list and run `tasker task execute`. If neither the approval output nor
a stop report is available, and the prompt gives no usable answer or clearance, report what is missing and wait. Do not
execute while this check waits.

At each `tasker task update-branch` of this rule that [the same-patch rule](review-findings.md#review-findings) covers,
the task subagent does each read of that rule that belongs to the update. Examples are the first patch id before the
update and the second patch id after it.

### The base rule

This rule covers each command of [the orchestration pages](../../orchestrator.md) that uses `origin/<base branch>`. A
stacked task is a task that `tasker task start` based on the branch of its parent (see
[the stacked-ticket rule](../orchestrator/pick-the-tickets.md#the-stacked-ticket-rule)).

Before each such command, the task subagent reads the `base:` line of `tasker task show <issue>`. The task subagent does
these steps:

1. If the line has a plain name, use `origin/<base branch>` as the command says.
2. If the line has the form `refs/heads/<parent branch>`, the task is stacked. Right before the command, run
   `git fetch tasker`. Then use `tasker/<parent branch>` in place of `origin/<base branch>`. If the step already ran
   `git fetch tasker` or `git fetch --multiple tasker origin` right before the command, it needs no second fetch.
3. In step 2, right after the fetch, run `git rev-parse --verify tasker/<parent branch>`. If the read succeeds, each
   command of the step uses the printed hash in place of `tasker/<parent branch>`. The reason: the prune of step 10 of
   ["Run one ticket"](#run-one-ticket) in another session can delete the ref between two commands. If the read fails, do
   step 4.
4. Run `tasker task show <full key of the parent>`. If the `state:` line of the parent is `landed`, `finishing`,
   `cleanup_failed` or `finished`, the parent [has landed](../code/workspaces.md#stacked-task). If the parent has landed
   and the `base:` line of the parent has a plain name, run `git fetch origin`, and then
   `git rev-parse --verify origin/<base branch of the parent>`. `<base branch of the parent>` is the plain name of the
   `base:` line of the parent. Each command of the step uses this printed hash in place of `tasker/<parent branch>`.

   In each other case, and when a command of this step fails, the step that uses the base fails. A task subagent then
   [stops](../shared/limits.md#the-answer-wait-rule) and reports the error, and the orchestrator follows
   [the failure rule](../shared/limits.md#the-failure-rule).

A `tasker task update-branch` with no conflict moves a stacked task onto the base that the walk ends on after the parent
lands.

A task subagent of a stacked task meets a landed parent at `tasker task refine`, `tasker task execute`,
`tasker task verify`, `tasker task review` and `tasker task accept`. The moved-base guard refuses each of them (see
[the stacked-task guards](../code/workspaces.md#stacked-task)). After `tasker task finish` of the parent,
`tasker task refine` in `awaiting_plan_review` meets the same guard.
[The facts of the installed tasker](../shared/tasker-commands.md#the-facts-of-the-installed-tasker) say what happens in
each case.

These steps use the base: the comeback rule, the diff read, [the issue check](plan-review.md#the-issue-check),
[the broken-commit steps](verify-failures.md#the-broken-commit-steps),
[the commit check](verify-failures.md#the-commit-check), [the same-patch rule](review-findings.md#review-findings), and
steps 3 to 5 of [docs/dev/task-subagent/rebase-conflicts.md](rebase-conflicts.md) when those rules do them. Step 7 of
[Run one ticket](#run-one-ticket) also uses the base.

For a stacked task, the diff of the diff read and the first patch id of the same-patch rule, with its text id, use the
start base in place of `tasker/<parent branch>`. The base commit of step 4 of
[the commit check](verify-failures.md#the-commit-check) also uses the start base. The base commit of the refine of step
4 in [the broken-commit steps](verify-failures.md#the-broken-commit-steps) also uses the start base. The base commit of
step 7 of [Run one ticket](#run-one-ticket) also uses the start base. The reason: after a rewrite of the parent,
`tasker/<parent branch>` holds commits that are not under the task branch.

Step 4 of [docs/dev/task-subagent/rebase-conflicts.md](rebase-conflicts.md) does not stop for a stacked task when the
diff read, the comeback rule or the commit check does the steps of that page.
[The manual fix](verify-failures.md#the-manual-fix) and the procedure for a rebase conflict keep the stop of step 4 for
a stacked task whose parent has not landed.

### The add-work rule

If the task is in `awaiting_work_review` and the task subagent must add work, the task subagent runs
`tasker task review <issue> "<feedback>"`. The task subagent adds
[the repo-files rule](plan-review.md#the-repo-files-rule) to the feedback text. The task reaches `awaiting_work_review`
after a review with no findings in step 5 or step 9, or after the task subagent dismisses all the findings in step 7. In
this state, `tasker task refine` refuses to run. The work can come from the orchestrator, for example. After
`tasker task review <issue> "<feedback>"`, the task goes to `refining`, and tasker makes a new plan revision. Then the
task goes to `awaiting_plan_review`. Then the task subagent does steps 3 and 4 for the new plan, and steps 5 to 8 again,
starting with `tasker task approve`. After review 5, [the leftover exception](review-findings.md#review-findings) says
which steps follow.

### The diff read

Before each `tasker task accept` of step 9, the task subagent reads the full diff of the task branch against the base
branch, unless [the docs-only update](review-findings.md#the-docs-only-update) applies. The task subagent does this also
after a review with no findings. In one milestone, this read found real duplication and false doc text on four tickets
where the review found nothing. In the local clone of the orchestrator, the task subagent does the remote setup. The
remote setup is steps 1 to 5 of [docs/dev/task-subagent/rebase-conflicts.md](rebase-conflicts.md#procedure). The clone
gets the read-only `tasker` remote, and the task subagent reads the base branch. The fetch of step 5 fetches both
remotes. It reads the tasker clone through the read-only `tasker` remote, and it changes nothing there. Then the task
subagent does [the update rule](../shared/limits.md#the-update-rule) in the task worktree. The task subagent reads whole
files of the task there. Then the task subagent runs `git diff origin/<base branch>...tasker/<task branch>`. For a
stacked task, the task subagent runs `git diff <start base>...tasker/<task branch>` in place of that command.
`<start base>` is the start base of the last read, as [the same-patch rule](review-findings.md#review-findings) defines
it. After a rewrite of the parent, `tasker/<parent branch>` holds the old commits of the parent, and a diff against it
shows them too. A diff from the start base shows only the work of the task. If the task subagent holds no start base,
the diff read stops. The task branch is on the `branch:` line of `tasker task show <issue>`. The task subagent reads the
full diff.

A same patch id or a [same-patch review](review-findings.md#review-findings) does not replace this read. The patch id
covers only the diff of the task. The diff read also reads whole files of the task after the update and searches each
test file. On #543 (2026-10-30), the task subagent did not read the full diff again before its last `tasker accept`,
because the patch id stayed the same. [The docs-only update](review-findings.md#the-docs-only-update) gives the one case
where the task subagent can skip this read.

If the full diff is too large for one context, the task subagent can split the read. This choice is open on purpose, and
the task subagent makes it. The mechanical files of a commit are the files that the task subagent names as files with a
change of form only. Examples of such a change are a format pass and a prose wrap. The machine proof is
`git diff --word-diff=porcelain <commit>~1 <commit> -- <mechanical files>`. It shows whether the mechanical files change
a word.

The commits of a split read are the commits of the range of the diff read command, for example
`git log --format=%H origin/<base branch>..tasker/<task branch>`. For a stacked task, the start base takes the place of
`origin/<base branch>`. In a split read, the task subagent reads the diff of each commit itself, with
`git diff <commit>~1 <commit>`. The one exception is the mechanical files of a commit with the machine proof.

For the mechanical files of a commit, the task subagent runs the machine proof. An exit code of 0 is a success of the
proof. Each other exit code is a failed command of the diff read. A changed word is a line of the proof that starts with
`-` or `+`. The two header lines of each file do not count. If the proof shows a changed word, the task subagent reads
the diff of those files itself.

If the proof shows no changed word, the task subagent starts subagents with the Agent tool. The parts split the output
of `git diff <commit>~1 <commit> -- <mechanical files>` into ranges of lines with no gap and no overlap. Each subagent
reads one part, line by line. Each subagent reports the line count of its part and its findings to the task subagent.
The reports are part of the own diff read of the task subagent.

The task subagent chooses the number of parts and whether the subagents run in parallel. This choice is open on purpose.
The sum of the line counts of the parts equals the output of
`git diff <commit>~1 <commit> -- <mechanical files> | wc -l`. A sum that does not match is a failed command of the diff
read. The task subagent applies [the add-work rule](#the-add-work-rule) to each finding of a subagent, in the same way
as for a finding of the task subagent.

A split read of this form counts as the full read. The reason: the machine proof shows that no word changes. The
subagents read each line, and the task subagent reads each other change itself. On #506, the full diff had 12726 lines.
Six parallel subagents read the wrap commit, and the task subagent ran the machine proof.

The task subagent also searches each test file of the diff for a helper name that is defined two times, for example in
the test file and in `test/helpers/`. A clean review missed such copies on more than one ticket. Such a copy is a
duplication. If the task subagent finds a duplication, a fact that the docs lost, or a doc sentence that is false, it
adds the work with the add-work rule. ["Review findings"](review-findings.md#review-findings) limits the number of
loops. Right before `tasker task accept`, after the task subagent read the diff, the task subagent fetches again, as
[the base rule](#the-base-rule) says: `git fetch --multiple tasker origin` for a stacked task, and `git fetch origin`
for a plain base. Then it runs `git merge-base --is-ancestor origin/<base branch> tasker/<task branch>`. This command
uses `origin/<base branch>` one time, so it needs no hash read. If the exit code is 0, the task branch contains the tip
of the base branch, and the task subagent runs `tasker task accept`. If the exit code is 1, the base branch moved, for
example `origin/main`. The task subagent does not run `tasker task accept`. Before `tasker task update-branch`, the task
subagent does each read of [the same-patch rule](review-findings.md#review-findings) that belongs to that update, for
example the first patch id. Then it runs `tasker task update-branch` and continues step 9 as it says after
`tasker task update-branch`. The reads of the same-patch rule are not commands of the diff read, and that rule gives the
result of a failed read. The last fetch and `git merge-base` are commands of the diff read. An exit code of
`git merge-base` that is not 0 and not 1 is a failure. A failed step of the update rule is a failed command of the diff
read. If a step or a command of the diff read fails or stops, the task subagent
[stops](../shared/limits.md#the-answer-wait-rule). Nothing changes in the repo or the worktrees of tasker. The report of
the stop takes the place of the person who decides on that page.

### The measure rule

This rule covers an issue that asks for a measure of the work, for example a test loop with a count of failures. The
task subagent of the ticket takes the measure itself. It takes the measure in each diff read, after it reads the full
diff and before the last fetch of the diff read. The task subagent takes the measure in the task worktree, after the
update of the diff read. If the issue asks for a measure at a named point of the work, the task subagent takes that
measure on the commit of that point. For example, a measure "after the fix of the test race" runs on the commit of that
fix, before the later commits of the task. The task subagent checks out that commit in the task worktree and names its
hash with the numbers. After the measure, the task subagent runs `git switch <task branch>` in the task worktree. A
failed switch is a failed command of the diff read, so the diff read [stops](../shared/limits.md#the-answer-wait-rule)
as it says. A measure with no named point runs as this rule says. The result of the measure is an answer, not a failure
of the diff read. For example, a count of failures, or a test command that exits with a code that is not 0, is a result.
The task subagent records the result and continues the diff read. A command of the measure that cannot start, for
example because `npm ci` fails, is also a failed command of the diff read. The diff read then stops, as it says. The
task subagent does not rely on the execute session for the numbers. No read-only `tasker` command prints the last
message of that session. A direct read of a transcript of tasker follows
[the own-worktree rule](../shared/limits.md#the-own-worktree-rule). On #111, the task subagent measured the loops of the
test again in its own worktree of the task branch. The task subagent gives the commands and the numbers of the last
measure in the comment of step 11.
