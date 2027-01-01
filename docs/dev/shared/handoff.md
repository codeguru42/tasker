---
name: handoff
description: Load this document when you prepare or carry out a handoff.
---

# Handoff

The readers of this page are a long-running orchestrator and the ticket planner. The session of
[a topic handoff](#a-topic-handoff), which can be a session of any role, also reads it. A spec planner reads only the
rules of the handoff recommendation in [The suggestion of a handoff](#the-suggestion-of-a-handoff). The role page of the
orchestrator is [The orchestrator](../orchestrator/handoff-orchestrator.md). The role text of the ticket planner is
[The handoff of the ticket planner](../planner.md#the-handoff-of-the-ticket-planner).

## The suggestion of a handoff

A suggestion of a handoff of an orchestrator is a question in the pane of the orchestrator, as
[Start](../question-pane/question-pane.md#start) says. An orchestrator asks it in its own pane. The go of the user comes
in the decision message of the go question. The orchestrator accepts the decision message with the go of the user and
sends the ack. Then the rounds before the close run, and the pane closes, as
[Close and continue](../question-pane/question-pane.md#close-and-continue) says. Then the wait of step 2 of the steps of
the old orchestrator runs, and the handoff starts after it. The user can also ask the old session for a handoff at any
time. A request of the user for a handoff needs no go question, and no pane holds it.

For an orchestrator, the go is the word of the user that starts a handoff: the go in the decision message of the go
question, or a request of the user for a handoff. Step 1 of the steps of the old orchestrator holds from the go, also
during the rounds before the close of the go pane. The handoff starts after step 2, as
[The wait before the start](../orchestrator/handoff-orchestrator.md#the-wait-before-the-start) says.

After the go, the old orchestrator does
[the steps of the old orchestrator](../orchestrator/handoff-orchestrator.md#the-steps-of-the-old-orchestrator). These
steps hold the finish of its current tasks, or their stopping point in
[the stopping-point case](../orchestrator/handoff-orchestrator.md#the-stopping-point-case). Then the stop and the start
of [The stop and the start](#the-stop-and-the-start) follow.

Only the ticket planner starts its own handoff with no word of the user, as
[The handoff of the ticket planner](../planner.md#the-handoff-of-the-ticket-planner) says. A recommendation of a handoff
in one of its reports starts no handoff. Such a recommendation also does not hold the start of the end steps, as
[The end of the ticket planner](../planner.md#the-end-of-the-ticket-planner) says.

The old session can suggest a handoff to the user. The old session counts the events that its role page names:
[the landing count of the orchestrator](../orchestrator/handoff-orchestrator.md#the-landing-count). Each role page gives
the count at which the old session suggests a handoff, the count of a suggestion. The role page says in which reply or
at which event.

The reason: the old session does not see its own status line, and no rule tells it to read its context use. The count of
the role page stands in for that read. A guess of a session about its context use can be wrong.

In the setup of the user, the status line of each session shows its context use, for example `ctx:32%`. Another session
can read the status line with `herdr pane read <pane id>`.

The count starts at 0 at the start of the session. The count lives until the session ends.

In each list of open questions that the old session gives the user, the old session also gives a handoff recommendation.
[The form of a reply](working-with-the-user.md#the-form-of-a-reply) gives the form of these lists. For an orchestrator,
such a list in its own tab is an answer to [a question of the user](working-with-the-user.md#a-question-of-the-user).
That answer carries no handoff recommendation, as
[the landing count](../orchestrator/handoff-orchestrator.md#the-landing-count) says.

Each report of a covered role also gives a handoff recommendation.
[A report of a covered role](working-with-the-user.md#a-report-of-a-covered-role) defines a report and a covered role.

The recommendation says "hand off now" or "not yet", with its reason. The reason gives the count of the session and the
count of a suggestion of the role page of the session. The count of the session is
[the landing count](../orchestrator/handoff-orchestrator.md#the-landing-count) of the orchestrator. If the docs give a
session of a covered role no count, the session chooses the recommendation. The reason then says that no count covers
the session. This choice is open on purpose.

The recommendation in a report is no suggestion of a handoff. It starts no handoff and waits for no answer. A rule that
starts at the suggestion of a handoff does not start at this recommendation. The suggestion of an orchestrator is its go
question in its question pane. For each covered role, a question that asks for the go of a handoff stays in the question
pane.

When the count of the session reaches the count of a suggestion, the recommendation is "hand off now". For a session
that is no orchestrator, this also holds in an answer to
[a question of the user](working-with-the-user.md#a-question-of-the-user). At the event that brings the count of an
orchestrator to that count, the orchestrator also asks its go question in its question pane.
[The landing count](../orchestrator/handoff-orchestrator.md#the-landing-count) gives this step.

Outside a report, a recommendation "hand off now" is a suggestion of a handoff. The handoff then starts as
[The suggestion of a handoff](#the-suggestion-of-a-handoff) says.

If a rule bans the suggestion of a handoff, the recommendation is "not yet", also at the count of a suggestion. The
reason names that rule or the words of the user. The paragraph that starts "If the user says that no more handoffs come"
gives such a rule. The paragraph that starts "From the start of the close of a milestone" gives another one.

On 2026-10-24, the user asked planner-docs to keep a handoff recommendation in each list of open questions. On
2026-12-25, the user said: "a handoff recommendation in each report is great".

If the user says that no more handoffs come, each session of the slug suggests no handoff. This rule lasts until the
session ends or the user says otherwise. It wins over each rule that makes a session suggest a handoff. Each
recommendation of a handoff is then "not yet", and its reason is the words of the user. A request of the user for a
handoff still works, and a handoff that already started goes on.

From the start of the close of a milestone, each session of its slug suggests no handoff, starts no handoff and writes
no handoff file. The reason: the session stops soon after the close, so a handoff file only costs tokens.

[The start and the authority](../orchestrator/milestone-close.md#the-start-and-the-authority) gives the start for each
session. For the orchestrator, it is the report of the orchestrator that the close started. The rule lasts until the
session ends.

For the orchestrator, the report that the close started comes only after end reads that find no open issue.
[The end of an orchestrator](../orchestrator/pick-the-tickets.md#the-end-of-an-orchestrator) gives this rule. A wait or
a return to work before that report keeps each handoff rule of the orchestrator. An orchestrator of a set scope sends no
such report, so its handoff rules hold until its own close.

This rule wins over each rule that makes a session suggest or start a handoff. Each recommendation of a handoff is then
"not yet", and its reason is the close. This includes the recommendation in the report that the close started. If the
user asks for a handoff during the close, the session tells the user that the close holds the handoffs. It starts the
handoff only on a new word of the user.

If a handoff already started, the session tells the user, also when it already sent the path of its handoff file. The
word of the user then decides whether the handoff goes on. If it goes on, the handoff goes on as its steps say. If it
ends, the steps of the old session of the handoff no longer hold.

## The handoff file

The name of the file of a [topic handoff](#a-topic-handoff) has the date and the time. The old session writes the file
`$HOME/Documents/tasker/handoff/<date>-<time>-<role>.md`. An example is `2026-10-17-1505-docs-orchestrator.md`. The time
is the local time of the machine, to the minute. The command `date +%Y-%m-%d-%H%M` prints the date and the time. Take
the date and the time when you write the file, not at the start of the handoff.

This folder is the shared handoff folder. Each topic handoff uses it. No file of the shared handoff folder moves.

A ticket planner of each kind and an orchestrator write the handoff file `<number>.md` in their own handoff folder. The
own handoff folder of a ticket planner is `handoffs/` of its run folder. The own handoff folder of an orchestrator is
`handoffs/` of its [orchestrator folder](limits.md#the-orchestrator-folder). Before the write, the old session makes
this folder with `mkdir -p` and lists it with `ls`. The number is one more than the highest number in the folder. If the
folder holds no such file, the number is 1. The older files stay in the folder.

The file with the highest number is the newest file. For example, `10.md` is newer than `9.md`. The command `ls` sorts
the names as text, so it prints `10.md` before `9.md`. The session compares the numbers and does not take the last line
of the list. This rule holds for the next number and for the check of the new session.

The folder of an orchestrator can also hold older files with a dated name, for example
`2026-11-22-1505-m31-orchestrator.md`. These files keep their name and their place. A dated file does not count for the
number, so the first number next to dated files is 1. Each numbered file is newer than each dated file.

If the list fails, the old session writes no file and does not run the handoff command of its role. The command is
`tasker ticket-planner handoff` or `tasker orchestrator handoff`. [The failure rule](limits.md#the-failure-rule) also
holds for the old session of each of these two roles.

## The items of a handoff file

The handoff file holds only the parts of this list and the parts of the role page. It holds no other part, for example a
history of the session, the closed questions or the measured facts. The task list of the orchestrator is the one
exception to the measured facts, because its entries give the facts of the stopping-point reports, as
[The task list](../orchestrator/handoff-orchestrator.md#the-task-list) says. The rule is the list, not these examples:

- The prompt for the new session, in a code block. Only the handoff file of a [topic handoff](#a-topic-handoff) holds a
  prompt.
  - The prompt names [The check of the handoff folder](#the-check-of-the-handoff-folder). It does not copy the steps of
    that section.
  - Under `pi`, the name comes from `-n` and the session reads it before its role work, so the prompt holds no name
    step.
  - Under `codex`, the prompt gives the own name and names the section
    [The name step of a Codex session](../../sessions.md#the-name-step-of-a-codex-session) of `docs/sessions.md`. It
    does not copy the steps of that section. The prompt for a new ticket planner is an exception, because tasker names
    that session.
  - The prompt holds only the facts of this handoff, for example the path of the file and the session name. The first
    message of the new session always names the path of the handoff file.
  - The first step of the prompt is the prompt read, in these words:
    `Run git branch --show-current. If it does not print main, read nothing and tell me. If git status --porcelain --untracked-files=no prints nothing and you have the Read tool, run git pull --ff-only origin main. After a pull that worked, read docs/dev/shared/doc-reads.md with the Read tool, in pieces to the end. Then read AGENTS.md and <role index> as its doc-read rule says. If status printed a line, the pull failed or was denied, or you have no Read tool, run git fetch origin. Then read docs/dev/shared/doc-reads.md, AGENTS.md and <role index> with git show origin/main:<path>.`
    The old session puts the role index of the new session in place of `<role index>`, for example `docs/planner.md`.
    This is the role index of the role of the own name of the new session. It is never `docs/pane-owner.md`. This
    sub-bullet wins over the sentences "The prompt holds only the facts of this handoff" and "The old session puts no
    rule in the handoff file." [The doc-read rule](doc-reads.md#the-doc-read-rule) gives the reason.
  - The handoff file of the ticket planner holds no prompt, because `tasker ticket-planner handoff` fills the start
    prompt. The handoff file of an orchestrator also holds no prompt, because `tasker orchestrator handoff` fills it.
- For an orchestrator, one item for the scope, one item for the first free item id and one item for the extra docs.
  [The handoff file of the orchestrator](../orchestrator/handoff-orchestrator.md#the-handoff-file-of-the-orchestrator)
  gives these items.
- For the ticket planner, the first free item id and, for a milestone, the exact milestone title. The reason: the role
  database has only the initial name, and the title on GitHub can differ from it.
- Each open question with its id, as [The form of a message](items.md#the-form-of-a-message) gives the id.
- Each question to the user that has no answer yet, with its full text and its choices, as
  [A decision of the user](working-with-the-user.md#a-decision-of-the-user) says. For an orchestrator, this bullet
  covers only a question with no question file, as
  [The handoff file of the orchestrator](../orchestrator/handoff-orchestrator.md#the-handoff-file-of-the-orchestrator)
  says. A link to a pane handoff file stands next to the id of its open question, as that section says. For the ticket
  planner, a kept finding stands only in the item for the kept findings.
- Each note for later that a message carried and that the session still keeps, with its trigger, as
  [A note for later](working-with-the-user.md#a-note-for-later) says.
- Each decision of the user that still applies and that no doc and no open issue holds. This covers the old session and
  the earlier handoff file of the role. As a result, such a decision survives more than one handoff. A decision that an
  entry of [The open peer requests](../orchestrator/handoff-orchestrator.md#the-open-peer-requests) gives stands only in
  that entry, so the file holds no second record of it.
- For a decision that an open issue holds, the file gives only the number of that issue. After the issue lands, the
  decision leaves the next handoff file. The bullet of a relayed decision in
  [A decision of the user](working-with-the-user.md#a-decision-of-the-user) uses the decisions of this entry and of the
  entry before it.
- For the ticket planner, one item for its pane proposal files, as
  [The wait and the item before a handoff](pane-proposals.md#the-wait-and-the-item-before-a-handoff) says.
- For the ticket planner, one item for the kept findings. A kept finding is a finding of the rounds before the handoff
  that the old session did not settle. The item gives each kept finding in full. A proposal gives the file, the change
  and each open issue that overlaps with it. A waiting decision gives the question with its choices. An approved finding
  with no pane proposal file yet can still wait, as [The kept findings](../planner.md#the-kept-findings) says. For such
  a finding, the item also gives the answer of the user with the question id. It also says whether the change is made. A
  kept finding stands only in this item, and not in the item for the questions with no answer. A kept finding that is
  still open at the next handoff goes in the next handoff file.
- If the ticket list of a ticket planner of either kind has no [valid yes](../planner.md#the-record-of-the-yes), one
  item for [the reviews of the list](../planner.md#the-reviews-of-the-list). The item gives the review count (0 for
  none) and the findings of each review, with the reason of each dismissal.
- For a milestone planner, the done steps of [The ticket list](../planner.md#the-ticket-list) or of
  [The yes in a new run](../planner.md#the-yes-in-a-new-run).
- For a ticket set planner, the first step of its work on the request that is not done. The numbered steps of
  [The start after a handoff](../planner.md#the-start-after-a-handoff) give these steps. The item names the step by its
  words and not only by its number. If `request.md` does not hold the words of the user yet, the item also gives these
  words. The item also gives the key of each posted ticket of the list. The reason: the end of the work needs each key,
  and these issues have no milestone.

The reason: the old session puts the full text of each open question in the file, because the new session has no other
source for it. For an orchestrator, this reason does not hold for a question with a
[question file](../question-pane/question-pane.md#the-question-file), because the new orchestrator reads that file.

The old session puts no rule in the handoff file. The rules stay in the docs, and the prompt points to them.

An old orchestrator with the provider `claude` starts a [planner subagent](../planner-subagent/planner-subagent.md) for
each measured fact and each lesson. Each one is one
[item of planning work](../planner-subagent/planner-subagent.md#the-start), with its own proposal file. After a failed
start of any one of these planner subagents, an old orchestrator asks the user, as the planner bullet of
[The prompt of a task subagent](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) says. The old
orchestrator waits for the result of each one, as
[The wait before a handoff](../planner-subagent/planner-subagent.md#the-wait-before-a-handoff) says. A fact or a lesson
that reaches the old orchestrator after the send becomes a planning request, and its items of planning work wait, as
[The reports during the handoff](../orchestrator/handoff-orchestrator.md#the-reports-during-the-handoff) says.

The handoff file names each session other than the new session by its name, also in the prompt. It gives no
[session ref and no socket address](GLOSSARY.md) of such a session. `ListAgents` gives the current name and session ref
of each session. A session ref and a socket address can become stale when that session hands off.

The reason for the rules of this section: each part of the file costs tokens at the write, at the read and at each later
turn of the new session.

## The last item id

The handoff file names the first free item id. The item id is the id of a message, in the form that
[The form of a message](items.md#the-form-of-a-message) gives. The first free item id is the number after the last item
id that the old session used. For an orchestrator, the count also covers each question of
[Terms](../question-pane/question-pane.md#terms) and each progress report of
[Reports and questions of a session](working-with-the-user.md#reports-and-questions-of-a-session). So the first free
item id of an orchestrator is the number after the last id of a question or a progress report. An example is "Your first
item id is planner-docs-6." The new session counts its item ids from that id. When an answer names an id of the old
session, the new session takes the message of that id from the handoff file. The reason: "Count your item ids on from
planner-docs-5" can read as "start at planner-docs-5".

For an orchestrator, the number of the first free item id counts for both forms. For example, the first free item id is
`orchestrator-m31-162`. Then the next item is the progress report `orchestrator-m31-162` or the question `or-1.162`. For
the ticket planner, the first free item id is a question id, for example `tp-1.5`. That id also carries the run number.
The ticket planner and the orchestrator give the id only in the handoff file, because that file holds no prompt.

When an answer names an id of the old session, a new orchestrator first takes a question of that id from its question
file. [The start of the new orchestrator](../orchestrator/handoff-orchestrator.md#the-start-of-the-new-orchestrator)
gives the steps.

## The check of the handoff folder

The new session does this check right after the prompt read, before each other step of the prompt. Two sessions are
exceptions. A new ticket planner does this check right after its start reads and before the ack, as
[The start after a handoff](../planner.md#the-start-after-a-handoff) says. A new orchestrator after a handoff does this
check after all its [start checks](../../orchestrator.md#the-start-checks) pass, as
[The start of the new orchestrator](../orchestrator/handoff-orchestrator.md#the-start-of-the-new-orchestrator) says. The
new session of a topic handoff is not a new orchestrator after a handoff, also for the role orchestrator. The new
session lists the shared handoff folder `$HOME/Documents/tasker/handoff/` with `ls`. A new orchestrator lists its own
handoff folder in its place, as [The handoff file](#the-handoff-file) says. Before that list, it runs `mkdir -p` on the
folder. If its prompt gives no path of its orchestrator folder, it reads the data root first.
[The orchestrator folder](limits.md#the-orchestrator-folder) gives both calls. It compares the numbers, as
[The handoff file](#the-handoff-file) says.

A new ticket planner lists the folder `handoffs/` of its run folder. It compares the numbers, as
[The handoff file](#the-handoff-file) says. If the folder holds a newer file than the file of the first message, the new
ticket planner tells the user. Then it works from the newest file. This paragraph does not hold for the new session of a
topic handoff. The next two paragraphs give the file names for each other new session.

The files of its role are the files whose names [The handoff file](#the-handoff-file) gives for that role. In the shared
handoff folder, a file with a later date and time in its name is newer. [The handoff file](#the-handoff-file) gives the
newest file of the own handoff folder of an orchestrator.

A pane handoff file is not a file of a role. Its name is `pane-handoff-<question id>-<date>-<time>.md`, and it starts
with `pane-handoff-`, so it never matches the name form of a role. It never counts as the newest file of a role. It also
never counts for the number of a handoff file. An example: the folder holds `3.md` and
`pane-handoff-or-1.7-2026-11-22-1506.md`. The newest file of the role is still `3.md`.

The file of the first message is the handoff file whose path the first message names. For a new ticket planner, the
field `session_handoff_path` of the start prompt gives the file of the first message. This also holds for a new
orchestrator after a handoff.

The new session then does the case of this list that applies:

- If the file of the first message is the newest file of the role, the new session works from that file.
- If the newest file of the role is newer than the file of the first message, the new session tells the user. Then it
  works from the newest file.
- If the list fails, for example because the folder is missing, [the failure rule](limits.md#the-failure-rule) applies.
  Then the new session works from the file of its first message.

A new orchestrator lists its own handoff folder. The first message can name a file in the shared handoff folder. If the
own handoff folder holds no newer file, or no file, the new orchestrator works from the file of the first message. If
the own handoff folder holds a newer file, the new orchestrator tells the user. Then it works from the newest file. A
new orchestrator after a handoff whose [start check](../../orchestrator.md#the-start-checks) failed does not do this
check. The new session of a topic handoff of the role orchestrator does this check right after the prompt read. If a
start check of that session fails, it does not do the check again after the failed step. A run of the check before the
failed step stays valid.

[The failure rule](limits.md#the-failure-rule) covers each role in this check.

The reason: the new session can get an older handoff file in its first message while a newer handoff file for the same
role exists. The older file can list issues that are closed.

## The end of a handoff

In a handoff of an orchestrator, the handoff ends after step 6 of
[the steps of the old orchestrator](../orchestrator/handoff-orchestrator.md#the-steps-of-the-old-orchestrator). This
step is the close of the old tab, as
[The start of the new orchestrator](../orchestrator/handoff-orchestrator.md#the-start-of-the-new-orchestrator) says.

The rule of the user of 2026-10-25 is the request of the user for these steps: "Then stop the orchestrator and start a
new one."

Until the end, the old session starts no new work. The role page names that work:
[the steps of the old orchestrator](../orchestrator/handoff-orchestrator.md#the-steps-of-the-old-orchestrator).

A handoff of the ticket planner ends when the tab of the old session closes, as
[The handoff of the ticket planner](../planner.md#the-handoff-of-the-ticket-planner) says. If the old session cannot
close its tab, the handoff ends with its report of the error.

## The stop and the start

In a handoff of an orchestrator, the old orchestrator starts the new orchestrator with `tasker orchestrator handoff`.
After the ack, it closes its own tab.
[The start of the new orchestrator](../orchestrator/handoff-orchestrator.md#the-start-of-the-new-orchestrator) gives the
steps. The first message of the new orchestrator is the filled start prompt, and it names the path of the handoff file.

In a handoff of the ticket planner, the old session starts the new session and closes its own tab with commands of
tasker. [The handoff of the ticket planner](../planner.md#the-handoff-of-the-ticket-planner) gives the steps. The first
message of the new session is the filled start prompt, and it names the path of the handoff file.

## A topic handoff

A topic handoff moves one topic of a session to a new session, for example the planning of an npm publish to a new
ticket planner. The old session keeps its other work. A request of the user for a handoff of one topic to a new session
is a topic handoff.

Only the user starts a topic handoff. The old session does not suggest one, and the counts of
[The suggestion of a handoff](#the-suggestion-of-a-handoff) do not start one.

The handoff file holds only these parts of the topic:

- The prompt of the new session, as [The items of a handoff file](#the-items-of-a-handoff-file) gives it, with the first
  message that names the path of the file
- The decisions of the user on the topic
- The facts of the topic
- The open questions of the topic, in the form of [The items of a handoff file](#the-items-of-a-handoff-file)

The file does not hold the state of the milestone, the other sessions, the review findings or the table of open issues,
unless the topic needs them. The other items of [The items of a handoff file](#the-items-of-a-handoff-file) and
[The last item id](#the-last-item-id) do not apply. The rule of
[The items of a handoff file](#the-items-of-a-handoff-file) that the file holds no rule does apply. It also covers the
rule of the names. The prompt names [The check of the handoff folder](#the-check-of-the-handoff-folder), not the start
section of a role page.

The file goes in the shared handoff folder of [The handoff file](#the-handoff-file), with the dated name form of that
section. This also holds for a topic handoff of an orchestrator. The reason: the new session of a topic handoff can have
another role, and the old session does not know the own handoff folder of the new session. The role part is the role of
the new session with the topic as its slug, for example `2026-10-25-1430-npm-ticket-planner.md`. The new session does
[The check of the handoff folder](#the-check-of-the-handoff-folder).

A new ticket planner starts in two steps:

1. The user starts it with `tasker ticket-planner start` and no name.
2. In its tab, the user types the prompt of the file as the request.

A new session of another role has the name `<role>-<topic>`, for example `orchestrator-npm`. The topic is the topic of
the file name. Under `pi`, the new session gets this name from `-n`, as
[The read of the own name](../../sessions.md#the-read-of-the-own-name) says. Under `codex`, no start flag gives the
name. The new session takes the name from the prompt and does
[the name step](../../sessions.md#the-name-step-of-a-codex-session). [docs/dev/shared/GLOSSARY.md](GLOSSARY.md) gives
the form of the own name of a session. The old session puts this name in the prompt of the handoff file. For a new
ticket planner, the prompt holds no name, because tasker names that session.

When the old session is an orchestrator, it gives the path of the file and the prompt to the user as a progress report
of [Reports and questions of a session](working-with-the-user.md#reports-and-questions-of-a-session), in its own tab.
The user starts a new ticket planner in the two steps above. The user starts each other new session in a new tab, with
the prompt of the file as its first message. The old orchestrator keeps running. The steps of the role page,
[The end of a handoff](#the-end-of-a-handoff) and [The stop and the start](#the-stop-and-the-start) do not apply.

The old session can also be no orchestrator, for example a spec planner or a ticket planner. Then it gives the path of
the file and the prompt to the user in its own tab. The user starts a new ticket planner in the two steps above. The
user starts each other new session with the start steps of its role. The user takes the name of that session from the
handoff file, and the prompt of the file is the first prompt. For an orchestrator, the start steps are
[The steps of the user](../../orchestrator.md#the-steps-of-the-user). The old session keeps running. The steps of the
role page, [The end of a handoff](#the-end-of-a-handoff) and [The stop and the start](#the-stop-and-the-start) do not
apply.

On 2026-10-25, the user asked orchestrator-m21 for "a handoff for a new session to plan publishing to NPM". The session
first wrote the full orchestrator handoff. The user said: "we don't need to handoff this entire session. Just include
what is necessary to continue a session for planning NPM publish."

On 2026-10-25, the user told operator-docs "yes, write a handoff". operator-docs wrote the file and started
planner-messages at once. The user said: "I said "write a handoff". That does not imply "start a new session with the
handoff you wrote"".
