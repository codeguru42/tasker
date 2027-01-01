---
name: pane-proposals
description: Load this document when a pane owner receives a pane proposal, or starts, hands off or ends with pane proposal files.
---

# Pane proposal files

This page gives the rule for each [pane proposal](#the-pane-proposals) of a
[question pane](../question-pane/question-pane.md#a-question-pane). A
[pane owner](../question-pane/question-pane.md#terms) writes each pane proposal as a file under the
[data root](../code/data-root.md). The file waits in a queue until a planner takes it.

## The pane owners

The [spec planner](GLOSSARY.md) and the [ticket planner](../planner.md#the-ticket-planner) follow this page.
[The role index of the pane owner](../../pane-owner.md) links this page. This page names no closed list of pane owners.
A later issue that adds a pane owner role gives the folder and the planner of that role.

The rule binds each pane owner that this page names. The reason: on 2026-12-11, the user said of the pane owners: "this
applies to all pane owners".

The orchestrator keeps its own [proposal file](../planner-subagent/planner-subagent.md#the-proposal-file) and its own
queue. This page gives the orchestrator only [the field for the kind of a file](#the-kind-of-a-file). It changes no
other rule of the orchestrator. The reason: on 2026-12-11, the user said: "For M32, I want to focus on implementing the
spec planner and only implement enough of the question pane interactions for the spec planner to work."

## The pane proposals

A pane proposal is each of these items:

- Each [doc proposal](../question-pane/question-pane.md#send-a-decision) of a
  [decision message](../question-pane/question-pane.md#send-a-decision) or of a **No decision** message.
- Each [request](../question-pane/question-pane.md#terms) in a decision message, also each request for a new issue.
- Each accepted proposal and each recurrence of a
  [report of a round](../question-pane/question-pane.md#the-rounds-before-the-close) or of the final report.
- Each open finding of the final report.
- Each approved review finding of the ticket planner. This includes an approved
  [kept finding](../planner.md#the-kept-findings) of a handoff. [The rule](#the-rule) says what holds before the
  approval.

A metadata request, a link-removal request and a dropped proposal are no pane proposals. A write subagent runs a
metadata request or a link-removal request. The report that gives a dropped proposal gives it to no one. These items get
no pane proposal file. A request that the user gives outside a question pane is no pane proposal. Its rules stay as they
are.

## The rule

Each pane proposal goes to a planner through its file. The pane owner writes the file. The
[question session](../question-pane/question-pane.md#the-question-session) writes no pane proposal file. The pane owner
drafts no new issue, no comment and no body edit for a pane proposal. It keeps no pane proposal as its own work. For a
pane proposal, this rule wins over each doc rule that says otherwise.

A kept finding of a handoff is no pane proposal before the user approves it.
[The kept findings](../planner.md#the-kept-findings) gives the term and the time of the question. It also says which
approved kept finding gets no planner for its file. For this file, that section wins over the rule above.

The spec planner first decides whether a pane proposal belongs to its current spec. This judgment is open on purpose. If
the pane proposal belongs to the spec, the spec planner puts the change into the spec. Then the pane proposal gets no
file. If it does not belong to the spec, it is an [outside proposal](#the-outside-proposals), and its file goes into the
outside folder. For the spec planner, this rule wins over each rule that gives each pane proposal a file.

A pane proposal can arrive after the approval of the spec. If it belongs to the spec, its change is a change of the
approved spec. [Session-review rounds](session-review-rounds.md) gives the rule for work after the rounds.

The reasons are these words of the user. On 2026-12-11, the user said:

> each proposal from a question pane must be written as a file in the dataRoot.

> all approved findings must be written to a file. These proposals are then queued in the same way as questions. The
> files then each go to a planner subagent one at a time to be drafted as a ticket or comment or edit. There is no
> special case.

> No top level session drafts a new issue itself.

> more precisely an ad hoc planner must delegate work the same way a ticket planner or orchestrator does.

On 2026-12-14, the user said these words about "one at a time", each word for word:

> "one at a time" sounds serialized to me. The ad hoc planner (now the ticket set planner) may run multiple subagents in
> parallel when approprite, just like the milestone ticket planner.

> the main rule is that each planner subagent is assigned a single issue

The quote of 2026-12-14 gives the present name of the role that both quotes name.

Then the user said "yes" to this reading: each planner subagent takes one file, several can run at the same time, and
two never work on one draft file at the same time.

## The write

When a message that gives a pane proposal arrives, the pane owner does these steps in this order:

1. Accept the message by its [header](../question-pane/question-pane.md#terms). A message that the pane owner does not
   accept gets no file.
2. Send the ack.
3. Write the file of each pane proposal of the message.
4. Do each other step on the pane proposal. Examples are a relay, a send to a planner and the start of a planner.

Between step 2 and step 3, the spec planner makes its decision of [The rule](#the-rule).

For an approved [kept finding](../planner.md#the-kept-findings) that can change a planned ticket, step 3 comes after the
change of the ticket. That section gives the order, and it wins over this one.

This rule sets no order between the write and a step of the message that is not about a pane proposal. Examples are the
send of the settled decision to the asking session and the close request.

Each pane proposal gets one file, and no session writes a second file for it. A pane owner can start a planner subagent
for a pane proposal with [the starter rules](../planner-subagent/planner-subagent.md#the-start). Then the pane proposal
file is the file of the item of planning work for that pane proposal. One pane proposal is one item of planning work, as
[Terms](../question-pane/question-pane.md#terms) says. A split of a planning request into items never divides one pane
proposal into two items.

## What the file holds

The first line of the file is the field of [The kind of a file](#the-kind-of-a-file). After the field, the file holds
the pane proposal as the message gave it:

- The words of the user, word for word.
- Each doc and change that the user said or pointed to.
- Each guess that the user accepted, still marked as a guess.
- For a request, each other fact that the send of the request gives. An example is the exact text and the start hash of
  a comment.
- The pane id, the question id and the message number of the message.
- The date of the arrival.
- The pane item id, if [the pane item rule](../question-pane/question-pane.md#the-pane-owner-handles-a-decision) gives
  one.

The file stands alone, as a [question file](../question-pane/question-pane.md#the-question-file) does.

## The folder and the name

Each pane owner has one folder for its pane proposal files:

- The spec planner: the outside folder `proposals/outside-spec/` in its folder `spec-planners/<n>/`. The outside folder
  is a part of its queue `proposals/`.
- The milestone planner: its queue `ticket-planner/<n>/proposals/` in its
  [milestone folder](../code/data-root.md#folders). Here, `<n>` is the run number. This folder also holds its work
  records.
- The ticket set planner: its queue `proposals/` in its run folder. Before `tasker ticket-planner name`, it has no
  queue.

The pane owner finds the path of its folder from its start data. It reads no file of the data folder to find the path.

- The spec planner takes the field `spec_planner_folder` of its
  [start prompt](../../../prompt-templates/start/spec-planner.md).
- The milestone planner takes the field `run_folder` of its
  [start prompt](../../../prompt-templates/start/ticket-planner.md). After a handoff, it takes the same field of the
  [start prompt of a handoff](../../../prompt-templates/start/ticket-planner-handoff.md). Its queue is `proposals/` in
  this folder.
- The ticket set planner takes the run folder from the line `folder:` of the output of `tasker ticket-planner name`.
  After a handoff, it takes the field `run_folder` of its
  [start prompt](../../../prompt-templates/start/ticket-planner-handoff.md).

Before its first write, a pane owner makes its folder with `mkdir -p` when the folder is missing.

The name of a pane proposal file is `<number>.md`. A work record in the same folder has a name of the same form. Before
the write, the pane owner lists the folder where the new file goes. `<number>` is 1 more than the highest number of this
folder. A number that the pane owner gave for this folder in its session also counts. The files of both kinds count.

If there is no number, `<number>` is 1. This is the number rule of
[The proposal file](../planner-subagent/planner-subagent.md#the-proposal-file).

The number comes from the folder where the new file goes. A work record of the spec planner goes directly in
`proposals/`. No rule of the docs tells the spec planner to write a work record today. The folders `proposals/` and
`proposals/outside-spec/` have separate numbers. The reason: the outside link leads only to `outside-spec/`.

For example, `1.md` and `2.md` have the state `ended`, and `3.md` has no row in the state file. Then the next file is
`4.md`.

A second example: the queue holds the work record `1.md` and the pane proposal file `2.md`. Then the next file of each
kind is `3.md`.

The spec planner keeps no state file for its pane proposal files. Each other pane owner keeps one state file next to its
folder. [The proposal state file](../planner-subagent/planner-subagent.md#the-proposal-state-file) gives its path and
its rules.

## The kind of a file

Each new file of a queue `proposals/` has a field for its kind. The rule is the same for the orchestrator, the spec
planner and the ticket planner. The outside folder `outside-spec/` is a part of the queue of the spec planner, so the
rule also holds there.

The field is the first line of the file, and an empty line follows it. The field has one of these forms:

- `File kind: pane proposal`: the file holds one of [The pane proposals](#the-pane-proposals).
- `File kind: work record`: the file holds other planning work. Examples are a milestone ticket, a lesson, an answer of
  the user that is its own item, and the work record of an outside proposal.

The session that writes the file also writes the field. For example, an accepted proposal in the queue of the
orchestrator is a pane proposal, and a lesson there is a work record.

The kind of a file is not the kind in the record of a pane item. It is also not the provider of a session.
[The providers](#the-providers) says what the word "kind" means in the quotes there.

Each rule of this page for a pane proposal file covers only a file of that kind. A work record keeps its own rules. The
list at a start skips it.

### A file with no field

A file from before this rule can have no field. The place of the file decides what happens:

- In `proposals/` of the spec planner, with its outside folder `outside-spec/`, each such file is a pane proposal file.
  No session adds the field to it.
- In `proposals/` of the orchestrator, such a file needs no field. The rules of the orchestrator for the file stay the
  same.
- In `ticket-planner/<n>/proposals/`, the ticket planner handles each such file at its start with the rules below.

The session reads the text of the file. If the text shows a work record, for example for a milestone ticket, the session
adds the field `File kind: work record`. This also holds for a file with the state `ended`. The judgment is open on
purpose.

The session handles each other file with no field and with the state `waiting` as at
[A restart with no handoff file](#a-restart-with-no-handoff-file). If a handoff file names the file, this rule also
holds. The reason: the kind can be unclear, or the work on the item can be finished. If the word of the user gives the
kind, the session adds the field.

The session adds the field and the empty line above the old text, and it changes no other text. If the write fails, the
session tells the user the path and the error. In its session, it uses the kind that it found. The next start handles
the file again. This failure starts no [hold](#the-hold-after-a-failed-write).

## The outside proposals

An outside proposal is a pane proposal of a spec planner that does not belong to its current spec. The spec planner
writes the file. The milestone planner reads the file and gives it to a planner subagent.

### The outside folder and the outside link

The outside folder is `proposals/outside-spec/` in the folder of the spec planner. It holds one file for each outside
proposal. It holds no list file and no state file. Only the spec planner writes there.

The outside link is `ticket-planner/outside-spec/<n>` in the milestone folder. Here, `<n>` is the number of the spec
planner. The link leads to the outside folder of that spec planner. The milestone planner reads the outside folder
through the link.

The spec planner makes the outside link after each approval of its spec and before it writes its handoff note. A forced
end makes no outside link. The spec planner does these steps, also with no outside proposal:

1. Make the outside folder and the folder `ticket-planner/outside-spec/` of the milestone folder with `mkdir -p`.
2. Run `readlink` on the outside link. If it prints the target of step 3, skip step 3.
3. Run `ln -sn ../../spec-planners/<n>/proposals/outside-spec <milestone folder>/ticket-planner/outside-spec/<n>`.

If step 1 or step 3 fails, the spec planner tells the user the command and the error. Until the outside link exists, it
writes no handoff note and does not run `tasker spec-planner end`.

### The states of the outside proposals

Only the milestone planner writes the states of the outside proposals. It writes them into the `proposal-states.md` of
its run folder. The first column gives the path of the file through the outside link. This path is the id of the outside
proposal. An example:

```markdown
| Proposal file          | State   |
| ---------------------- | ------- |
| ../outside-spec/2/4.md | waiting |
```

An outside proposal has one of these states:

- `waiting`: the work on the outside proposal did not end.
- `posted`: a new issue, a comment or a change of an open issue for the outside proposal is on GitHub.
- `dropped`: the user agreed to the drop, or a forced end abandoned the spec planner of the file.
- `duplicate`: another outside proposal holds the same proposal.
- `in spec`: the approved spec covers the outside proposal.

An outside proposal never has the state `ended`. An outside proposal with no row is a new file, and it does not have the
state `waiting`. No planner subagent starts for a new file.

A forced end of a spec planner counts as the word of the user for its open outside proposals. An open outside proposal
has no row, or it has the state `waiting`. The user or `handoff.md` names a spec planner with a forced end.

The session does the steps below after its first read of the spec. It does them again after each final report of a spec
planner, when it read the new spec. If the read of the spec fails, the steps wait for a read that works.

The session also does these steps right before the `/session-review` rounds at the end of its work. If a new row has the
state `waiting`, the session does [the work on that outside proposal](#the-work-on-an-outside-proposal) before the
rounds. The session also does these steps right before it writes its handoff file.

1. List the folder behind each outside link that exists.
2. Add a row with the state `waiting` for each new file.
3. Record `dropped` for each waiting file of a spec planner with a forced end. If its planner subagent runs, do this
   step after the result.
4. Compare the waiting files of all spec planners. If several files hold the same proposal, keep `waiting` for one file.
   Record `duplicate` for each other file. If a planner subagent already started for one of these files, keep `waiting`
   for that file.
5. Record `in spec` for each waiting file that the approved spec covers. This step covers only a file with no draft, no
   issue and no running planner subagent. For each other covered file, follow
   [The reconcile](../planner.md#the-reconcile).

The session judges which files hold the same proposal and which files the spec covers. Both judgments are open on
purpose. The states `duplicate` and `in spec` need no word of the user. For these two states, this rule wins over
[No drop with no word of the user](#no-drop-with-no-word-of-the-user).

An outside proposal can get the state `in spec`, or `dropped` after a forced end, while a question about it is open.
Then the session drops the question as moot and tells the user in its tab. After a forced end, it leaves the draft with
no post.

A missing folder `ticket-planner/outside-spec/` means that no outside link exists. It is no failure.

A known limit: a spec planner can write a file after the session did these steps for the last time. The file then gets
its row at the next start of the session or at the next final report of a spec planner.

If the field `older_run_folders` of the start prompt is not `null`, the session has older runs. Before it looks for new
files, it copies the rows of the outside proposals from the older runs. It starts with the state file of the run
directly before it and goes down to the oldest run. For one outside proposal, the row of the newest run wins. A missing
or empty state file of an older run holds no rows.

If a folder list or a read of an outside proposal file fails, the session writes no row from it. If the read of a state
file fails, the session writes no row. In each case, it tells the user the command and the error.
[The read and the write of a state](../planner-subagent/planner-subagent.md#the-read-and-the-write-of-a-state) gives the
rule for a missing own state file.

### The work on an outside proposal

The milestone planner writes nothing through the outside link.

Before the first start of a planner subagent for an outside proposal, the session writes a work record in
`ticket-planner/<n>/proposals/`. The first text line after the field `File kind` names the outside proposal with its id.
The work record also holds each draft path and each issue key of a match. It is no second item of planning work, so no
planner subagent starts for the work record itself. When the outside proposal gets a state other than `waiting`, the
session records `ended` for the work record. For this work record, this rule wins over the rule that a work record ends
at the result of its planner subagent.

The work record also holds the picked milestone, or `none`, for each draft of a new issue. The session takes this value
from the result of the planner subagent. If the result gives no value for a draft, the session writes no value for the
draft. It never writes `none` in place of an absent value.
[The milestone of an outside proposal](../planner-subagent/planner-subagent.md#the-milestone-of-an-outside-proposal)
says how the next planner subagent uses the value.

An answer of the user can give a milestone for a draft of a new issue, or say that the issue gets no milestone. Then the
session writes this milestone, or `none`, into the work record. This value replaces the picked value. The session writes
it before the next planner subagent starts. If a later result names the full title, the session replaces the value of
the user with this title.
[The milestone of an outside proposal](../planner-subagent/planner-subagent.md#the-milestone-of-an-outside-proposal)
gives the rule for a value of the user, also for one in the outside proposal file.

The session starts one planner subagent for each outside proposal with the state `waiting`. While that planner subagent
runs, the session starts no second planner subagent for the outside proposal or its draft. It also starts none while a
question about it is open. These rules hold for each start:

- [The wait for the ticket list](#the-wait-for-the-ticket-list)
- [The count of planner subagents](../planner-subagent/planner-subagent.md#the-count-of-planner-subagents)
- [The wait for a busy path](../planner-subagent/planner-subagent.md#the-wait-for-a-busy-path)

The `scope` of the prompt is `outside proposal of spec planner <n>`. This `scope` holds no milestone title.
[The milestone of an outside proposal](../planner-subagent/planner-subagent.md#the-milestone-of-an-outside-proposal)
says how the planner subagent picks the milestone.

After its reviews, a new issue posts with no approval of the user, as
[The post of a draft](../planner.md#the-post-of-a-draft) says. The questions of
[A draft that needs the user](../planner-subagent/planner-subagent.md#a-draft-that-needs-the-user) stay. After the post
of a new issue, a comment or a change of an open issue, the session records `posted`. If the result also holds an open
question, the state stays `waiting` until the work on the answer ends.

If the result holds a question, the state stays `waiting`. The session asks the question in its own question pane. It
writes each question and each answer into the work record. Then the next planner subagent gets the draft path, the
milestone of the draft, each question and each answer from the work record. If a draft exists, the work goes on only
with that draft. For an outside proposal, this paragraph wins over each rule that makes an answer its own item of
planning work.

The session records `dropped` only after the user agrees to the drop, or after a forced end of the spec planner. After
that, it starts no planner subagent for the outside proposal.

If the write of a state other than `waiting` fails,
[The failures of the state file](../planner-subagent/planner-subagent.md#the-failures-of-the-state-file) applies as for
the state `ended`.

A known limit: a planner subagent can post right before its session ends, and then no state records the post. The
duplicate search before each post lowers this risk.

## The queue and the planner

A pane proposal file waits in the queue of a pane owner until its planner takes it. The planner is a planner subagent.
Some files of a ticket planner get no planner, as [The kept findings](../planner.md#the-kept-findings) says. The pane
owner starts its planners in the order of arrival. For the files of one folder, that order is the lowest number first.
Several planners can run at the same time.

### The spec planner

The spec planner starts no planner for a pane proposal. The milestone planner takes the files of the outside folder, as
[The outside proposals](#the-outside-proposals) says.

### The ticket planner

The ticket planner starts one new planner subagent for each pane proposal file. A file that gets no planner is an
exception, as [The kept findings](../planner.md#the-kept-findings) says.
[The wait for the ticket list](#the-wait-for-the-ticket-list) comes first. Each planner subagent takes only one file.
The planner subagent drafts the new issue, the comment or the body edit, with the review loop and the post rules of a
planner. The starter rules of [the planner subagent page](../planner-subagent/planner-subagent.md#the-start) hold for
each start.

The key `maxPlannerSubagents` gives the highest count of planner subagents that run at the same time.
[The count of planner subagents](../planner-subagent/planner-subagent.md#the-count-of-planner-subagents) gives the
rules. The count covers the planner subagents for tickets and for pane proposals together.

[The wait for a busy path](../planner-subagent/planner-subagent.md#the-wait-for-a-busy-path) still holds. So two planner
subagents of one pane owner never work on one draft or one match at the same time. In that section, a running planner
subagent is each planner subagent that the pane owner started and that still runs.

[The hold of the planned tickets](../planner.md#the-hold-of-the-planned-tickets) covers no pane proposal file and no
outside proposal. The planner subagents of these files start during the hold under the other rules of this page.

### The wait for the ticket list

For the first spec of a milestone, a milestone planner waits for the yes of the user to the ticket list. Before that
yes, it starts no planner subagent of a pane proposal file. [The ticket list](../planner.md#the-ticket-list) gives the
terms, the yes and the times at which this order does not hold. The wait also holds for the pane proposal files of a
ticket set planner. The wait has these states:

- Not started or running: the user gave no yes. The session still writes and lists its files. Each file that waits for a
  planner keeps the state `waiting`. A file that gets no planner can end before the yes, as
  [The kept findings](../planner.md#the-kept-findings) says.
- Ended: the user gave the yes. The session starts the planner subagents of the waiting files, lowest number first,
  under the other rules of this page.

The wait also holds at a start after a handoff. If the handoff file gives the yes, the wait ended. The wait also holds
after the word of the user at a restart.

In a new run after a forced end, [The yes in a new run](../planner.md#the-yes-in-a-new-run) says whether the user
already gave the yes.

### The end of a file

At the result of the planner subagent, the pane owner records the state `ended`, as
[The proposal state file](../planner-subagent/planner-subagent.md#the-proposal-state-file) says. The orchestrator
records the state of its proposal file at the result in the same way. The reason: on 2026-12-11, the user said: "There
is no special case." No session deletes the file, as [the artifact rule](limits.md#the-artifact-rule) says. A file with
the state `in spec` keeps this state and gets no `ended`.

For an outside proposal, the milestone planner records a state of
[The states of the outside proposals](#the-states-of-the-outside-proposals) in place of `ended`. No session changes or
deletes an outside proposal file, also not after a post. For an outside proposal, this rule wins over the rules of the
paragraph above.

If the write of the state fails,
[The failures of the state file](../planner-subagent/planner-subagent.md#the-failures-of-the-state-file) applies.

A failed start of a planner follows [the failure rule](limits.md#the-failure-rule). The file keeps the state `waiting`.
The pane owner tells the user the command and the error.

## No drop with no word of the user

No planner subagent of a pane proposal file drops the pane proposal with no word of the user. The rule also holds for a
drop of full cover of a match, as step 3 of
[The work for each cover](../planner-subagent/planner-subagent.md#the-work-for-each-cover) gives it. It also holds for a
true duplicate, a draft whose change already landed in a closed issue.

If the planner subagent judges that a pane proposal needs no post, it posts nothing. It gives the question in its
result. The ticket planner asks the user in its own question pane. At that result, the pane owner records the state
`ended`, as at each result. The answer of the user comes as its own item of planning work, as step 4 of
[The result](../planner-subagent/planner-subagent.md#the-result) says.

An own pane proposal of the milestone planner with the state `in spec` needs no word of the user.
[The reconcile](../planner.md#the-reconcile) gives this state.

For a pane proposal file, this rule wins over each rule that lets a planner drop a draft, a lesson or a proposed issue
with no approval of the user. The reason: on 2026-12-12, the user said: "No drop at all with no word from you, also not
a true duplicate. The subagent posts nothing and asks."

## The hold after a failed write

These calls can fail or get a denial: the make and the list of the folder, and the write of the file. A failed or denied
call starts a hold of the pane owner. The hold has these states:

- Not started: no such call failed or got a denial, or the last hold ended. The pane owner writes each file as
  [The write](#the-write) says.
- Running: from the failed or denied call to the next word of the user. The pane owner tells the user the command, the
  path and the error. After a denial, step 1 of [The tool-block rule](tasker-commands.md#the-tool-block-rule) holds. The
  pane owner keeps the pane proposal, and each later pane proposal, in its session. It runs no write of a pane proposal
  file. It does no other step on such a pane proposal. For example, the ticket planner starts no planner subagent for
  it.
- Ended by the next word of the user: the pane owner writes the file of each pane proposal that its session holds with
  no file. Then it does the other steps on each such pane proposal, in the order of arrival. A new failed or denied call
  starts a new hold.

The rest of the work of the pane owner goes on during a hold.

## The list at each start

This section gives the steps at each start of a pane owner. A start is a first start, a restart or a start after a
handoff.

At the end of its start steps, each pane owner lists its folder, as [The folder and the name](#the-folder-and-the-name)
says. Then it reads its state file. These steps hold at each start. A missing or empty folder is no failure. It gives
nothing to do. A file with the state `ended` also gives nothing to do. The same holds for the state `in spec`.

The list covers the pane proposal files and the files with no field. The session skips each work record in the list.

The ticket planner lists its folder right after the acknowledgment step, also when it sends no acknowledgment. It does
these steps in this order:

1. List `ticket-planner/<n>/proposals/`.
2. If this start is a start after a handoff, read the handoff file.
3. Read the state file.
4. Change the rows with an old path, as
   [A row with an old path](../planner-subagent/planner-subagent.md#a-row-with-an-old-path) says.
5. Handle the files with no field, as [A file with no field](#a-file-with-no-field) says.
6. Give a notice in the own tab about each file that waits for the word of the user.
7. Ask for the word of the user in the own question pane.

If no file waits for the word of the user, the session gives no notice and asks no question. After a handoff, the
planner subagents of the files that the handoff file names start only after the files with no field.
[The start after a handoff](../planner.md#the-start-after-a-handoff) gives the step at which these planner subagents can
start.

These terms have the meanings below in this section:

- A restart is a new session of the same pane owner. The old session ended with no handoff file, for example after a
  crash. A resume that keeps the session context, for example after a `/rename`, is not a restart.
- A start after a handoff is the start of a new ticket planner that works from a handoff file.
- The word of the user is the answer of the user to a question that the session asks in its own question pane. It is not
  an answer in the chat of the session.
- A notice is a text in the own tab of the session that asks nothing.

At a first start, a file of an earlier session in the same folder is handled as at a restart. See
[A restart with no handoff file](#a-restart-with-no-handoff-file). The files of an older run are in another folder.
[The proposals of an older run](#the-proposals-of-an-older-run) gives their steps.

This section does not hold for the spec planner. The milestone planner takes its files. At its first start, a ticket set
planner has no queue, so it lists nothing. After a handoff, it lists its folder with the steps of the milestone planner.

## A start after a handoff

The new session lists its folder first. Right after the list, it reads its handoff file, and then its state file.
[The list at each start](#the-list-at-each-start) gives the order of all steps. Then the session does the steps of this
section.

Only a ticket planner has this start. The new session reads the item of the pane proposal files in its handoff file. See
[The wait and the item before a handoff](#the-wait-and-the-item-before-a-handoff).

For each file with the field that the item names as waiting, the session starts a planner subagent, as
[The queue and the planner](#the-queue-and-the-planner) says. It starts them lowest number first. Each planner subagent
takes one file. Several planner subagents can run at the same time.
[The count of planner subagents](../planner-subagent/planner-subagent.md#the-count-of-planner-subagents) limits them.

[The start after a handoff](../planner.md#the-start-after-a-handoff) gives the step at which these planner subagents can
start. [The wait for the ticket list](#the-wait-for-the-ticket-list) also holds before these starts.

If a file of its own folder that the item names is missing or has the state `ended`, that file is done. The new session
does nothing for it. The same holds for the state `in spec`. The new session handles a pane proposal file with the state
`waiting` that the item does not name as at a restart. See
[A restart with no handoff file](#a-restart-with-no-handoff-file).

If the new session cannot read the item, or the item says that the list failed, it does as at a restart. It does this
for each pane proposal file of its folder with the state `waiting`. See
[A restart with no handoff file](#a-restart-with-no-handoff-file).

[A file with no field](#a-file-with-no-field) gives the steps for a file with no field.

## The wait and the item before a handoff

This section applies to the ticket planner. A planner subagent ends with its session. So the session waits before it
writes its handoff file. The session does this wait before the rounds of
[The rounds before a handoff](session-review-rounds.md#the-rounds-before-a-handoff). The wait covers only the planner
subagents of pane proposal files. It does not cover other planner subagents, for example a planner subagent for a ticket
of the milestone.

The spec planner does no such wait, because it starts no planner.

Each planner subagent of a pane proposal file has one of these four states:

- Not started: the file waits. The session starts no new planner subagent during the wait.
- Running: the session waits for the result.
- Ended with a result: the session records the state `ended`, as [The end of a file](#the-end-of-a-file) says.
- No result and no end notification: only the word of the user ends the wait for this planner subagent. The file keeps
  the state `waiting`.

An orchestrator uses the same wait. See
[The wait before a handoff](../planner-subagent/planner-subagent.md#the-wait-before-a-handoff).

The handoff file holds one item for the pane proposal files. The item names the path of each pane proposal file of the
folder with the state `waiting`, in the order of arrival. It names no file with no field, because the new session finds
such a file in its list.

The wait also covers the planner subagent of each outside proposal. The item also names each outside proposal with the
state `waiting`, its work record and its open questions. After the handoff,
[The work on an outside proposal](#the-work-on-an-outside-proposal) decides whether a planner subagent starts for it.

Right before the session writes its handoff file, it does the steps of
[The states of the outside proposals](#the-states-of-the-outside-proposals). It starts no planner subagent for a new
row. The item names such an outside proposal with no work record.

If the list of the folder or the read of the state file failed, the item says so. It gives the command and the error.

A topic handoff moves no pane proposal file. It is not a handoff of this page. The end handoff of the spec planner is
not one either. It holds no item for pane proposal files.

## A restart with no handoff file

At a restart with no handoff file, the session cannot tell a waiting file from a file whose planner still runs. So the
session does this for each pane proposal file of its folder with the state `waiting`. It does the same for a waiting
file with no field, as [A file with no field](#a-file-with-no-field) says. It skips each work record.

The session gives a notice about each such file in its own tab. Then it asks for the word of the user in its own
question pane. It follows the question rules of its own role.

The session starts no planner from those files until the word of the user. The word of the user decides what the session
does with each file. For a ticket planner, a start of a planner subagent also follows
[The wait for the ticket list](#the-wait-for-the-ticket-list).

An orchestrator follows the same rule. It tells the user in its tab, as
[A stop with no handoff](../../orchestrator.md#a-stop-with-no-handoff) says.

The first text line of a work record after the field `File kind` can name an outside proposal. The session skips such a
work record, because the row of the outside proposal decides. If an outside proposal with the state `waiting` has a work
record, this section also holds for the outside proposal. If it has no work record, no planner subagent started for it,
so its planner subagent can start.

## The proposals of an older run

This section is for a milestone planner that has an older run.
[A new run after a forced end](../planner.md#a-new-run-after-a-forced-end) gives the terms, the order of the reads and
the rule for a failed read.

An own proposal is a file in `proposals/` of a run folder. It is a pane proposal file or a work record. If an own
proposal has the state `waiting` or no row in the state file of its run, it waits. An own proposal with the state
`ended` or `in spec` gives nothing to do.

For each own proposal that waits, the session writes one new file in `proposals/` of its own run folder.
[The folder and the name](#the-folder-and-the-name) gives the number. The new file holds the text of the old file and
the field `File kind`. If the old file has no field, the session judges the kind from the text. The last line of the new
file names the old file:

```text
Older item: run 1, proposals/4.md
```

If the old file has such lines, the new file keeps them above its own line. The files that these lines name are one
item. The state of the newest file is the state of the item. So the session writes no new file for an item that a newer
run ended.

A file of the own run folder can already name the old file. Then the session writes no second file for it. A line that
the file kept from an older file also counts. So each older item gets at most one new file in a run.

This also holds for the work record of an outside proposal. Its first text line after the field still names the outside
proposal, and the rules of [The work on an outside proposal](#the-work-on-an-outside-proposal) stay.

After [the wait for the ticket list](#the-wait-for-the-ticket-list), the session starts the planner subagents of the new
files under the other rules of this page. It asks for no new word of the user about them. A later restart in the same
run treats these files as each other file of the folder. See
[A restart with no handoff file](#a-restart-with-no-handoff-file).

If the work needs a draft of an older run, the session first copies the draft into `drafts/` of its own run folder. The
new file then names the path of the copy. The session and its planner subagents change nothing in the folder of an older
run.

## The end of the work of the spec planner

This section covers an end without `--force`. Before the spec planner runs `tasker spec-planner end`, it runs `readlink`
on its [outside link](#the-outside-folder-and-the-outside-link). Then one of these cases applies:

- A [hold](#the-hold-after-a-failed-write) keeps a pane proposal with no file. Then the spec planner does not run the
  command. This case wins over the case of a correct link.
- No hold keeps such a pane proposal, and the link leads to the outside folder. Then each file of the outside folder
  counts as not waiting. The spec planner runs the command, also while the milestone planner still works on these files.
- The link is missing. If no write of it failed, the spec planner makes it with the steps of
  [The outside folder and the outside link](#the-outside-folder-and-the-outside-link). Then it runs `readlink` again. If
  a write of the link fails, the spec planner does not run the command. It tells the user the command and the error.

The reason: after the end, the next start makes spec planner `<n + 1>` with a new folder. So no spec planner reads the
old folder again. With no outside link, a file of the old folder is lost work. A forced end abandons the files of the
old folder, so it needs no outside link.

## The end of the work of the ticket planner

A waiting file in the folder `proposals/` of the ticket planner blocks `tasker ticket-planner end`. A waiting file
behind an outside link also blocks the command.
[The checks of the end](../../../skills/tasker/references/ticket-planner.md#the-checks-of-the-end) gives the exact
checks. [The end of the ticket planner](../planner.md#the-end-of-the-ticket-planner) gives the end steps.

A ticket set planner has no outside link.

The outside link of a spec planner that the user gave up stays. So its waiting files still block the command. After a
forced end of that spec planner, the steps of
[The states of the outside proposals](#the-states-of-the-outside-proposals) record the state `dropped` for each file
with no question. In each other case, the ticket planner asks the user for the drop of these files in its question pane.
After the user agrees, it records the state `dropped` for each file.

## The failures at a start or a handoff

No failure loses a file, so each file stays where it is. These failures are in scope:

- A failed list of the folder.
- A failed or partial read of the state file.
- A failed read of the handoff file.
- A failed start of a planner.

For each of these failures, the session follows [the failure rule](limits.md#the-failure-rule). It tells the user the
command and the error in its own tab.

A list at a start can fail. Then the session starts no planner of a pane proposal file from that folder until a list of
that folder works.

After a failed list at a handoff, the old session still writes its handoff file. The item says that the list failed.

The same two rules hold for a failed or partial read of the state file. At a start, the session then waits for a read of
that file that works. At a handoff, the item says that the read failed.

For a failed start of a planner subagent by the ticket planner, see
[The ticket planner](../planner.md#the-ticket-planner). That section gives the steps.

## The providers

This rule names no provider of a session and treats no provider differently. The start and handoff steps of this page
follow the same rule, and they name no provider. A pane owner starts a planner subagent through the provider with which
its session started, as [The overrides of a start](../../sessions.md#the-overrides-of-a-start) says. This page adds no
rule for one provider and excludes no provider. The reasons: on 2026-12-09, the user said: "Do not prevent or exclude
other kinds, but do not impelement them specifically, either." On 2026-12-11, the user said: "every kind must always be
treated the same for now." In these two quotes, "kind" means the provider of a session.

## The gate of the data folder

[The own-worktree rule](limits.md#the-own-worktree-rule) gives the spec planner an exception for its queue `proposals/`,
with the outside folder, and for its outside link. This page adds no gate for the ticket planner. Its other files under
the data root keep their rules.
