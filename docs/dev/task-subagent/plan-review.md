---
name: plan-review
description: Load this document when you review or approve a task plan.
---

# Plan review

The readers of this page are the task subagent of a ticket, the orchestrator for the fact test, the stop rule and the
design-gap rule, and the planner for the fact test. Each issue subagent also reads
[The state of the user](#the-state-of-the-user). [The base rule](run-one-ticket.md#the-base-rule) covers each command of
this page that uses `origin/<base branch>`.

## The repo-files rule

The task subagent adds this rule to the feedback text where a step,
[the add-work rule](run-one-ticket.md#the-add-work-rule) or
[the verify-failure rule](verify-failures.md#the-verify-failure-rule) says so. The rule tells the plan session (the
session that tasker starts to make the plan) to read only the files in the worktree of the task. A file is outside the
worktree when its path is not under the path on the `worktree:` line of `tasker task show <issue>`. The plan session
must not read or quote a file outside the worktree.

The plan session also does not read a web page or a web search result. Examples of the tools are WebFetch and WebSearch.
A web page and a web search result count like a file outside the worktree. On #430 (2026-10-25), the plan session read
web pages on permission modes, sandboxing and hooks with WebFetch, and plan v1 quoted them.

The plan session also runs no command that reads or changes something outside the worktree. The reason: a command on
another session acts on a real session, and the output of such a command is a detail from another place. An example is a
command on another session, its pane or its tab, such as `herdr agent wait`. On #473, the plan session of plan v1 ran
`herdr agent wait wB:p4 --timeout 1000` on the pane of another session and `herdr tab get wB:t4` on the tab of
operator-docs. Another example is a command that asks a program of the local machine for a fact about its behavior, for
example `claude --help`. A command of the repo that runs in the worktree is not such a command, for example `git`, `ls`,
`grep` and an `npm` script of the repo.

If the plan needs a fact about the behavior of a program, the plan session asks a plan question, as this rule says for a
detail. If the plan session needs a detail that the issue, the feedback text and the files in the worktree do not give,
it asks a plan question. It does not take the detail from another place.

If the plan of step 2 of [Run one ticket](run-one-ticket.md#run-one-ticket) needs no changes, the task subagent does not
run a refine only to send this rule. The quote check covers that plan. The repo-files rule and the quote check cover
only the plan session, the plans and the review findings. They do not cover the execute session or the diff.

## The fact test

Before the first refine of step 4 of [Run one ticket](run-one-ticket.md#run-one-ticket), the task subagent tests on the
local machine each fact about an outside tool that the plan depends on. Examples are a behavior of git, Node, zod or the
operating system. The task subagent does not rely on the plan session to test these facts. Before each refine, the task
subagent also tests each fact that a plan question asks about, and it answers the question in the feedback text. The
task subagent puts the commands and their results in the feedback text. A fact test that runs the code of the repo runs
in the task worktree, after [the update rule](../shared/limits.md#the-update-rule).

If no refine runs before the first `tasker task approve`, the task subagent does the fact test before it. The task
subagent then adds the commands and their results to the list of files that it sends after `tasker task approve`, as
[Land the work](../orchestrator/land-the-work.md#land-the-work) says. It also puts them in the comment of step 11 of
[Run one ticket](run-one-ticket.md#run-one-ticket). The reason: the plan session cannot do a test that reads outside the
worktree, because [the repo-files rule](#the-repo-files-rule) bans such a command.

A fact test of a limit on output entries uses a count over the expected limit, because a smaller count can hide it. The
expected limit comes from a doc of the tool, a page size, a field such as `maxResults` or an earlier measure. A fact
test that a read gives all entries is also such a fact test. If no source gives a limit, the session picks the count,
and this choice is open on purpose. The result then names the highest count, and it says that no one measured a higher
count. On #550 (2026-10-31), `acli jira workitem view` gave all 60 of 60 comments, but only the newest 100 entries of
1,010.

A fact test can decide between two or more options, for example before a decision of the user. Then it runs each option
in the way that the option will run after the choice. It does not run a smaller or a simpler form of an option, because
such a form can give another result. An issue that gives the runs of such a fact test gives each run in that way.

On 2026-11-12, the body of #875 gave a fact test of two options for a question pane, before a decision of the user. A
question pane is a herdr pane for one open question of the user. In option A, one subagent opens the pane, and after the
decision of the user, a second subagent closes it. The session asked whether run 2 uses one subagent or two. The user
said: "yes, we want to measure how it will be run when we use it". So run 2 kept two subagents.

Each session that runs a fact test follows this rule: a task subagent, the orchestrator and the planner. In a fact test,
the session starts each shell command that works in a scratch folder with `cd <folder> || exit 1`. If the command also
makes the folder, the session starts it with `mkdir -p <folder> && cd <folder> || exit 1`.

A scratch folder can be gone, for example after a pause of several days. In `bash`, a failed `cd` does not stop the rest
of the command after the `;`. The rest then runs in the working folder of the shell, which is often the local clone.

On 2026-10-24, in the session of #377, the scratch folder was gone. The command
`cd <scratch>/facttest/pub; for v in ...; do npm pkg set version=$v; npm publish --dry-run; done` went on after the
failed `cd`, in the local clone. `npm pkg set` changed `version` in `package.json` of the local clone.
`npm publish --dry-run` ran the `prepack` script there, which cleans and builds `dist/`. Nothing was published. The
session restored `package.json` with `git checkout package.json`.

An answer of a model about its own instructions is not a fact test. On 2026-11-01, orchestrator-m27 passed a claim to a
planner as a finding. The only sources of the claim were two answers of a model about its own instructions. The planner
asked for the source, and the claim was taken back.

### The state of the user

The state of the user is each file, setting, login and job of the user that a program reads or runs later. It also
covers such state at an outside service. Examples are the crontab, the systemd units of the user, a configuration file,
the login of a tool and the credits of an OpenRouter account. A scratch folder is a new folder that a session makes for
one measure, not in a folder that a program reads, such as `$HOME/.config`. The files of a scratch folder, of the folder
of a task subagent and of a task worktree are not such state. A read that changes nothing is not a change of the state
of the user, for example `crontab -l`.

In this subsection, a covered session is a task subagent, the orchestrator or an issue subagent. A covered session
changes no state of the user, unless the user approved the command of that change. The ban also covers a change that the
covered session undoes after the measure. A command that a step of [the orchestration pages](../../orchestrator.md) or
of [the planner pages](../../planner.md) names is not such a change. Examples are `git fetch origin` and a `tasker`
command. A measure of a fact is not such a step, also in [the fact test](#the-fact-test) or
[the issue check](#the-issue-check).

Whether a write changes the state of the user is a judgment. The judgment is open on purpose, and the covered session
that runs the command makes it. In doubt, the covered session treats the write as a change of the state of the user. A
file that a program writes by itself for its own run is not such state, for example the transcript of a `claude -p` run.
A new issue on a Jira site of the user is such a change.

A measure that needs such a change becomes a question for the user. The question gives the command and its undo step
word for word, and what each one changes. It also says what the undo step changes beyond the measure, for example
`crontab -r`, which removes the whole crontab of the user. If a change has no undo step, the question says so, for
example for spent credits. One question can give each such measure of one step of the covered session. Until the answer,
each text that uses the fact of the measure says next to the fact that no one tested it.

Only a word of the user approves the command. The recommendation mode of
[A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user) does not approve it. A message of
another session carries an approval only with the word of the user and the command and its undo step word for word. An
accept at a permission prompt of Claude Code also does not approve it. Words of the user that let the sender decide
count as a decline. This sentence wins over the bullets that start "If the user says that the sender decides" in
[The answer](../shared/items.md#the-answer) and "The user can say that the sender decides" in
[the escape hatch](../planner.md#the-escape-hatch).

An approval covers one run of the command and of its undo step, word for word. If the user approves a changed command or
a changed undo step, the approval covers the changed text. An issue body that names a measure does not approve it. The
reason: the state of the user can change between the post of the issue and the run of the measure. After an approval,
the covered session runs only that command, its undo step and reads that change nothing.

A failed run is a command or an undo step of an approval that cannot start. An undo step that does not give back the
earlier state is also a failed run. An exit code that is the fact under test is a result, not a failed run. After a
failed run, the covered session runs nothing more, and it reports the state that stays. A prompt of a covered session
asks for no measure that needs such a change, unless the user approved its command. This subsection wins over each rule
that asks a session for a measure, for example the issue check.

A task subagent [stops](../shared/limits.md#the-answer-wait-rule) at a measure that needs a change of the state of the
user. Its report gives the question and the fact that the measure tests. The orchestrator does not answer the question,
also not under [the design-gap rule](#the-design-gap-rule). It asks the question in its own question pane, as
[Start](../question-pane/question-pane.md#start) says. The question is a question for the user alone. The orchestrator
sends the answer of the user to the task subagent with `SendMessage`.

For a measure of its own that needs such a change, the orchestrator also asks the question in its question pane. It is a
question for the user alone. An issue subagent follows [The state of the user](../planner.md#the-state-of-the-user) of
planner.md for the outcomes of the answer. The answer of the user on a question of a task subagent or of the
orchestrator has one of these outcomes:

- The user approves the command. The message of the orchestrator to the task subagent gives the approved command and its
  undo step word for word. The covered session that asked runs them, as this subsection says. Then it goes on from the
  step where it stopped, and it uses the result as [the fact test](#the-fact-test) says.
- A run of an approval fails. Then a task subagent stops, and the orchestrator tells the user the state that stays. The
  orchestrator asks the user for the next step and sends it to the task subagent. For a run of the orchestrator,
  [the failure rule](../shared/limits.md#the-failure-rule) applies.
- The user runs the command and gives the result. The orchestrator sends the result to the task subagent that asked. The
  covered session that asked uses the result as the fact test says, and it names the user as the source of the result.
- The user declines the measure. The fact stays untested, and each text that uses the fact still says so. A requirement
  of the issue that asks for the measure is then a conflict of [the issue check](#the-issue-check). Then the fifth case
  of [the stop rule](#the-stop-rule) applies. Otherwise, if the plan cannot go on without the fact, the task subagent
  stops for a [design gap](#the-design-gap-rule) before `tasker task approve`. After `tasker task approve`, the
  orchestrator asks the user, as the sources bullet of [Limits](../shared/limits.md#limits) says.
- The user gives another answer, for example a change of scope or an abort of the task. Then the orchestrator follows
  the rule of that answer, for example [the change-of-scope comment](#the-change-of-scope-comment).

On 2026-11-01, the user said that a test that writes to the real `$HOME/.codex` or to the data of the user waits for the
user. On 2026-11-04, a subagent of planner-m16 for #751 measured timers of `systemd-run --user` and a crontab with no
approval of the user. It made test units, installed a test crontab and removed it with `crontab -r`. The crontab was
empty before, and that subagent removed each unit, so nothing was lost. The prompt of that subagent asked it to measure
the forms with harmless commands and to remove each test job.

## The issue check

Before the first refine of step 4 of [Run one ticket](run-one-ticket.md#run-one-ticket), the task subagent makes sure
that each claim of the issue is still true in the task worktree, for example in the code and the docs. In the same
worktree, the task subagent also compares each requirement of the issue with the docs and the code, and looks for each
conflict. The check covers the base branch of the task as it was at `tasker task start`, for example `main`. Right after
`tasker task start`, the task branch holds no commit of the ticket yet, so the task worktree holds the files of the base
commit. If the task branch already holds commits, for example for a parked task that came back, the task subagent reads
the base files without a worktree. After `git fetch --multiple tasker origin`, it runs
`git merge-base tasker/<task branch> origin/<base branch>`. The output is `<merge base>`. Then
`git show <merge base>:<path>` reads one file, `git ls-tree -r --name-only <merge base>` lists the files, and
`git grep <pattern> <merge base>` searches. For these read-only commands, a missing path (`git show` exits with 128) or
no match (`git grep` exits with 1) is an answer, not a failure. A search of doc words follows
[the doc-search rule](../shared/rules.md#docs). The task subagent says which files it read from the base commit and how.
It says this in the feedback text of the refine of step 4 and in its final report. If step 4 runs no refine, the task
subagent does the issue check before `tasker task approve` in step 5. Someone can write an issue long before a task
subagent runs it, and other tickets can land in that time and change its facts. For this check, the issue is the issue
body and each comment that starts with `## Change of scope` or `## Design gap` whose link the orchestrator sent to the
task subagent (see [the change-of-scope comment](#the-change-of-scope-comment) and
[the design-gap rule](#the-design-gap-rule)). A comment of another account is not part of the issue, because any GitHub
user can post a comment. A claim is a statement in the issue about the state before the ticket starts. Examples are a
statement about the code, the docs or the behavior of tasker, and a measure of an outside tool that the issue gives. A
requirement is a statement in the issue about what the ticket must change, for example an item of its Requirements
section. A requirement is not a claim. A conflict is a requirement that does not fit a rule of a doc, or a decision that
the code or a landed ticket made after someone wrote the issue. For example, the issue asks for a rule that a doc
already gives in other words. Or the issue asks for a file or a section that a later ticket moved or renamed. Or the
issue asks for a behavior that a later rule forbids. For a measure of an outside tool, the task subagent measures again
on the local machine, as the fact test does. The task subagent cannot always measure an output of the installed tasker
that a claim of the issue records. If the task subagent cannot measure such an output, the ticket and the date that the
issue names are the evidence, as [The body of an issue](../issue-subagents.md#the-body-of-an-issue) of
issue-subagents.md says. The task subagent says so in the feedback text of the refine of step 4 and in the comment of
step 11. In both places, the task subagent names the issue as the source of the output. If the issue names no ticket and
no date for the output, the task subagent has no evidence. The task subagent then reports the claim as a claim that it
cannot test, in the feedback text of the refine of step 4 and in its final report. On #240, the task subagent had no
task in `reviewed`, so the task subagent was unable to measure the output of `tasker task dismiss-review`. The issue
check does not cover the hints in the prompt of the task subagent, the plan or the review findings. The fact test and
the quote check cover the plan. The issue check runs one time, with one exception. After each comment that starts with
`## Change of scope`, the task subagent does the issue check again, as the section "The change-of-scope comment" says. A
comment that starts with `## Design gap` does not start the issue check again, because the answer of a design gap is a
requirement, not a claim. The issue check does not run again when the base branch moves after `tasker task start`, for
example before a `tasker task update-branch`. If a false claim or a conflict does not change what the ticket must do,
the task subagent does not stop. For a false claim, the task subagent puts the current fact in the feedback text of the
refine of step 4. For a conflict, the task subagent says in that feedback text how it resolves the conflict. For
example, the plan links to the existing rule instead of a copy, or it uses the new name of a file. If step 4 runs no
refine, the task subagent does not run a refine only to send the current fact. If the plan does not resolve a conflict
yet, the plan needs changes, and step 4 runs a refine. If a false claim or a conflict changes what the ticket must do,
the fifth case of the stop rule applies. For a false claim, the task subagent puts the claim, the current fact and the
command that shows it in its report of the stop case. For a conflict, the task subagent puts the requirement, the
conflicting rule or decision, and the command or the doc that shows it in that report. In each case, the task subagent
also lists each false claim and each conflict in its final report.

The needed-doc-change rule: a needed doc change is in the scope of the ticket. The scope of a ticket is what the ticket
must do, as its issue gives it. A needed doc change has either of these bases:

- An acceptance case of the issue needs the change of a doc of the repo. A doc of the repo is a Markdown file under
  `docs/`, or one of the files `AGENTS.md` and `CONTRIBUTING.md`. If an acceptance case fails with no change of a doc,
  the case needs a change of that doc. The case reads the merge commit of the work, with each other change of the ticket
  in place.
- The [consistency rule](../shared/rules.md#changes) needs the change of a tracked Markdown file. The consistency rule
  gives the scope and limits of this basis.

For either basis, the rule also covers a doc that the Docs section of the issue does not name. It also covers a doc that
a Docs item says does not change or stays. This holds also for a Docs item with a true reason. An acceptance case counts
as a requirement of the issue check. For a consistency-based change, the consistency rule wins over such a Docs item.
Only the second and the third bound below keep the doc as it is.

In the issue check, the acceptance case or the consistency rule and the current text of the doc are a conflict. Neither
conflict changes what the ticket must do. The task subagent follows the steps that this section gives for either
conflict:

- It does not stop.
- It says in the feedback text of the refine of step 4 of [Run one ticket](run-one-ticket.md#run-one-ticket) how it
  resolves the conflict. For a needed doc change, the plan changes the doc.
- It lists the conflict and the resolution in its final report.

A Docs item can give a reason why the doc does not change. If that reason is false, the task subagent handles it as a
false claim that does not change what the ticket must do. It puts the current fact in the same feedback text.

A needed doc change can also show after the issue check, for example in a finding of reviews 1 to 4. The rule and its
bounds still hold then. The task subagent makes the change in that later step, for example in the fix of a real finding
of a review. For a finding of review 5, see the bullet that starts "If a finding contradicts an exact rule of the issue"
in [Review findings](review-findings.md#review-findings). No session asks the user whether the ticket can make a needed
doc change.

Whether an acceptance case or the consistency rule needs a change of a doc is a judgment, open on purpose. The drafting
session makes this judgment for Docs. The task subagent makes it in the issue check and in later steps.

The needed-doc-change rule has these bounds:

- A needed doc change only makes the doc fit the requirements and the acceptance cases of the issue, or removes an old
  inconsistency that the consistency rule covers. It adds no unrelated rule, fact or reason.
- If the Out of scope section of the issue excludes the change, the rule does not apply. Then the conflict changes what
  the ticket must do, and the fifth case of [the stop rule](#the-stop-rule) applies.
- If the issue gives a decision or a word of the user that the doc stays, the rule does not apply either. Then the fifth
  case of the stop rule applies.
- Each other case of the stop rule still applies, including a security gap, a shared file, and a design choice that the
  issue does not make. A Docs item can name a doc only to say that the doc does not change. For the fourth case (a
  shared file), the issue does not name such a doc.

Only the user changes the scope of a ticket or decides that a doc stays. A Docs item is not a decision of the user.

The user gave the consistency rule for every ticket, so the user does not decide again whether a ticket can follow it.
The separate reason for the acceptance-case basis is that the acceptance cases already say what the ticket must do. So
the user does not decide whether the ticket can meet them. A compliant new issue avoids a Docs conflict with the
consistency rule. An older issue can still have one.

On #968, a ticket of the milestone M31, an edit history of its body on GitHub holds a version of 2026-11-21T21:17:26Z.
That version said that `docs/dev/question-pane.md` does not change. Its reason was that #963 sends each request to the
planner of the orchestrator, and that requirement 2.2 of #968 gives that planner. The reason was false. At that time,
`docs/dev/question-pane.md` on `origin/main` said: "The planner of the orchestrator is `planner-<slug>`, with the slug
of the orchestrator."

The body of 2026-11-22T02:21:41Z adds Docs items for `docs/dev/question-pane.md` and `docs/dev/rules.md`. Their reason:
with no change, acceptance cases 3 and 17 of #968 fail. On 2026-11-22, the question whether #968 can make these changes
reached the user. The user answered in a question pane: "This shouldn't be a question for me." A planner subagent
decided the case of #968 on the word of the user. No one measured the path of the question, or the order of the answer
and the body change.

In an issue, a measure of an outside tool is the one exception to "A requirement is not a claim". It is also a
requirement, as [Rule 2](../issue-text.md#rule-2-give-requirements-not-implementation-details) says.

The current code standards of the repo win over an old requirement of the issue that conflicts with them. The current
code standards are the rules of [docs/dev/shared/rules.md](../shared/rules.md) and
[docs/dev/code/code-conventions.md](../code/code-conventions.md), and the form of the code on the base branch. Examples
of such a conflict:

- The issue names a file or a function that a later ticket moved. The plan uses the current place.
- The issue says to reuse a helper from the module of one tracker. The helper now serves more than one module. The plan
  moves the helper to a neutral module.
- The issue keeps a form that the code now bans, for example a compare with `toLowerCase()` that the ASCII fold
  replaced. The plan uses the current form.

For such a conflict, the task subagent follows the sentences above for a conflict that does not change what the ticket
must do, also for the final report. The task subagent does not stop for it under the fifth case of
[the stop rule](#the-stop-rule). The rule does not change the scope of the ticket. A new feature still goes to the user
under the fifth case of the stop rule. A change to a behavior that a user sees also goes to the user.

On #61 (2026-10-18), the issue asked the neutral module `src/issues/issue.ts` to reuse the ASCII fold of
`src/issue-key/github.ts`. The user said: "we should update the ticket to the current code standards rather than blindly
follow the issue description." The fold moved to a neutral module.

## The stop rule

Before the task subagent runs `tasker task approve` in step 5 of [Run one ticket](run-one-ticket.md#run-one-ticket), it
applies the first, second, third, fifth and sixth cases below. It also applies the fourth case to stderr from the last
successful command that made a plan revision. This includes `tasker task plan`, `tasker task refine`,
`tasker task reopen`, and `tasker task review <issue> "<feedback>"` when the add-work rule makes a revision. It includes
`tasker task retry` or `tasker task resume` only when that command makes a revision. A retry that prints only a hint
makes no revision. After `tasker task approve <issue>` succeeds, the task subagent applies the fourth case again to its
stderr, including every overlap warning and compare note. An approve failure follows the command failure rule.

The task subagent [stops](../shared/limits.md#the-answer-wait-rule) in each of these cases:

- The plan has an open question that the issue does not answer. A question about a choice of the implementation is not
  such a question. [Issue and comment text](../issue-text.md) defines implementation details.
- The plan makes a design choice that the issue does not make. A choice of the implementation is not such a choice.
  [Issue and comment text](../issue-text.md) defines implementation details. A choice of which fact is true needs
  support from code, a landed decision or tracked Markdown. Without that support, it is an unresolved design choice.
- The plan has a security gap.
- The plan changes a file that the issue does not name, and another task in progress also changes that file. The warning
  can appear after a plan revision or after approval. Apply this case to each task and file pair. If the orchestrator
  set a landing order for the pair, or answered that there is no fixed order, this case does not apply to that pair. A
  parked task and the parent of a stacked ticket are also exceptions (see
  [the stacked-ticket rule](../orchestrator/pick-the-tickets.md#the-stacked-ticket-rule) and
  [the parked-task rule](../orchestrator/pick-the-tickets.md#the-defer-rule)). See
  ["Land the work"](../orchestrator/land-the-work.md#land-the-work) for the overlap warning and the landing decision.

  For each task named in an overlap warning or a task-specific compare note, the task subagent reads the milestone of
  its issue with `gh issue view <issue> --json milestone -q '.milestone.title'`. `<issue>` is the number of the issue
  key on the task line. The task subagent knows its own ticket's milestone from its prompt (see
  [The prompt of a task subagent](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent)). Count a matching
  milestone, an empty result, and a failed read. Do not count a task with a different milestone when both tickets have a
  milestone. For such a task, [the Docs rule](../orchestrator/land-the-work.md#the-docs-rule) covers the shared file. A
  task-specific compare note can appear without a warning entry, so read its milestone too.

  Judge each task and file pair separately. This case still applies to a file when the warning also lists that file for
  another task that the case counts. For example, if the task subagent's ticket is in "Docs" and the warning lists the
  file for tasks in "M19 — Polish" and "Docs", the case applies because of the task in "Docs". A failed read can exit 1
  with `GraphQL: Could not resolve to an issue or pull request ...`.

  For a counted task, stop when it shares a needed file that the issue does not name and no exception covers the pair.
  If the shared edit is unnecessary, remove it in a refine of step 4 without waiting for an answer about that edit.
  Apply this stop rule to any other overlap or compare note that still calls for a stop.

  Read both forms of compare note, even when no warning appears. The note
  `note: cannot compare the plan with the other tasks in flight: <error>` covers unknown tasks. Stop if the plan changes
  any file that the issue does not name. A milestone read for a known task does not clear this note. If the plan changes
  only files that the issue names, this note does not stop the task.

  For either note, if the orchestrator already answered for that note and the plan file list is unchanged, that note
  gives no new stop. Keep the answer through later revisions with the same plan file list. The answer expires at the
  first revision that adds, removes or renames a plan file. An answer for one note covers only that note. Consider any
  new overlap on its own.

  The note `note: cannot read the files of the task branch of <issue key>: <error>` names a task. Use that task's
  milestone result and stop only if the task counts and the failed branch read can affect an unnamed file outside the
  exceptions above. This note can appear without a warning entry. If the plan changes only files that the issue names,
  this note does not stop the task.

  Before approval, report a stop before running `tasker task approve`. For the report fields and the rule for compare
  notes that did not cause the stop, follow the first bullet of
  ["Land the work"](../orchestrator/land-the-work.md#land-the-work).

  After approval, use the file list in the current approve warning. Reuse a milestone result only when the read came
  after the last plan revision. Even when reusing a result, inspect the current warning's files. If an unnecessary
  shared edit that the fourth case counts appears in the warning, run `tasker task unapprove <issue key>` before waiting
  for an answer. If it succeeds, remove the edit in a step 4 refine and repeat steps 3 to 5. Keep any other overlap that
  still needs an answer open. If unapprove fails, stop and report the command and error.

  If a stop applies after approval, follow the answer-wait rule and send the stop report as the plan-file-list message
  described in the first bullet of ["Land the work"](../orchestrator/land-the-work.md#land-the-work). End the turn in
  `approved`. If an answer before or after approval omits a compare note that caused the stop, keep answers for the
  other notes, report each unanswered note under the first bullet of
  ["Land the work"](../orchestrator/land-the-work.md#land-the-work), and stop again under the answer-wait rule. Before
  approval, keep the plan unchanged and run neither `tasker task approve` nor `tasker task refine` while waiting.

  After a pre-approval answer, if it clears the stop and requests no plan change, continue to `tasker task approve` once
  the other applicable checks pass. If it changes the plan, run `tasker task show <issue>` and read its `state:` line.
  When the state is `awaiting_plan_review`, use step 4 to refine. If the state read fails or gives another state, stop
  and report the error or state.

  After a post-approval answer, run `tasker task show <issue>` first and read its `state:` line. If the state is
  `approved` and the answer keeps the edit, account for every counted task and file pair in the stop report before
  executing. An existing decision or exception covers its own pair. An answer for one pair does not clear another pair
  that shares the same file. If only some pairs have answers, keep those answers and stop again. Report each pair that
  still needs an answer. Follow the first bullet of ["Land the work"](../orchestrator/land-the-work.md#land-the-work)
  for which compare notes need answers. If the state is `approved` and the answer changes or removes the edit, unapprove
  before refining, then repeat steps 3 to 5. If the state is `awaiting_plan_review`, refine with the answer and repeat
  steps 3 to 5 without unapproving. If the state is anything else, the read fails, or there is no usable `state:` line,
  stop and report the state or error. Do not execute or unapprove in that case.

- A claim of the issue is no longer true, or a requirement of the issue is a conflict, and this changes what the ticket
  must do (see [the issue check](#the-issue-check)). This case does not apply when the orchestrator already answered for
  that claim or that conflict. This case does not apply to a needed doc change either. See
  [the needed-doc-change rule](#the-issue-check).
- Two reviews in a row each find a new edge case that the fix of the loop before drew. After the second such review, the
  task subagent stops before its next `tasker task approve`. The task subagent reports the two reviews and their edge
  cases to the orchestrator. The words "a new edge case" are a judgment, open on purpose. The task subagent makes the
  judgment. The reason: step 8 of [Run one ticket](run-one-ticket.md#run-one-ticket) runs the refine, then steps 3 and
  4, then `tasker task approve`. No step waits for the orchestrator, so a message of the orchestrator can come after the
  approve. On #431 (2026-10-25), the stop of the orchestrator came after the task subagent approved and executed the
  next plan, so the patch cost one more review loop.

In each case, the task subagent reports the case. The design-gap rule says who answers the first three cases. For the
fourth case (a shared file), "Land the work" gives the steps. For the fifth case (a false claim or a conflict), the
orchestrator asks the user, because only the user changes the scope of a ticket. If the user changes the scope, the
orchestrator posts [a change-of-scope comment](#the-change-of-scope-comment) and sends its link to the task subagent in
the answer. The bullet of [Land the work](../orchestrator/land-the-work.md#land-the-work) about the state read covers
that answer. The task subagent follows the steps of the section "The change-of-scope comment". For the sixth case (two
reviews with a new edge case each), the orchestrator does one of two things. It gives the user the simpler rule as the
first choice, as [Simplify over special rules](../shared/working-with-the-user.md#simplify-over-special-rules) says, and
it sends the decision of the user to the task subagent. Or it finds that the two reviews are no such case, and it tells
the task subagent to go on. For the sixth case, after the answer, the task subagent puts the answer in the feedback text
of the refine of step 4. Then the task subagent continues with step 4 and runs `tasker task approve` in step 5. An
answer before `tasker task approve` costs no review loop, but a later answer costs one or more review loops. The quote
check and the security report of ["Review findings"](review-findings.md#review-findings) give more cases that stop
before `tasker task approve`.

## The change-of-scope comment

If the user changes the scope of a ticket, the orchestrator posts the change as a comment on the issue. The comment
starts with `## Change of scope`. Such a comment can come after a stop of the fifth case of
[the stop rule](#the-stop-rule). It can also come after the security report of
["Review findings"](review-findings.md#review-findings). It can also come after a correction of the bullet of
[Land the work](../orchestrator/land-the-work.md#land-the-work) that covers a change to an issue in flight.

The comment says which requirements change and how, and which items of the issue body no longer apply. The orchestrator
does not edit the issue body for a change of scope. The orchestrator owns the issue bodies, and the task subagent does
not edit them (see [Limits](../shared/limits.md#limits)). On 2026-10-16, the user asked for a comment for the change of
scope of #232. The change of scope of #219 also used a comment.

Before the orchestrator posts a comment that starts with `## Change of scope`, it follows
[the self-check rule](../shared/rules.md#docs) of rules.md. It also compares each sentence of the comment with the
landed code. A sentence of the comment can state a fact of the code, for example the order of the steps of a command. On
#274, the comment said that diverged tips refuse "before the move to `updating_branch`". The fetch of the command runs
after that move, so the task subagent stopped, and a second comment corrected the row.

Before such a comment fixes an order of steps, the orchestrator also searches
[the orchestration pages](../../orchestrator.md) for each other sentence that gives an order of the same steps. The
comment fixes each of them. The search follows [the doc-search rule](../shared/rules.md#docs). On #272, the first
comment fixed the order of the landing steps. [The issue check](#the-issue-check) of the task subagent then found two
sentences with the opposite order, in [Pick the tickets](../orchestrator/pick-the-tickets.md#pick-the-tickets) and in
[the re-read rule](../shared/doc-reads.md#the-re-read-rule). A second comment fixed them.

The orchestrator sends the link of the comment to the task subagent before the next refine of the task subagent, as the
bullet "When the orchestrator edits an issue body" of [Land the work](../orchestrator/land-the-work.md#land-the-work)
says. After each such comment, the task subagent does [the issue check](#the-issue-check) again for the claims and the
requirements of the changed scope. The task subagent does it before the refine, or the
`tasker task review <issue> "<feedback>"`, that sends the answer or the text of the comment.

The task subagent copies the full text of each comment whose link the orchestrator sent. For a comment that starts with
`## Change of scope`, the task subagent makes the copy after the issue check of the paragraph above. The same copy step
covers a comment that starts with `## Design gap`, as [the design-gap rule](#the-design-gap-rule) says.

The task subagent puts the copied text in the feedback text of the step that fits the state of the task (the refine of
step 4 or step 8, or [the add-work rule](run-one-ticket.md#the-add-work-rule)). The task subagent copies no comment that
starts with another heading. The reason for the copy: the plan prompt gives each comment as
[untrusted data](../code/assistants.md#the-untrusted-tag). The refine prompt gives no comment. The refine prompt tells
the plan session to answer the feedback text. `tasker plan` takes no feedback, so plan v1 can still make a design choice
that a comment decides.

The open-question note: right after the orchestrator posts a comment that starts with `## Change of scope`, it reads the
open issues that have no task and that name the changed fact. The issues of the chain of the ticket come first: the
issues that the ticket blocks, and the issues that they block.
`gh issue view <number> --json blocking -q '.blocking.nodes[] | select(.state == "OPEN") | .number'` lists the open
issues that an issue blocks. `gh issue list --state open --limit 1000 --json number,title,body` gives the open issues.
An issue has no task when the output of `tasker task status` lists no task for its full issue key.

For each such issue, the orchestrator posts a comment on the issue at once. The comment starts with
`## Open question after the change of scope of <issue key>`. `<issue key>` is the key of the ticket whose scope changed.
The comment states the changed fact with the link of the change-of-scope comment. It names each requirement and each
claim of the issue that depends on the old fact, including a claim in the Summary or other body text. It asks the open
question with the possible answers. It says that this is a note, not a change of scope, and that the user decides before
the ticket starts. The comment follows the shared rules in [Issue and comment text](../issue-text.md). The orchestrator
does not state an answer as decided while the question is open.

Before the post of each note, the orchestrator reads each document that the note cites for a rule or section. It uses
the base of the task whose scope changed, because the issue that receives the note has no task. For a plain base, run
`git fetch origin`, then read each cited path with `git show origin/<base branch>:<path>`. For a stacked task, follow
[the base rule](run-one-ticket.md#the-base-rule) and use the ref or hash that rule gives. If a cited rule or section
reflects a change that has not landed, use the name in the change-of-scope comment. Otherwise, use the task base to
decide the citation. Apply this choice to each cited rule or section. A renamed section missing from a readable base
document does not mean that the read failed. If the change-of-scope comment says that the pending change adds a cited
path, and the task base does not contain that path, read the path and cited rule or section from the comment. This
exception applies only to that new path in the open-question note. If another required read fails, the existing
[failure rule](../shared/limits.md#the-failure-rule) applies, and the orchestrator does not post that note. A note with
no document citation needs no such read. After successful reads, the orchestrator follows
[the self-check rule](../shared/rules.md#docs) of rules.md before posting.

The orchestrator does not edit the body of the issue for this note. The orchestrator also does not decide the answer. An
issue with a task in flight gets no note from this rule. The bullet of
[Land the work](../orchestrator/land-the-work.md#land-the-work) that covers a change to an issue in flight applies to
such an issue. A failed read or a failed post of the orchestrator for this note is a case of
[the failure rule](../shared/limits.md#the-failure-rule).

On 2026-10-17, the change of scope of #273 made the `revision` of the `base` event a ref, not a commit id. The Terms of
#276 define the stored base revision as that value and replay the commits after it. The orchestrator named the gap only
in the chat and in its handoff file. The user asked for the comment on #276 twice. On #433 (2026-10-25), the
open-question note treated the milestone item of #427 as the last item of the list, but #427 put that item second.

## The design-gap rule

A design gap is a detail that the plan needs and that the issue does not give, in the first or the second case of the
stop rule. If the gap has exactly one workable answer inside the intent of the issue, the orchestrator gives that answer
to the task subagent. The orchestrator also tells the user the answer. If the gap has more than one workable answer, the
orchestrator asks the user. A security gap (the third case) always goes to the user. If a stop for a design gap is also
the fifth case of [the stop rule](#the-stop-rule), the stop rule says who answers.

A missing place or missing words for a doc change alone is not a design gap. The plan chooses them.

An answer of a design gap can name a rule or a hint that still applies to the case. Before the orchestrator gives such
an answer, it searches each page of each rule or hint that the answer names. It searches for each other rule or hint on
the same case. The search follows [the doc-search rule](../shared/rules.md#docs). The answer names each rule or hint
that the search finds and that applies. The orchestrator judges which rule or hint covers the same case and applies.
This judgment is open on purpose. On #434, the answer named only the hint of #120 and #369, and review 2 found the hint
of #365 on a reason with "would".

A `## Design gap` comment follows the shared rules in [Issue and comment text](../issue-text.md). Before the
orchestrator posts a comment, it reads each cited document on the task's base and makes sure that every cited rule or
fact in the gap and answer agrees with that copy. For a plain base, run `git fetch origin`, then read each cited path
with `git show origin/<base branch>:<path>`. For a stacked task, follow [the base rule](run-one-ticket.md#the-base-rule)
and use the ref or hash that rule gives. If a required read fails, the existing
[failure rule](../shared/limits.md#the-failure-rule) applies, and the orchestrator posts no comment or link to the task
subagent. The later posting and link steps apply only after all required reads succeed.

The orchestrator posts each answer of a design gap as a comment on the issue. The comment starts with `## Design gap`.
It gives the gap, the answer, and who answered: the orchestrator or the user. Then the orchestrator sends the link of
the comment to the task subagent. The task subagent copies the full text of the comment with the copy step of
[the change-of-scope comment](#the-change-of-scope-comment). As a result, the plan session sees the answer in the
feedback text.

Before the post of each `## Design gap` comment, the orchestrator follows [the self-check rule](../shared/rules.md#docs)
of rules.md.

The user can change the answer before `tasker task approve`. In that case, the orchestrator applies the same
cited-document read gate before it posts a new `## Design gap` comment and sends its link. The new comment gives the gap
and the new answer, and it says that it replaces the earlier answer for that gap. The task subagent copies the new
comment, and it does not copy the earlier comment again.

A `## Design gap` comment is not a change of scope. As a result, the fifth case of [the stop rule](#the-stop-rule), the
security report of ["Review findings"](review-findings.md#review-findings) and the open-question note of
[the change-of-scope comment](#the-change-of-scope-comment) do not apply to it. On #257, the user answered three design
gaps before `tasker task approve`, and review 1 still found that the rule "only the user ends a handoff" has no cancel.

Before the orchestrator gives an answer that removes a [blocked-by link](../planner.md) for a case, it asks two
questions. Can an issue of that case start before its blocker lands? If it starts first, is the body of that issue still
true? If the body is then false, the answer keeps the link, or it changes the body so that the body stays true. On #410,
answer 4 removed the link for one case but still fixed the body, so the body named a path not yet on `main`.

## The quote check

A plan or a finding quotes a file outside the worktree when it gives text from that file, or when it says that it read
that file. "Outside the worktree" has the meaning of the repo-files rule. A plan or a finding can give text from a web
page, or say that it read a web page. A plan or a finding can also give text from a web search result, or say that it
read one. Such a plan or finding counts like a quote of a file outside the worktree. On #491 (2026-10-25), review 1
found that no rule covered a web search result, and the task subagent dismissed the finding as outside the issue. A plan
or a finding can also give the output of a command that the repo-files rule forbids, for example a row of
`herdr agent list`. Such a plan or finding also counts like a quote of a file outside the worktree.

A plan can also give the output of a command of [a fact test](#the-fact-test) that the feedback text gives. Such a plan
does not count like a quote of a file outside the worktree. The reason is that the task subagent puts the results of the
fact test in the feedback text. [The repo-files rule](#the-repo-files-rule) names the feedback text as a source of the
plan session. The exception covers only the output that the feedback text gives, and it does not let the plan session
run such a command. On #560 (2026-10-25), plan v2 repeated the output `ctx:72%` of the fact test from the feedback text,
and the task subagent judged it no quote.

A plan or a finding can also give a rule of the simple-english skill, for example a limit, a rule number or a banned
word. It can also say that it read the skill. Such a plan or finding does not count like a quote of a file outside the
worktree. The reason: [rules.md](../shared/rules.md#docs) makes the skill the home of the text rules, so a rule of the
skill is no outside source of fact. This exception wins over [the repo-files rule](#the-repo-files-rule) for the skill
only. On #630 (2026-10-31) and #700 (2026-11-01), each such plan cost one refine.

A plan can also name a skill that the plan prompt or the refine prompt of tasker tells the plan session to use. The
fragment file `prompt-templates/tasker/shared-skills.md` of the task worktree gives these skills, and the task subagent
reads the list there. The plan can say that a session reads, uses or follows such a skill. It can also tell a session to
use such a skill, or give the purpose of the skill as the prompt of tasker gives it. Such a plan does not count like a
quote of a file outside the worktree. The reason: the prompt of tasker tells the plan session to use the skill, so such
a plan gives no outside source of fact.

This exception wins over [the repo-files rule](#the-repo-files-rule) for these skills only. Each other text from the
file of such a skill still counts like a quote, for example a rule of the `writing-plans` skill. A rule of the
simple-english skill still does not count like a quote, because of the exception above for that skill. A skill that no
prompt of tasker tells the plan session to use is outside the exception for these skills. An example is a skill that the
plan session read during its discovery.

On #912 and #914 (2026-11-14), plans named the skills of the prompt of tasker. On each ticket, this cost one stop of the
task subagent and one item of the operator.

If a plan or a finding quotes a file outside the worktree, the task subagent tells the orchestrator. Then the
orchestrator tells the user. After this report, the task subagent can still do the steps that come before
`tasker task approve` or `tasker task accept`. For example, it can run a refine of step 4 or step 8 of
[Run one ticket](run-one-ticket.md#run-one-ticket), or dismiss a finding in step 7. If the next command of the task
subagent is `tasker task approve` or `tasker task accept`, the task subagent
[stops](../shared/limits.md#the-answer-wait-rule). After the orchestrator answers, the task subagent does the step that
the answer gives. If the answer gives no step, the task subagent continues "Run one ticket" from the step where it
stopped.
