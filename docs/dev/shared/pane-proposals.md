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

The [spec planner](GLOSSARY.md), the [ticket set planner](GLOSSARY.md) that the spec planner starts and the
[ticket planning session](GLOSSARY.md) follow this page. [The role index of the pane owner](../../pane-owner.md) links
this page. This page names no closed list of pane owners. A later issue that adds a pane owner role gives the folder and
the planner of that role.

The rule binds each pane owner that this page names. The reason: on 2026-12-11, the user said of the pane owners: "this
applies to all pane owners".

The orchestrator keeps its own [proposal file](../planner-subagent/planner-subagent.md#the-proposal-file) and its own
queue. This page changes no rule of the orchestrator. The reason: on 2026-12-11, the user said: "For M32, I want to
focus on implementing the spec planner and only implement enough of the question pane interactions for the spec planner
to work."

## The pane proposals

A pane proposal is each of these items:

- Each [doc proposal](../question-pane/question-pane.md#send-a-decision) of a
  [decision message](../question-pane/question-pane.md#send-a-decision) or of a **No decision** message.
- Each [request](../question-pane/question-pane.md#terms) in a decision message, also each request for a new issue.
- Each accepted proposal and each recurrence of a
  [report of a round](../question-pane/question-pane.md#the-rounds-before-the-close) or of the final report.
- Each open finding of the final report.

A metadata request, a link-removal request and a dropped proposal are no pane proposals. A write subagent runs a
metadata request or a link-removal request. The report that gives a dropped proposal gives it to no one. These items get
no pane proposal file. A request that the user gives outside a question pane is no pane proposal. Its rules stay as they
are.

## The rule

Each pane proposal goes to a planner through its file. The pane owner writes the file. The
[question session](../question-pane/question-pane.md#the-question-session) writes no pane proposal file. The pane owner
drafts no new issue, no comment and no body edit for a pane proposal. It keeps no pane proposal as its own work. For a
pane proposal, this rule wins over each doc rule that says otherwise.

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

Then the user said "yes" to this reading: each planner subagent takes one file, several can run at the same time, and
two never work on one draft file at the same time.

A ticket set planner is a session in a herdr tab, so it is a top-level session. It drafts no issue for a pane proposal
file itself. It gives the file to a [planner subagent](GLOSSARY.md).

## The write

When a message that gives a pane proposal arrives, the pane owner does these steps in this order:

1. Accept the message by its [header](../question-pane/question-pane.md#terms). A message that the pane owner does not
   accept gets no file.
2. Send the ack.
3. Write the file of each pane proposal of the message.
4. Do each other step on the pane proposal. Examples are a relay, a send to a planner and the start of a planner.

This rule sets no order between the write and a step of the message that is not about a pane proposal. Examples are the
send of the settled decision to the asking session and the close request.

Each pane proposal gets one file, and no session writes a second file for it. A pane owner can start a planner subagent
for a pane proposal with [the starter rules](../planner-subagent/planner-subagent.md#the-start). Then the pane proposal
file is the file of the item of planning work for that pane proposal. One pane proposal is one item of planning work, as
[Terms](../question-pane/question-pane.md#terms) says. A split of a planning request into items never divides one pane
proposal into two items.

## What the file holds

The file holds the pane proposal as the message gave it:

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

- The spec planner: `proposals/` in its folder `spec-planners/<n>/`.
- The ticket planning session: `ticket-planner/1/pane-proposals/` in its
  [milestone folder](../code/data-root.md#folders).
- The ticket set planner: `pane-proposals/` in its ad hoc folder.

The ad hoc folder is `<data root>/<repo slug>/<milestone folder name>/<ad hoc name>/`. The ad hoc name of a ticket set
planner is its [own name](GLOSSARY.md). Two ticket set planners have two own names, so they have two folders.

The pane owner finds the path of its folder from its start data. It reads no file of the data folder to find the path.

- The spec planner takes the field `spec_planner_folder` of its
  [start prompt](../../../prompt-templates/start/spec-planner.md).
- The ticket planning session takes the text of the field `final_path` of its
  [start prompt](../../../prompt-templates/start/ticket-planner.md). It removes the last two parts of that text. The
  result is the milestone folder. It does not resolve the link `final`.
- The ticket set planner takes the field `ad_hoc_folder` of its
  [start prompt](../../../prompt-templates/start/ticket-set-planner.md). The spec planner makes that value. It adds the
  own name of the ticket set planner to the milestone folder.

Before its first write, a pane owner makes its folder with `mkdir -p` when the folder is missing.

The name of a pane proposal file is `<number>.md`. Before the write, the pane owner lists its folder. `<number>` is 1
more than the highest number that the folder holds or that the pane owner gave in its session. If neither holds a
number, `<number>` is 1. This is the number rule of
[The proposal file](../planner-subagent/planner-subagent.md#the-proposal-file).

For example, `1.md` and `2.md` have the state `ended`, and `3.md` has no row in the state file. Then the next file is
`4.md`.

Each pane owner keeps one state file next to its folder.
[The proposal state file](../planner-subagent/planner-subagent.md#the-proposal-state-file) gives its path and its rules.

## The queue and the planner

A pane proposal file waits in the queue of its pane owner until its planner takes it. The planner of the spec planner is
a ticket set planner. The planner of a ticket set planner or of a ticket planning session is a planner subagent. The
pane owner starts its planners in the order of arrival. For the files of one folder, that order is the lowest number
first. Several planners can run at the same time.

### The spec planner

The spec planner gives each file to its own new ticket set planner. It starts the ticket set planner as
[The ticket set planner](../planner.md#the-ticket-set-planner) says. It starts no second ticket set planner for a file
while the first one runs. It can start a ticket set planner for another file that waits. Two ticket set planners that
run at the same time have two own names, so each has its own folder.

The wait for the report of a ticket set planner has these states:

- Not started: no ticket set planner of the file runs. The file waits. The spec planner can start a ticket set planner
  for it.
- Running: the spec planner starts no second ticket set planner for the file. This state has no time limit.
- Ended: the report of the post or the drop ends the wait.

A ticket set planner can send no report and give no end notification. Then only a word of the user ends the wait for it,
as [The wait before a handoff](../planner-subagent/planner-subagent.md#the-wait-before-a-handoff) says for a planner
subagent. After that word, the file waits again. A known limit: the old ticket set planner can still run, so a new
ticket set planner for the same file can run next to it. That section gives the same known limit for a planner subagent.

The ticket set planner writes no second file. It drafts no issue for the file itself. It gives the file to one new
planner subagent, in the same queue as the files of its own folder. That queue starts the files in the order of their
arrival at the ticket set planner. At the report of the post or the drop, the spec planner records the state `ended` and
keeps the file.

A known limit: [The wait for a busy path](../planner-subagent/planner-subagent.md#the-wait-for-a-busy-path) works inside
one starter. So the planner subagents of two ticket set planners can work on one posted match, an open issue, at the
same time. The cost is two drafts for one issue. The start hash of a body edit stops the second write of the body, as
[The reads before the write](issues.md#the-reads-before-the-write) says. The duplicate search right before a post can
miss an issue that the other planner subagent posts at the same moment.
[The count of planner subagents](../planner-subagent/planner-subagent.md#the-count-of-planner-subagents) gives this
second limit.

### The ticket set planner and the ticket planning session

Each of them starts one new planner subagent for each file. For a ticket planning session,
[The wait for the ticket list](#the-wait-for-the-ticket-list) comes first. Each planner subagent takes only one file.
The planner subagent drafts the new issue, the comment or the body edit, with the review loop and the post rules of a
planner. The starter rules of [the planner subagent page](../planner-subagent/planner-subagent.md#the-start) hold for
both sessions.

For a ticket planning session, the key `maxPlannerSubagents` gives the highest count of planner subagents that run at
the same time. [The count of planner subagents](../planner-subagent/planner-subagent.md#the-count-of-planner-subagents)
gives the rules. The count covers its planner subagents for tickets and for pane proposals together. That section does
not apply to a ticket set planner. The ticket set planner judges when several planner subagents run at the same time,
and how many.

[The wait for a busy path](../planner-subagent/planner-subagent.md#the-wait-for-a-busy-path) still holds. So two planner
subagents of one pane owner never work on one draft or one match at the same time. In that section, a running planner
subagent is each planner subagent that the pane owner started and that still runs.

### The wait for the ticket list

For the first spec of a milestone, a ticket planning session waits for the yes of the user to the ticket list. Before
that yes, it starts no planner subagent of a pane proposal file. [The ticket list](../planner.md#the-ticket-list) gives
the terms, the yes and the times at which this order does not hold. The wait has these states:

- Not started or running: the user gave no yes. The session still writes and lists its files. Each file keeps the state
  `waiting`.
- Ended: the user gave the yes. The session starts the planner subagents of the waiting files, lowest number first,
  under the other rules of this page.

The wait also holds at a start after a handoff. If the handoff file gives the yes, the wait ended. The wait also holds
after the word of the user at a restart.

### The end of a file

At the result of the planner subagent, the pane owner records the state `ended`, as
[The proposal state file](../planner-subagent/planner-subagent.md#the-proposal-state-file) says. The ticket set planner
records no state for a file of the spec planner. Only the spec planner records that state, at the report of the ticket
set planner. The orchestrator records the state of its proposal file at the result in the same way. The reason: on
2026-12-11, the user said: "There is no special case." No session deletes the file, as
[the artifact rule](limits.md#the-artifact-rule) says.

If the write of the state fails,
[The failures of the state file](../planner-subagent/planner-subagent.md#the-failures-of-the-state-file) applies.

A failed start of a planner follows [the failure rule](limits.md#the-failure-rule). The file keeps the state `waiting`.
The pane owner tells the user the command and the error.

## No drop with no word of the user

No planner of a pane proposal file drops the pane proposal with no word of the user. These planners are the ticket set
planner and each planner subagent of a pane owner. The rule also holds for a drop of full cover of a match, as step 3 of
[The work for each cover](../planner-subagent/planner-subagent.md#the-work-for-each-cover) gives it. It also holds for a
true duplicate, a draft whose change already landed in a closed issue.

If a planner judges that a pane proposal needs no post, it posts nothing and asks the user. A planner subagent gives the
question in its result. The ticket set planner and the ticket planning session ask in their own question pane. At that
result, the pane owner records the state `ended`, as at each result. The answer of the user comes as its own item of
planning work, as step 4 of [The result](../planner-subagent/planner-subagent.md#the-result) says.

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
  file. It does no other step on such a pane proposal. For example, the spec planner starts no ticket set planner for
  it.
- Ended by the next word of the user: the pane owner writes the file of each pane proposal that its session holds with
  no file. Then it does the other steps on each such pane proposal, in the order of arrival. A new failed or denied call
  starts a new hold.

The rest of the work of the pane owner goes on during a hold.

## The list at each start

This section gives the steps at each start of a pane owner. A start is a first start, a restart or a start after a
handoff.

At the end of its start steps, each pane owner lists its folder, as [The folder and the name](#the-folder-and-the-name)
says. Right after the list, it reads its state file. These steps hold at each start. A missing or empty folder is no
failure. It gives nothing to do. A file with the state `ended` also gives nothing to do.

The ticket planning session lists its folder right after it sends the acknowledgment. It does this before it waits for
the milestone title, and the list does not wait for the title.

These terms have the meanings below in this section:

- A restart is a new session of the same pane owner. The old session ended with no handoff file, for example after a
  crash. A resume of a spec planner by `tasker spec-planner start` is a restart. A resume that keeps the session
  context, for example after a `/rename`, is not a restart.
- A start after a handoff is the start of a new ticket set planner or a new ticket planning session. That session works
  from a handoff file.
- The word of the user is the answer of the user to a question that the session asks in its own question pane. It is not
  an answer in the chat of the session.
- A notice is a text in the own tab of the session that asks nothing.

At a first start, a file of an earlier session in the same folder is handled as at a restart. See
[A restart with no handoff file](#a-restart-with-no-handoff-file).

The spec planner has no start after a handoff, because no issue gives it a handoff file. Each start of a spec planner is
a first start or a restart.

## A start after a handoff

The new session lists its folder first, as [The list at each start](#the-list-at-each-start) says. Then it does the
steps of this section.

Only a ticket set planner and a ticket planning session have this start. The new session reads the item of the pane
proposal files in its handoff file. See
[The wait and the item before a handoff](#the-wait-and-the-item-before-a-handoff).

For each file that the item names as waiting, the session starts a planner of
[The queue and the planner](#the-queue-and-the-planner). A ticket set planner starts one new planner subagent for each
file, in the order of the item. That order is the order of arrival. A ticket planning session does the same, lowest
number first. Each planner subagent takes one file. Several planner subagents can run at the same time. For a ticket
planning session,
[The count of planner subagents](../planner-subagent/planner-subagent.md#the-count-of-planner-subagents) limits them.

For a ticket planning session, [The wait for the ticket list](#the-wait-for-the-ticket-list) holds before these starts.

If a file of its own folder that the item names is missing or has the state `ended`, that file is done. The new session
does nothing for it. The new session handles a file with the state `waiting` that the item does not name as at a
restart. See [A restart with no handoff file](#a-restart-with-no-handoff-file).

The item of a ticket set planner can name a file of the spec planner. For example, the item can name
`spec-planners/1/proposals/4.md`. The new ticket set planner starts one planner subagent for that file, at the path of
the item. After the result, the ticket set planner reports the post or the drop to the spec planner. It records no state
for a file of the spec planner. If the read of that file fails, the ticket set planner starts no planner for that file
until the word of the user.

If the new session cannot read the item, or the item says that the list failed, it does as at a restart. It does this
for each file of its folder with the state `waiting`. See
[A restart with no handoff file](#a-restart-with-no-handoff-file).

## The wait and the item before a handoff

This section applies to a ticket set planner and to a ticket planning session. A planner subagent ends with its session.
So the session waits before it writes its handoff file. The wait covers only the planner subagents of pane proposal
files. It does not cover other planner subagents, for example a planner subagent for a ticket of the milestone.

The spec planner does no such wait. Each ticket set planner runs in its own herdr tab.

Each planner subagent of a pane proposal file has one of these four states:

- Not started: the file waits. The session starts no new planner subagent during the wait.
- Running: the session waits for the result.
- Ended with a result: the session records the state `ended`, as [The end of a file](#the-end-of-a-file) says.
- No result and no end notification: only the word of the user ends the wait for this planner subagent. The file keeps
  the state `waiting`.

An orchestrator uses the same wait. See
[The wait before a handoff](../planner-subagent/planner-subagent.md#the-wait-before-a-handoff).

The handoff file holds one item for the pane proposal files. The item names the path of each file of the folder with the
state `waiting`, in the order of arrival. For a ticket set planner, each file of the spec planner with no report yet
also gets the values `report_pane_id` and `pane_item_id`. The report to the spec planner needs these values.

If the list of the folder or the read of the state file failed, the item says so. It gives the command and the error.

A topic handoff moves no pane proposal file. It is not a handoff of this page. The end handoff of the spec planner is
not one either. It holds no item for pane proposal files.

## A restart with no handoff file

At a restart with no handoff file, the session cannot tell a waiting file from a file whose planner still runs. So the
session does this for each file of its folder with the state `waiting`.

The session gives a notice about each such file in its own tab. Then it asks for the word of the user in its own
question pane. It follows the question rules of its own role. A spec planner follows
[The spec planner's questions](working-with-the-user.md#the-spec-planners-questions).

The session starts no planner from those files until the word of the user. The word of the user decides what the session
does with each file. For a ticket planning session, a start of a planner subagent also follows
[The wait for the ticket list](#the-wait-for-the-ticket-list).

An orchestrator follows the same rule. It tells the user in its tab, as
[A stop with no handoff](../../orchestrator.md#a-stop-with-no-handoff) says.

## The end of the work of the spec planner

Before the spec planner runs `tasker spec-planner end` after the end handoff, it lists its folder `proposals/`, as
[The folder and the name](#the-folder-and-the-name) says. It also reads its state file. Then it does one of these steps:

- If no file has the state `waiting` and no ticket set planner of its files runs, the spec planner runs the command.
- Otherwise, a file that waits goes first to a new ticket set planner. The spec planner waits for the report of that
  ticket set planner.
- A file that a ticket set planner is given means that the spec planner waits for the report of its ticket set planner.

The wait has no time limit. During the wait, the spec planner records no end and closes nothing.

A ticket set planner can end with no report. Only the user can tell the spec planner so. Then the file waits again, and
this section holds for it again.

If the list of its folder fails, the spec planner tells the user the command and the error. It runs no
`tasker spec-planner end` until a list of its folder works or the user gives the word. The same rule holds for a failed
or partial read of its state file.

The reason: after the end, the next start makes spec planner `<n + 1>` with a new folder. So no session lists the old
folder again. A waiting file is lost work.

## The failures at a start or a handoff

No failure loses a file, so each file stays where it is. These failures are in scope:

- A failed list of the folder.
- A failed or partial read of the state file.
- A failed read of the handoff file.
- A failed read of a file of the spec planner.
- A failed start of a planner.

For each of these failures, the session follows [the failure rule](limits.md#the-failure-rule). It tells the user the
command and the error in its own tab.

After a failed list at a start, the session starts no planner from that folder until a list of that folder works.

After a failed list at a handoff, the old session still writes its handoff file. The item says that the list failed.

The same two rules hold for a failed or partial read of the state file. At a start, the session then waits for a read of
that file that works. At a handoff, the item says that the read failed.

After a failed read of a file of the spec planner, see [A start after a handoff](#a-start-after-a-handoff).

For a failed start of a planner subagent by the ticket planning session, see
[The M32 ticket planner](../planner.md#the-m32-ticket-planner). That section gives the steps.

## The kinds

This rule names no kind of a session and treats no kind differently. The start and handoff steps of this page follow the
same rule, and they name no kind. A pane owner starts a planner subagent and a ticket set planner through its configured
kind. This page adds no rule for one kind and excludes no kind. The reasons: on 2026-12-09, the user said: "Do not
prevent or exclude other kinds, but do not impelement them specifically, either." On 2026-12-11, the user said: "every
kind must always be treated the same for now."

## The gate of the data folder

[The own-worktree rule](limits.md#the-own-worktree-rule) gives the spec planner an exception for `proposals/` of its own
folder and for its state file. This page adds no gate for the ticket planning session or the ticket set planner. Their
other files under the data root keep their rules.
