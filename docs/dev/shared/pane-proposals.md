---
name: pane-proposals
description: Load this document when a pane owner receives a pane proposal from a question pane.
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
- The ticket planning session: `ticket-planner/pane-proposals/` in its [milestone folder](../code/data-root.md#folders).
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
[The proposal file](../planner-subagent/planner-subagent.md#the-proposal-file). For example, the folder holds `1.md` and
`3.md`, and the pane owner gave no number in its session. Then the next file is `4.md`.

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
arrival at the ticket set planner. At the report of the post or the drop, the spec planner deletes the file.

A known limit: [The wait for a busy path](../planner-subagent/planner-subagent.md#the-wait-for-a-busy-path) works inside
one starter. So the planner subagents of two ticket set planners can work on one posted match, an open issue, at the
same time. The cost is two drafts for one issue. The start hash of a body edit stops the second write of the body, as
[The reads before the write](issues.md#the-reads-before-the-write) says. The duplicate search right before a post can
miss an issue that the other planner subagent posts at the same moment.
[The count of planner subagents](../planner-subagent/planner-subagent.md#the-count-of-planner-subagents) gives this
second limit.

### The ticket set planner and the ticket planning session

Each of them starts one new planner subagent for each file. Each planner subagent takes only one file. The planner
subagent drafts the new issue, the comment or the body edit, with the review loop and the post rules of a planner. The
starter rules of [the planner subagent page](../planner-subagent/planner-subagent.md#the-start) hold for the pane owner,
apart from [The count of planner subagents](../planner-subagent/planner-subagent.md#the-count-of-planner-subagents). The
pane owner judges when several planner subagents run at the same time, and how many. The key `maxPlannerSubagents` does
not give that count.

[The wait for a busy path](../planner-subagent/planner-subagent.md#the-wait-for-a-busy-path) still holds. So two planner
subagents of one pane owner never work on one draft or one match at the same time. In that section, a running planner
subagent is each planner subagent that the pane owner started and that still runs.

### The end of a file

At the result of the planner subagent, the pane owner deletes the file. The ticket set planner deletes no file of the
spec planner. Only the spec planner deletes it, at the report of the ticket set planner. The orchestrator deletes its
proposal file at the result in the same way. The reason: on 2026-12-11, the user said: "There is no special case."

If a delete fails, the file stays in its folder. The pane owner tells the user the path of the file.

A failed start of a planner follows [the failure rule](limits.md#the-failure-rule). The file stays. The pane owner tells
the user the command and the error.

## No drop with no word of the user

No planner of a pane proposal file drops the pane proposal with no word of the user. These planners are the ticket set
planner and each planner subagent of a pane owner. The rule also holds for a drop of full cover of a match, as step 3 of
[The work for each cover](../planner-subagent/planner-subagent.md#the-work-for-each-cover) gives it. It also holds for a
true duplicate, a draft whose change already landed in a closed issue.

If a planner judges that a pane proposal needs no post, it posts nothing and asks the user. A planner subagent gives the
question in its result. The ticket set planner and the ticket planning session ask in their own question pane. At that
result, the pane owner deletes the file, as at each result. The answer of the user comes as its own item of planning
work, as step 4 of [The result](../planner-subagent/planner-subagent.md#the-result) says.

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

## The kinds

This rule names no kind of a session and treats no kind differently. A pane owner starts a planner subagent and a ticket
set planner through its configured kind. This page adds no rule for one kind and excludes no kind. The reasons: on
2026-12-09, the user said: "Do not prevent or exclude other kinds, but do not impelement them specifically, either." On
2026-12-11, the user said: "every kind must always be treated the same for now."

## The gate of the data folder

[The own-worktree rule](limits.md#the-own-worktree-rule) gives the spec planner an exception for `proposals/` of its own
folder. This page adds no gate for the ticket planning session or the ticket set planner. Their other files under the
data root keep their rules.
