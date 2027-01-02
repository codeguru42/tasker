---
name: doc-reads
description: Load this document when you need to decide which tracked documents to read.
---

# Doc reads

The readers of this page are the orchestrator, the task subagents, the spec planner, each ticket planner, each question
session, the issue subagents and each session with no role. The spec planner, each ticket planner, each question
session, each issue subagent and each session with no role read the doc-read rule.

## The re-read rule

The orchestrator works from the current docs of the orchestrator. The docs of the orchestrator are `AGENTS.md`,
`docs/orchestrator.md`, the pages of the list "The pages" of [docs/orchestrator.md](../../orchestrator.md),
`docs/sessions.md`, `docs/dev/shared/GLOSSARY.md`, `docs/dev/shared/rules.md`,
`docs/dev/shared/working-with-the-user.md`, and the docs that the prompt or the handoff file of the orchestrator names.
For example, a prompt can name `docs/dev/planner.md`, `docs/dev/shared/issues.md`,
`docs/dev/task-subagent/first-refine.md` and `docs/dev/task-subagent/rebase-conflicts.md`. The last read is the commit
of `origin/main` from which the orchestrator last read the docs of the orchestrator.

The re-read docs are the docs of the orchestrator that the orchestrator reads again after a landing. They are these
docs:

- Each start doc of [docs/orchestrator.md](../../orchestrator.md#the-start-reads), and `AGENTS.md`.
- Each doc that the prompt of the orchestrator names.
- After a handoff, each extra doc that the handoff file names.
- Each page of the list "The pages" that the orchestrator read in its session.

In the state Running or Ended of item 5 of [step 2](#step-2-read-each-doc-with-the-read-tool), a page counts as read in
the session. In the state Not started, a page is not a re-read doc. An old read of a page with `git show` counts as a
read of the page in the same way.

At the start of its session, the orchestrator does step 1 of [the doc-read rule](#the-doc-read-rule). The first last
read is `<head>`, the hash that step 1 reads. If step 1 did not pull, the orchestrator runs
`git -C <local clone> rev-parse --verify origin/main` after the fetch, and that hash is the first last read. Then the
orchestrator makes its start reads, as [The start reads](../../orchestrator.md#the-start-reads) says. The start reads
read no other page.

Each time a ticket lands, the orchestrator does these steps. They are at the place that the bullet "When the final
report of the task subagent of a ticket says that the ticket landed" of
[Land the work](../orchestrator/land-the-work.md#land-the-work) gives. The steps change no task.

1. Do step 1 of [the doc-read rule](#the-doc-read-rule).
2. Set `<tip>` to `<head>`. If step 1 did not pull, run `git -C <local clone> rev-parse --verify origin/main` one time
   and set `<tip>` to that hash.
3. Run `git -C <local clone> diff --name-only <last read>..<tip> -- AGENTS.md docs/ skills/`. The output lists each file
   that changed since the last read. If the output is empty, no doc changed, and the steps are complete. The last read
   stays.
4. Before the next step of your work, read again each file of the list that is a re-read doc, with the Read tool in
   pieces, as step 2 of the doc-read rule says. If step 1 did not pull, use `git -C <local clone> show <tip>:<path>`
   instead. A file of the list that is not a re-read doc needs no read. This also holds for a changed page that the
   orchestrator did not read. If `AGENTS.md` or `docs/orchestrator.md` is on the list, also read, for the first time,
   each new start doc that it names, with the same read. A new page of the list "The pages" gets no read at the landing.
   Then `<tip>` is the new last read.

The memory step of [Land the work](../orchestrator/land-the-work.md#land-the-work) stays. Its read of the landed docs
can cover a page that is not a re-read doc. That read is a read on need for the memory step, so the page then counts as
read.

A read on need does step 1 of [the doc-read rule](#the-doc-read-rule), and step 1 can pull a newer commit. The last read
stays. So the start docs can be of an older commit than a page that the orchestrator read on need. The next run of the
steps above reads again each re-read doc that changed since the last read, for example `docs/dev/shared/rules.md`.

If a command of [the doc-read rule](#the-doc-read-rule) fails before a doc read of the orchestrator,
[the failure rule](limits.md#the-failure-rule) applies. This applies to the first read at the start of the session and
to each later doc read. If a command of the steps above fails, the failure rule also applies. If the orchestrator must
read a doc, it then reads the doc with `git -C <local clone> show origin/main:<path>`, from the `origin/main` of the
last fetch that worked. Then the orchestrator continues its work. The last read stays. At the start of the session, the
orchestrator then runs `git -C <local clone> rev-parse --verify origin/main` before its start reads, and that hash is
the first last read. The orchestrator does the steps above again at the next landing.

If the branch check of step 1 fails, the orchestrator reads no doc. It tells the user the command and its output, and it
starts no new ticket. It keeps its running tasks on their last read. It repeats the check at its next landing, or when
the user says that `main` is back.

## The notice rule

This rule covers each ticket, whatever its milestone, also a ticket with no milestone. It applies when the landing of
the ticket changes a doc of the orchestrator of the ticket (see [the re-read rule](#the-re-read-rule)), for example
`docs/orchestrator.md`. A notice is a message about such a landing from the orchestrator of the ticket. For a change of
a doc of the orchestrator, the notice goes to the other orchestrators. Each orchestrator has a name of the form
`orchestrator-<slug>`, with the slug of its scope, as
[The start of an orchestrator](../../orchestrator.md#the-start-of-an-orchestrator) says. For example, `orchestrator-m6`,
`orchestrator-m7`, `orchestrator-docs` and `orchestrator-docs-fix` are such names. For a milestone scope, the part after
`orchestrator-` is the first word of the milestone title in lowercase. Examples are `orchestrator-m9` for "M9 — Pauses
and recovery" and `orchestrator-docs` for "Docs". For a set scope, the part after `orchestrator-` is the slug of the
initial name that the user gives. The other orchestrators are all the sessions with such a name except the session of
the orchestrator of the ticket.

The orchestrator of the ticket does these steps:

1. When the final report of the task subagent of the ticket arrives, read the files that landed in that report.
2. If no file of the report is a doc of the orchestrator of the ticket, send no notice.
3. Read your own name from the first line of the output of `ListAgents`, as [sessions.md](../../sessions.md) says. If a
   doc of the orchestrator changed, each session whose name starts with `orchestrator-`, except your own session, is
   another orchestrator. A session with another name, for example `spec-planner-m40-search`, gets no notice. A milestone
   hold can stop this notice, as [A milestone hold](working-with-the-user.md#a-milestone-hold) says.
4. Send one notice to each session of step 3 with `SendMessage`. Take the landed commit and the sections that changed
   from the same report. The notice names them in one or two lines.

   For example: Landed `<commit>` on `main`. `docs/dev/task-subagent/run-one-ticket.md` changed in "Run one ticket", and
   `docs/dev/orchestrator/land-the-work.md` changed in "Land the work".

The notice does not depend on the re-read rule. If the re-read rule fails at this landing, the orchestrator of the
ticket still sends the notice, and [the failure rule](limits.md#the-failure-rule) applies, as the re-read rule says. If
the session list or a message fails, the failure rule applies, and the orchestrator of the ticket continues its work. A
session that does not answer gets no second notice. The re-read rule covers such an orchestrator at its next landing.

The notice is information. When the other orchestrator gets a notice, the other orchestrator does the steps of the
re-read rule before its next step. The other orchestrator takes the rule from the doc, not from the notice. The other
orchestrator also sends a task subagent notice to its own task subagents in flight, as
[the task subagent notice](#the-task-subagent-notice) says. A covered session that gets a notice does step 1 again
before its read. If the branch check fails, a spec planner or a ticket planner reads no doc and tells the user. It
repeats the check at its next notice, or when the user says that `main` is back.

Each orchestrator has its own docs of the orchestrator, because each prompt names its own docs. `AGENTS.md`,
`docs/orchestrator.md`, the pages of its list "The pages", `docs/sessions.md`, `docs/dev/shared/GLOSSARY.md`,
`docs/dev/shared/rules.md` and `docs/dev/shared/working-with-the-user.md` are docs of each orchestrator. A page that an
orchestrator did not read is still a doc of that orchestrator for this rule. So the notice still goes out for a change
of that page. The notice makes the other orchestrator do the steps of the re-read rule, and those steps read only its
re-read docs.

The re-read rule and the notice rule do not cover the task subagents. Each new task subagent reads its docs when it
starts. [The task subagent notice](#the-task-subagent-notice) gives the docs of a task subagent, and it covers a task
subagent in flight.

## The task subagent notice

After a landing, the orchestrator tells each task subagent in flight which sections of its docs changed. The reason: a
landing can change a rule of a task subagent in flight, for example the order of its steps.

The docs of a task subagent are the docs that its prompt names for all the rules and for the change of its ticket, as
[The prompt of a task subagent](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) of
`docs/dev/orchestrator/pick-the-tickets.md` says. These are the docs of
"[the base list](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent)" and each file that the prompt names
because the ticket changes it. Such a file can be under `skills/`. The base list lives in
[`prompt-templates/subagents/task.md`](../../../prompt-templates/subagents/task.md).

A file that the prompt names for another reason, for example as the source of a fact of a hint, is not a doc of the task
subagent. Each task subagent has its own docs, because each prompt names its own docs. The orchestrator takes the docs
of a task subagent from the prompt that it wrote for that task subagent.

A task subagent in flight is a task subagent of the orchestrator from its start until its
[final report](../task-subagent/run-one-ticket.md#the-final-report) arrives. The term "running" of
["Terms"](../orchestrator/quota.md#terms) in `docs/dev/orchestrator/quota.md` keeps its own meaning. A task subagent in
flight can be running or ended in the meaning of that page.

The task subagent notice covers each landing of a ticket of the orchestrator. The steps of the orchestrator come right
after the steps of [the notice rule](#the-notice-rule), as
[Land the work](../orchestrator/land-the-work.md#land-the-work) says.

1. When the final report of the task subagent says that the ticket landed, the orchestrator reads the files that landed
   in that report.
2. If no file of the report is a doc of a task subagent in flight, the orchestrator sends no task subagent notice for
   that landing.
3. Otherwise, the orchestrator sends one message with `SendMessage` to each task subagent in flight that has a file of
   the report among its docs. The message is the task subagent notice. It names the landed commit and each changed
   section of each doc of that task subagent, from the same report.

   For example: Landed `<commit>` on `main`. `docs/dev/task-subagent/run-one-ticket.md` changed in "The diff read", and
   `docs/dev/task-subagent/review-findings.md` changed in "Review findings".

When the orchestrator gets a notice of the notice rule from another orchestrator, it sends a task subagent notice too.
It sends it to each task subagent in flight that has a doc of the notice among its docs. The task subagent notice names
each section of the notice that is in a doc of that task subagent. If no section of the notice is in a doc of a task
subagent in flight, the orchestrator sends no task subagent notice.

The task subagent notice does not depend on [the re-read rule](#the-re-read-rule). If the re-read rule fails at this
landing, the orchestrator still sends the task subagent notice. [The failure rule](limits.md#the-failure-rule) of
`docs/dev/shared/limits.md` applies, as the re-read rule says.

When a task subagent gets a task subagent notice, it reads each named doc again, as
[the doc-read rule](#the-doc-read-rule) says. It does this before its next command or tool call of its work. From then
on, the task subagent follows the new text of the named sections. A step that the task subagent already did stays done.

If the task subagent runs a long `tasker` command in the background, the read comes after the end of that command.

A task subagent can wait in a loop that reads a state. Examples are the "To wait" bullet of "Land the work",
[the CI wait](../task-subagent/ci-wait.md#the-ci-wait) of `docs/dev/task-subagent/ci-wait.md` and the wait bullet of
[the command rules](tasker-commands.md#the-command-rules) of `docs/dev/shared/tasker-commands.md`. Such a task subagent
reads the named docs again before its next read of the state. The limit of the wait does not change.

A task subagent can also wait with its turn ended. Examples are a wait for an answer under
[the answer-wait rule](limits.md#the-answer-wait-rule) of `docs/dev/shared/limits.md`, and a wait in `quota_blocked` or
`interrupted`, as ["What the task subagent does"](../orchestrator/quota.md#what-the-task-subagent-does) of
`docs/dev/orchestrator/quota.md` says.

If the last report of the task subagent is an interim final answer, the task subagent waits with its turn ended. If the
orchestrator sent an answer, a next step or a resume message after that report, this wait ended. In each other case, the
orchestrator sends the task subagent notice.

For such a wait, the orchestrator sends no task subagent notice, because each message starts the task subagent again. It
keeps each landed commit and each changed section of each doc of that task subagent. It puts them in the next message
that it sends to that task subagent, for example the answer or the resume message. Each section stands one time in that
message. The paragraphs of this wait win over each other sentence of this section on the send of a task subagent notice.

After the send of that message works, the orchestrator drops the kept sections. If that message fails, the orchestrator
keeps them for the next message. When the task subagent is no longer in flight, the orchestrator also drops them. When a
new session takes its ticket, the orchestrator also drops them. The limit: the kept sections live in the context of the
orchestrator, so a compaction can lose them.

The task subagent treats the sections of that message as a task subagent notice. A task subagent notice can still reach
a task subagent that ended its turn, because the notice left before its interim final answer. A message can also leave
the task subagent in its wait, for example a hold of the parent-hold rule. Such a task subagent reads the named docs
again. Then it ends its turn with an [interim final answer](limits.md#the-answer-wait-rule). It sends no `SendMessage`
and does not repeat its question or its report.

The first line of that interim final answer says that the answer is not the final report and names what the task
subagent still waits for. The orchestrator treats it as no answer and no next step, and the wait does not change. For
the orchestrator, each read that a rule gives after a report of a task subagent still applies.

If the fetch of the doc-read rule fails, a task subagent that does not wait stops and reports the error. The doc-read
rule says this for a task subagent. A task subagent that waits gives the error in its interim final answer, or in its
next report, and keeps its wait.

If a message of the orchestrator fails, the failure rule of `docs/dev/shared/limits.md` applies, and the orchestrator
continues its work. The orchestrator sends no second task subagent notice for that landing. The task subagent notice
needs no answer.

The task subagent notice is information. The task subagent takes each rule from the doc, not from the task subagent
notice.

At the end of a milestone hold, the task subagent notice has another form, as item 9 of
[A milestone hold](working-with-the-user.md#a-milestone-hold) says. The notice names each changed file of the docs of
the task subagent, in place of a landed commit and its sections. The task subagent then reads each such file again in
full.

## The doc-read rule

The local clone holds the checkout of the user, for example a commit of a pre-release. The docs of the orchestration
come from `origin/main`, not from that checkout. A covered session pulls `main` only when the branch check, the clean
tree and the hash checks protect the read.

This section is the only home of the read steps. Each other doc links here. The exceptions are the start prompts and the
lists of [the allowed commands](../orchestrator/allowed-commands.md).

### The covered sessions

Only a session with the provider `claude` is covered. The provider of a session of a role is the provider with which the
session started, as [The overrides of a start](../../sessions.md#the-overrides-of-a-start) says. The covered sessions
are:

- The orchestrator, the spec planner, each ticket planner and the
  [question session](../question-pane/question-pane.md#a-question-pane).
- Each session that works with the user and has no role.
- A session that runs `/session-review`.
- The issue subagents (issue-draft, issue-review and issue-post), whatever session starts them.
- The subagent of the main session that posts a reviewed ad hoc draft, including a recurrence comment.

These sessions keep the old read, also for a doc that they reach by a link:

- Each task subagent, for a whole ticket or for one task change. A task subagent never pulls in the shared local clone.
- A planner subagent started by an orchestrator, and each covered helper it starts. This holds if the orchestrator has
  the provider `claude` and the actor reads a doc. This covers each linked doc. It excludes issue subagents. A planner
  subagent started by the ticket planner, and each covered helper it starts, keep this same read.
- A read subagent that a session with no role starts for a read of code or docs.
- A ticket list subagent and a ticket list review subagent of the ticket planner.
- A session with a provider other than `claude`, for example `pi`. This item covers a session of a role and a session
  with no role, but no task run. A session of this item runs no pull. The measured `pi` sessions had only the tool
  `bash`. No one measured the default tool set of `pi`.

A session with no local clone has no step 1 and gets no command.

### The terms

- The old read is the fetch, then `git -C <local clone> show origin/main:<path>` in a Bash call.
- A clean tree is a tree for which `git -C <local clone> status --porcelain --untracked-files=no` exits with 0 and
  prints nothing.
- The branch check is `git -C <local clone> branch --show-current`.

### Step 1: pull the local clone

The session does step 1 one time for each group of reads that one step of its work needs.

1. Run the branch check. It passes on exit 0 with the output `main`. If it prints another name or an empty line, `main`
   is not checked out. The session follows [the failure rule](limits.md#the-failure-rule). It tells the user the
   command, its output and that `main` is not checked out. It reads no doc, makes no old read, and runs no
   `git checkout` or `git switch`. It goes on with each step that needs no doc read. The orchestrator starts no work
   that a rule of an unread doc governs. This is the only case of step 1 that fails with no fallback.
2. Run the clean-tree check. If the command prints a line, a tracked file changed. The session runs no pull and makes
   the old read. It says in its next message, one time, that it did not pull because of a changed tracked file.
3. Run `git -C <local clone> pull --ff-only origin main`, and no other pull form. The session runs no `git stash`,
   `git checkout`, `git switch`, `git reset` or `git clean`.
4. After exit 0, read `<head>` and `<origin>` one time each with `git -C <local clone> rev-parse --verify HEAD` and
   `git -C <local clone> rev-parse --verify origin/main`. Then run the clean-tree check.
   - If `<head>` equals `<origin>` and the tree is clean, step 1 passed.
   - If `<head>` is an ancestor of `<origin>` and the tree is clean, pull one more time, once. The test is that
     `git -C <local clone> merge-base --is-ancestor <head> <origin>` exits with 0. Then read the two hashes again. If
     they still do not pass, the pull failed, and item 7 applies.
   - Each other result is a failed pull. Exit 1 of `--is-ancestor` means that the commit is no ancestor.
5. Each other exit code of a check command is an error. Then step 1 counts as a failed pull. An error of the branch
   check is not a wrong branch.
6. If a command gives a lock error, delete no lock file. Wait with `timeout 20 bash -c 'sleep 5'` and run the checks of
   item 4 one time. If they pass, step 1 is done. Otherwise pull one more time. A second failure follows item 7.
7. After a failed pull, a denied pull, a refused prompt or a pull whose checks fail, the session follows the failure
   rule and tells the user the command and the error. Then it runs `git -C <local clone> fetch origin` and makes the old
   read. Its work goes on.

An error with "cannot lock" counts as a lock error. So does `Unable to create '<path>/index.lock': File exists`. The
text "fatal: Cannot fast-forward to multiple branches." names no lock, so it follows item 7. A fetch of the old read
with a lock error takes the same wait. Two pulls that run at the same moment in one clone can fail. One pull can fail on
a ref lock, and the other on a fast-forward. After both pulls end, `HEAD` and `origin/main` can differ.

`--ff-only` changes nothing when it cannot fast-forward. `.claude/settings.json` has no rule for the pull, so the
classifier of auto mode decides each call that no rule matches. The commands of this rule stand in the lists of
[the allowed commands](../orchestrator/allowed-commands.md).

A pull brings only commits that landed on `origin/main`, and it changes no tracked file of its own. So it is no change
under [the tracked-change rule](rules.md#changes) and no write action of a question pane.

### Step 2: read each doc with the Read tool

This step runs after step 1 passed.

Before the first Read call on a covered doc, you can run `wc -l <path>` in the local clone. A count above 700 lines
makes the doc long. For a long doc, start at line 1 with `limit` at or below 700. Use `limit` on each piece, then
continue with `offset` and `limit` under item 1. A count of 700 or fewer skips this starting hint. Items 1 to 5 still
govern every piece, and another `limit` still follows those items.

If you skip the count, the command fails, or the command is denied, the length is unknown. Read in pieces under item 1.
You can use 700 for the first `limit` if this hint covers the read. Without a count, item 2 ends the read only when the
last piece returns fewer lines than its `limit` and has no partial-view notice. The other way to end the read in item 2
still applies. A failed or denied count does not count as a failed command of the doc-read rule and does not trigger the
failure paths of the re-read rule or the old read.

This hint covers a Read-tool read only when that read starts after the first Read-tool read of this page reaches Ended.
That first read follows the start prompt and items 1 to 5. A read that started before that end stays outside this hint
until it ends. A read keeps the hint coverage it had at its start. A later read of this page can use the hint. A read
with `git show` keeps the old read procedure.

1. Read each doc with the Read tool on the file in the local clone. `<path>` is the path of the doc from the root of the
   repo, for example `docs/dev/shared/limits.md`. Read in pieces with `offset` and `limit`, from line 1.
2. The read reaches the end when the last piece returns fewer lines than its `limit` and the result is not a partial
   view. It also reaches the end when the pieces reach the known count from `wc -l <path>`.
3. A call refused with `File content (<size>) exceeds maximum allowed size (<cap>)` or
   `File content (<n> tokens) exceeds maximum allowed tokens (<cap>)` gives no read. The refused call puts the read in
   Running. If the call supplied `limit`, halve it and retry at the same `offset`. If the call omitted `limit`, retry at
   its `offset` (line 1 if omitted) with `limit` 700 for covered reads or a limit you choose otherwise. A piece before
   the end is not a complete read. Item 5 also names a partial view as a result that is not a complete read.
4. After the last piece of a doc, run `git -C <local clone> rev-parse --verify HEAD` and the clean-tree check. If the
   hash is not `<head>` or the tree is not clean, read that doc again with the old read.

5. A partial view is a result of a Read call that shows fewer lines than the call asks for. It has a notice that names a
   next `offset`. For a call with no `limit`, it shows fewer lines than the file has. A result with no such notice is
   not a partial view. For example, a piece before the end of the file has no such notice.

   After a partial view, read again from the `offset` that its notice names. Read in pieces with `offset` and `limit`,
   until the read reaches the end of item 2.

   A partial view is not a complete read of the doc, and it never reaches the end of item 2. This also holds when it
   shows fewer lines than the `limit` of its call.

   This item holds for a Read call with a `limit` and for a Read call with no `limit`. It also holds for each piece of
   the read, not only for the first piece. A session can make a call with no `limit`. Such a call is outside item 1.

   The read of one doc has these states:

   - (a) Not started: the session made no Read call on the doc. It has no read of the doc.
   - (b) Running: the session made one or more Read calls, and the read did not reach the end of item 2. No piece of
     this state is a complete read. This also holds for a partial view. After a partial view, the session goes on as
     this item says.
   - (c) Ended: the read reached the end of item 2. Then the read of the pieces is complete, and the session does
     item 4.

   In Not started, the long-doc hint can guide the first call. In Running, items 3 and 5 give the next call. The hint
   supplies the next `limit` only when item 3 retries a call that had no `limit`. In Ended, the hint gives no action.

The Read tool caps a call at 25000 tokens and at 256KB. A Read call on a long doc can fail with the error "File content
(N tokens) exceeds maximum allowed tokens (25000)". A call can also show only part of the doc. So the session reads a
long doc in pieces, with `offset` and `limit`. A piece with `offset` and `limit` can also go above a cap and fail. For a
file above the size cap, a call with no `limit` can fail.

A missing doc is an answer, not a failure. With the old read, the two `fatal:` texts below are the answer. With the Read
tool, an error that starts "File does not exist." is the answer. A Read call on a missing file of the local clone
returns that error.

### The old read

The old read runs `git -C <local clone> fetch origin`. Then it reads each doc with
`git -C <local clone> show origin/main:<path>` in a Bash call. A read of `origin/main` in one command needs no hash
read.

Each reader makes a complete read of each doc that it reads. A complete read is a read of each part of the output of the
doc read, in order. A failed read is never a complete read. Each other failed read follows the failure rule.

Claude Code cuts a long output. It saves the full output to a file and shows a preview. The preview shows only the start
of the output. A call that prints only one doc can also be cut. Then the session reads the rest of that file in parts,
in order, with the Read tool, before its next action. A read with a cut output is not a complete read. Before the read
is complete, the session reports no start read as done.

`git show` does not resolve `..`: `git show origin/main:docs/dev/../config.md` fails with
`fatal: path 'docs/dev/../config.md' exists on disk, but not in 'origin/main'`.

If `git show` prints `fatal: path '<path>' does not exist in '<commit>'` or
`fatal: path '<path>' exists on disk, but not in '<commit>'`, the doc does not exist on that commit, and the reader has
nothing to read.

A read of a file on disk without a passed step 1 is not a doc read, because the file can be of another commit.

If the fetch fails, a task subagent [stops](limits.md#the-answer-wait-rule) and reports the error. Each other session
that keeps the old read follows the failure rule and reads from the `origin/main` of the last fetch that worked. The
question session tells the user in its second reply. An issue subagent gives each fact for the user in its result. For
the orchestrator, [the re-read rule](#the-re-read-rule) gives the failure path.

### A link in a doc

A link in a doc that the reader follows is also a doc read. The reader drops the part from `#` (the anchor). It resolves
the path against the folder of the doc. For example, the link `limits.md#the-failure-rule` in
`docs/dev/shared/doc-reads.md` gives `docs/dev/shared/limits.md`, and the link `../../../README.md#install` in
`docs/dev/orchestrator/setup.md` gives `README.md`. With the Read tool, `..` works. The `..` failure of `git show`
applies only to the old read.

### The start prompts

The start prompts and the prompt of a topic handoff give the branch check, the clean-tree check and the pull with no
`-C`, because the session starts in the local clone. The session prompt in
[`prompt-templates/question-pane/session.md`](../../../prompt-templates/question-pane/session.md) keeps
`{{LOCAL_CLONE}}`. The session has no other way to learn these commands before its first read.

The start prompts are the first prompts of the orchestrator and the prompt of
[a topic handoff](handoff.md#a-topic-handoff). In a handoff of an orchestrator, the first prompt is the template
[`prompt-templates/handoff/orchestrator.md`](../../../prompt-templates/handoff/orchestrator.md). The session prompt of a
question pane is also a start prompt. These three kinds of start prompt read this doc at their start. The prompt of an
issue subagent and of the ad hoc post subagent is also a start prompt. The ad hoc post subagent is the subagent of the
main session that posts a reviewed ad hoc draft, including a recurrence comment. These two prompts do not read this doc
at their start. This recurrence path follows the user's decision on 2026-11-30 and
[A recurrence](issues.md#a-recurrence). An issue subagent keeps [the read rule](../issue-subagents.md#the-read-rule).
The ad hoc post subagent follows each rule of [docs/dev/issue-post.md](../issue-post.md), so it keeps the same read
rule.

After the pull, a session of one of the three kinds reads this doc first, with the Read tool. This read is a complete
read of this doc, as item 2 of step 2 says. The first paragraph of this doc names the rules that each reader follows. It
does not give the part of this doc that a reader reads at its start. Then the session reads `<head>` and `<origin>` and
runs the clean-tree check, as step 1 item 4 says. Then it does step 2 item 4 for this doc. If a check fails, the session
follows this rule, also for this doc. Then it reads its other start docs as this rule says.

The start prompts of a ticket planner give no git step. [The role index](../../planner.md) names the start docs of the
ticket planner. The session reads them as [the doc-read rule](#the-doc-read-rule) says.

Each start prompt above is an exception to the only home of the read steps. This includes the prompt of an issue
subagent and of the ad hoc post subagent. A start prompt or a list of the allowed commands changes with step 1 or step 2
in two cases only. It then changes in the same change as the step. In the first case, the change makes the words of that
prompt or list untrue. In the second case, the change alters a command that the prompt or list gives.

The reason for the complete read: each start prompt that reads this doc at its start makes the same read of it. The old
read in the session prompt already reads the whole file. With a prompt that names only one section, a session can read
only that section.

`CLAUDE.md` loads `AGENTS.md` before step 1. So after step 1, the session reads `AGENTS.md` again. An issue subagent
does not. On 2026-11-01, the new operator-m27 read a checkout that was behind `origin/main` and used old rules for
hours. The same day, planner-m27 read an old checkout and did not know the rule that some posts also give a message to
an orchestrator.

### Why the rule pulls

The old rule had no branch check and no merge, and a doc read never used the checkout of the local clone. On 2026-11-20,
the user said, word for word: "File a ticket to modify this rule: 1. Run `git pull` in the local clone to get up to date
copies. 2. Use the Read() tool to read the instruciton files." Later the same day, the user added, word for word: "The
issue for pulling main and reading instruction files directly should also double check that main is checked out and fail
if not." On 2026-11-21, the user said, word for word: "We need a central location for the rules for reading the newest
version of docs. I think this is `doc-reads.md` and should be the source of truth."

The rule has these limits, and each one has a reason:

- A wrong branch reads nothing. A wrong branch can mean that the user works in the clone, and the user decides what to
  do. The old read gives the committed text in the other cases. A failure in each case stops each session for a cause
  that the old read handles.
- A changed tracked file gets the old read. A pull over a changed file keeps the change, and then the Read tool shows
  text that is not on `origin/main`.
- A task subagent works in its own task worktree on its own task branch. It never pulls in the local clone, because that
  clone is shared.
- A pre-release install can leave the local clone on a commit that is not `main`. Then each covered session fails its
  doc read until `main` is checked out again, as [Release](../code/release.md) says.
