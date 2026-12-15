---
name: land-the-work
description: Load this document when you order and land task branches.
---

# Landing order

The readers of this page are the orchestrator and the task subagents.
[The base rule](../task-subagent/run-one-ticket.md#the-base-rule) covers each command of this page that uses
`origin/<base branch>`.

## Land the work

The steps to land a ticket are in ["Run one ticket"](../task-subagent/run-one-ticket.md#run-one-ticket). This section
gives the rules between tickets. The wait rules are the bullets of [Land the work](#land-the-work) from "The later task
subagent does the steps of ..." to "If the orchestrator changes the landing order", [the hold rule](#the-hold-rule) and
[the stuck-task rule](#the-stuck-task-rule). These bullets include the start-state bullet ("The start state is ..."),
the bullet "To wait" and the bullet "Only the user changes a landing order of the overlap rule".

- After `tasker task approve <issue>` succeeds, the task subagent reads its stderr and applies the fourth case of
  [the stop rule](../task-subagent/plan-review.md#the-stop-rule). After those reads, it sends the orchestrator the full
  list of files that the plan changes. Include each counted task named in the approve warning and all its shared files,
  including files that the issue names. Send the list even when the stderr has no warning or compare note. For a
  fourth-case stop, before or after approval, report the full plan file list, each counted task's issue key, milestone
  result and known shared files, every compare note, and each milestone-read result used for the decision, including
  failed reads and reused results. For a failed branch read, name the task and files that remain unknown because the
  read failed. After approval, the stop report serves as the file-list send. The task subagent ends the turn in
  `approved` and follows the answer-wait rule. The orchestrator answers every fourth-case stop report. For a
  pre-approval report, it compares and answers before the task subagent runs `tasker task approve`. The orchestrator
  uses [the overlap rule](#the-overlap-rule) to set the task comparison scope. It compares the report's plan files with
  each task's branch diff and latest plan in that scope. If a global compare note names no task or overlap, the
  orchestrator compares with the other tasks in flight under that rule. If the overlap rule already read a task's plan
  because its branch diff was empty, the orchestrator reuses that result. Otherwise, it reads that task's latest plan
  once. A path named only for context in the other plan does not count as a changed file. For each overlap and each
  compare note that calls for a stop, the answer gives the needed decision or says that the comparison found no overlap.
  A report can include a compare note that did not cause the stop; omitting an answer to that note does not block
  progress. If the report includes a failed branch read, the answer also addresses the files that remain unknown. Follow
  [the stop rule](../task-subagent/plan-review.md#the-stop-rule) for the next action after the answer. If no stop
  applies, the task subagent sends the list before it runs `tasker task execute`.
- If the edit of a shared file is not required, the task subagent removes it in a refine. For an approved plan, follow
  step 5 of [Run one ticket](../task-subagent/run-one-ticket.md#run-one-ticket), including its unapprove and refine
  path. If the edit is required, [the overlap rule](#the-overlap-rule) says whether the two tickets get a landing order.
- When the orchestrator sets the landing order, it tells the later task subagent which ticket must land first. The
  earlier ticket is the ticket that must land first. The later task subagent is the task subagent of the ticket that
  lands after it. The earlier task subagent is the task subagent of the earlier ticket.
- The later task subagent does the steps of "Run one ticket" up to `tasker task accept` in step 9. Before it runs
  `tasker task accept`, it waits until the issue of the earlier ticket is closed. While the later task subagent waits,
  the task is in `awaiting_work_review`.
- The start state is the state of the earlier task before a wait on a landing order of the overlap rule. Before the
  orchestrator tells the later task subagent to wait, it reads this state with `tasker task show <issue>`. The
  orchestrator reads it before each wait, also before a new wait. If the earlier task is far from landing, for example
  in `awaiting_plan_review`, the orchestrator tells the user. If the start state is before `awaiting_work_review`,
  [the hold rule](#the-hold-rule) also applies. If `tasker task show <issue>` fails,
  [the failure rule](../shared/limits.md#the-failure-rule) applies, and the start state is unknown.
- To wait, the later task subagent reads the state of the issue of the earlier ticket one time:
  `gh issue view <number> --json state -q .state`. If the state is `OPEN`, the later task subagent reads it again every
  30 seconds until it is `CLOSED`. The later task subagent waits at most 60 minutes from the first read. With each read
  of the issue state, the later task subagent also reads the state of the earlier task on the `state:` line of
  `tasker task show <earlier issue>`, for example `state: landed`. If the earlier task is in `landed`, `finishing` or
  `finished`, the later task subagent follows the bullet "When the issue of the earlier ticket is closed". After the
  `tasker task update-branch` of that bullet, the later task subagent stops reading the task state. The 60-minute limit
  still counts from the first read of the issue state. If `tasker task show <earlier issue>` fails, the later task
  subagent reads no more task states in this wait, and it waits for the close of the issue.
- If the state is still `OPEN` 60 minutes after the first read, the later task subagent stops waiting. To stop waiting
  means that the later task subagent stops reading the issue state and the state of the earlier task.
- If the earlier task subagent [stops](../shared/limits.md#the-answer-wait-rule) or ends its work before the issue of
  the earlier ticket closes, the orchestrator tells the later task subagent to stop waiting. Then the later task
  subagent stops waiting. For example, the earlier task subagent stops after its last loop of
  ["Review findings"](../task-subagent/review-findings.md#review-findings). Or it reports a rebase conflict that it does
  not fix (see [docs/dev/task-subagent/rebase-conflicts.md](../task-subagent/rebase-conflicts.md)). Or it stops in
  [the CI wait](../task-subagent/ci-wait.md#the-ci-wait), for example when no run showed.
- This bullet covers two tickets of the orchestrator. If the earlier task subagent stops to wait for a decision of the
  user, the orchestrator changes the landing order at once. It changes the order as the bullet "If the orchestrator
  changes the landing order" says. It does not let the later task subagent wait until the end of its 60 minutes. In one
  milestone, two waits of 60 minutes were lost this way. For a landing order of the overlap rule, the bullet "Only the
  user changes a landing order of the overlap rule" applies.
- If the later task subagent stops waiting, for either reason, it stops and reports that it stopped waiting, and why.
- After the later task subagent reports that it stopped waiting, the orchestrator decides the next step and tells the
  user. For a landing order between two tickets of the orchestrator, the orchestrator tells the later task subagent to
  wait again. Or it changes the landing order so that the later ticket lands first. For a landing order of the overlap
  rule, [the stuck-task rule](#the-stuck-task-rule) gives the next step.
- Only the user changes a landing order of the overlap rule, because the earlier ticket belongs to another orchestrator.
  The words of the user about a landing order reach one orchestrator through its question pane. An example is the
  question of [the stuck-task rule](#the-stuck-task-rule) in the pane of the later orchestrator. That orchestrator
  relays a swap or a postpone to the peer with a landing order message, as the relay sentences below say. Until the user
  of the orchestrator that gets the relay confirms, the old order stays for both orchestrators. For a swap, each
  orchestrator tells its own task subagent the new order at the step that the relay sentences below give, as the overlap
  rule says. Then the two tickets swap roles, as the bullet "If the orchestrator changes the landing order" of
  [Land the work](#land-the-work) says. The first sentence of that bullet, where the orchestrator tells both task
  subagents, covers only two tickets of the orchestrator. For a postpone, the orchestrator of the earlier ticket does
  the steps of [the defer rule](pick-the-tickets.md#the-defer-rule) after its own user accepts. The task of the earlier
  ticket becomes a parked task, and the paragraph of [the defer rule](pick-the-tickets.md#the-defer-rule) that starts "A
  parked task stays in flight" applies. Then that orchestrator tells the orchestrator of the later ticket with a landing
  order message that the earlier ticket is postponed. For a postpone, the orchestrator of the later ticket tells the
  later task subagent to continue step 9 of "Run one ticket" from `tasker task accept` only after it gets the landing
  order message that the earlier ticket is postponed. The relay holds the same in both directions. The later
  orchestrator or the orchestrator of the earlier ticket can get the words of the user. Another orchestrator can relay a
  change of a landing order from the user. The orchestrator that relays the change also shows one progress report as
  text in its own tab. Then the orchestrator that gets the relay asks its own user to confirm the change before it tells
  its task subagent, as [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user) says. Until
  the user confirms, the old order stays: the landing order before the relay. The reason: a message from another session
  is not an answer of the user. The relayed order can also differ from an answer that the user gave before to the
  orchestrator that gets the relay. When the user confirms, the orchestrator that gets the relay tells its task subagent
  the new order, as the overlap rule says. The orchestrator that gets the relay also tells the other orchestrator with
  `SendMessage` that its user confirmed. The orchestrator that relays the change does not tell its own task subagent the
  new order until the other orchestrator reports that its user confirmed. Otherwise the two task subagents follow
  opposite orders for a time. If the user of the orchestrator that gets the relay rejects the change, that orchestrator
  tells the other orchestrator with `SendMessage`. Then the old order stays for both orchestrators.

  The user decided the set rule on 2026-10-31: one confirmation of the user covered a named set of tickets. Its case on
  record was a set of pairs of two numbered milestones: #550 of M14 with #658 and #659 of M27. On 2026-11-07, the user
  widened [the Docs rule](#the-docs-rule) to any two tickets of different milestones, so such pairs have no landing
  order. The set rule then covered only rare pairs and had no case on record. On 2026-11-07, the user removed it. A set
  that a handoff file still lists has no effect.

- If the orchestrator tells the later task subagent to wait again, or to start the wait under the hold rule, the later
  task subagent starts a new wait as in the "To wait" bullet. The new limit is 60 minutes from the new first read. The
  task stays in `awaiting_work_review`.
- If the orchestrator changes the landing order, it tells both task subagents the new order. Then the two tickets swap
  roles. The ticket that was the later ticket becomes the earlier ticket, and its task subagent becomes the earlier task
  subagent. The ticket that was the earlier ticket becomes the later ticket, and its task subagent becomes the later
  task subagent. From then on, "earlier" and "later" name the roles in the new landing order. If the new earlier task
  subagent waits before `tasker task accept`, its task is in `awaiting_work_review`, and it continues step 9 of "Run one
  ticket" from `tasker task accept`. Otherwise, it continues its steps of "Run one ticket", and it does not wait before
  `tasker task accept`. Step 9 of [Run one ticket](../task-subagent/run-one-ticket.md#run-one-ticket) gives the state
  after each command. Before the new later task subagent runs `tasker task accept` in step 9, it follows the wait rules
  of this section, from the bullet "The later task subagent does the steps of ...". The orchestrator changes a landing
  order only between two of its own tickets. For a landing order of the overlap rule, the bullet "Only the user changes
  a landing order of the overlap rule" applies.
- When the issue of the earlier ticket is closed, or when the earlier task is in `landed`, `finishing` or `finished`,
  the later task subagent runs `tasker task update-branch`. The later task subagent reads the state of the earlier task
  as the bullet "To wait" says. In `landed`, the work of the earlier ticket is already on `main`. The CI wait and
  `tasker task finish` of the earlier task subagent can still take up to 30 minutes. On 2026-10-17, the user told the
  task subagent of #231 to run `tasker task update-branch` while the task of its parent #229 was in `landed` and waited
  for its CI run. The task goes from `awaiting_work_review` to `executed`. For a stacked task,
  [the base rule](../task-subagent/run-one-ticket.md#the-base-rule) says what this update does. The later task subagent
  then reads the `base:` line again, as [the base rule](../task-subagent/run-one-ticket.md#the-base-rule) says. Then the
  later task subagent continues step 9 of "Run one ticket" from its `tasker task verify`. If `tasker task verify` fails,
  the later task subagent follows
  [the verify-failure rule](../task-subagent/verify-failures.md#the-verify-failure-rule). If the issue of the earlier
  ticket is still open when the later task subagent reaches `tasker task accept`, the later task subagent waits for the
  close, as the bullet "To wait" says. If the later task subagent did not start that wait yet, for example under the
  hold rule, it starts the wait. If the later task subagent already ran `tasker task update-branch` after the earlier
  ticket landed, the sentences above do not apply. The later task subagent runs no second `tasker task update-branch`
  and continues step 9 of "Run one ticket" from `tasker task accept`. The
  `git merge-base --is-ancestor origin/<base branch> tasker/<task branch>` of
  [the diff read](../task-subagent/run-one-ticket.md#the-diff-read) right before `tasker task accept` finds a later move
  of the base branch. On 2026-10-17, the task subagent of #248 updated its branch from `executed` after its parent #252
  landed, and then asked the orchestrator about a second update.
- The later task subagent of a stacked task never runs `tasker task merge` or `tasker task mark-landed` before the issue
  of the parent is closed, because the landing guard refuses a stacked task whose parent did not land and whose task did
  not move (see [the stacked-task guards](../code/workspaces.md#stacked-task)).
- If a refine, or the `tasker task review <issue> "<feedback>"` of the add-work rule, must change a file that another
  ticket changed and landed after this task started, the task subagent runs `tasker task update-branch` first. Otherwise
  the new work uses the old text of the file, and the rebase at landing can conflict.
- If the task is in `reviewed` (a refine of step 8) or in `awaiting_work_review` (work for the add-work rule),
  `tasker task update-branch` moves the task to `executed`. Then the task subagent runs `tasker task verify`. If the
  verify passes, the task goes to `awaiting_work_review`, and the task subagent runs `tasker task review`. If it fails,
  the task subagent follows [the verify-failure rule](../task-subagent/verify-failures.md#the-verify-failure-rule).
- The new review is a full review pass. It reports the open findings again as still open, and it can also report new
  findings.
- If the new review has findings, the task goes to `reviewed`, and the task subagent goes to step 6. Steps 6 to 8 then
  read, dismiss and refine all the open findings. If the task subagent must also add work (the task was in
  `awaiting_work_review`), the task subagent puts that work in the feedback of the refine of step 8. If the task
  subagent dismisses all the findings in step 7 instead, the task goes to `awaiting_work_review`, and the task subagent
  follows the add-work rule instead of going to step 9.
- If the new review has no findings, the task stays in `awaiting_work_review`, and `tasker task refine` refuses to run.
  In that case, if the task subagent still must make the change, it follows
  [the add-work rule](../task-subagent/run-one-ticket.md#the-add-work-rule). Otherwise, the task subagent goes to
  step 9.
- If the task was in `reviewed`, the review before `tasker task update-branch` and the later review count as one loop
  when the later review has complete evidence. If the later review fails because required evidence is incomplete, it
  adds zero loops and the earlier review keeps its count, as
  [Review findings](../task-subagent/review-findings.md#review-findings) says.
- If the task is in `awaiting_plan_review` (a refine of step 4), `tasker task update-branch` keeps the task in
  `awaiting_plan_review`. Then the task subagent runs the refine of step 4.
- If a stacked task is in `approved` and its parent is in `landed`, `tasker task update-branch` moves the base of the
  task to the base that the walk ends on. On 2026-10-18 at 08:09, the parent #340 of #347 was in `landed`, and
  `origin/main` was the tip of #340. `tasker task update-branch` of #347 printed that the parent landed, and it moved
  the base to `main`. The head of the task did not move, so no demotion happened. The task stayed in `approved` with its
  approval, and no refine was needed.
- If `tasker task update-branch` reports a rebase conflict, the task subagent follows
  [docs/dev/task-subagent/rebase-conflicts.md](../task-subagent/rebase-conflicts.md). The task subagent does not copy
  that procedure.
- Before the orchestrator sends added work or an answer to a task subagent, the orchestrator reads the state of the task
  with `tasker task show <issue>`. The orchestrator runs this command itself. It does not send a message to the task
  subagent only to learn the state, because a message to a task subagent that has ended starts the task subagent again
  (see ["Terms"](quota.md#terms) in ["Quota"](quota.md#quota)). The message with the work or the answer names the state
  that the orchestrator found. The state can change while a message waits, and the next command then depends on the new
  state.
- When the orchestrator edits an issue body, or posts a comment that starts with `## Change of scope` or
  `## Design gap`, while the task subagent of that ticket runs, the orchestrator sends all the changes together, before
  the next refine of the task subagent. Each issue edit and comment follows the shared rules in
  [Issue and comment text](../issue-text.md). On #117, edits that arrived one by one cost extra refines. After a comment
  that starts with `## Change of scope`, the orchestrator also follows the open-question note procedure in
  [the change-of-scope comment](../task-subagent/plan-review.md#the-change-of-scope-comment) for each open issue with no
  task that names the changed fact. Before each such edit or post, the orchestrator follows
  [the self-check rule](../shared/rules.md#docs) of rules.md.
- This bullet covers a change to an issue in flight by an orchestrator. The requester is the orchestrator that wants the
  change. The requester does not edit the body. The orchestrator of the task is the orchestrator of the milestone of the
  issue, found as [The orchestrator of a task](../../orchestrator.md#the-orchestrator-of-a-task) says, except in the
  cases below. Before it changes an issue, the requester first runs `tasker task status` and looks for the full issue
  key in the output. The requester counts the issue as in flight when the output lists a task for it. If the output
  lists no task for the issue, the requester does not follow this bullet. If `tasker task status` fails, the failure
  rule applies. The requester posts no comment, sends nothing to the planner and leaves the body as it is. If the issue
  is in flight, the requester chooses by the kind of change: it puts a correction of what the ticket builds in a comment
  on the issue, and it sends a new requirement to the planner. For a correction, the requester first asks its user, as
  [the stop rule](../task-subagent/plan-review.md#the-stop-rule) says. Then the requester posts
  [a change-of-scope comment](../task-subagent/plan-review.md#the-change-of-scope-comment). Then the requester reads the
  milestone of the issue with `gh issue view <number> --json milestone -q '.milestone.title'`. If `gh issue view` fails,
  the failure rule applies, and the requester leaves the comment on the issue and the body as it is. If the command
  prints an empty line (the issue has no milestone), the requester leaves the comment on the issue and the body as it
  is, and it tells the user. The requester runs the task when the task subagent of the task is a task subagent of the
  requester. If the requester runs the task, the requester is the orchestrator of the task. This case also covers a
  blocker that the requester runs under [the earlier-blocker offer](pick-the-tickets.md#pick-the-tickets). In that case,
  the orchestrator of the task sends no message. If the issue is of the own milestone of the requester and the requester
  does not run the task, the requester tells the user. If the task is not
  [a parked task](pick-the-tickets.md#the-defer-rule), another orchestrator runs the task, and no rule finds which one.
  If the task is a parked task, no orchestrator runs it. In each other case, the requester sends the orchestrator of the
  task one message with `SendMessage` that gives the link of the comment. The requester sends the message to the session
  that [The orchestrator of a task](../../orchestrator.md#the-orchestrator-of-a-task) finds, of the form
  `orchestrator-<slug>`. The requester counts a missing session with the name of the milestone as a failed message. If
  `SendMessage` fails, the failure rule applies, and the requester leaves the comment on the issue and the body as it
  is. Before the orchestrator of the task sends the link of the comment, the orchestrator of the task reads the state of
  the task with `tasker task show <issue>`, as the bullet "Before the orchestrator sends added work or an answer to a
  task subagent" of [Land the work](#land-the-work) says. If `tasker task show <issue>` fails, the failure rule applies
  to the orchestrator of the task. The orchestrator of the task sends no link to its task subagent. The comment stays on
  the issue. If the task is in `accepted` or a later state (`merging`, `landed`, `finishing`, `cleanup_failed` or
  `finished`), the orchestrator of the task sends no link to its task subagent. The orchestrator of the task tells the
  user and the requester that no step takes the correction. If the requester is the orchestrator of the task, the two
  orchestrators are one session, and the orchestrator of the task tells only the user. If the two orchestrators are not
  one session, the orchestrator of the task tells the requester with `SendMessage`, to the session of the requester. If
  `SendMessage` fails, the failure rule applies to the orchestrator of the task. The comment stays on the issue, and the
  body stays as it is. The user decides the next step, for example a new issue after the landing. Otherwise, the
  orchestrator of the task sends the link of the comment to its task subagent, and the task subagent of the task follows
  the steps of the section "The change-of-scope comment" of plan-review.md. The orchestrator of the task makes no
  decision about an edit. For a new requirement, the requester sends the requirement to the planner, as the planner
  bullet of [The prompt of a task subagent](pick-the-tickets.md#the-prompt-of-a-task-subagent) says. The requester sends
  no message to the orchestrator of the task for a new requirement. On 2026-10-15, orchestrator-m8 edited one bullet of
  the body of #194 (Docs) while the task of #194 was in review loop 1, and orchestrator-docs learned of the edit only
  from a later message.
- When the final report of the task subagent of a ticket says that the ticket landed, the orchestrator of the ticket
  does these steps in this order. The final report says this when the task subagent ran `tasker task finish`, which
  closes the issue. First, the orchestrator deletes the jobs of the ticket, as [Delete the job](quota.md#delete-the-job)
  says. Then the orchestrator does [the re-read rule](../shared/doc-reads.md#the-re-read-rule). Then the orchestrator
  does the memory step. Then the orchestrator does [the notice rule](../shared/doc-reads.md#the-notice-rule). Then the
  orchestrator does [the task subagent notice](../shared/doc-reads.md#the-task-subagent-notice). Last, the orchestrator
  reads the board for the next ticket, as [Pick the tickets](pick-the-tickets.md#pick-the-tickets) says. In the memory
  step, the orchestrator searches its memory files for the number of the issue. If the search finds no file with the
  number, the memory step is complete. In each file that names the issue, the orchestrator deletes the lines that the
  landed docs now hold. After the re-read rule, the orchestrator reads the landed docs as
  [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) says. If no line is left besides the frontmatter and the
  links, the orchestrator deletes the file and its line in the index of the memory. If a search, an edit or a delete of
  a memory file fails, the orchestrator tells the user the step and the error. The memory file then stays as it was, and
  the orchestrator continues with the next step of the order. The orchestrator does these steps for each ticket, also
  for a ticket of the milestone "Docs". The user decided the memory step on 2026-10-17 and the order on 2026-10-18.
- A live test is a test of the work of a ticket on a real outside system or with an account of the user. An example is a
  real Jira site of the user. No session runs a live test.

  A ticket that needs a live test does not wait for it. The orchestrator judges whether a ticket needs a live test, and
  this judgment is open on purpose. If the task subagent asks whether the ticket waits, the orchestrator tells it to go
  on with the steps of ["Run one ticket"](../task-subagent/run-one-ticket.md#run-one-ticket). A word of the user can
  still put the ticket on hold, as [A ticket on hold](pick-the-tickets.md#a-ticket-on-hold) says.

  The orchestrator asks the user nothing about the live test before the landing. If the user asks whether the ticket
  waits for its live test, the orchestrator recommends the landing. When the orchestrator tells the user that the ticket
  landed, it also names the live test. The user runs the live test after the merge and the next install of tasker. If
  the test fails, the user files a follow-up issue or asks a planner for one.

  The user decided this rule on 2026-11-03, for #476, a ticket of the Jira tracker that passed all its checks: "for
  issues like this, I will test after merging and installing. Then I will file follow up a ticket if it doesn't work as
  expected."

### The overlap rule

Several orchestrators can run at the same time, for example one for each milestone. The orchestrator of a ticket does
the compare at the routine times and when it receives a fourth-case stop report before approval. The routine times are
before the ticket starts and each time a task subagent sends the list of files after `tasker task approve`. The
orchestrator that does the compare compares the files of the ticket with the files of each task in flight, in every
milestone and not only in its own. For two tickets of different milestones, [the Docs rule](#the-docs-rule) also gives a
landing check for a ticket that is ready to land.

Before the start, the files of the ticket are the files that the shared-file bullet of
[Pick the tickets](pick-the-tickets.md#pick-the-tickets) counts. After `tasker task approve`, the files of the ticket
are the list that the task subagent sends. `tasker task status` lists the tasks in flight.
`gh issue view <number> --json milestone` gives the milestone of a task.

At both moments, the files of each task in flight come from the diff of its branch. The reason: the text of a plan also
names files that the plan does not change, for example a doc that the plan reads. On 2026-10-24, the task subagent of
#406 built its list of shared files from the text of the other plans. The list held overlaps that did not exist, and the
warning of `tasker task approve` named the right files.

The orchestrator that does the compare runs each git command of the compare in its local clone. First, the orchestrator
that does the compare runs `git fetch --multiple tasker origin`. Right after the fetch, the orchestrator that does the
compare runs `git diff --name-only origin/<base branch>...tasker/<task branch>` for each task in flight. The `branch:`
line of `tasker task show <issue>` gives the task branch, and
[the base rule](../task-subagent/run-one-ticket.md#the-base-rule) gives the base. Each diff uses each remote-tracking
ref in only one command, so the diff needs no hash read of its own, as
[the shared-clone rule](../shared/limits.md#the-shared-clone-rule) says. For a stacked task, steps 3 and 4 of the base
rule already give the base as a hash.

If `git diff` exits with 0, the output gives one path on each line. If the output is empty, the diff lists no file. Then
the orchestrator that does the compare takes the files of the task from its plan, with `tasker task show-plan <issue>`.

Any other exit code of `git fetch` or `git diff` is a failure. For example, `git fetch` exits with 128 in a clone with
no `tasker` remote. `git diff` exits with 128 when the task branch is not on the `tasker` remote. If a command of the
compare fails, [the failure rule](../shared/limits.md#the-failure-rule) applies.

For a shared file, the overlap rule sets no landing order, except for a real need. Each ticket lands as soon as it is
ready, so the first ticket that is ready lands first. The list of [the Docs rule](#the-docs-rule) applies to the shared
file, so the ticket that lands second runs `tasker task update-branch`. The orchestrator of each ticket tells its own
task subagent the words "no fixed order, first ready lands" for the shared file.

A real need is a need of one ticket for the code or the docs that the other ticket makes. An example is a ticket whose
output must describe the keys that the other ticket adds. The orchestrator that does the compare judges a real need, and
this judgment is open on purpose. For a real need, the overlap rule sets a landing order. A ticket of the same milestone
or of no milestone then follows the bullets of [Land the work](#land-the-work). Each orchestrator tells its own task
subagent the landing order, also for the ticket that lands first. If a peer runs the other ticket, the orchestrator that
does the compare sends the landing order to that peer, found as
[The orchestrator of a task](../../orchestrator.md#the-orchestrator-of-a-task) says. If the orchestrator runs the other
ticket itself, for example when the slug of its milestone is the own slug or when the ticket is of the own set scope, no
message goes out. If a peer runs the other ticket and the find fails,
[the failure rule](../shared/limits.md#the-failure-rule) applies.

For two tickets of different milestones, [the Docs rule](#the-docs-rule) applies instead of the two paragraphs before
this one. For a stacked ticket and its parent, [the stacked-ticket rule](pick-the-tickets.md#the-stacked-ticket-rule)
wins over the two paragraphs before this one.

The user decided this rule on 2026-11-10. That day, the user answered "Whichever finishes first lands" for #847 and #359
of `M19 — Polish`. The answer came after a ticket held before `tasker task accept` only for its landing order. Earlier
the same day, the user overrode a fixed order with "Land 846 since it is ready".

### The Docs rule

This rule covers only a shared file between two tickets of different milestones. Each of the two tickets has a
milestone, and the two milestones differ. An example is a ticket of the milestone "Docs" and a ticket of a numbered
milestone. Another example is a ticket of "M19 — Polish" and a ticket of "M28 — Codex sessions". The rule also covers
two such tickets of one orchestrator.

For these two tickets, the orchestrator of each ticket sets no landing order for the shared file. The orchestrator of
each ticket sends no landing order to the other orchestrator. Each ticket lands as soon as it is ready, so the first
ticket that is ready lands first. For these two tickets and the shared file, these rules apply:

- The compare of [the overlap rule](#the-overlap-rule). The orchestrator of each ticket still does the compare.
- The landing check. Ready to land means that the task subagent of a ticket reaches `tasker task accept` in step 9 of
  [Run one ticket](../task-subagent/run-one-ticket.md#run-one-ticket). The landing check is the last check of the base
  branch in [the diff read](../task-subagent/run-one-ticket.md#the-diff-read), right before `tasker task accept`. The
  task subagent runs the landing check, and the orchestrators send no message about it.
- The update of the diff read after a landing of the other ticket. If the other ticket lands first, the task subagent of
  the ticket that lands second runs `tasker task update-branch` as
  [the diff read](../task-subagent/run-one-ticket.md#the-diff-read) says.

For these two tickets, the Docs rule wins over the second sentence of the bullet "If the edit of a shared file is not
required". The first sentence of that bullet still applies. No rule of a landing order applies between these two
tickets, because they have no landing order. An example is the wait rules of [Land the work](#land-the-work). A rule of
a landing order is a rule that applies only when a landing order exists. The user decided this rule on 2026-10-15. The
task subagent finds such a shared file itself. It reads the milestones of the other tasks, and the fourth case of
[the stop rule](../task-subagent/plan-review.md#the-stop-rule) does not count a task of another milestone. As a result,
the orchestrator sends the task subagent no message about such a file, and the task subagent does not stop because of a
task of another milestone. The reason: before this change, the orchestrator told its task subagent about each such file,
but only about the tasks in flight that the orchestrator knew of. On 2026-10-24, the prompt of #401 named the Docs tasks
in flight at its start, #388 and #413. Later, `tasker task refine` showed shared files with #417 after plan v1, and with
#387 after the add-work run. Both tasks started after the prompt. Each time, the task subagent stopped under the fourth
case, and the answer was the Docs rule. For a stacked ticket and its parent,
[the stacked-ticket rule](pick-the-tickets.md#the-stacked-ticket-rule) wins over this rule.

On 2026-11-07, the user widened this rule to any two tickets of different milestones. Before that day, the rule covered
only a ticket of "Docs" and a ticket of a numbered milestone. For two tickets of two numbered milestones, the ticket of
the earlier milestone landed first. The reason: under the old order, a ticket of a later milestone can wait for a ticket
of an earlier milestone that makes no progress. The milestone of the later ticket can often land its own tickets first.
The rule keeps its name from its first case, a ticket of "Docs" and a ticket of a numbered milestone.

### The hold rule

This rule covers a landing order of the overlap rule when the start state is before `awaiting_work_review`, for example
`awaiting_plan_review` or `executing`. The later orchestrator is the orchestrator of the later ticket. The later
orchestrator tells the later task subagent not to start the wait of the "To wait" bullet. The later task subagent
[stops](../shared/limits.md#the-answer-wait-rule) before `tasker task accept`. When the hold starts, the later
orchestrator sends one message with `SendMessage` to the orchestrator of the earlier ticket. The later orchestrator
finds that orchestrator as [The orchestrator of a task](../../orchestrator.md#the-orchestrator-of-a-task) says. If the
find fails, [the failure rule](../shared/limits.md#the-failure-rule) applies, the later orchestrator sends no message of
this rule for that task, and it tells the user. The message asks for a report when the earlier task reaches
`awaiting_work_review` or a later state, and when the issue of the earlier ticket closes. The orchestrator of the
earlier ticket sends each of these reports to the later orchestrator with `SendMessage`, to the session of the later
orchestrator. If a message of this rule fails, [the failure rule](../shared/limits.md#the-failure-rule) applies to the
orchestrator that sends it. The later orchestrator reads the state of the earlier task again with
`tasker task show <issue>` when the orchestrator of the earlier ticket or the user reports a change. It also reads it
each time it reads the board after a landing ([Pick the tickets](pick-the-tickets.md#pick-the-tickets)). When the
earlier task is in `awaiting_work_review` or a later state, the later orchestrator tells the later task subagent to
start the wait. The earlier task can go back to a state before `awaiting_work_review` while the later task subagent
waits. Then the later orchestrator tells the later task subagent to stop waiting. Then the hold rule applies again, and
the later task stays in `awaiting_work_review`. On 2026-10-15, #123 went from `reviewed` to `refining` while #168
waited. If the earlier task is in `failed`, `quota_blocked` or `interrupted` when the hold starts or during the hold,
the later orchestrator tells the user. The hold stays until the user decides. When the issue of the earlier ticket is
closed, or when the earlier task is in `landed`, `finishing` or `finished`, the later orchestrator tells the later task
subagent to continue as the bullet "When the issue of the earlier ticket is closed" says. On #129, a wait of 60 minutes
ran out while the earlier task #95 stayed in `awaiting_plan_review`.

### The stuck-task rule

This rule covers a landing order of the overlap rule, after the later task subagent reports that it stopped waiting. The
orchestrator reads the state of the earlier task again with `tasker task show <issue>`. If the state is the same as the
start state, the orchestrator asks the user. If the start state is unknown, or if `tasker task show <issue>` fails, the
orchestrator also asks the user. The user can swap the landing order, postpone the earlier ticket, or tell the later
task subagent to wait again. The orchestrator does not tell the later task subagent to wait again without the user. If
the state changed, the orchestrator can tell the later task subagent to wait again, and it tells the user. If the new
state is before `awaiting_work_review`, the hold rule applies instead of a new wait. The stuck-task rule does not cover
a later task subagent under the hold rule. That task subagent started no wait and has no 60-minute limit. On #101, the
later task subagent waited two hours, in two waits of 60 minutes, for #34 of another milestone. During that time, #34
stayed in `awaiting_plan_review`.
