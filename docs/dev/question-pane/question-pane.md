---
name: question-pane
description: Load this document when you work on question panes, their prompts or their rules.
---

# Question panes

This page gives the rules of a question pane. The readers of this page are each pane owner and each question session.
For a step that needs a rule of this page, the orchestrator reads it as a read on need, as
[The start reads](../../orchestrator.md#the-start-reads) says. A question session reads it before its first reply, as
[The question session](#the-question-session) says. The reason for this page: on 2026-11-13, the user said "pull out the
rules for the question pane from the rules for the operator into its own doc".

The orchestrator, the spec planner and the ticket planner are pane owners. Each reads this page for its pane rules. The
orchestrator uses its own question path. Each planner pane owner uses its question queue and state file.

The milestone planner stores questions in `<milestone folder>/ticket-planner/<n>/questions/` and state in
`question-states.md`. The field `run_folder` of its start prompt gives the absolute path of the folder with the run
number `<n>`. A ticket set planner uses the same places in its run folder. Each planner pane owner writes each pane
proposal as a file, as [Pane proposal files](../shared/pane-proposals.md) says.

[The ticket planner](../planner.md#the-ticket-planner) says which rules of this page hold for each kind of the ticket
planner.

## A question pane

### Terms

A [question pane](#a-question-pane) is a herdr pane that an opener subagent opens next to the pane of its pane owner. It
holds one [open question](../shared/items.md#the-terms-of-the-questions) at a time, even when questions belong to one
message or concern one action. After a reuse, it holds the next open question.

The rows of the opener subagent, the reuse subagent and the write subagent in
[the table](../orchestrator/permissions.md#the-table) give the kinds of command of the list of each of them. A read at a
gap follows [the rules for the lists](../orchestrator/allowed-commands.md#the-rules-for-the-lists).

The pane owner (short form: owner) is the session that starts a question pane. An orchestrator with any provider, the
spec planner and the ticket planner are pane owners. Each pane owner has at most one open pane. Each pane has one
current question.

An open question of the orchestrator is a question for the user that the orchestrator or one of its sessions asks. The
sessions are, for example, a task subagent. The orchestrator asks it in its own question pane. A planner owner's open
questions are the entries in its own queue, and its pane handles only the current entry.

Each waiting decision and each open question of the rounds of the orchestrator is also an open question of the
orchestrator. An example is a finding of
[the end of an orchestrator](../orchestrator/pick-the-tickets.md#the-end-of-an-orchestrator) that needs a decision of
the user.

The question id is the name of one open question. For the orchestrator, the spec planner and each ticket planner, it has
the form `<role code>-<run number>.<number>`, for example `sp-2.1`. [The glossary](../shared/GLOSSARY.md) gives the role
codes. `<number>` is the number of the question in its run of the role.

A run of a role is the work of the role under one run number. It includes its handoffs. It is not a
[question run](#a-question-pane). Each of the three roles gets its run number in its own way:

- The spec planner: The run number is the spec planner number, which is the `<n>` of its folder `spec-planners/<n>/`.
- The milestone planner: The run number is the `<n>` of its run folder `ticket-planner/<n>/`. A start after a forced end
  makes a run with the next number. A forced end of a ticket planner is a `tasker ticket-planner end` with `--force`.
- A ticket set planner: The run number is 1.
- The orchestrator: The run number is 1.

The count starts at 1 in each run of a role. A handoff continues the run, so the run number and the count go on. For
example, the last question of a milestone planner before a handoff is `tp-1.4`. The next question after the handoff is
`tp-1.5`.

At a start with no handoff file, the milestone planner reads the question ids in `questions/` of its run folder. It
reads them in the state table and in the names of the question files. The number of its next question is 1 more than the
highest number of its own run in those ids. If there is no such id, the number is 1. An id of the old form
`<own name>-<n>` counts as an id of run 1.

A question that already has an id keeps it, and each existing file keeps its name. The count goes on after an id of the
old form. For example, the last id of an orchestrator is the question `orchestrator-m31-161`. The next item is the
progress report `orchestrator-m31-162`. The question after it is `or-1.163`.

The orchestrator gives each question the next free number of its own counter. Each progress report of an orchestrator,
as [Reports and questions of a session](../shared/working-with-the-user.md#reports-and-questions-of-a-session) defines
it, also takes the next number of that counter. After a handoff, the first free item id comes from the handoff file. It
carries that counter through the handoff, as [The last item id](../shared/handoff.md#the-last-item-id) says.

For an orchestrator, a start with no handoff file is a start with `tasker orchestrator start`. At such a start, the
orchestrator reads the highest number at the end of a question id in `questions/` of its
[orchestrator folder](../shared/limits.md#the-orchestrator-folder). The first free item id is 1 more than that number.
If that folder holds no question file, the first free item id is 1. So a new question file never overwrites an old one.

If the list of `questions/` fails at such a start, the orchestrator gives item ids as usual. While the bar of the
fallback holds, it writes no question file, so no id overwrites a file. At the first list that works, the orchestrator
raises its next item id above the highest number in `questions/`.

After a stop with no handoff, a new item id can still repeat an id of the stopped session. Examples are the id of a
progress report and the id of a deleted question. The reason: the count reads only the question files.
[A stop with no handoff](../../orchestrator.md#a-stop-with-no-handoff) expects no such stop except the close of a failed
session. The next start after that close is a start after a handoff. So this limit covers only a start with
`tasker orchestrator start`.

[The glossary](../shared/GLOSSARY.md) defines a question session.

A [question run](#a-question-pane) is a series of open questions, one at a time, in the order of [Start](#start). Each
question gets a new question pane or a reuse of the pane before.

An automatic start is the start of a question pane with no word of the user, as [Start](#start) says.

The pane handoff is a message of the question session that carries its talk with the user to the old orchestrator. It
belongs to [the stopping-point case](../orchestrator/handoff-orchestrator.md#the-stopping-point-case) of a handoff. The
marker of the pane handoff is the word `PANE-HANDOFF.` right after the header. An example is
`QUESTION-PANE w1:p2 or-1.7 m4: PANE-HANDOFF.`

The check request and the check answer of [The check of the pane owner](#the-check-of-the-pane-owner) carry the markers
`CHECK-REQUEST.` and `CHECK-ANSWER m<n>.`, right after the header.

The pane handoff request is a message of the pane owner, not a word of the user. It goes with the herdr path and the
header of a message of the pane owner. It has this form:
`PANE-OWNER <owner name> <question id>: pane handoff. Send the pane handoff of docs/dev/question-pane/question-pane.md with the marker PANE-HANDOFF. Send no decision message after it.`

The pane handoff file is the file in which the old orchestrator keeps the pane handoff. Its name is
`pane-handoff-<question id>-<date>-<time>.md`, and it lies in the folder of the handoff file, which is `handoffs/` of
the orchestrator folder. An example is `pane-handoff-or-1.7-2026-11-22-1506.md`. The date and the time come from
`date +%Y-%m-%d-%H%M` at the write. A second handoff of the same question writes a new file. The write of this file is a
step of the handoff of the old orchestrator. It is not a write action of this page, and the question session sends only
the content.

The herdr path is the way that a pane owner and its question session send messages to each other. It works for each
provider of a session. The sender writes the message as one line. It writes the word `LINE-BREAK` with one space on each
side in place of each newline. No one measured a newline inside `send-text`, so the one-line form stays.

The sender puts the text in the shell variable `BODY` with a quoted here-document, so that the shell expands nothing in
it. A quoted here-document does not fill in `$HERDR_PANE_ID`, so the sender writes the header outside it and joins the
header to `BODY`. Then the sender runs `herdr pane send-text`, the wait command `timeout 20 bash -c 'sleep 1'` and
`herdr pane send-keys ... enter` in one Bash call, joined with `&&`. A question session sends a message with these
lines:

```sh
IFS= read -r BODY <<'EOF'
<text of the message>
EOF
MSG="QUESTION-PANE $HERDR_PANE_ID <question id> m<n>: $BODY"
herdr pane send-text <receiver pane id> "$MSG" && timeout 20 bash -c 'sleep 1' && herdr pane send-keys <receiver pane id> enter
```

The pane owner uses the same lines, with `MSG="PANE-OWNER <owner name> <question id>: $BODY"` in place of the `MSG`
line. In a planner pane, the question session sends decisions and reports to the pane owner with `send-pane-message.js`,
using one JSON argument with `paneId` and `text`. It resolves the script with `command -v tasker`, `realpath` and the
installed `herdr-scripts/` folder. It uses the owner's pane ID and the full one-line header and body, with `LINE-BREAK`
for body newlines. In an orchestrator pane, the question session sends by the direct herdr path. Its check request also
uses that path. A message with no effective Enter stays in the pane and stops the work, and a header with the literal
text `$HERDR_PANE_ID` names no pane.

A spec planner and a ticket planner take the folder of the herdr scripts from the field `scripts_dir` of their start
prompt.

The planner sends one JSON argument to `send-pane-message.js` for a message to its owner. The script sends the text,
waits one second, then sends Enter. It sends the complete header and body as one line, with `LINE-BREAK` in place of
each body newline. The planner uses the script for `/clear` and for a reuse prompt as well.

A message of the question session starts with the header `QUESTION-PANE <own pane id> <question id> m<n>:`. The own pane
id is `$HERDR_PANE_ID` in the shell of the question session. The header is the first words of a message, up to and with
the first colon that has a space after it. A pane id can hold a colon with no space after it, for example `w1:p2`. That
colon stays inside the header.

A message number is the number of one message of the question session in its question. It is the letter `m` and a whole
number from 1 up, with no leading zero and no space between them, for example `m3`. In the header, the message number is
the word after the question id, after one space. The colon follows the message number with no space, and a space follows
the colon. The question session writes the message number as literal text in the `MSG` line, outside the quoted
here-document, as it writes the question id.

The question session numbers its messages for the current question from `m1` up, in the order of the first send of each
message. Each new message gets the next number. Each kind of message of the question session gets a message number:

- A decision message or a **No decision** message
- A second message with the text of an input file and the approval word
- A request outside the question
- A message after the close request with a word of the user about the pane or the run
- Each report of a round and the final report
- A check request

A message whose first send failed keeps its number. A later send is a send of a message again, after its first send. A
later send keeps the number of that message, so an ack answers that message, whichever copy arrived. After a reuse, the
next question has a new question id. So the count of the next question starts at `m1` again. A returning question keeps
its question ID and starts its new session at `m1`.

The reason for the message number: the question id already names the question, so a number inside the question is
enough. A number needs no choice of words. The order of the numbers shows which ack is missing. A question session
reported the case of this rule. In one session, it sent 4 messages to its pane owner and got 4 acks with the same text.
It did not know which message each ack answered.

A message of the pane owner starts with `PANE-OWNER <owner name> <question id>:` and has no message number. The pane
owner accepts each message of the question session, each report included, with one of two header forms:
`QUESTION-PANE <pane id> <question id> m<n>:` and `QUESTION-PANE <pane id> <question id>:`. The open pane id and the
current question id of the header decide the accept. The message number decides no accept and no refuse. A question
session that read this page before the message number came sends a header with no number. The pane owner refuses a
header of another form, tells the user in one line, sends nothing and keeps the state of each question.

A typed header does not prove its sender, because any pane can type it. The user did not settle the form of the header.
The form of this page is the choice of this page.

An ack is a short reply that says that a message arrived. For each message of the question session that it accepts, the
pane owner sends `PANE-OWNER <owner name> <question id>: ACK m<n>. The report arrived.` with the herdr path. `m<n>` is
the message number of the header of that message, word for word. For an accepted message with no number in its header,
the ack has no number: `PANE-OWNER <owner name> <question id>: ACK. The report arrived.` The pane owner sends no ack for
a message that it refuses.

The question session matches each ack to its own message with the same message number. After a later send of a message,
an ack with that number answers that message, whichever copy arrived. After each send, the question session waits at its
prompt for the ack. The wait has no time limit. If no ack comes, the user can ask the question session to send again. No
one measured this wait.

A report is a message that needs no answer from the user. Each report follows the sender, recipient and transport rules
in [Terms](#terms). For a report that arrives in a session of a covered role,
[The kinds of report](../shared/working-with-the-user.md#the-kinds-of-report) says what the tab gives. No pane starts
for a report.

A stop of a run is a case of [A question pane](#a-question-pane) that stops a run or makes it wait for the user. Two of
these stops are the end of a run and a request for the chat of the orchestrator. These two stops hold until a new open
question arrives. A new open question is an open question that arrives after the stop. A word of the user that starts a
pane or a run also ends these two stops.

Each other stop holds until the next word of the user to the pane owner. An automatic start can follow the word of the
user that ends a stop. This also holds for a word that starts no pane. A run that ends with no open question left has no
stop.

A [decision message](#a-question-pane) is a message of the question session to the pane owner with the herdr path. It
gives the decision of the user.

A [close request](#the-rounds-before-the-close) is a message of the pane owner to the question session with the herdr
path. It asks for the rounds of `/session-review` before the close of the pane.

An [opener subagent](#the-prompts) is a subagent of the pane owner that opens one question pane and starts its question
session.

A [write action](#the-question-session) is an action that the question session sends back to the pane owner. Each pane
owner runs the approved action through its existing actor path. Each of these is a write action:

- A write to GitHub, for example to a label, a milestone, the state of an issue, the project board or a pull request
- A write of a file, apart from the pull of step 1 of [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule)
- A git write, for example a commit, a branch or a push, apart from `git fetch origin` and the pull of step 1 of
  [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule)
- A change of tasker state
- A `herdr` command, apart from the send of the question session to its owner pane
- A change of the configuration of Claude Code. A user-level file holds such a change. `.claude/settings.json` of the
  repo is a tracked file, so a change of it is a request, as the next paragraphs say
- A message to a session other than the pane owner

A message to the pane owner is not a write action. This also holds for a `herdr` command that sends it. A step that the
question of the sender proposes and the user approves is also not a write action. Examples are the post of a draft, a
comment and a measure. The sender does that step.

Such a step is a proposed write. The question session judges whether the question proposed the step. This judgment is
open on purpose.

These kinds are requests, not write actions: a change of the title or the body of an issue, a comment on an issue, an
add of a blocked-by link, a change of the field `Priority`, and a change of a tracked file of the repo. A change of the
text of an issue and a comment count as requests only when the message of the sender did not propose them. A step that
the message proposes stays a step of the sender. A removal of a blocked-by link that the user asks for is a link-removal
request, not a request. [The actor of each write action](#the-actor-of-each-write-action) gives the actor of each kind
and of each request.

The metadata of an issue is its milestone, its labels, its state (open or closed) and the column of its card on the
project board. The blocked-by links and the field `Priority` are not metadata in these rules.

A metadata request is a set of words of the user in a question pane. The words ask for a change of the metadata of one
or more issues. They name the issue and the new value, for example "move #12 to M31" or "close #40". The message of the
sender did not propose the change. A question, a maybe or a thought is not a metadata request, for example "should we
move #12 to M31?" or "maybe close #40". Words that only let the sender decide are not a metadata request.

The question session judges whether the message proposed the change. This judgment is open on purpose. If the session is
not sure whether the message proposed the change, it treats the words as a metadata request. It also adds its guess that
they can be a choice of the message. The confirm question of [Send a decision](#send-a-decision) then covers that guess,
as it does for each guess. If the session is not sure that the words ask for a change, it treats them as a discussion
and sends nothing.

A metadata request covers only a change of the metadata of an issue. It covers no change of a milestone itself, for
example its description, its hold record or its close. It covers no change of the title, the body or a comment of an
issue.

A move of an issue into the milestone "Future" is not a metadata request. Such a move also removes the blocked-by links
of the issue, as the "Future" bullet of [The blocked-by links](../issue-subagents.md#the-blocked-by-links) says. A
blocked-by link is not metadata, so no new metadata request can undo that removal. A request to add the link back goes
to the issue planner.

A metadata request is a write action, not a request of the paragraph that starts "These kinds are requests". A metadata
change that the message of the sender proposes is a proposed step of the sender, not a metadata request.

A link-removal request is a set of words of the user in a question pane. The words ask to remove one or more blocked-by
links. The item of the sender did not propose the removal. The words point to each link, for example "remove the link
that #12 waits for #10". They can also name only the blocked issue, for example "remove the blocker of #12". A question,
a maybe or a thought is not a link-removal request, for example "maybe remove the link of #12?". Words that only let the
sender decide are not one.

The question session judges whether the item proposed the removal. This judgment is open on purpose.

A link-removal request is a write action, not a request. A blocked-by link stays outside the metadata of an issue. Apart
from that, a link-removal request follows each rule of a metadata request on this page.

Both planner pane owners can start a write subagent. The actor and input path follow the pane owner's role. See
[the input-file definition](#write-input-file). A run of consecutive write actions uses the existing actor list and
order. Metadata changes and link removals stay in the write path and keep their current approval and look-first rules.

A look-first word is a word of the user that asks to see or to approve the command of a metadata request or of a
link-removal request before it runs. Examples are "show me the command first", "ask me before you do it" and "let me
approve it". The question session judges whether words are a look-first word. This judgment is open on purpose. If the
session is not sure, the words count as a look-first word.

A user-level file is one of three files: the configuration file of tasker at the path of
[Where the file is](../../config.md#where-the-file-is), `$HOME/.claude/settings.json` and `$HOME/.claude/CLAUDE.md`.
Each such file is outside the local clone and outside each worktree. An untracked file of the local clone, for example
`.claude/settings.local.json`, is not a user-level file. Another file needs a doc change first, for example a skill in
`$HOME/.claude/skills/`. The user plans a separate repo for agent config. That repo can need a new write area, and this
waits for a later decision.

Each pane owner sends pane requests to an issue planner. An orchestrator uses its existing planner subagent path. A
planner pane owner follows [Pane proposal files](../shared/pane-proposals.md) for each pane proposal and request. A
planner pane owner does not draft pane items itself.

<a id="write-input-file"></a>

An input file for an orchestrator is under `drafts/` of its
[orchestrator folder](../shared/limits.md#the-orchestrator-folder).

An input file for a spec planner is in `writer/` of its [role folder](../code/data-root.md#folders)
`spec-planners/<n>/`. An input file for a ticket planner is in `writer/` of its role folder `<n>/` in the folder
`ticket-planner`. Each planner uses the folder with its own number `<n>`. A ticket set planner uses `writer/` in its run
folder. The command names the absolute path of the file.

The start hash of a user-level file is the output of `sha256sum <path>`, or the words "no file" for a file that does not
exist.

A request for a new issue is words of the user in a question pane that ask for one or more new issues. The question did
not propose these issues. Such a request is about the question of the pane. A request about another topic stays a
request outside the question. A request for a new issue is not a write action.

A title or body request is words of the user in a question pane. The words ask for a change of the title or the body of
an issue. The message of the sender did not propose the change. A title or body request takes the form and the path of a
request for a new issue. The issue reading is the reading of the question session that names the issue of the words. The
issue reading is a guess. It goes through the confirm question of [Send a decision](#send-a-decision), as each other
guess does.

A planned edit is a change of a file that a plan, a draft, a report or another file of the question holds. The question
does not make the change, and a later step makes it, for example the task of a ticket. A change of the title or the body
of an issue is not a planned edit, also when a file holds its new text. A planned edit is not a write action. It is also
not a request of the paragraph that starts "These kinds are requests". The user does not ask for a planned edit in the
pane.

The shown edit is the part of the first-reply text that gives a planned edit. [The shown edit](#the-shown-edit) gives
its rules.

A [write subagent](#the-pane-owner-handles-a-decision) is a subagent of the pane owner. It runs one run of
write-subagent actions in a row of one settled decision message. An exception covers a decision message that does not
settle the question. For that message, a write subagent runs the metadata requests and the link-removal requests of the
message, as [The pane owner handles a decision](#the-pane-owner-handles-a-decision) says. A write subagent writes no
file other than a user-level file and an input file. It writes no memory note, as
[the memory rule](../shared/rules.md#docs) says.

A context clear is a step that removes the context of the question session. The context is each prompt, each reply and
each tool output that the session holds.

A clean context is the context of a question session that holds nothing of an earlier question.

A [reuse](#close-and-continue) is the context clear of a question session and the send of the session prompt of the next
question to that session.

A [reuse subagent](#the-prompts) is a subagent of the pane owner that does one reuse. The reuse prompt of
[The prompts](#the-prompts) gives its steps.

The after-clear read is the read of the reuse prompt that shows that the context clear took effect.

The current question of a pane is the question of the last session prompt that went to the pane.

A question pane is open from its start until the pane owner closes it. The pane also stops being open if the user tells
the pane owner that it is closed. A pane stays open through each reuse.

The orchestrator alone owns start words, held tickets, task subagent questions, peer requests, task changes through task
subagents, the orchestrator folder and its fallback, pane handoff, its pane-owner check and the rounds gate. Its
read-only tasker calls and settled `tasker model` calls keep their orchestrator rules. A planner pane owner does not use
these orchestrator paths.

A question with no automatic start is an open question that gets no automatic start by a rule of this page. For an
orchestrator, examples are a question with a **No decision** message and a question whose pane the user closed with no
decision. A planner question keeps its `open` row after either event. [The question file](#the-question-file) gives each
such case. The question of a receiving entry with a decision of the user, in
[The open peer requests](../orchestrator/handoff-orchestrator.md#the-open-peer-requests), is not such a question.

A held ticket is a ticket of the scope that does not start until the user answers an open question of the orchestrator.
That open question holds the start of the ticket. One example is a question of
[the open-question rule](../orchestrator/pick-the-tickets.md#the-open-question-rule) that the orchestrator asked in its
pane. Another example is a question of a hold comment that the orchestrator asks again at the end of a hold, as
[A ticket on hold](../orchestrator/pick-the-tickets.md#a-ticket-on-hold) says. The orchestrator judges whether an open
question holds the start of a ticket, and this judgment is open on purpose. The issue line of the question file is a
hint for this judgment, not a test.

A start word is a word of the user that asks the orchestrator to start a ticket. An example is "start T next", where T
names the ticket. The orchestrator judges whether a word is a start word, and this judgment is open on purpose.

### Start

A pane is the default place of the conversation about an open question. Each orchestrator and planner pane owner starts
and owns its own panes. An orchestrator starts a pane for each open question of itself and its sessions. A planner owner
starts a pane for the next open question in its own queue. The following automatic-start conditions apply to an
orchestrator:

- No pane of this orchestrator is open.
- No [stop of a run](#terms) holds.
- No handoff of the orchestrator is due or running, as
  [The long-running orchestrator](../orchestrator/handoff-orchestrator.md#the-long-running-orchestrator) says.
- An open question can get an automatic start.

Each pane owner has at most one open pane. Two orchestrators can each have one open pane. The pane of one orchestrator
never holds a question of another orchestrator. A planner pane never shares another planner owner's queue. A pane holds
one question at a time.

The condition "No handoff of the orchestrator is due or running" holds through the whole handoff. Each open question
stays open. Its question file stays, and the handoff file holds only a question with no file, as
[The handoff file of the orchestrator](../orchestrator/handoff-orchestrator.md#the-handoff-file-of-the-orchestrator)
says. A new pane that opens during a handoff can stay open after the close of the old orchestrator. The new orchestrator
accepts a decision message only from the question session of its own open pane, as
[The pane owner handles a decision](#the-pane-owner-handles-a-decision) says. So no orchestrator then accepts the
decision of that pane. In [the stopping-point case](../orchestrator/handoff-orchestrator.md#the-stopping-point-case), no
automatic start and no reuse happens either. A word of the user can still start a pane.

After a handoff, the question of a receiving entry with a decision of the user gets no automatic start, no reuse and no
pane start at a word of the user.
[The steps for the open peer requests](../orchestrator/handoff-orchestrator.md#the-steps-for-the-open-peer-requests)
give that rule, and it wins over this section.

The question that asks the user for the go of a suggested handoff of the orchestrator can get an automatic start,
although the handoff is due. It is the only such question. After the go, until the close of its pane, during the wait
before the start and during the handoff, the condition holds for each question.
[The suggestion of a handoff](../shared/handoff.md#the-suggestion-of-a-handoff) says how the suggestion works.

On 2026-11-15, the old operator-m16 opened and reused question panes during the wait of step 1 of its handoff. The
handoff took a long time. The user asked: "did you do the handoff I requested a while ago?"

An example of an automatic start comes at the arrival of an open question. A word of the user that names an open
question starts a pane. A word of the user that asks to discuss the open questions starts a run. The orchestrator does
not first ask the user to choose a pane or its own tab.

The user can still type in the tab of the pane owner. A word of the user that answers a question there starts no pane. A
word of the user that asks for the tab starts no pane, and it stops the run. A request for the list of open questions
also starts no pane. The orchestrator judges which kind of word the user gave, and this judgment is open on purpose.

The reason: on 2026-11-12, in the session operator-m16, the user said: "always open a pane for each question from now
on". On 2026-11-13, the user said to operator-docs: "always chain another pane for the next open question". On the same
day, the user also said: "Always open the next question in a pane. Don't wait for me to ask for it."

The orchestrator opens at most one pane at a time. If one is open, the orchestrator tells the user in its tab and starts
nothing.

For a planner pane owner, the next question is the first eligible `open` row in queue order. If the owner accepts **No
decision**, it keeps the question file and `open` row, and skips that question for the rest of the current run. Reuse
and a new pane in that run both skip it. If no eligible row remains, the run ends without reopening a skipped row. The
skip clears when the owner starts a new run. An automatic move to another pane in the same run does not clear it. The
orchestrator's next question is the first open question in the list order that can get an automatic start. The list
order has three keys, and a key breaks the tie of the key before it:

1. The priority: `P0`, `P1`, none, then `P2`. The priority is the value of the field `Priority` of the issue on the
   project board. The orchestrator reads it with
   `gh project item-list 3 --owner codeguru42 --limit 1000 --format json --jq '.items[] | select(.content.type == "Issue" and .priority != null) | "\(.content.number) \(.priority)"'`.
   If the read fails, [the failure rule](../shared/limits.md#the-failure-rule) applies, and each question counts as a
   question with no priority.
2. The issue number: the lower number first. A question with no issue comes last within its priority.
3. The arrival: the earlier first. In one message, the lower question number of the asking session comes first.

The list order covers each [question file](#the-question-file) and each question with no file. For keys 1 and 2, the
issue of a question is the issue on the issue line of its question file. The orchestrator reads only that line for the
order. If that read fails, the question counts as a question with no issue and no priority.

For key 3, the orchestrator orders the questions by the number at the end of the question id. In `or-1.99`, that number
is 99. The orchestrator compares these numbers as numbers, not as text, so `or-1.99` comes before `or-1.100`. This order
also covers an id of the old form, so `orchestrator-m31-161` comes before `or-1.163`.

The orchestrator gives the question ids in the arrival order of key 3. This holds for both parts of key 3. The earlier
question comes first. In one message, the lower question number of the asking session comes first. For the questions of
one result of a [planner subagent](../planner-subagent/planner-subagent.md#a-draft-that-needs-the-user), the
orchestrator gives the question ids in the order of the numbers of the result, as that section says.

The milestone planner sorts its open questions into two groups:

- Group 1: the questions about the spec and its tickets.
- Group 2: the questions about proposals outside the spec.

[The hold of the planned tickets](../planner.md#the-hold-of-the-planned-tickets) decides which group comes first. If no
hold runs, group 1 comes first. During the hold, group 2 comes first. When the hold ends, group 1 comes first again.
Inside a group, the queue order and the skip rules stay. If the first group has no eligible question, the next question
comes from the other group.

The milestone planner judges the group of each question. This judgment is open on purpose. It judges the group from the
text of the question file each time it picks the next question. The groups only decide which question gets the next
pane. This rule holds only for the milestone planner. A ticket set planner picks its next question in queue order.

An example: question 4 is about an outside proposal, and question 5 is about a planned ticket. With no hold, question 5
comes next. During the hold, question 4 comes next.

A word of the user that names an open question starts the pane of that question first. An open question that arrives
later takes its place in the list order, so it can come before an older open question. This holds before, during and
after a run.

At a [start word](#terms), the orchestrator finds each open question that holds the start of that ticket. It lists
`questions/` and reads the question files, as [The question file](#the-question-file) says. It also looks at each open
question with no file in its session. If no open question holds the start, the rules below for a start word do not
apply.

If an open question holds that start, the orchestrator tells the user at once in its tab. This text comes before any
pane start, any read of the board and any start of a ticket for that start word. The text gives the question id and no
words of the question, as [The kinds of report](../shared/working-with-the-user.md#the-kinds-of-report) says. Then it
says why the question got no pane so far and what the start word does now. The text names each of these reasons that
holds:

- The question is a question with no automatic start. The text names the rule of that reason.
- The question waits in the list order behind another open question.
- The pane of another question is open.
- A stop of a run holds.
- A handoff of the orchestrator is due or runs.
- The question is the current question of the open pane.

For what the start word does now, the text says that the pane of the question starts. If a pane is open, the text says
that nothing starts.

Then the start word counts as a word of the user that names that open question. So the pane of that question starts
first, as the paragraph above says. This also holds for a question with no automatic start. The start word ends a
[stop of a run](#terms), as a word that starts a pane does. A place behind another question in the list order does not
stop this pane start.

If more than one open question holds the start, the text names each of them. The pane starts for the first of them in
the list order. If the start word also answers the question, the rule for an answer in the tab wins, and no pane starts.
If a rule of the docs says that a word of the user that names this question starts no pane, the start word starts no
pane either. The text then says so.

The pane start follows each rule and each gate of this section for a word of the user that names an open question.
Examples are the limit of one open pane, the bar of the fallback of
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder) and
[the failure rule](../shared/limits.md#the-failure-rule). The start word adds no exception to them. If a pane is open,
the orchestrator starts nothing, as this section says. The text then says that a word of the user that names the
question after the close of the pane starts its pane. If the open pane holds that question, the text says so.

During a handoff of the orchestrator, the start word still counts as a word of the user that names the question. The
text follows the state of the handoff:

- A handoff is due and did not start yet. While a pane is open, the orchestrator starts no handoff, as
  [Close and continue](#close-and-continue) and the [State table](#state-table) say. So the handoff waits for the close
  of the pane of the start word. In
  [the stopping-point case](../orchestrator/handoff-orchestrator.md#the-stopping-point-case), the pane first gets its
  pane handoff or its usual close. After the close of the pane, the wait of step 2 runs, and then the handoff starts.
  The text says that a handoff is due and that it waits for the close of the pane. The text names no risk.
- A handoff runs. The text says that a handoff runs. It names the risk of a pane that opens during a handoff. After the
  close of the old orchestrator, no orchestrator accepts the decision of that pane.

The text about a start word is a progress report, as
[Reports and questions of a session](../shared/working-with-the-user.md#reports-and-questions-of-a-session) says. It is
not an open question. The start word changes no gate of
[Pick the tickets](../orchestrator/pick-the-tickets.md#pick-the-tickets). If a rule of that page stops the start, the
ticket does not start.

If the list of the open questions or the read of a question file fails at a start word, the orchestrator tells the user
at once. The text says that the read of the open questions for that ticket failed. The fallback of
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder) applies, and the orchestrator uses the open
questions of its session. The failure does not count as a case in which no open question holds the start.

The reason for the rules of a start word is in
[The report of the questions with no automatic start](../orchestrator/handoff-orchestrator.md#the-report-of-the-questions-with-no-automatic-start).

A reuse for the next open question is an automatic start of the pane of that question. Each rule of this section for a
pane start or an automatic start holds for it. The new pane, the opener subagent and the condition "No pane of this
orchestrator is open" do not apply to it.

Before each pane start, each start of a reuse subagent, each [close request](#the-rounds-before-the-close) and each
close, the orchestrator reads this page again.

Each pane owner that the [pane owner role index](../../pane-owner.md) names reads that index before each pane start. No
other session reads it for a pane start.

At each pane start and each reuse, the owner shows a notice with `--sound request`. The planner runs
`show-question-notification.js` with the complete text as `title`. The function runs
`herdr notification show <text> --sound request`, with the text as one argument. The orchestrator runs that herdr
command directly. The text names the owner and question id. If the command fails, the owner reports the command and
error and leaves any open pane in place.

For each pane, the orchestrator starts an opener subagent with the opener prompt of [The prompts](#the-prompts). The
planner opens a pane with `open-question-pane.js`; the script splits the owner pane, starts the session and waits for
the caller to judge numbered screen observations. The opener subagent opens the question pane next to the pane of the
orchestrator, in the local clone, a folder that Claude Code trusts. It starts the question session and ends with a
report to the orchestrator.

While the opener subagent runs, the question pane counts as open. If the opener subagent ends with no report, the
orchestrator tells the user in its tab and stops the run until the user speaks. The question pane then counts as open
until the user tells the orchestrator that it is closed.

No one measured that a pi orchestrator can start an opener subagent, a reuse subagent or a write subagent. See
[`sessions`](../../config.md#sessions). If a subagent cannot start, the orchestrator follows
[the failure rule](../shared/limits.md#the-failure-rule). The pane stays unstarted, and the run stops until the user
speaks. For a write subagent, the action does not run.

The pane name starts with `question-` and is unique. See the
[`agent_name_taken` fact](../../sessions.md#the-facts-of-a-herdr-start). The pane name is the own name of the question
session. It never holds a question id of the form `<role code>-<run number>.<number>`. If the name ends with the number
of the question, it holds only the plain number, for example `1` and not `sp-2.1`.

If the report of the opener subagent says that no pane opened, the orchestrator tells the user the command and the error
in its tab. The orchestrator stops the run.

[The seam of a provider](../../config.md#the-seam-of-a-provider) gives the arguments of the question session for each
provider. With the provider `codex`, the start command has no `-n`, and the session gives itself its own name.

With the provider `codex`, a check can come before the read of the pane. After the start error `timeout` or
`agent_name_not_found`, the opener subagent runs `herdr agent get <new pane id>`. This command takes the place of the
pane read as the check of the start. After exit code 0, the start worked, and the proof of the first reply follows, as
for each provider. After a failure of this check, or after each other start error of `codex`, the opener subagent
reports the failure, leaves the pane open and reads no pane. For a planner, `open-question-pane.js` does the same check.
[The start of a herdr session](../../sessions.md#the-start-of-a-herdr-session) is the home of this check.

A pane that shows the first reply is a successful start. This also holds after an error of herdr, if the rule for
`codex` permits the read of the pane. If the opener subagent reads no pane, its report gives a pane with no proof of the
first reply. The report of the opener subagent can also say that the pane shows no first reply. In both cases, the
orchestrator tells the user the command and the error in its tab. The orchestrator leaves the pane open and stops the
run until the user speaks.

#### The model of an opener subagent or a reuse subagent

The provider of the orchestrator is the provider with which its session started, as
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) says.

An orchestrator with the provider `claude` does these steps at each start of an opener subagent or a reuse subagent:

1. Run `tasker show-config --repo <repo key>`. See [`sessions`](../../config.md#sessions).
2. For an opener subagent, read the entry `.sessions.orchestrator.subagents.opener`. For a reuse subagent, read
   `.sessions.orchestrator.subagents.reuse`.
3. If the read fails, follow [the failure rule](../shared/limits.md#the-failure-rule). Then pass no `model` and no
   `effort`, and start the subagent.
4. If the read works and gives no entry, do not start the subagent. Name the missing path, for example
   `repos.<key>.sessions.orchestrator.subagents.opener`. This is a failed start. Then
   [the failure rule](../shared/limits.md#the-failure-rule) applies. No pane starts, and the run stops.
5. If the read gives an entry, pass the `effort` of the entry.
6. Pass the `model` that [The model of the start](../planner-subagent/planner-subagent.md#the-model-of-the-start) gives
   for the `model` of the entry. If the map gives no model, pass no `model`.
7. Pass the subagent type `general-purpose`. Never pass the type `fork`.

These steps read the entries `opener` and `reuse`.
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) win over the entry, also after a failed read.
After a handoff, the stored entries `opener` and `reuse` win over the configuration, as
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) says.

An orchestrator with another provider reads no entry `opener` or `reuse`, as [`sessions`](../../config.md#sessions)
says.

A fork ignores `model` and `effort`. This fact comes from the tool schema of the `Agent` tool. No one read the version
of Claude Code that shows that schema.

The model and the effort go in the parameters `model` and `effort` of the `Agent` call. They never go in the text of a
prompt. The opener prompt, the reuse prompt and the session prompt do not change.

A failed read holds back no start. A missing entry stops the start, as step 4 says. The rule for a write of the
configuration file of tasker in [The actor of each write action](#the-actor-of-each-write-action) stays and wins for its
case. Its case is the run of `tasker show-config` after the report of a write subagent that wrote the configuration file
of tasker. If that run exits with 1, no pane starts until the user puts the file back.

The time of the read:

- Not started: the read of this start gives the model and the effort.
- Running: a change of the configuration does not change the subagent. It keeps the model and the effort of its start.
- Ended: the next start reads the entry again.

The entries `opener` and `reuse` set only the opener subagent and the reuse subagent. They do not set the question
session. A reuse keeps the model and the effort of the question session.

### The question file

A question file is the file that records one open question. Its name is `<question id>.md`. An orchestrator uses
`questions/` in its [orchestrator folder](../shared/limits.md#the-orchestrator-folder), for example
`questions/or-1.163.md`. The spec planner uses `<spec planner folder>/questions/`. For example, the first question of
spec planner 2 has the file `<spec planner folder>/questions/sp-2.1.md`.

Each planner owner also keeps `question-states.md`, a Markdown table with the columns `Question ID` and `State`. The
allowed states are `open`, `settled`, `ended` and `no longer applies`. Only a question with an `open` row is in the
queue. A question file with no row and a row with no question file do not form a queue entry. A planner selects the
first eligible `open` row in queue order. The milestone planner first applies the two groups of [Start](#start). A **No
decision** keeps the row `open` but marks it to skip for the current run; the mark is session state and adds no stored
queue state.

Before a planner owner writes a question or changes a row, it reads the entire state file. It uses Node’s
`fs.readFileSync` through the current session’s shell tool, including after a spec planner takes a prompt from a
`planner` request. The read must exit successfully, report the byte count and an end marker after the read, and deliver
every byte. If displayed output is truncated, recover the complete saved output or read bounded byte ranges whose file
size and digest agree. An incomplete read or malformed table fails. The owner reports the error in its tab and writes
neither file nor row on that attempt.

A table with its header and no question row is an empty queue. For the spec planner and the ticket planner, a missing
state file is always a failed read, also before the first question. `tasker spec-planner start` and
`tasker ticket-planner start` make the file, and the session never makes it. Before `tasker ticket-planner name`, a
ticket set planner has no folder for question files. After this command, a missing `decisions/` or a missing state file
is an error. The session reports the missing path in its tab and makes neither. For an orchestrator whose prompt gives
the path of its folder, a missing question state file is an error at the end of its start steps.
`tasker orchestrator start` makes this file. The error stops no other work, as
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder) says.

The owner chooses a number above the number at the end of each question id in its state rows, question files and orphan
files. The number is also above every number already issued in the session. The milestone planner counts only the ids of
its own run of the role. The number gives queue order. In the queue of that session, a question of a lower run number
comes first. For that session, this order holds inside each group of [Start](#start).

The owner writes the question file first, then adds the `open` row. It writes the table to a sibling temporary file and
renames it only after the write succeeds. It preserves all other rows in their original order. The planner owner keeps
its question files at every stopping point. After both writes succeed, the spec planner reports the write in its tab, as
[The kinds of report](../shared/working-with-the-user.md#the-kinds-of-report) says. It reads the full queue on request;
if its reads cannot support a complete list, it reports the error in its tab.

Each of these kinds of open question gets a question file:

- A question of the orchestrator itself
- A question of a task subagent
- A question in the result of a planner subagent
- A question of a peer request of [The request rule](../../orchestrator.md#the-request-rule)
- A question that arrives while a pane is open
- A question that arrives during a handoff, before the write of the handoff file

For a peer request, the receiving orchestrator writes the question file in its own folder. The sending orchestrator is
the session that asked.

The orchestrator writes the question file at the arrival of the question, right after it gives the question id. It
writes the file before any pane start or reuse for that question. The file holds the first-reply text, as the pane owner
prepares it under [The question session](#the-question-session). If the question has an issue of the question, the file
starts with the issue line of that section. The file is plain text with no heading of its own, so its text goes into the
prompt word for word.

The question file stands alone, because the orchestrator can read it after a compaction or in a later session. It holds
each fact that the question needs, and it names the session that asks and the ticket. It names nothing that only the
context of the orchestrator holds, for example "the question before". A detail outside the five-sentence limit of The
question session goes where that section says. A path of a draft or a report comes first. The tab of the orchestrator
holds only a detail with no such path.

The text in the question file is the source for a first-reply text at a pane start or reuse. Before the orchestrator
uses that text, it runs the link check, the name and state check, and
[the issue title and body check](#the-issue-title-and-body-check). If the file is absent or cannot be read under the
fallback, the text from the orchestrator's session is the source and gets the same checks.

<a id="question-file-rewrite"></a>

A part of the text can change before the pane start or the reuse of the question. An example is the decisions so far of
[Close and continue](#close-and-continue). Then the orchestrator writes the question file again before that start. If
this write fails, the fallback applies.

At the start of preparation for a file write or prompt, remove each failure, disagreement, and state note that an
earlier check added. Then run the checks on the current text and add the notes that the current reads call for. Keep
each sender's claim and its attribution. Apply this rule to text from the orchestrator's session under the fallback.
Before each write or prompt, run the link check and the name and state check again over every disagreement, failure, and
state note that the owner adds. Apply the first-mention rules to the finished reply. Use a current state result for an
issue already read during this preparation. Read the state of any newly named issue. Apply the same checks to notes
added in this pass. For each issue that a note from the first or a later pass makes a body claim about, also run
[the issue title and body check](#the-issue-title-and-body-check) under the same rules as for the initial text. If the
final text at prompt time differs from the saved text, write the question file again, as the paragraph above describes.
A title and body read of an issue serves each later check of that issue in the same preparation. Each later claim still
gets compared with the body. Follow [The state comes from a read](#question-file-state-read) when deciding whether a
read can serve both a file write and prompt.

Before each write of a question file, the orchestrator runs the link check over the first-reply text. This covers the
first write at the arrival of the question and each later write. The orchestrator also runs the link check before it
puts a first-reply text in an opener prompt or a reuse prompt. This covers text that it added or changed after the last
write of the file. It also covers a question with no file, where the text comes from its session under the fallback.

The link check is a read of the text by the orchestrator. It uses no script and no code. It finds each mention of an
issue outside a code span and outside a code block. A mention is the issue key. The key is `#N` for an issue of this
repo, for example `#1048`, and the full key for an issue of another repo, for example `owner/repo#12`.

Each mention must pass two points. First, the mention is a markdown link in the form of the
[issue-link rule](../shared/working-with-the-user.md#the-issue-link-rule). Second, the first mention of each issue in
the text gives a few words of the content of the issue next to its link. The orchestrator chooses these words, and this
choice is open on purpose. The words stand in the sentence of the mention, so they add no sentence to the limit of five
sentences of [The question session](#the-question-session).

For example, a question of a task subagent names `#977` as a plain key. The question file then gives
`[#977](https://github.com/codeguru42/tasker/issues/977)` with a few words of its content at the first mention. An issue
of another repo gets the link text `owner/repo#12`, as in `[owner/repo#12](https://github.com/owner/repo/issues/12)`.
The issue line of the question, if it has one, counts as the first mention of that issue. A later mention of the same
issue gives only the link. A mention inside a code span or a code block stays as it is, as the issue-link rule says.

If a mention fails one of the two points, the orchestrator changes the text so that the mention follows the issue-link
rule. Then it writes the file or puts the text in the prompt. So a question file and a prompt never hold a mention that
fails the link check. The link check covers only the first-reply text. A message between two sessions keeps the plain
key, and the question session still shows the text word for word.

The reason is that the question session cannot fix a missed link, because it shows the text word for word. On
2026-11-22, the first-reply text of the question orchestrator-m31-221 named issues as plain keys outside its issue line.
The user said: "link for all mentioned issues".

The orchestrator also runs the name and state check over the first-reply text. It runs this check each time that it runs
the link check, so it covers the same writes, prompts and questions with no file. The link check stays as it is. The
name and state check is also a read of the text by the orchestrator, with no script and no code.

A local name is a name that only an issue, a comment on an issue or a report defines. Examples are "parts 12 to 16",
"item 2" and "finding 2". The check finds each local name. In place of the name, the text gives the content of the
thing, and it can give the name after the content. The orchestrator judges which names are local names, and this
judgment is open on purpose.

A local name passes the check and stays as it is if the text defines it near its use. The definition stands in the
sentence of the name, for example in parentheses, or in the sentence right before it. For a name in the sentence of the
question, the definition stands in that sentence. A name also passes if an earlier text in the same pane defined it for
the user, as the bullet of [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user) that
starts "Define each term" says. Only a local name with no such definition gets its content in place of the name. The
orchestrator judges whether a definition is enough, and this judgment is open on purpose.

The check also finds each mention of an issue outside a code span and outside a code block, as the link check does. The
first mention of each issue gives the current state of the issue. If the text has an issue line, the issue line is the
first mention of its issue. A later mention of the same issue gives no state. The state is "open", "closed as <reason>
on <date>", or "closed on <date>" for a close with no reason. The reason is the close reason of GitHub in plain words,
as in "closed as completed on 2026-11-24" and "closed as not planned on 2026-11-22".

The text never says "landed" for a close as completed. A close as completed does not prove that a task landed. For
example, [#671](https://github.com/codeguru42/tasker/issues/671) is an issue of manual steps for the user, and it closed
as completed.

<a id="question-file-state-read"></a>

The state comes from a read of the issue right before the write or the prompt, with
`gh issue view <number> -R <repo> --json state,stateReason,closedAt`. A read for an earlier write or an earlier prompt
does not count, because an issue can close at any time. If the orchestrator writes a question file and then puts its
text in a prompt with no other work between, one read serves both. The date is the local date of the machine of the
orchestrator. GitHub gives `closedAt` in UTC, so the orchestrator gets the local date with
`date -d <closedAt> +%Y-%m-%d`. A state in the text that differs from the state of the current read fails the check.

For each issue with a claim that its work will happen, use the state read from the name and state check for this rule.
This includes issues named outside the issue line. This rule needs no second read. If the read shows that an issue is
closed, correct or remove each pane owner's claim that its work will happen before the write or prompt. Keep a sender's
claim with its attribution, and show the current closed state at the first mention of that issue. If the closed issue is
on the issue line, still compare its phrase with the current title and body under
[the issue title and body check](#the-issue-title-and-body-check).

If the read of the state of an issue fails, the write or the prompt goes on. The text then says, next to that issue,
that its state is not known. The orchestrator tells the user the command and the error in its tab.

If a local name or a mention fails the check, the orchestrator changes the text before the write or the prompt. So a
question file at its write and a prompt never hold a text that fails the check. If the check at a prompt changes the
text, the orchestrator writes the question file again, as the paragraph that starts "A part of the text can change"
says. The content of a local name and the state of an issue stand in the sentence of the mention or in the issue line.
They add no sentence to the five-sentence limit of [The question session](#the-question-session), and in the issue line,
the state does not count in the 10 words of its phrase.

The reason: on 2026-11-25, the first reply of the question orchestrator-m31-385 said "parts 12 to 16 of
docs/sessions.md" and "After the move of #978". Only a comment on
[#978](https://github.com/codeguru42/tasker/issues/978) defined those part numbers. The text did not give the state of
#978. The user asked: "wdym parts 12 to 16? Are these new on the #984 branch?", "by "now" do you mean when #978 is
implemented?" and "I'm confused. This question session said it was about #984 and now you are talking about #978 that
already landed."

At each pane start and each reuse, the orchestrator reads the question file of the question. It puts the text of the
file in the opener prompt or the reuse prompt as the first-reply text. For a question with no file, and under the
fallback, it uses the text from its session. The opener subagent, the reuse subagent and the question session read no
file of the orchestrator folder.

The opener prompt, the reuse prompt and the session prompt do not change. The files in `prompt-templates/question-pane/`
that hold them do not change either.

If the read at a pane start or a reuse fails, the fallback applies, and the orchestrator uses the text from its session.
If the session no longer holds that text, the orchestrator starts no pane for that question and tells the user in its
tab. The question stays open, and its file stays.

The question files of `questions/` are the open questions of the orchestrator. The question state file
`question-states.md` is also in this folder. In each list of `questions/`, also before a pane start and a reuse, the
orchestrator counts it as no open question. A question with no file is the one exception, and it stays open in the
session of the orchestrator. Because the folder is the list, an open question stays through a compaction of the context.
Before each pane start and each reuse, the orchestrator lists `questions/` with `ls`. It then picks the next open
question in the list order of [Start](#start). Under the fallback, it runs no list and picks from the open questions of
its session.

If the list of `questions/` fails, the fallback applies. The orchestrator also makes no automatic start until the next
word of the user. It tells the user in its tab that the folder can hold open questions. At the next word of the user, it
lists the folder again.

A question stops being open at one of these points:

- The orchestrator accepts a decision message that settles the question, and it sends the settled decision to the
  session that asked. A failed send of that decision is also such a point, because the question then stays decided, as
  the [State table](#state-table) says.
- For a question of the orchestrator itself, the orchestrator accepts a decision message that settles the question.
- After a handoff, the new orchestrator sends the decision of a receiving entry with a decision of the user, as
  [The steps for the open peer requests](../orchestrator/handoff-orchestrator.md#the-steps-for-the-open-peer-requests)
  say. A failed send is also such a point.
- An answer of the user in the tab of the pane owner settles the question.
- A word of the user ends or drops the question.
- The question no longer applies, for example because its sender takes it back, or its ticket landed or was dropped.

Whether a question no longer applies is a judgment of its pane owner, open on purpose. The owner then tells the user in
its tab.

Right after that point, the orchestrator deletes its question file. A planner owner updates only that question's row in
`question-states.md` and keeps the question file. Use `settled` for an accepted decision on the owner's question, a
settled tab answer, or a settled decision sent to its sender. A failed send of that settled decision also reaches
`settled`. An answer that still waits for the send stays `open`. Use `ended` for the user's end or drop, and
`no longer applies` when the owner judges that the question no longer applies. **No decision** and a close alone leave
it `open`. Do not delete a row or another question file.

If the planner state write fails, the owner reports the error, keeps the accepted outcome for repair, and holds that
question from automatic reopening in the session until the row reflects the outcome. It repairs the row without
repeating approved actions. Apply this rule before advancing the affected question.

The spec planner and the ticket planner save each exact decision and its source in a decision artifact. The rules of
this paragraph hold for both. The spec planner uses the path
`<spec planner folder>/decisions/<question id>-<decision reference>.md`. The milestone planner uses the path
`<milestone folder>/ticket-planner/<n>/decisions/<question id>-<decision reference>.md`. The ticket set planner uses the
path `decisions/<question id>-<decision reference>.md` in its run folder. A pane decision uses a `pane-d<n>` reference.
For example, the first pane decision of `sp-2.1` goes in `sp-2.1-pane-d1.md`. For each question, assign references in
message order, starting at 1 and continuing across pane opens. A tab decision uses the existing `tab-<n>` reference.
Record the message number or exact unnumbered text, source pane, original header and decision position as source
details. A resend, known repeat in a final report, or repair keeps the same reference. A new decision gets the next
unused reference and leaves any existing artifact intact. A failed write keeps the exact decision and reference for
repair without repeating the action. A missing `decisions/` folder is a failed write. The session reports it in its tab
and does not make the folder. For the spec planner, see also
[the spec planner artifact rule](../spec-planner/spec-planner.md#artifacts).

A **No decision** message, a message that does not settle the question and a close of the pane with no decision delete
no orchestrator file. Such a question gets no automatic start, as the State table says. If the orchestrator delete
fails, the question still stops being open. The orchestrator tells the user the path of the file, and it does not count
that file as an open question in its session. The fallback also applies.

A question with no file is a question that the orchestrator keeps in its session under the fallback. Its pane starts
with the text from the session. At a handoff, the handoff file holds the full text of each such question, as
[The items of a handoff file](../shared/handoff.md#the-items-of-a-handoff-file) says. The old orchestrator writes no
question file for a question that reaches it after the write of its handoff file.
[The handoff file of the orchestrator](../orchestrator/handoff-orchestrator.md#the-handoff-file-of-the-orchestrator)
gives this rule. [A ticket on hold](../orchestrator/pick-the-tickets.md#a-ticket-on-hold) gives the delete of a question
file at a hold.

After a compaction of the context of the orchestrator or after a handoff, these known limits hold:

- A question that got a **No decision** message or a close with no decision can get an automatic start again. After a
  compaction of the context, this limit stays, because the question file holds no mark of that rule. After a handoff,
  the list of the questions with no automatic start in
  [The handoff file of the orchestrator](../orchestrator/handoff-orchestrator.md#the-handoff-file-of-the-orchestrator)
  keeps the rule. The limit stays for a question that gets its reason after the write of the handoff file.
- A question whose delete failed can get a pane again.
- A detail of a question that went to the tab of its pane owner is lost.

The user can close the pane or end the question.

#### The issue title and body check

The orchestrator runs this check each time that it runs the name and state check. This covers the first write of a
question file, each later write, each opener and reuse prompt, a question in a planner result, and a question with no
file. [The question file](#the-question-file) gives the rules for reusing a read and rewriting the file, in the
paragraphs that start ["A part of the text can change"](#question-file-rewrite) and
["The state comes from a read"](#question-file-state-read).

For each issue, the orchestrator reads `title,body` from the repository of that issue with
`gh issue view <number> -R <repo> --json title,body` when the first-reply text makes a body claim about it or gives it
the issue line. A body claim says what an open issue changes or leaves in place. The entire body is evidence, including
its Docs and Out of scope sections. The pane owner judges what counts as a claim and what only names a topic. A topic
mention outside the issue line needs no title and body read if it makes no body claim. The pane owner also judges who
made a claim. A description of an edit in a plan or draft uses that plan or draft as evidence. A historical claim about
what a closed issue changed uses the relevant code or docs. This title and body read is separate from the state read in
[the name and state check](#the-question-file), including for an issue line whose state is unknown. If a state read
fails, still read the title and body for an issue with a body claim or an issue line.

If the current body gives no support for a claim by the pane owner or contradicts it, correct or remove that claim
before writing the file or using the prompt. If the current body contradicts a sender's claim or gives it no support,
keep the claim with its attribution. Put what the current body says and whether it contradicts the claim or gives it no
support next to the claim. A silent body gives no support. Keep an accurate sender claim with its attribution. This rule
also applies to claims from task and planner subagents. Use the posted body as evidence for this comparison.

For every issue line, compare its phrase with the title and body from the same read, including for a closed issue. The
phrase must name a topic in the title or body and agree with both. Replace a phrase that fails either part. Keep an
accurate phrase. The phrase stays at no more than 10 words and has no sentence.

If the title and body read fails, continue with the write or prompt. Remove the pane owner's body claims about that
issue. Keep sender claims with their attribution. If removing an owner claim would remove the only explanation of the
question's problem, keep the problem and name its source. Beside it, say that the body read failed and the owner could
not check the fact against the body. Present the fact as a report from its source, not as an owner claim about the
issue. Keep the problem in the saved and prompted text under its existing priority in the five-sentence rule. In the
sentence that mentions the issue, say that its body read failed. For an issue line, put the failure note after the state
and outside the 10-word phrase. Keep a topic-only phrase as written. If the phrase makes a body claim, replace it with a
topic-only phrase. In the pane owner's tab, give the command and the actual error.

At each preparation, compare the saved claim with the current body under the same rules as any other body claim.

Count body claims and failure or disagreement notes under the five-sentence rule of
[The question session](#the-question-session). Count each sentence by its existing role. A note inside a sentence adds
no sentence, and the issue line adds no sentence. The problem, definitions and the order of the sender's steps keep
their current priority. Keep the current exclusions and put details that do not fit in the current place. The shown edit
and link rules stay as they are.

This rule follows [#1102](https://github.com/codeguru42/tasker/issues/1102), which asks for current issue evidence
before a pane reply. The reason: on 2026-11-25, the first reply of orchestrator-m31-395 made a wrong claim about
[#1053](https://github.com/codeguru42/tasker/issues/1053). It said that #1053 asked for a lower bound in steps 1 and 7
of `.claude/skills/session-review/SKILL.md`. The Out of scope section of #1053 says,
"`.claude/skills/session-review/SKILL.md` does not change." The user chose from that first reply. The lower bound is now
in [session-review-rounds.md](../shared/session-review-rounds.md).

The reason: an issue line can name the topic of its issue and still disagree with its title. The issue line of
orchestrator-1133-2 said "make tasker review give the diff, not the steps." The title of
[#1133](https://github.com/codeguru42/tasker/issues/1133) is "`tasker review` gives the diff steps, not the diff." The
phrase named the topic but disagreed with its title. The name and state check reads the state without the title or body.

### A question of an older run

This section is for a milestone planner that has an older run.
[A new run after a forced end](../planner.md#a-new-run-after-a-forced-end) gives the terms and the order of the reads.

The session asks each open question of an older run again. It writes a new question file in its own run folder, with the
next question id of its own run. The new file holds the text of the old file. Its last line names the old question:

```text
Older question: run 1, tp-1.4
```

If the old file has such lines, the new file keeps them above its own line. The questions that these lines name are one
question. If the newest question has another state than `open`, no later run asks it again.

A question file of the own run folder can already name the old question. Then the session writes no second file for it.
A line that the file kept from an older file also counts. So each older question gets at most one new file in a run.

An open question that asks for the yes to the ticket list is an exception, as
[The yes in a new run](../planner.md#the-yes-in-a-new-run) says.

### The question session

The pane owner gives each part of this paragraph through the opener prompt or the reuse prompt of
[The prompts](#the-prompts). This also holds for the paragraphs that start "The pane owner gives all offered choices",
"The pane owner gives relevant earlier decisions" and "The pane owner prepares first-reply text". Before the start, it
gives the question session its own name, the name of the pane owner, the pane id of the pane owner and the question id.
It also gives the writer folder, as [The prompts](#the-prompts) says. It also gives the full question. For a question of
a task subagent, the first reply names the ticket and the session that asks.

The row of a question session in [the table](../orchestrator/permissions.md#the-table) gives its kinds of command.

The pane owner gives all offered choices and costs, the recommendation of the sender, and each draft or report path
named by the question. For a question of the result of a planner subagent, it also gives the kind of the question.

The pane owner gives relevant earlier decisions, each marked as a decision so far. The pane owner marks any added
reading as a guess.

The pane owner prepares first-reply text that follows
[The form of a reply](../shared/working-with-the-user.md#the-form-of-a-reply) and the
[issue-link rule](../shared/working-with-the-user.md#the-issue-link-rule). It attributes facts and measures of the
question to the sender. The text holds the question, the choices and costs, the recommendation, the paths and the
decisions so far. For every question, the pane owner also states the problem in a few words. The problem says what can
go wrong or what risk remains without a decision. The pane owner chooses the words and their length. The problem stays
in the first reply for the first question and each reuse. It also follows the bullet of
[A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user) that starts "Define each term". For
a question about a [planned edit](#terms), the text also holds the shown edit, as [The shown edit](#the-shown-edit)
says.

The first-reply text gives its one question with no number. For the first-reply text, this paragraph wins over each rule
of [The form of a reply](../shared/working-with-the-user.md#the-form-of-a-reply) that numbers or lists the open
questions. Examples are the bullets that start "A reply gives all open questions in one numbered list", "The list holds
each question that is still open", "Each question has its own number" and "The list numbers from 1", and the number "1."
of the example of that section. For each other rule of that section, the question of the first-reply text counts as
question 1. The reason: on 2026-11-13, the user said: "In the question pane, the question itself no longer needs to be
numbered."

If the question has an issue of the question, the first line of the first-reply text is the issue line. The issue of the
question is the one issue that the question is about. Examples are the issue whose draft the question asks about and the
ticket of the task subagent that asks. The issue line has this form: the word `Issue:`, one space, the link of the issue
as the [issue-link rule](../shared/working-with-the-user.md#the-issue-link-rule) gives it, a comma and a phrase of at
most 10 words that says what the issue is about. An example is
`Issue: [#988](https://github.com/codeguru42/tasker/issues/988), show the commands in the first reply`. The phrase holds
no sentence, so the issue line does not count in the limit of the paragraph that starts "The other details of the
first-reply text".

The issue line is the only fixed line of the first-reply text. A later mention of the same issue in the first-reply text
gives only the link, as the issue-link rule says. A question has one issue line at most. If the question is about two or
more issues, the issue line names the issue that the question is mainly about. Each other issue stays a mention under
the issue-link rule. The pane owner judges the issue of the question, and this judgment is open on purpose.

If the question has no issue of the question, the first-reply text has no issue line. Examples are a question about the
work in general and a question about two or more issues with no main issue. The first-reply text then also has no empty
issue line and no line such as `Issue: none`. The pane owner writes the issue line when it prepares the first-reply
text, for the first question of a pane and for the question of each reuse. The issue line of an earlier question of the
pane does not carry over. The opener subagent and the reuse subagent change no word of the issue line, and the question
session shows it as part of its first reply.

The reason: the user opens the issue of the question with one click and does not look for its key in the text. On
2026-11-20, the user said: "file a ticket to update the question pane template to include a link to the issue under
discussion".

After its phrase, the issue line also gives a comma and then the state of its issue, as
[The question file](#the-question-file) says. Its phrase passes
[the issue title and body check](#the-issue-title-and-body-check).

The other details of the first-reply text have a limit: at most five sentences.
[The form of a reply](../shared/working-with-the-user.md#the-form-of-a-reply) gives examples of them, in its bullet that
starts "Inside a question, only". The question, its proposed steps, its choices, the paths and the decisions so far do
not count. If what a choice does, its cost or the recommendation stands in the question of the choice, it does not
count. A code block counts as one sentence. Next to each fact that no one measured, the first-reply text still says that
no one measured it, in the sentence of the fact.

A definition of a term in the sentence of the term, for example in parentheses, does not count in the limit. The
first-reply text also gives the order of the steps that the question rests on, for example the steps of a test. These
are steps of the sender, not the proposed steps of the question. A definition that needs its own sentence, the order of
these steps and the problem count in the limit. A separate sentence for the problem counts as one sentence. If the
problem shares the question sentence or another detail's sentence, it adds no sentence. The sentence still follows the
counting rule that applies to the sentence it shares. The pane owner judges which steps the question rests on, which
definition needs its own sentence and which details fit in the limit. This judgment is open on purpose.

If the limit has no room for each detail, the problem, definitions and this order stay, and other details go out. If the
problem, definitions and this order alone need more than five sentences, the first-reply text gives them all. It then
gives no other detail that counts in the limit. In each case, the first-reply text keeps each detail as short as
possible, including the problem, definitions and this order past five sentences. The pane owner judges how short each
detail is, and this judgment is open on purpose.

For the first-reply text, this limit wins over each rule that asks for more ordinary details in a question. The problem
has the same protection as the definitions and this order. An example is the bullet of
[The form of a reply](../shared/working-with-the-user.md#the-form-of-a-reply) that starts "Question 1 of the list".
Another example is the words "The session gives the command and the result" of
[A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user). This limit does not win over the
bullet of that section that starts "Define each term".

If a detail of the question does not fit in this limit, the first-reply text names where the user can read it. A path of
a draft or a report of the question comes first. The tab of the orchestrator is the place only for a detail with no such
path. A sentence that names such a place does not count.

For a measure that changes the state of the user, the first-reply text gives the command and its undo step, as
[The commands in the first reply](#the-commands-in-the-first-reply) says. It also gives each other part of such a
question that [The state of the user](../task-subagent/plan-review.md#the-state-of-the-user) asks for. An example is
what the command and the undo step each change. These parts do not count in the limit. The question session needs them
for its decision message, as [Send a decision](#send-a-decision) says.

The reason: on 2026-11-13, the user said, as operator-docs relayed it: "details sent to the question pane need to be
shorter, like 5 sentences max". These words narrow the earlier words of the user on the details in the question pane, in
[The form of a reply](../shared/working-with-the-user.md#the-form-of-a-reply).

On 2026-11-13, the first replies of two question panes gave no definition of some terms, and the user asked what some
meant. In one pane, the user also gave back the order of the steps of a test and asked whether it was right. On
2026-11-13, the user chose that the definitions and the order of the steps stay past five sentences. The words of the
user were: "keep it short as possible but going over 5 sentences is allowed".

On 2026-11-24, the first reply of `orchestrator-m31-335` used "requirement 23", "planning request" and "match" without
definitions. The reply omitted the risk that two planner subagents write to the same draft file. The user answered, "I
don't understand the question. Provide more context." See [#1085](https://github.com/codeguru42/tasker/issues/1085).

[The start of a herdr session](../../sessions.md#the-start-of-a-herdr-session) holds the fact that herdr refuses a
prompt with a newline. So the opener subagent and the reuse subagent put the word `LINE-BREAK` in place of each newline
of the first-reply text. Step 3 of the opener prompt and step 6 of the reuse prompt of [The prompts](#the-prompts) give
this step. Each has one space on each side of the word. The question session puts each newline back.

The question session shows that text as its first reply and changes no word, apart from each word `LINE-BREAK`. It puts
a newline in place of each such word, as the session prompt says. Before that reply, the session shows only the start
line and does only its start reads. With the provider `codex`, it also does the name step. The paragraphs that start
"With the provider `codex`, the question session", "Before its first reply" and "Before its start reads" define these
terms. The session uses no AskUserQuestion tool. It then waits for conversation.

The reason: on 2026-11-13, the user said in the operator chat about the first replies of the question panes: "we need to
do something about the text you send to the question pane. It needs to be formatted better in the same way that
questions are formatted here." On that day, the first replies of the question panes showed as one block of text, with no
list and no paragraph.

Before its first reply, the question session does step 1 of
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule). Then it reads `docs/dev/shared/doc-reads.md`, before its
other start reads. Then it reads `AGENTS.md`, `docs/dev/question-pane/question-pane.md`,
[working with the user](../shared/working-with-the-user.md) and [the rules](../shared/rules.md), as the doc-read rule
says. Each start read is a complete read of its file, from line 1 to the end, as
[step 2](../shared/doc-reads.md#step-2-read-each-doc-with-the-read-tool) of the doc-read rule says. Step 1 and these
reads are its start reads, and the session prompt gives them. The second reply gives the command and its output for each
case of step 1 that the doc-read rule gives to the user. For a wrong branch, the second reply also says that the rules
are unread. The session then sends no decision and no write action. The existing `AGENTS.md` rule for a user-facing
session with no role still applies, and this rule adds these docs to it. The rules of these docs change no word of the
first-reply text.

With the provider `codex`, the question session does [the name step](../../sessions.md#the-name-step-of-a-codex-session)
after its start reads and before its first reply. The command has no `--session-id`, because a question session has no
row in the role database. The linked section gives the rules for the automatic review and for a failure.

Before its start reads, the question session shows the start line, word for word: "I read my rules first, and then I
show the question." The start line tells the user that the question follows. In the rules of this page, the start line
is not the first reply.

The reason: on 2026-11-13, the user said to operator-docs: "question pane should fetch its instructions first then show
the question". These words reverse the words of the user of 2026-11-11 in [Measured facts](#measured-facts). The start
reads make the user wait for the first reply. The start line tells the user the cause of that wait.

Each time that Claude Code asks the question session for a status before its first reply, the session shows the start
line again, word for word, with no other text, and then continues its start steps. A status is a short text about what
the session does now. This rule wins over a note that asks for a short status, and it holds at a pane start and after
each reuse, because each session prompt has its own first reply. The start line shown again is not the first reply, and
it is no start step of its own. It is a repeat of step 1 of the session prompt, so the order of the steps stays. The
session prompt states this rule in step 1, because the session reads this page only in its third start step.

The reason: during the start reads, Claude Code can add a note that asks the session for a status. A session can show an
extra line before its first reply after such a note, as [Measured facts](#measured-facts) gives. The question session
judges whether a note of Claude Code asks for a status. This judgment is open on purpose, because the words of the note
can change in a later version of Claude Code.

The question session follows the general user-facing, simple-English, [memory](../shared/rules.md#docs), and
[doc-read](../shared/doc-reads.md#the-doc-read-rule) rules from its start.

After the first reply, the question session can read drafts and reports, use read-only commands other than `herdr`
commands, and run step 1 of [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) in place of
`git fetch origin`. For a failed step 1, the doc-read rule gives the next step.

After its first reply, the question session follows these rules. Each item names the home of the rule:

- It sends each message to the pane owner with the herdr path and the header of [Terms](#terms). It waits for the ack of
  [Terms](#terms).
- It sends each write action and each request of [Terms](#terms) back to the pane owner.
  [Send a decision](#send-a-decision) gives the send.
- It shows and approves commands and input files as [The commands in the first reply](#the-commands-in-the-first-reply)
  says.
- It asks no second approval of an approved proposed write. It shows each text for approval in full, as
  [The commands in the first reply](#the-commands-in-the-first-reply) says.
- It decides when to send a decision, and it handles a direct pick, a discussion, the confirm question, a guess and **No
  decision**. It gives the parts of the decision message and handles a failed send. [Send a decision](#send-a-decision)
  gives these rules.
- It starts no subagent that plans, drafts, reviews or posts an issue, as the paragraph of this section that starts "A
  question session starts no subagent" says.
- It runs the rounds after a close request, as [The rounds before the close](#the-rounds-before-the-close) says.
- It sends a check request for each proposal of step 6 in the rounds, as
  [The check of the pane owner](#the-check-of-the-pane-owner) says.
- It sends the pane handoff after a pane handoff request, as [The pane handoff](#the-pane-handoff) says.

The question session sends each [write action](#terms) and each request of [Terms](#terms) back to the pane owner with
the herdr path, as [Send a decision](#send-a-decision) says. The pane owner hands each one to its actor, as
[The actor of each write action](#the-actor-of-each-write-action) says.

For a [request for a new issue](#terms), the question session does not draft the issue and asks for no approval of a
draft. It gives no command, no undo step, no input file and no blocked-by links for it. A request for a change of a
tracked file of the repo uses the same form, with no write action, no command and no undo step. An example is a new
allow rule in `.claude/settings.json` of the repo.

A [title or body request](#terms) uses the same form as a request for a new issue. The question session reads no title
and no body of the issue for it and keeps no start hash. It shows no old text and no new text, and it asks the user to
approve no text.

A change of the draft of the sender stays with the sender, as a requested draft change. A split of such a draft into two
or more issues is also such a change. The question session judges whether the question proposed the issue. This judgment
is open on purpose.

If the question session is not sure, it gives the words as a request for a new issue. If the words ask for a change of
the title or the body of an issue, it gives them as a title or body request. In both cases, it adds its guess that they
can be a change of the draft of the sender. This guess goes through the confirm question of
[Send a decision](#send-a-decision) before the send. If the user does not accept it, the message gives the words as that
request with no guess. The planner then decides.

A proposed write that is not a measure stays a step of the sender. The question session gives no command, no undo step
and no input file for it. A requested draft change gets no command, no undo step and no approval of the resulting issue
text in the pane.

A question session starts no subagent that plans, drafts, reviews or posts an issue. It asks no session other than the
pane owner for such work.

For a request outside its question, the question session sends the request to the pane owner with the herdr path. The
user can also type it in the tab of the pane owner.

The first reply gives no fact of the question session's own. Some bullets of “A decision of the user” ask the session to
measure or to read a rule first. These bullets hold from the second reply on.

### The commands in the first reply

If a question leads to a [write action](#terms), the first-reply text shows the exact command and the undo step of each
write action before the choices. For an action with no undo step, it says that the action has no undo step. These are
the words that the decision message gives later, as [Send a decision](#send-a-decision) says.

For a write of a file, the first-reply text shows the absolute path and the full new text. For a message to a session,
it shows the session name and the text. It shows them only if the pane owner already has them. A text that the question
session makes in the talk is shown to the user in the talk, and the decision message gives it.

The first-reply text does not show the text of an input file. The command names the path of the file. Each choice that
leads to a write action says in its own text whether a pick approves the commands shown under it. For a write action
with an input file, the choice text says that the user approves the text of the file after the pick, not that a pick
approves it. The pane owner or the sender writes this into the choice text, and the question session shows it word for
word.

If the write actions differ between the choices, the first-reply text shows one set of commands under each choice that
leads to a write action. A choice with no write action shows none.

The commands and the undo steps of this subsection do not count in the five-sentence limit of
[The question session](#the-question-session). A code block of another kind still counts as one sentence.

The pane asks no approval question. A direct pick and a yes to the confirm question are sent at once, as
[Send a decision](#send-a-decision) says. A yes to the confirm question counts as the pick of the planned choice. A
write action is approved only if the text of the picked choice says so in plain words, the action has no input file, and
its command, path or text was in the first reply and did not change. The decision message marks each other write action
"not approved", with its command and its undo step. The pane owner runs none of them, and the user can approve one later
in a new pane message or in the tab of the pane owner.

A metadata request or a link-removal request with no look-first word is an exception to the approval rule of the
paragraph before. The words of the user that ask for the change are the approval. The question session shows no command,
no undo step and no input file for it, and it asks no approval question. The decision message does not mark it "not
approved".

If the words of the user hold a look-first word for a metadata request or a link-removal request, the question session
shows the exact command in the pane. It also shows the undo step of the change. It asks no approval question, as the
paragraph that starts "The pane asks no approval question" says. The decision message gives the command and the undo
step, and it marks the change "not approved". The pane owner does not run it. The user can approve it later in a new
pane message or in the tab of the pane owner.

A look-first word covers only the request that it names. The next metadata request or link-removal request of the same
pane gets no second step unless it holds its own look-first word. A look-first word that comes after the question
session sent the request does not stop the change. The change is already running.

A pick never approves a write action with an input file. After the send, the question session shows the text of the file
in the pane, from the talk or from the sender. After the user gives an approval word, the session sends a second message
with the text and the word, word for word. If the session has no text for the file, the decision message says that the
text is missing. The action then stays "not approved".

A question that leads to no write action shows no command, no undo step, no path and no text of a write. A request of
[Terms](#terms), for example a [title or body request](#terms), keeps its own form. A shown edit of
[The shown edit](#the-shown-edit) is not a command, a path or a text of a write. So a question that leads to no write
action still shows its shown edit.

The reason: on 2026-11-20, the user said in a question pane: "No, the exact commands should be shown before the
choices". In the refine of the plan of #988, the user said about the approval: "Each choice should explicitly include in
the text if they approve the commands."

After the user approves a proposed write, the question session asks no second approval of that write.

Run each approved `herdr` command once, word for word, at its place in the message. The request in the pane approves one
run. A script call counts as the herdr commands it runs. The plain call goes through the normal permission check. If a
planner owner's own call is denied, it stops that call and every later ordered write. It reports the command, denial,
folder, step, purpose and skipped actions in its tab, then waits for a fresh word of the user. Step 1 of
[the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) bars another form or a partial run of the denied
action. Only the user can approve a permission prompt in the session that shows it. [Send a decision](#send-a-decision)
gives the time of the send and the confirm question of a discussion or a guess. A question that makes an unclear answer
clear is not a second approval round. A pick that approves a proposed measure that changes user state needs no further
approval round. [The pane owner handles a decision](#the-pane-owner-handles-a-decision) gives the rule for words that
let the sender decide.

Before the question session shows a text for approval, it says in one sentence what the approval covers. The sentence
names the action and its target. This also holds for the later approval of the text of an input file. For an approval
that a pick already gave, the reply that reports the send names the approved action and its target. That reply asks no
approval question for a command that the pick approved.

Each text that the question session shows for approval appears in full. The session shows no shortened view and leaves
out no part of the text. If the session cannot get the whole text, it tells the user and asks no approval of that text.
The action then stays "not approved" where these rules ask for that mark. This rule does not change the five-sentence
limit of the first-reply text. It does not require issue text in a pane.

A reply that shows a text for approval and a command keeps the two apart. The user can see which part is the text and
which part is the command. An approval of a request or of a text in the pane is not a tool permission prompt. It
approves no such prompt.

The reason: on 2026-11-16, in a question pane, the user picked the choice that posts a reviewed draft. The question
session asked again for an approval and showed the draft with its last section shortened. The user asked what the
approval covered. Then the user gave this rule: "There is no need for an "undo step" when you ask for approval to post
an issue."

### The shown edit

If a question is about a [planned edit](#terms), the first-reply text gives the shown edit. The pane owner judges
whether a question is about a planned edit. This judgment is open on purpose. A question about no planned edit has no
shown edit.

The shown edit has one of two forms. The path form gives the path of the file that holds the edit and the line of the
edit in that file. The block form gives the old text and the new text of the edit in one code block. The block marks
which text is old and which text is new. The pane owner chooses the form and the marks. This judgment is open on
purpose.

The pane owner prepares the shown edit when it prepares the rest of the first-reply text. At that step, the shown edit
gives the edit as the pane owner knows it. The question file holds the shown edit as part of the first-reply text. The
question session shows it word for word, as it shows the rest of that text.

The limit of five sentences of [The question session](#the-question-session) stays. The path and the line of the path
form count as a path of the question, so they do not count in that limit. A sentence that only names the file, its path
and the line does not count. The link check and the name and state check can add a link and a few words to an issue key
in that sentence. Then the sentence still does not count. An example is the sentence "Plan v1 of #978 edits line 74 of
`<path>`".

The code block of the block form counts as one sentence. If the edit is long, or if the limit has no room for the block,
the first-reply text gives only the path form. The pane owner judges whether an edit is long. This judgment is open on
purpose.

The shown edit follows the rules of [The form of a reply](../shared/working-with-the-user.md#the-form-of-a-reply). It is
a detail of the question and not a list. It stands with the other details of the question, before the proposed steps and
the choices.

The old text and the new text stay word for word in the pane. The pane changes some words and lines on the way to the
user. If the old text or the new text holds one of these, the first-reply text gives only the path form:

- The word `LINE-BREAK`
- The word `FIRST-REPLY`
- A code fence, that is a line that starts with three backticks

The pane owner can know the file of the edit but not the line or the text. Then it reads that file first. After the
read, it gives one of the two forms, where the read makes that possible.

If the pane owner can give neither form, the first-reply text says that it does not show the edit. That sentence names
each place of the edit that the pane owner knows, for example the path of the plan. This also holds after a failed read
of the file of the edit. That sentence does not count in the limit.

A planned edit is not a [write action](#terms). So the shown edit gives no command and no undo step. The rules of
[The commands in the first reply](#the-commands-in-the-first-reply) for a write action do not change. The rule for a
[title or body request](#terms) does not change either. The shown edit never gives an old or a new title or body of an
issue.

The reason: on 2026-11-23, the first reply of the question orchestrator-m31-304 said "Plan v1 of #978 edits line 74 of
that file". It did not show the edit. The user then asked in the pane: "what is the proposed edit?".

### The prompts

This subsection gives the rules of the opener prompt, the reuse prompt and the session prompt of a question pane. The
opener prompt is the prompt of the opener subagent. The reuse prompt is the prompt of the reuse subagent. The session
prompt is the prompt of the question session. These files hold the words of the three prompts:

- [`prompt-templates/question-pane/opener.md`](../../../prompt-templates/question-pane/opener.md): the opener prompt.
- [`prompt-templates/question-pane/reuse.md`](../../../prompt-templates/question-pane/reuse.md): the reuse prompt.
- [`prompt-templates/question-pane/session.md`](../../../prompt-templates/question-pane/session.md): the session prompt.

[The prompt templates](../code/prompt-templates.md) gives the form of each file. The `placeholders` list of each file
gives the meaning of each value.

The pane owner puts the structured values in the opener or reuse JSON block. The subagent reads those values and inserts
the decoded strings as plain text in the session prompt's plain placeholders. It fills every value except
`{{FIRST_REPLY}}` first. Then it replaces only first-reply newlines with `LINE-BREAK`, fills `{{FIRST_REPLY}}`, and
joins the prompt lines with one space. The pane owner reads the opener file or the reuse file as
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) says, at the step that sends the prompt. No herdr output
of a reuse goes into the context of the pane owner, apart from the report of the reuse subagent.

The values of the prompts have these homes:

- The own name: [docs/dev/shared/GLOSSARY.md](../shared/GLOSSARY.md).
- The local clone: [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule).
- The question id: [Terms](#terms).
- The writer folder: [the input-file definition](#write-input-file).
- The issue line of the first reply: [The question session](#the-question-session).

The writer folder is the absolute path of the folder that [the input-file definition](#write-input-file) gives for a
spec planner or a ticket planner. The question session names each new input file in this folder. Each other pane owner
gives the word `none` as the value. If the value is `none`, the question session takes the folder of a new input file
from [the input-file definition](#write-input-file).

Both paths decode the start values, fill the session prompt, encode first-reply line breaks as `LINE-BREAK`, and join
the prompt lines with one space. Only a planner pane owner runs `open-question-pane.js` or `reuse-question-pane.js` once
as a background shell tool call, with one quoted JSON argument. For these runs, use the normal permission flow and a
fresh private decision directory. The scripts publish numbered screen observations as JSON. Read each observation as
data, judge whether the screen proves a first reply, and atomically write the matching decision file with JSON `true` or
`false`. The script waits for that decision before its next read. A positive judgment completes the operation. A failed
exchange or an unproved first reply leaves the pane open and belongs in the report. Open reports include the pane id and
any start error; reuse reports include the old and new session values and the reads after `/clear`. If the caller ends
the operation before it writes a decision, it stops its own background job by its task ID and waits for it to end before
it removes `decisionDir`.

The orchestrator has `scripts_dir` set to `null` and follows the direct shell steps in the opener and reuse templates.
This is the value in the question-pane prompts, and an orchestrator of `tasker orchestrator start` or
`tasker orchestrator handoff` takes its ack script from `scripts_dir` of its own start prompt. The opener quotes the
joined prompt for `herdr agent start`. The opener template gives the start arguments for each provider, and for `codex`
the check after a start error. The reuse subagent clears the context, checks the new session value, and sends the prompt
from a quoted here-document. Both templates give the command order and quoting.

The three files are the only place of the words of the three prompts. The rules of "A question pane" stay the home of
each rule that the files state. Step 3 of
[The start of a herdr session](../../sessions.md#the-start-of-a-herdr-session),
[the seam of a provider](../../config.md#the-seam-of-a-provider), [`sessions`](../../config.md#sessions),
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) and `AGENTS.md` are also such homes. An issue that changes
such a rule also changes the file that states it. The files are the exception that
[The family issues](../code/prompt-templates.md#the-family-issues) gives to
[the one-home rule](../shared/rules.md#code).

The body of `session.md` is a short exception. It holds only the values, the first-reply rule, the start steps and a
pointer. The last start step is the name step, and only a Codex session does it. The rules for the time after the first
reply have their homes in the sections that the list of [The question session](#the-question-session) links, for example
[Send a decision](#send-a-decision). The body holds at most 300 words and at most 2000 characters, with each placeholder
unfilled. A change of the file keeps the body within this limit. The body count is the output of this command:

```text
awk 'n>1; n<2 && /^---$/ {n++}' prompt-templates/question-pane/session.md | wc -wm
```

The question session runs with the provider, the model and the effort of the entry `sessions.question` of
[`sessions`](../../config.md#sessions). The provider of the pane owner has no effect on it. If a read works and finds no
entry of `question`, the question session does not start. The reader names the missing path
`repos.<key>.sessions.question`.

The reason: on 2026-11-13, operator-docs wrote the prompt of the question session in its own words at each pane start.
The words differed. The user said: "File an issue to make it a tracked doc rather than embedded in the operator
instructions". The user then decided on an opener subagent with two prompts in a tracked doc. The user also gave a
reason for the session prompt. A session prompt that the operator writes adds tokens to the context of the operator that
a real use does not have.

### Send a decision

The question session sends a message that reports a decision or a choice in three cases only. First, the user made a
direct pick. Second, the user said yes to a confirm question. Third, the user ends the question, closes the pane or ends
the run. The session sends **No decision** only in the third case. While a discussion is open, the session answers the
user and sends no such message.

A shown choice is a choice that the question session showed to the user in the pane. A direct pick is the letter, the
number or the exact words of one shown choice, a yes to one proposal of the session that is a shown choice, or words
that only let the sender decide, for example "you decide". A direct pick answers the question with no doubt. A reply
that holds a direct pick and also a request or a reading of the session is a discussion. The confirm question about the
guess comes first.

A discussion is each other reply. A choice with a reason, a condition, a question or a new idea is a discussion. Three
examples are "B, but first tell me the cost of A", "yes, but later" and "let me think about it". A yes to a guess or to
a reading in the middle of the talk is a discussion. A pause or silence is not a pick and does not end a discussion.

A guess is a reading of the question session that the user did not say or point to. The quoted words of the user are
never a guess. The judgment of a direct pick and of a guess is open on purpose. If the session is not sure, the words
are a discussion and the reading is a guess.

For a direct pick, the question session sends the decision message at once. It shows no evaluation and asks no confirm
question. The message has no part about a confirm question. The paragraph that starts "Take a decision message after a
direct pick" gives the one exception.

For a discussion, the question session shows the evaluation. The evaluation says for each shown choice whether the words
fit it and why. Then it names the choice that the words fit best, or says that no choice fits. It also says what stays
open.

Then the session asks one confirm question. The confirm question gives the planned decision as the reading of the
session, marked as a guess. It gives each other guess of the same message as a numbered reading. It asks one question
for the whole set: "Is this your final decision?".
[The form of a reply](../shared/working-with-the-user.md#the-form-of-a-reply) and the bullet "Define each term" of
[A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user) apply to it. For the confirm
question, this paragraph wins over each rule of The form of a reply that asks for a list of choices, for what a choice
does or for a recommendation. The confirm question lists no choices and holds no other question.

After a yes, or after words that accept the decision, the question session sends the decision message. A reply about the
decision or the shown choices is more words, for example a reason, a condition or a question about a choice. After a no,
or after more words, the session drops the reading and sends nothing. It then judges the new words again, and a new
direct pick is sent at once. A no to a confirm question with a planned decision drops all its readings, also each guess,
and the discussion goes on. For a reply with a direct pick and a request or a reading, the guess goes in this one
confirm question, with the planned decision as reading 1.

If the user gives no answer, the session waits at its prompt, sets no timer and takes no silence as a yes. Only a reply
about another topic keeps the confirm question open. Then the session says in one line that the confirm question is open
and asks it again. If the session is not sure, the reply is more words.

The message after a confirm question gives what the page gives today. It also gives the words of the user that started
the discussion word for word, and the decision as the session read it. It gives the confirm question as shown and the
answer of the user word for word. It states that the user said yes to the confirm question and accepted the decision as
final. The pane owner reads this message under the current rules. This adds no step for the pane owner.

A request for a new issue, another request of [Terms](#terms), or a message with a doc proposal, each with no guess,
keeps its current rules and its time of sending. If such a message holds a guess, the session first asks one confirm
question about the guesses, with numbered readings and one yes or no question. After a yes, the message gives each guess
and says that the user accepted it. After a no, the message drops each guess and gives the words of the user word for
word. This holds only for a message with no planned decision, for example a message with a doc proposal or a request for
a new issue. If the user changes one guess, the session shows the changed set in a new confirm question.

The session still drafts no issue and asks for no approval of a draft. A word of the user that closes the pane needs no
confirm question.

Take the case that a discussion or a confirm question of a decision is open. The user then closes the pane or ends the
run. The session sends **No decision**. It also sends the question id, the words of the user word for word and the state
"discussion open, not confirmed". The message holds no decision that the session read and no guess. If a confirm
question about a guess of another message is open, the session sends that message. It gives the words of the user and no
guess. The pane owner reads **No decision** as no answer, under the current rules.

The reason for this rule comes from the user. On 2026-11-20, the user wrote: "whenever a question pane has a guess or
"own reading" then it should confirm with the user before sending the report back to the orchestrator". The user also
wrote: "I continue to encounter situations where I am having a discussion, but the question pane agent decides to send a
report to the orchestrator and the pane closes unexpected." The user added: "If a choice is picked by the user directly,
then that unabmiguously answers the question, but if the user types a longer sentence, it should be taken as a
discussion, evaluated against the choices and confirmed as a final decision before sending the report." A question
session reported that the user found an earlier report premature. A decision from a reading that the user never accepted
can start work that the user did not choose.

The decision message goes to the pane owner with the herdr path. It first gives the header
`QUESTION-PANE <own pane id> <question id> m<n>:` of [Terms](#terms), with its message number. It then gives the
decision and the user's settling words verbatim, each requested draft change, and each doc proposal. It also gives each
word of the user that closes the pane, ends the run or adds an issue to a set (a set scope, as the term Scope of
[the glossary](../shared/GLOSSARY.md) and [The scope](../../orchestrator.md#the-scope) define it), word for word, also
after the close request.

A doc proposal is a part of a decision message or of a **No decision** message. It covers one rule, fact or preference
that the user stated for a tracked doc of the repo. It gives each word of the user that supports it, word for word. It
also names the tracked doc and the change. Words such as "add to `docs/dev/shared/rules.md` that X" are a doc proposal,
not a request for a change of a tracked file. A change of a tracked file that states no rule, fact or preference stays a
request, for example a new allow rule in `.claude/settings.json`.

If the user said or pointed to the tracked doc and the change, the doc proposal names them with no guess. The session
asks no confirm question for it. If the user did not, the question session gives its reading of the doc and of the
change. Each such reading is a guess under the guess rule above. The message gives the reading only after the user
accepted it, and marks it as a guess that the user accepted.

For a discussion, the guess goes in the confirm question of the planned decision, as a numbered reading. For a decision
message after a direct pick, the paragraph that starts "Take a decision message after a direct pick" gives the confirm
question. For a message with no planned decision, the session asks the confirm question about the guesses before the
send, as the paragraph that starts "A request for a new issue, another request of" says.

After a no to the confirm question, the doc proposal gives the words of the user word for word. It names no part of a
doc and no change that the user did not say or point to. The same holds after a close of the pane, or an end of the run,
before a yes to the confirm question. In these cases, the guess rule wins over the rule that a doc proposal names the
doc and the change.

After a no, no later confirm question of the same question gives that guess again. Each later message of that question
gives that doc proposal as the paragraph before this one says. This rule wins over each rule of this section that asks a
confirm question about a guess of a doc proposal.

The question session combines similar doc proposals of one message into one doc proposal. The combined doc proposal
gives the words of the user of each part, word for word. Which doc proposals are similar is a judgment of the question
session. This judgment is open on purpose.

Take a decision message after a direct pick that holds a guess of a doc proposal from an earlier reply of the same
question. Before the send, the question session asks the confirm question about the guesses. It shows no evaluation. The
confirm question gives only the guesses, each as a numbered reading, and asks one yes or no question. It does not ask
about the direct pick, and the direct pick stays the decision. A reply that holds the direct pick and also a request or
a reading of the session stays a discussion, as the paragraph that starts "A shown choice" says.

After a yes, the message gives the direct pick as the decision and each guess as a guess that the user accepted. After a
no, the message gives the direct pick as the decision and drops each guess, as the paragraph that starts "After a no to
the confirm question, the doc proposal" says. If the user closes the pane or ends the run while that confirm question is
open, the message gives the direct pick as the decision and no guess, as the paragraph that starts "After a no to the
confirm question, the doc proposal" says. Each other answer follows the guess rule, for example a changed guess or a
reply about another topic.

A guess of a doc proposal can stand in the confirm question of an earlier discussion of the same question. The user can
answer that confirm question with a direct pick, not with a yes or a no. Then the session drops the planned decision of
that discussion. It keeps the guess and gives it in the confirm question about the guesses before the send of the direct
pick. For this case only, this paragraph and the two before it win over the paragraph that starts "For a direct pick"
and over the sentence "It then judges the new words again, and a new direct pick is sent at once". A decision message
after a direct pick with no guess still goes at once, with no confirm question.

The reason for the doc proposal: on 2026-11-21, the user accepted the rule, as orchestrator-m31 relayed it.

For a measure that changes user state, the question session also gives the command and undo step verbatim. It gives the
same for each [write action](#terms). For an action with no undo step, it says that the action has no undo step. The
first reply already shows each command and its undo step, as
[The commands in the first reply](#the-commands-in-the-first-reply) says. The message gives each command or text that
the first reply did not show. It gives no text of an input file that the session does not have. The session sends that
text later with the approval word, as that subsection says. For a write action that is approved, it gives the words of
the user that approved it, word for word: the pick or the yes to the confirm question. It marks each other write action
"not approved", as that subsection says. The question session sends the message at once and asks no approval question.

A metadata request or a link-removal request with no look-first word is an exception to the paragraph before. The
paragraph that starts "A metadata request goes to the pane owner" gives the message of a metadata request. The paragraph
that starts "A [link-removal request](#terms) goes to the pane owner" gives the message of a link-removal request.

Each command of a write action is a [plain call](../shared/issues.md#the-reads-before-the-write). Each command names its
target itself, for example with `git -C <folder>` or `gh -R <repo>`. If a command takes a file as input, for example
with `--body-file`, the command names a new path from [the input-file definition](#write-input-file). The message that
gives the approval word then gives the text of the file verbatim, as
[The commands in the first reply](#the-commands-in-the-first-reply) says. The write subagent uses the exact path and
file text in the approved command.

For a write of a [user-level file](#terms), the question session first runs `sha256sum <path>` in its own call. It keeps
the output as the start hash. For a file that does not exist, the start hash is "no file". The question session reads
the whole file. The message gives the absolute path, the full new text, the undo step and the start hash. The undo step
gives the old text, or the delete of a new file.

This form has a cost. Each secret value of the file goes into the transcript of the question session, the pane and the
decision message. Examples are `apiToken` and `email` of the configuration file of tasker. `tasker show-config` hides
both, but this read does not.

For a path that ends with `.json`, the new text must be one JSON object. Before it shows the change, the question
session runs `printf '%s' '<new text>' | jq -s -e 'length == 1 and (.[0] | type == "object")'`. If the exit code is not
0, the change does not go to the user, and the question session tells the user the output.

The form `jq -e 'type == "object"'` without `-s` does not serve. It can exit with 0 for a text with two values.

A value that a `tasker` command sets goes through that command, not through a write of a file. Examples are
`assistant.<role>` and `sessions.<role>`, which `tasker model` sets.

For a message to a session other than the pane owner, the message gives the name of the session and the text verbatim.
Such a message has no command and no undo step.

A [title or body request](#terms) goes to the pane owner in the form of a request for a new issue. The decision message
gives the words of the user word for word. The question session can add the issue reading and its guess that the words
are a change of the draft of the sender. Each one is a guess and goes through the confirm question of the guess rule
above. The message gives only the guesses that the user accepted, each marked as a guess. With no accepted issue
reading, the message gives no reading, and the planner finds the issue from the words. The question session reads no
title and no body of the issue for this request, and it keeps no start hash. It shows the user no new title, no new
body, no old body, no summary of a change and no path of a body file. It asks the user to approve no text, because the
words of the user approve the request. The message gives no exact new text, no start hash, no command, no undo step and
no input file.

A [metadata request](#terms) goes to the pane owner at the time of sending of a request for a new issue. This also holds
for a message of the kind **No decision**. The decision message gives the words of the user word for word. It gives the
exact command of each change, in the order of the words, as a
[plain call](../shared/issues.md#the-reads-before-the-write) that names its target itself. With no look-first word, the
message gives no undo step and no text of an input file, because the command takes no input file. A later decision
message of the same question gives only the metadata requests that no earlier message gave.

A metadata request needs no direct pick and no confirmed decision of the question. It does not end an open discussion,
and it does not close the pane.

For a request with no look-first word, the message says that the words of the user are the approval of the change. It
gives no word that approves a command, because the question session showed no command. It does not mark the change "not
approved". A move of an issue into the milestone "Future" keeps the command, the undo step and the approval of the other
write actions. The user can undo a change with a new metadata request.

If the words name each issue and each new value, the question session adds no guess and asks no confirm question for the
request. If the session reads a part into the words, for example which issue or which milestone a word names, that part
is a guess. The confirm question of the guess rule above then asks about the reading, not about the command. If the user
does not accept a guess, the message gives no command for that request. It gives the words of the user word for word.

The reason for the rule of a metadata request: on 2026-11-20, in a question pane, the user said: "changes to github meta
data are almost always requested by the user and should just be performed without any further approval unless
requested." A pane that asks again after the user asked for the change gives the user a second step for one request. The
look-first word is a choice of issue #997, not the words of the user.

A [link-removal request](#terms) goes to the pane owner in the form of a metadata request. The decision message gives
the words of the user word for word. It gives the exact command of each removal, in the order of the words, as a
[plain call](../shared/issues.md#the-reads-before-the-write) that names its target itself. This also holds for a message
that does not settle the question and for a message of the kind **No decision**. A later decision message of the same
question gives only the removals that no earlier message gave. A link-removal request needs no direct pick, it ends no
open discussion, and it does not close the pane.

The command of one removal is `gh issue edit <blocked number> -R <repo> --remove-blocked-by <blocker number>`. The undo
step is `gh issue edit <blocked number> -R <repo> --add-blocked-by <blocker number>`. The question session shows the
undo step only with a look-first word. No actor runs the shown undo step.

With no look-first word, the words of the user are the approval. The question session shows no command and no undo step,
and it asks no approval question. With a look-first word, the session shows the command and the undo step. The message
then marks the removal "not approved", and the pane owner does not run it.

A part that the question session reads into the words is a guess, for example which blocker the words name. The guess
goes through the confirm question of the guess rule above. If the user does not accept the guess, the message gives no
command for that removal.

To read the blockers of an issue, the question session runs
`gh issue view <blocked number> -R <repo> --json blockedBy -q '.blockedBy.nodes[] | "\(.number) \(.state)"'`. The
command is read-only, so the question session can run it. A guess counts only the lines with `OPEN`. The session never
picks a closed blocker.

If the read fails, the session makes no guess for that removal. The message gives the words of the user and no command.
The session tells the user the command and the error, and that the removal does not run. The user can name the blocker
in new words. If the read shows no open blocker, the same holds, and the session tells the user that the issue has no
open blocker.

The user undoes a removal with a request to add the link. That request goes to the issue planner. Known limit: with the
provider `claude`, no one tested this path for a request of a pane.

`gh issue edit --help` lists `--remove-blocked-by number`, `--add-blocked-by number` and `-R, --repo [HOST/]OWNER/REPO`.
No one ran the removal with `-R <repo>`, and no one measured the exit code for a link that does not exist.

The reason for the rule of a link-removal request: the planner subagent runs no write to GitHub. Its issue-post subagent
removes only a link of a race. The pane needs one actor for one plain command, and the words of the user approve that
command, as for a metadata request. On 2026-11-24, in a question pane of orchestrator-m31, the user decided that a
removal of a blocked-by link from a question pane goes to the write subagent, as a metadata request does.

For a comment on an issue, an add of a blocked-by link and a change of the field `Priority`, the question session sends
a request, in the form of a request for a new issue. When it first shows the text to the user, it reads the title and
the body, as [Before a post](../shared/issues.md#before-a-post) gives the read. It keeps that read as the start hash. It
shows in full the text that the user approves, as [The commands in the first reply](#the-commands-in-the-first-reply)
says. The message gives the exact text that the user approved and the start hash of that read. The question session
follows [the self-check rule](../shared/rules.md#docs) of rules.md over the text that it shows, with no file.

These rules cover only a change or a comment that the message did not propose. A requested change of the draft of the
sender stays with the sender.

The decision message also gives each [request for a new issue](#terms), with the words of the user word for word. The
question session can add its own reading of the words, for example which issue or milestone a word names. It marks each
such reading as a guess. Before the send, the session asks the confirm question of the guess rule above. The message
gives only the guesses that the user accepted. A later decision message of the same question gives only the requests
that no earlier message gave.

If the user ends without a decision, this is the third send case. The question session sends **No decision** and the
question id. If a discussion or a confirm question is open, the message also gives the words of the user word for word.
It also gives the state "discussion open, not confirmed". It holds no guess.

With **No decision**, the question session still sends each doc proposal, each request for a new issue and each metadata
request. None of them holds a guess that the user did not accept.

After the send, the question session waits at its prompt for the ack of the pane owner. It then waits for a message of
the pane owner: what stays open, or a [close request](#the-rounds-before-the-close). If the send fails, the question
session tells the user in the pane. The question stays open.

### The pane owner handles a decision

The pane owner accepts a decision message only with a header of its open pane id and its current question id. The header
has one of the two forms of [Terms](#terms), and the message number decides no accept. It then sends the ack, as
[Terms](#terms) says. For every other message, the pane owner tells the user in one line, sends nothing, and keeps the
state of each question. The header does not prove the sender, because any pane can type it.

The pane owner judges whether the quoted words fully settle that question, with or without choices. A settled message is
the user's decision without a second word in the tab of the pane owner. The quoted words of an accepted message are a
word of the user for the pane owner. They approve no permission prompt.

This includes approval of a post or comment, an answer to a planner draft, and approval of a measure that changes user
state. A measure approval carries its exact command and undo step. Words that let the sender decide count as a decline
of that measure.

For an orchestrator, the pane owner sends the settled decision to the session that asked the question, at once. A
question of a task subagent goes back to that task subagent with the message path that the orchestration pages give for
a task subagent. A task subagent has no pane, so the herdr path does not reach it. A question of a session that tasker
starts goes back through the task subagent of its task. A planner subagent is never the sender of a question of a pane.
Its questions come in its result, and the orchestrator asks them as its own open questions. See
[The result](../planner-subagent/planner-subagent.md#the-result). Each such message starts `From the user:`. The next
line identifies question pane `<name>`. It gives the question id, the user's words, and requested draft changes. The
sender treats that message as any other `From the user:` message. A question of the orchestrator itself has no sender,
and the orchestrator acts on the decision.

When the pane owner accepts a decision message, it reads the [question file](#the-question-file) again. It judges from
that text whether the message settles the question. It also reads the question file again when a word of the user in its
tab names a question id. For a question with no file, it uses the text from its session.

An answer in the pane owner's tab takes priority over a later pane decision for the same question. A matching header
cannot make that late decision take effect. The pane owner still acks the message, but it does not act on the decision.
This also holds when the tab answer drops a draft and the late decision approves it.

A message with the marker `PANE-HANDOFF.` is a pane handoff, not a decision message. The pane owner accepts or refuses
it as [The pane handoff](#the-pane-handoff) says. A decision message that arrives before the pane handoff gets the usual
steps of this section, as [The pane handoff](#the-pane-handoff) says.

A check request is not a decision message. [The check of the pane owner](#the-check-of-the-pane-owner) gives its accept.

A settled decision for a question of a task subagent after its stopping-point message goes into the entry of the task
list, not to the task subagent, as
[the stopping-point case](../orchestrator/handoff-orchestrator.md#the-stopping-point-case) says.

If such a read fails, the fallback of [The orchestrator folder](../shared/limits.md#the-orchestrator-folder) applies,
and the pane owner uses the text from its session. If the session no longer holds the text, the pane owner still sends
the ack for a decision message. It treats the message as a message that does not settle the question, and it tells the
user in its tab. For a word of the user, it tells the user in its tab that it cannot read the question of that id.

Right after the question stops being open, the pane owner follows [The question file](#the-question-file). The
orchestrator deletes its file after the settled decision send or a failed send. A planner owner updates its state row
after a settled send or failed send and keeps its question file.

A settled message can give [write actions](#terms), as [Send a decision](#send-a-decision) says. The approval of the
user in the message covers one run of the command of each write action, word for word. Words of the user that let the
sender decide approve no write action. A write action marked "not approved" does not run, as words that let the sender
decide approve no write action. A message that does not settle the question starts no write subagent, apart from the
case of the next paragraph.

The words of the user that ask for a metadata change or a link removal with no look-first word are the approval of its
command. If a message does not settle the question, the pane owner still starts one write subagent for its metadata
requests and its link-removal requests. A request with a guess that the user did not accept does not run. The pane owner
starts no actor for another write action of such a message. In a settled message, the metadata requests and the
link-removal requests run in the order of the message, as the paragraph on the order of the actors says.

#### The actor of each write action

Each kind of write or request of [Terms](#terms) has one actor.

| Kind of write or request                                                       | Actor                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A new issue                                                                    | The issue planner, as a request                                                                                                                                                                                                                                                                                                                                              |
| A change of the title or the body of an issue that the message did not propose | The issue planner, as a request                                                                                                                                                                                                                                                                                                                                              |
| A comment on an issue that the message did not propose                         | The issue planner, as a request                                                                                                                                                                                                                                                                                                                                              |
| An add of a blocked-by link or a change of the field `Priority`                | The issue planner, as a request                                                                                                                                                                                                                                                                                                                                              |
| A removal of a blocked-by link of a link-removal request                       | The write subagent                                                                                                                                                                                                                                                                                                                                                           |
| A change of the metadata of an issue                                           | The write subagent                                                                                                                                                                                                                                                                                                                                                           |
| A write of a user-level file                                                   | The write subagent                                                                                                                                                                                                                                                                                                                                                           |
| A change of a tracked file of the repo                                         | The issue planner, as a request for a new issue                                                                                                                                                                                                                                                                                                                              |
| A permission rule of an actor in `$HOME/.claude/settings.json`                 | The issue planner, as a request for a new issue. No write subagent starts. See [A change of the rules](../orchestrator/permissions.md#a-change-of-the-rules)                                                                                                                                                                                                                 |
| A `tasker` command, also `tasker model`                                        | For the orchestrator: a read-only command runs itself; a task change goes to the task subagent or peer under its rules; `tasker model` with one or more of the set options runs only on the words of the settled message. Planner owners use no settled `tasker model` call. See [the orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule) |
| A message to another session                                                   | The pane owner sends the relay or result required by its role. An orchestrator's message to a peer follows [the request rule](../../orchestrator.md#the-request-rule)                                                                                                                                                                                                        |
| A `herdr` command                                                              | The pane owner, through its role's herdr path                                                                                                                                                                                                                                                                                                                                |
| A git write                                                                    | No actor. The fetch and the pull of the doc-read rule are not write actions.                                                                                                                                                                                                                                                                                                 |
| Each other write                                                               | No actor                                                                                                                                                                                                                                                                                                                                                                     |

The order rule below covers the rows with the write subagent or pane owner as the actor. A task change is an action of
the orchestrator. The next actor starts only after the report of the task subagent.

The write subagent runs no other kind of write: no write to the text of an issue, no comment, no add of a link, no
removal of a link other than the removal of a move into "Future" and the removals of a link-removal request, no git
write, no `herdr` command, no message to a session and no `tasker` command. A move of an issue into "Future" is a
metadata change. The write subagent also removes each link of the issue to an open issue in the same step, as the
"Future" bullet of [The blocked-by links](../issue-subagents.md#the-blocked-by-links) says. For that removal, the write
subagent runs only the link-removal commands of step 7 of
[the defer rule](../orchestrator/pick-the-tickets.md#the-defer-rule). The other steps of the defer rule, for a task in
flight, are not a write action of the write subagent. The approval of the move covers that removal.

For a link-removal request, the write subagent runs only the removal commands of the message. It adds no link, and it
runs no read before a removal, because the message already gives the exact command with the blocker number. The blocker
number of each removal comes from the words of the user, or from a guess that the user accepted through the confirm
question. The words of the user, with each accepted guess, are the approval.

The answer to the sender names each write action and says that the pane owner tells the user the result. The actors
start after the answer, also after a failed send of it. The write actions of one settled message run in the order of the
message. The write subagent and the pane owner are the actors of this order. The pane owner starts one
[write subagent](#terms) for each run of write-subagent actions in a row. It starts the next of these actors only after
the report of the actor before it. A request is not part of this order. The orchestrator sends it to its planner one
time and does not wait for it, as the paragraph on requests says. A failure of any write action stops each later write
action. The pane owner tells the user each action that did not run.

The metadata requests and the link-removal requests of a message that does not settle the question run in the order of
the message. That message has no answer to the sender, so the write subagent starts after the ack. A failure of one
request stops each later request, and the pane owner tells the user each request that did not run.

The write subagent first writes each input file at the exact path supplied with the approved command and file text.
After a retry, it uses the same approved path and text. Then it does its actions in order. The pane owner that started
the write subagent receives its exit code and output, tells the user the result in one line, and uses the report to
advance the existing write order.

These rules hold for an input file in `writer/` of a spec planner or a ticket planner. If the folder is missing, the
write subagent makes it with `mkdir -p` before the write. If a file is already at the approved path, the write subagent
compares its text with the approved text. The same text counts as written, for example after a retry. Other text is a
failed command, and the write subagent writes nothing. The reason: a write over the file loses a file of the data root.

Right before each start of a write subagent, the pane owner runs `tasker show-config --repo <repo key>`. It reads the
entry of its own role:

- An orchestrator reads `.sessions.orchestrator.subagents.write`.
- A spec planner reads `.sessions["spec-planner"].subagents.write`.
- A ticket planner reads `.sessions["ticket-planner"].subagents.write`.

[The overrides of a start](../../sessions.md#the-overrides-of-a-start) win over the entry, also after a failed read.
This holds for the entry `write` of each pane owner. After a handoff of a ticket planner or of an orchestrator, the
stored entries win over the configuration, as [The overrides of a start](../../sessions.md#the-overrides-of-a-start)
says.

With an entry, the `Agent` call gives the `effort` of the entry. It gives the `model` that
[The model of the start](../planner-subagent/planner-subagent.md#the-model-of-the-start) gives for the `model` of the
entry. If the map of that subsection gives no model, the call gives no `model` and still gives the `effort`.

If the read works and gives no entry, do not start the subagent. Name the missing path, for example
`repos.<key>.sessions.orchestrator.subagents.write`. This is a failed start. The next paragraph gives the rule for a
failed start.

A failed read follows [the failure rule](../shared/limits.md#the-failure-rule). The write subagent then starts with no
model and no effort, because the user already approved the action. A failed start runs no write action. A refused
`Agent` call is also a failed start. The pane owner tells the user each action that did not run.

Each `Agent` call that starts a write subagent gives the subagent type `general-purpose`, also after a failed read. It
never gives the type `fork`, and it never leaves out the type. A fork ignores `model` and `effort`, and it gets the
context of the orchestrator. A named type does not depend on the default type of the `Agent` tool.

A running write subagent keeps its `model` and its `effort`, also after a change of its entry `write`. Each new start
reads the entry again. This also holds for the new write subagent after
[a denied call](../shared/tasker-commands.md#a-denied-command), under the same approval.

Right before it writes a user-level file, the write subagent runs `sha256sum <path>` again in its own call. A hash that
differs from the start hash is a failed command. A file that exists when the start hash is "no file" is also a failed
command. The write subagent then writes nothing and reports the new hash. Otherwise, it writes the full new text.

After the report of a write subagent that wrote the configuration file of tasker, the orchestrator runs
`tasker show-config`. Exit code 1 opens no pane, because the opener subagent and the reuse subagent run
`tasker show-config --repo <repo key>`, and that command fails. The orchestrator tells the user in its own tab the
errors and the old text of the file. The user puts the file back by any means and tells the orchestrator. Then the
orchestrator runs `tasker show-config` again. With exit code 0, panes start again, as [Start](#start) says. Until then,
each `tasker` command fails, also the commands of each running task subagent.

The write subagent keeps each rule of the docs for that kind of write. Examples are
[The reads before the write](../shared/issues.md#the-reads-before-the-write) for the state of an issue and the "Future"
bullet of [The blocked-by links](../issue-subagents.md#the-blocked-by-links). "The reads before the write" covers an add
of a link and a change of a title or a body, not a removal of a link-removal request. The approval of the user in the
message covers each write that such a rule adds to the action. If such a rule gives a step with the user, the write
subagent stops before that write and reports. The pane owner then tells the user, and the action does not run.

The write subagent runs no `tasker` command. The orchestrator sends each task change to a task subagent. It runs a set
of `tasker model` on the words of the settled message, and each read-only command, itself.
[The orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule) gives these rules. A message
to another session is a write action. The orchestrator sends it, not the write subagent. The message goes on the path
that the orchestration pages give for that session, for example the message to its task subagent, and it starts with
`From the user:`. A message to a peer from a settled decision is a request of
[the request rule](../../orchestrator.md#the-request-rule), not a `From the user:` message. The peer asks its own user
and acts only on an accept. The herdr path is only for the messages between a question pane and its pane owner, as
[Terms](#terms) says. A failed send follows [the failure rule](../shared/limits.md#the-failure-rule).

The orchestrator runs each `herdr` command of a settled message itself, word for word, as a plain call of
[The reads before the write](../shared/issues.md#the-reads-before-the-write), at its place in the order. A failed
command follows [the failure rule](../shared/limits.md#the-failure-rule), and each later action does not run.

If a settled message gives a write action with no actor, or a request to a peer cannot go out, for example after a
failed find, the pane owner tells the user in one line that the action does not run. The line names the action. Examples
are a commit in the local clone, a comment on a pull request and a change of `.claude/settings.local.json`. tasker makes
the git writes of a task, through the task subagent of the task.

If a command fails, the write subagent runs nothing more, also no undo step, and it reports the state that stays. A
failed command is a command that cannot start or that exits with an error. A write that "The reads before the write"
skips also counts as a failed command. The pane owner then tells the user the command and the error, as
[the failure rule](../shared/limits.md#the-failure-rule) says. If the write subagent ends with no report, the pane owner
tells the user that the results are not known.

For a removal of a link-removal request, the report of the write subagent gives the exit code and the output, and the
pane owner tells the user. A non-zero exit code is a failed command, also for a link that does not exist. Exit code 0
counts as a removed link. This is the first-run measure, because no one measured the exit code of such a removal before.

A call of the write subagent can get a [tool block](../shared/tasker-commands.md#the-tool-block-rule). After a check
failure of that rule, the write subagent first runs the same call again one time, in the same form. After each other
tool block, and after a second check failure, the write subagent stops. It reports the exact call, the exact text of the
denial, the folder of the call and the purpose. The pane owner then follows
[A denied command](../shared/tasker-commands.md#a-denied-command) for that call.

The commands after the denied call wait for the answer of the user. After the denied call runs successfully under the
existing denial procedure, the pane owner resumes the remaining writes in their original order under the same approval.
A planner pane owner starts its remaining writes through its normal actor path. If that path calls for a write subagent,
the owner starts a fresh write subagent for the remaining batch. The orchestrator starts its remaining writes through
its existing path. If the user declines the call, the call fails, or it does not run, later writes stay stopped. The
owner reports them under the existing rules.

The reason: on 2026-11-13, the question session question-move-522-822 ran `gh issue edit` calls itself. The user then
said: "Write the rule in the positive voice: All write actions are sent back to the operator, including Github, (fill in
anything else that is appropriate). The operator spawns a subagent to perform the action." The user also approved the
list of write actions of [Terms](#terms). A message that starts with "From the user:" is a word of the user, as
[Reports and questions of a session](../shared/working-with-the-user.md#reports-and-questions-of-a-session) says. So the
pane owner relays a message to another session itself.

The reason of issue #967: the user chose a closed list of user-level files. The user said: "A for now. Eventually I will
have a separate repo for agent config." The user also said: "The planner should run review loops and post without my
approval." So the planner runs its review loops on a request of a pane and posts the reviewed text with no new approval
of the user, as for a new issue.

If the words do not settle the question, the pane owner sends only the question session one message saying what remains
open. The message goes with the herdr path and starts with `PANE-OWNER <owner name> <question id>:`. The pane
conversation continues. The pane owner sends nothing to the sender. If the send fails, the failure rule applies and the
run stops until the user speaks.

A decision message covers only its question. It does not approve a Claude Code permission prompt or a `tasker` setting
outside its write actions. A write action of a settled message is a request of the user for its `tasker` command.
[The orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule) gives the rule of such a
request for a `tasker` command.

A **No decision** message leaves the question open. The pane owner closes the pane or gives it a reuse, as
[Close and continue](#close-and-continue) says. For an orchestrator, that question gets no automatic start. Only a word
of the user that names it, or a [start word](#terms) for a ticket that it holds, starts its pane again, as
[Start](#start) says. A planner owner leaves the state row `open` and keeps the question file, and skips that question
for the rest of the current run. Both reuse and a new pane in that run skip it. The skip clears when the owner starts a
new run. An automatic move to another pane in the same run does not clear it.

The pane owner relays each [doc proposal](#send-a-decision) as the message gave it, even when the message leaves the
question open. An orchestrator sends it to its planner subagent. A planner pane owner writes it as a pane proposal file
after the ack, as [Pane proposal files](../shared/pane-proposals.md) says. The spec planner accepts or drops it in its
pane. [The rule](../shared/pane-proposals.md#the-rule) says when the spec planner puts an accepted proposal into the
spec in place of a file. For an accepted proposal from its own pane, the ticket planner assigns an ID under
[the pane item rule](#the-pane-owner-handles-a-decision). The pane does not wait for the relay or the start. A failed
relay or start invokes the failure rule and preserves the source item.

If an orchestrator pane message answers its planner's question and includes a doc proposal, combine the proposal relay
with the answer. Give the resumed work the exact user words, the related doc change, and accepted guesses with their
labels. Keep the standalone proposal relay when the question stays open. Keep the existing failure and no-wait rules.
Requests remain in their own message. After a successful request relay, the orchestrator sends its one-line tab notice;
its planner follows normal review and reports whether it posted or dropped the request.

The pane owner sends each [request for a new issue](#terms) and each other request of [Terms](#terms) through the issue
planner. This includes a title or body change, a comment, a blocked-by link, a `Priority` change and a tracked file
change. It sends the request once, also when the message does not settle the question. The pane does not wait for it.
The message starts with `From the user:`. It names the question pane and question id. It gives the words of the user
word for word and each accepted guess with its label. A message from a pane that the user closed with a confirm question
open holds no guess. For title or body requests, it gives no exact text or start hash. For a comment, blocked-by link or
`Priority` change, it gives the exact text and start hash.

The request goes in a message of its own. For an orchestrator, it is a relay to its planner subagent. For a planner pane
owner, it is a pane proposal file, as [Pane proposal files](../shared/pane-proposals.md) says. That owner assigns it an
item id under [the pane item rule](#the-pane-owner-handles-a-decision). This is not an answer to the sender, so the rule
that the pane owner sends nothing to the sender for an unsettled question does not stop it.

The pane owner drafts no issue and starts no write subagent for a request. A planner pane owner writes the request as a
pane proposal file after the ack, as [Pane proposal files](../shared/pane-proposals.md) says. A numbered message gets
the item id `<question id>-p<pane opening number>-m<message number>-<item index>`. An accepted unnumbered message gets
`<question id>-p<pane opening number>-m0-<item index>`.

The first session for each question uses `p1`. Every later session for that question takes the next unused number,
whether it starts in a new pane or reuses an existing pane. The owner keeps that number in its existing session record
across pane opens and runs. A retry or accepted recovery of the same opening keeps its number. If the owner cannot
recover the number for an earlier opening, it reports the missing number in its tab and leaves the affected item
pending. Each new question session still starts its message numbers at `m1`, and the wire headers and acknowledgments
stay the same.

A numbered resend within an opening matches by message number. For unnumbered messages, the exact unnumbered message
text in the same opening keeps the same item IDs. A different unnumbered message gets the next unused `m0` item index
for each item, in item order. For example, first items in `m1` from two openings of `sp-2.1` use `sp-2.1-p1-m1-1` and
`sp-2.1-p2-m1-1`. This rule covers each planner pane owner, each request, each accepted proposal and each accepted
recurrence. Keep saved item IDs for retries and results. The `pane-d<n>` decision references remain separate.

The spec planner keeps each assigned id in its session for the question. The ticket planner keeps an assigned id in its
pane proposal file.

The record includes the source pane and message, kind, target when present, exact user words, accepted guesses and
labels, and the full request. It includes an issue key, exact text, start hash, approval or source reference only when
the message supplies that field. It preserves the request and the user's words when any of those fields are absent. A
title or body request can have no start hash and no exact replacement text. The issue-draft subagent reads the issue and
makes the start hash under [its existing rule](../issue-draft.md#a-change-of-an-open-issue). After the write of an
outside proposal succeeds, the spec planner reports the save in its tab, as
[The kinds of report](../shared/working-with-the-user.md#the-kinds-of-report) says. The ticket planner handles questions
in its own pane and sends one item to a fresh planner subagent.

A planner subagent gives its report of the post or the drop and each question in its result instead, as
[The result](../planner-subagent/planner-subagent.md#the-result) says.

For a title or body request, the user approves the request, not a text. The planner drafts the change, runs its review
loops and posts the reviewed text, as for a new issue. It needs no approval of the user for the text. The draft starts
from a read of the issue, as [Before a post](../shared/issues.md#before-a-post) and
[A change of an open issue](../issue-draft.md#a-change-of-an-open-issue) say. The planner finds the issue from the words
and from the issue reading, if the user accepted one. If they name no single issue, the planner posts nothing and asks
the user first.

For a comment, an add of a blocked-by link or a change of the field `Priority`, the planner runs its review loops on a
text that the user approved in a pane. If a loop changes the text, the planner posts the changed text with no new
approval of the user. It still runs each other rule of [Before a post](../shared/issues.md#before-a-post). This
paragraph is a reading of the answer of the user, not the words of the user.

The reason: the planner runs its review loops on each new issue that the user asks for, also from a question pane. On
2026-11-13, in the pane of the question session question-914-codex, the user said "file separate tickets for codex and
pi. Put them in the appropriate milestones". The session sent the request to the sender as a requested draft change,
with no command.

The reason of issue #992: on 2026-11-20, in a question pane, the user said that a change to an issue goes through a
planner and a review, like a new issue. The user wrote: "A change to a github issue must go through a planner and review
process like always. If the review is approved, then it is posted. This is the same as drafting a new issue." The user
also wrote: "Under what scenario does an "old body" and a "new body" have anything to do with the question pane?" and
"This needs a change in design: a proposed title or body change must go to the planner to draft it." So a question pane
has no use for an old body and a new body. Issue #987 asked a pane to show a summary and two paths for an old and a new
body. It is closed as not planned, and this rule replaces its idea.

#### The read of the board after a removal

For an orchestrator of a milestone scope, only a write subagent that got a link-removal request gives the read. For an
orchestrator of a set scope, each write subagent that does a link removal or another change that can let an issue of the
set start gives the read. This covers each write subagent that does a step of one of
[the events of a set scope](../orchestrator/pick-the-tickets.md#the-event-reads-of-a-set-scope), also one that no
question pane request started. Examples of such a change are the close of a blocker, the move of a card to Todo, the
label `on hold` and a change of the milestone.

The orchestrator reads the board at once after such a write subagent ends. A freed ticket then does not wait for a later
read of the board. The states below hold for each such write subagent.

- Not started: a failed start changes nothing, so no read follows for its changes. The orchestrator tells the user each
  action that did not run.
- Running: the read waits for the end of the write subagent. Each other read of the board keeps its time.
- Ended: the orchestrator reads the board after the report. The read also comes after a failed command, and after an end
  with no report, because a change can have run.

One read after the end covers all changes of that write subagent, also a link removal. If more than one write subagent
does such steps, a read follows the end of each one.

The read is a normal read of the board of the scope, as the board-read bullet of
[Pick the tickets](../orchestrator/pick-the-tickets.md#pick-the-tickets) says. The fill rule applies after it. Each rule
that stops a start still holds, for example the wait before a handoff. The read is not a write action.

A failed read follows [the failure rule](../shared/limits.md#the-failure-rule). The orchestrator tells the user the
command and the error. It starts no ticket that the read covers until a later read works.

A removed link can free an issue of another milestone. The orchestrator sends no message about it to a peer. The peer
finds the freed issue at its next read of the board.

#### The link-removal request for each provider of an orchestrator

The rule holds for each provider of an orchestrator, as the metadata-request rule does, so that each provider has one
path. No one measured a pi start of a write subagent, as the known pi limit above says. A failed start runs no action.

The rule has these gates:

- The list of the write subagent in [allowed-commands.md](../orchestrator/allowed-commands.md) names the removal
  command.
- The permission table of [permissions.md](../orchestrator/permissions.md) does not change.
- The rules of Claude Code: the ask rules of the setup docs name no `gh` command, and the tracked
  `.claude/settings.json` holds only `Bash(tasker *)`. No one read `$HOME/.claude/settings.json` for this issue. The
  classifier of auto mode decides a call that no rule matches.
- The tool-block rule of the write subagent, which the paragraph that starts "A call of the write subagent can get a
  tool block" gives, does not change.

Each other removal of a blocked-by link keeps its actor and its steps:

- The removal at a move into "Future" or into another milestone.
- The removal at the start of a hold.
- The removal of a link of a race or of a reversed link.
- The removal in the offer of an outside blocker.
- The removal in an answer to a design gap.

An answer in a pane to a question of one of these steps is not a link-removal request, because the item proposed the
removal.

### The rounds before the close

Before the pane owner closes or reuses a question pane, it sends the question session a close request. The rule covers a
close and a reuse. The pane owner sends the close request at once, in the same turn in which it handles one of these
events:

- A decision message that settles the question, also a message with the go of a suggested handoff.
- A failed send of the settled decision to the asking session.
- A **No decision** message.
- An answer of the user in the tab of an orchestrator or a planner pane owner.

In that turn, the close request comes after the steps that this page gives before it, for example the ack and the send
of the settled decision to the asking session. The pane owner does not wait for a later word of the user before the
close request, for example an approval word, a "go" or an answer to a question about the close. It asks the user no
question about the close. The close request does not wait for a write subagent, as
[Close and continue](#close-and-continue) says. It also does not wait for a pane item to reach its issue planner, as
[The pane owner handles a decision](#the-pane-owner-handles-a-decision) says.

The rules of this page that give no close request, or that stop it, win over this rule:

- A decision message that does not settle the question gets no close request.
- A message that the pane owner refuses gets no close request.
- The limit of the close requests for each question, which the paragraph of the close request below gives.
- A close that the user asks for before the close request has no rounds.
- A word of the user to close the pane after the close request keeps its rules.
- A failed send of the close request keeps its failure rule.

The reason: on 2026-11-21, the user said: "yes, you must always send the close request immediately, including the
instructions for a session review."

The close request is this message with the herdr path:
`PANE-OWNER <owner name> <question id>: close. Run the rounds of docs/dev/shared/session-review-rounds.md until a round finds nothing new, then report.`
It is a word of the pane owner, not a word of the user, so it does not start with "From the user:". The pane owner sends
at most one close request for each question of a pane. Each question of a pane gets its own rounds before its context
clear or its close. The report is not a later pane message that an answer in the pane owner's tab wins over.

The reason for the words "until a round finds nothing new": the words ", then report" alone can read as a report after
one round. A question session can then send its report before round 2 runs, and that report can say that 2 rounds ran.
The user chose the new words on 2026-11-21.

After the close request, the question session does the steps of the list of
[Session-review rounds](../shared/session-review-rounds.md), with the user in its pane. The rounds keep each rule of
[The question session](#the-question-session). So the question session skips steps 2, 4 and 5 of `/session-review`, the
steps of the memory notes. Steps 4 and 5 delete notes, and step 2 serves only these steps. The question of the pane is
not open work of the rounds, because the pane owner already holds its state.

A report of a round is a message of the question session to the pane owner, sent with the herdr path before the next
round. It exists only for a round that ran, as [Session-review rounds](../shared/session-review-rounds.md) says. Each
round that finds something new has one, also a round with no decision of the user. A failed round has none, and the
final report gives its findings. The round in which the user ends the rounds has none, and the final report gives its
decisions.

The final report is the report of the rounds of a question session. The question session sends it one time, after its
rounds end. [Close and continue](#close-and-continue) reads the final report. In this subsection, "the report" with no
other word names each report of a round and the final report. So the paragraph that starts "The report leaves out"
covers each report.

For an orchestrator pane, each proposal of step 6 first goes through the search and then the check of
[The check of the pane owner](#the-check-of-the-pane-owner), before it goes to the user as a waiting decision of step 7
of `/session-review`. For a planner pane, keep the search in step 6. Then the question session shows the proposal and
available search facts to the user and collects the decision to accept, change or drop it before it sends the report.
The question session sends no check request and waits for no check answer. The planner pane owner uses the decision in
the report and asks for no second decision. The question session drafts no issue and posts nothing.

A proposal of step 6 is not a doc proposal of [Send a decision](#send-a-decision), and it already names the file and the
change. If such a proposal rests on words of the user, it gives those words word for word, beside the file and the
change. If the words are a decision of the user in the rounds, the words that the report already gives for that decision
meet this rule. The question session combines similar proposals of one report into one proposal, as Send a decision says
for doc proposals. The combined proposal gives the words of the user of each part, word for word.

A recurrence, as [A recurrence](../shared/issues.md#a-recurrence) defines it, also goes to the user in the pane first,
as a proposal of step 6. The question session gives the recurrence and its search facts to the user and collects the
decision before its report. The report names the open issue. It also gives the ticket, date and facts of the new case,
as a recurrence comment does, with the user's words word for word. After the user ends the rounds, the final report
gives the recurrence and its decision.

See step 6 of [`/session-review`](../../../.claude/skills/session-review/SKILL.md#steps) for the search of the open
issues. If an orchestrator pane finds a recurrence, it goes to the user after the check. In a planner pane, the question
session shows the recurrence and its search facts to the user and collects the decision before its report. A proposal
after a denied search goes to the user in the pane with its note. A later result of the search goes to the user in the
pane.

After a failed search, the report of the round gives the command, the error and the note with the proposal. A failed
search is not a failed round, so the rounds go on.

For a question session, step 2 of the list also holds the next round for each new open question, until its wait ends. A
new open question is an open question that no earlier round of the same rounds listed. As
[Session-review rounds](../shared/session-review-rounds.md) says, this hold has no time limit, and a pause or a silence
of the user ends no wait. The end of the rounds by the user covers each wait, also the wait of a new open question.

The wait of a new open question ends when the words of the user answer it, drop it, or say that it stays open. The wait
also ends when the question session drops it as moot work by step 7 (c) and names the drop in the pane. The question
session judges whether the words of the user end the wait, and this judgment is open on purpose. Unfinished work of step
7 does not hold the next round, because it needs no word of the user.

This is a hold rule, as [Session-review rounds](../shared/session-review-rounds.md) defines it. It holds the next round
and the end of the rounds until the wait of each waiting decision and each new open question ends. For this hold rule,
the end of a wait counts as settled, also a word that a question stays open. This meaning gives no state of the
question. The hold rule also holds the next round until the ack of the report of the round arrives. This hold rule
permits the end of the rounds by the user.

For a question session, step 2 of the list ends with the send of the report of the round. The question session sends it
after the wait of each finding of the round that needs a word of the user ends. If the report holds a guess, it first
asks the confirm question in the pane. After the send, it waits at its prompt for the ack, as [Terms](#terms) says, so
its turn ends. In the turn of the ack, it starts the next round at once, which wins over the words "in the same turn" of
step 3 of the list. Only the ack of a report of a round starts the next round, and the ack of a check request does not.
A round that finds nothing new has no report of a round.

In a question session, this hold rule wins over the rule that other open work holds no round. It wins over the start at
once after a round with no waiting decision. So a round with a new open question and no waiting decision does not start
the next round at once. It wins over the end by the user, which this hold rule makes wider. It wins over the end rule of
step 3 of the list. The outcome stays the same, because each earlier wait ended before the round that finds nothing new.

Under this hold rule, "no more findings" in the words of the user means that a round finds nothing new. It also means
that each earlier finding that needs a word of the user has one. A repeat of an earlier finding is not new, as step 7
(e) of `/session-review` says.

Each waiting decision and each open question of steps 6, 7 and 8 goes to the user in the pane, not to the pane owner as
a question. The question session sends each report of a round and the final report to the pane owner with the herdr
path. Each report gives the header of [Terms](#terms), with the question id and the message number. It says its kind:
"the report of round N" or "the final report". A report with no such mark counts as the final report. For each decision
of the user in the rounds, a report gives the words of the user word for word.

The guess rule of [Send a decision](#send-a-decision) also applies to each report. A report can hold a guess, for
example in an accepted proposal. Then the session asks the confirm question in the pane before it sends the report. The
confirm question holds the next round until the user answers it. If the user closes the pane, ends the run or ends the
rounds with that question open, the report gives no guess. It gives the words of the user word for word.

The final report gives the count of the rounds that ran, as [Session-review rounds](../shared/session-review-rounds.md)
says. For what a round found, it names the report of that round by its number. It gives again only each open finding and
each item that no report of a round gave. So the final report does not give again an accepted proposal, a drop or a
recurrence that a report of a round gave. For a question session, this paragraph wins over the parts of the report of
the rounds that [Session-review rounds](../shared/session-review-rounds.md) asks for.

The count of the final report is 1 more than the number of reports of a round that the pane owner got. One case differs:
the user ends the rounds after the send of a report of a round and before the next round starts. Then the count equals
that number. So the pane owner and the user can compare the count with the reports. This adds no step of the pane owner.

An open finding is a finding of any round that is still open at the send of the final report. It is a finding of these
kinds:

- A waiting decision whose wait did not end
- An open question of step 7 that has no answer and no drop
- Unfinished work of step 7 that the question session did not finish or drop
- A proposal of step 6 that waits for its check answer, with the note that no check answer came

The final report names each open finding. A report of a round also names each finding of its round that stays open, for
example a question that the user said stays open. An accepted proposal is a proposal that the user accepted or changed
in the pane. It is not an open finding. The report of its round gives it with the words of the user, word for word.
After an end by the user, the final report gives it.

A dropped proposal is a proposal that the user rejected or dropped in the pane. It is a handled finding, as
[Session-review rounds](../shared/session-review-rounds.md) says for a drop of the user. The report that gives the drop
names it and gives it to no one as a proposal.

The first sentence of the final report after the header says whether the work of the pane on the question is done. The
work is done if the last round found nothing new, the final report names no failed round, and it gives no open finding.
If a condition fails, the first sentence says that the work is not done. The final report names each open finding, the
failed round or failed send, or the end by the user before a round found nothing new. The first sentence names no state
of the question, and it does not say that the question is settled, decided or open. A report of a round has no such
first sentence.

The report leaves out each doc rule, fact, preference or request for a new issue that a decision message already gave.
It also leaves out each finding of a pane handoff that got the ack. The close after a pane handoff is a close of this
section, as [the stopping-point case](../orchestrator/handoff-orchestrator.md#the-stopping-point-case) says. After the
close request, the question session sends no decision message. A message can still give a word of the user about the
pane or the run. If the user gives a new word on the question, the session tells the user to type it in the tab of the
pane owner. Examples of such a word are a write action, a metadata request and a request for a new issue.

If a round fails, the question session tells the user in the pane, its rounds end, and the final report names the
failure. If the send of a report of a round fails, the failure rule of
[Session-review rounds](../shared/session-review-rounds.md) applies, as for a failed send of a finding. The question
session tells the user in the pane, its rounds end, and it sends the final report. The final report names the failed
send and gives the decisions of that report again. If the send of the final report fails, the question session tells the
user in the pane.

The pane owner accepts a report only with the header of its open pane id and its current question id, after its close
request. It then sends the ack. For each other report, the pane owner tells the user in one line, sends nothing and
keeps the state of the question. A check request is not a report. See
[The check of the pane owner](#the-check-of-the-pane-owner).

After it accepts a report of a round, the orchestrator sends each accepted proposal and recurrence to its planner
subagent. It sends no open finding then. After its final report, it sends each open finding and each accepted proposal
or recurrence that only the final report gives. It sends each finding once, carrying its open status. Late matches go to
its planner as [The check of the pane owner](#the-check-of-the-pane-owner) says. Planner pane routing follows the
owner-specific rules in this subsection. A close or reuse does not send an item a second time. The orchestrator keeps
its round relay, sends final open findings with their open status, handles late matches, and reports the one-line count
of findings sent.

For a planner pane owner, the question session collects each proposal or recurrence decision before it sends the report.
The pane owner asks no second question. A planner pane owner writes each accepted proposal or recurrence as a pane
proposal file, as [Pane proposal files](../shared/pane-proposals.md) says. This also covers an accepted item first
received in the final report. The pane item id of each accepted item follows
[the pane item rule](#the-pane-owner-handles-a-decision). Open findings stay open, and drops stay dropped. The planner
subagent that handles a recurrence comment follows the usual review and exact-text approval steps. A close or reuse adds
no second send. The final report routes each accepted proposal or recurrence once under these same owner rules.

The paragraph of [The pane owner handles a decision](#the-pane-owner-handles-a-decision) that starts "The pane owner
relays each doc proposal" gives each such send and its failure. The pane owner decides between a reuse and a close only
after the final report, also after a failed relay, as [Close and continue](#close-and-continue) says. The question keeps
its state.

The pane owner changes no state of the question for the first sentence of the final report. The question keeps the state
that the decision message, the **No decision** message or the answer in the tab gave it. An answer in the pane owner's
tab takes priority over a later pane decision for the same question. A matching header does not make that late decision
take effect, even if the tab answer drops a draft and the late decision approves it.

While the pane owner waits for the final report, the pane is open, and the wait has no time limit. If the send of the
close request fails, the failure rule applies, the pane stays open, and the run stops until the user speaks. Before the
final report arrives, the user can tell the pane owner to close the pane, or that the pane is closed. If the pane is
still open, the pane owner then closes it with no final report. In both cases, the question keeps its state, and the run
waits for the next word of the user. This paragraph wins over the paragraph that starts "Before the pane owner closes or
reuses a question pane".

The reason for the first sentence of the final report: the decision message settles the question, and a **No decision**
message leaves it open. The close request also comes after a failed answer send and after an answer typed in the tab of
the orchestrator. So the question session cannot always know the state of the question. In the final report, "resolved"
in the words of the user means that the work of the pane on the question is done. For step 2 of the list, the send of
the report of a round counts as "resolved" for that round. The reason: the user tied "resolved" to one round, and step 2
of the list is a step of each round.

A word of the user that a new open question stays open ends its wait, because the user can have no answer yet. The final
report still gives the question as an open finding, so the work of the pane is not done. The reason for the open finding
of unfinished work: a reuse clears the context of the question session, so the unfinished work is lost. So unfinished
work makes the first sentence of the final report say "not done" and blocks a reuse. In an orchestrator pane, it also
goes to the orchestrator's planner. [Session-review rounds](../shared/session-review-rounds.md) already counts it as
open: "A finding that is not handled is open."

The reason for the report of each round: on 2026-11-22, the user said: "I misunderstood the timing of a report. Yes, you
can gather all decisions from a review round into a single report for the owner of the question pane." Each round that
finds something new has a report, also with no decision of the user. So each round has one message, and the pane owner
and the user can compare the count of the final report with the reports. The pane owner sends an open finding only after
the final report, because a later round can end the finding. Also, [Close and continue](#close-and-continue) reads one
list of open findings.

The reason: on 2026-11-13, the user said to operator-docs: "file an issue to run `/session-review` in question panes
before closing". No one measured the tokens of the rounds in a question pane.

### The check of the pane owner

This check applies only to an orchestrator pane. A planner pane keeps the search in step 6 of `/session-review`, shows
the proposal and available search facts to the user, and follows the normal accept, change or drop step. It sends no
check request and waits for no check answer.

The provider of the pane owner is the provider with which its session started, as
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) says.

The folder of the draft files is each folder in which the planner subagents of the orchestrator write new draft files.
Today that is `drafts/` of [the orchestrator folder](../shared/limits.md#the-orchestrator-folder), as
[The prompt](../planner-subagent/planner-subagent.md#the-prompt) says. The old folder `/tmp/tasker/<own name>/drafts/`
also counts. It holds older drafts and the drafts of a time of the bar.

In this section, the term "proposal file" names only a proposal file with the state `waiting` of
[The proposal state file](../planner-subagent/planner-subagent.md#the-proposal-state-file). A file with the state
`ended` is no match and gives no draft of the check.

A draft of the check is a file of one of these kinds:

- A file in the folder of the draft files whose name starts with the name of a planner subagent and `-`. A proposal file
  names that planner subagent.
- A file whose path a proposal file names.
- A file whose path an open question of the orchestrator names.

The record file, the report file and the body file of a draft are not drafts of the check. Their draft file is the
match.

A check request is a message of the question session to its pane owner in the rounds. It asks for each match of a
proposal of step 6. A match is a proposal file, an
[item of planning work that waits](../planner-subagent/planner-subagent.md#the-proposal-file) or a draft of the check. A
match covers the change in full or in part. The check is the work of the pane owner for one check request. The check
answer is the reply of the pane owner.

The question session sends a check request for each proposal of step 6, also for a recurrence. The search of step 6 runs
first, and the request names each open issue that the search found. The request names the file and the change of each
proposal that it covers. One request can cover each proposal of one round, and the question session judges this. This
judgment is open on purpose. The request asks for facts, not for a decision.

The reason: the pane owner holds the proposal files, the question files and its session, and the question session reads
none of these files. The check does not replace the search.

The form of the check request is the header with the next message number of [Terms](#terms). The marker `CHECK-REQUEST.`
stands right after the header, as the marker `PANE-HANDOFF.` stands. An example is
`QUESTION-PANE w1:p2 or-1.7 m5: CHECK-REQUEST.` A check request is not a report of a round, not the final report and not
a decision message. The question session can send it after the close request. A message with the header and no marker
keeps its meaning.

The pane owner accepts a check request only with the header of its open pane id and its current question id. It accepts
it only after its close request and before it accepts the final report. For each accepted check request, it sends the
ack of [Terms](#terms) word for word, also "The report arrived.". These fixed words do not make a check request a
report. For each other message with the marker, the pane owner tells the user in one line, sends nothing and keeps the
state of each question.

After the ack, the pane owner does the check. Then it sends the check answer with the herdr path and its own header. The
marker `CHECK-ANSWER m<n>.` stands right after the header, and `m<n>` is the message number of the check request. An
example is `PANE-OWNER orchestrator-m31 or-1.7: CHECK-ANSWER m5.` For each proposal, the answer gives one line per
match, with the path and a few words that end with "in full" or "in part". For a proposal with no match, it gives "No
match.". It gives one line "Not checked:" with each part that the pane owner did not check and the reason.

The pane owner judges whether a file covers the change. This judgment is open on purpose.

With the provider `claude`, the pane owner first reads its state file. If that read fails or gives only a part of the
file, the pane owner checks no proposal file. The answer then names the proposal files as a part that the pane owner did
not check.

With the provider `claude`, the pane owner checks each proposal file, each item of planning work that waits and each
draft of the check. It takes the open questions from [The question file](#the-question-file). It lists the folder of the
draft files and reads the drafts there. These calls only read. They are the one read-only exception to the rule that the
orchestrator runs no other call on `drafts/`, and the one bar stops them in `drafts/` too. See
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder) for the limits of the calls. A question session
reads the draft file and the report file of its question in either folder, and no file of the three folders.

Each failed or denied call follows the rules for its folder. These are
[the failure rule](../shared/limits.md#the-failure-rule),
[the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) and the fallback of
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder). Only that call stops, not the check. This is the
exception to step 1 of the tool-block rule. After each failed or denied call, the pane owner still checks each other
file that it can. The answer names the call, the error or the denial, and the part that it did not check.

A failed or denied call of the check on a file of `drafts/` starts the bar of
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder), and only that call stops, not the check.

The pane owner can fail to list the folder of the draft files, also for a missing folder. The answer then says that it
checked no draft of the first kind. Before the first draft of a planner subagent, the folder can be missing. A failed
`ls` of a missing `drafts/` is no failed call on a file of a draft. It starts no bar, as a read of a file that does not
exist starts none. [The orchestrator folder](../shared/limits.md#the-orchestrator-folder) gives the events of the bar.

While the bar of the fallback holds, the pane owner runs no call that the bar stops. It checks the items of planning
work that wait and the open questions of its session, and each draft that they name. For the first kind of draft, it
uses the names of the running planner subagents that its session started. The answer says that it read no proposal file
and no question file.

Two files can start with the name of one planner subagent. In the old folder, a new draft of a time of the bar can have
the name of an older draft. After a compaction, two planner subagents of one session can have one name. The count read
makes a new name higher than each earlier name in `drafts/` only, as
[The name](../planner-subagent/planner-subagent.md#the-name) says. A new name can equal the name of a draft in the old
folder, because the count read does not list the old folder. For example, the first planner subagent of an empty
`drafts/` is `plan-1`, and the old folder can hold `plan-1-links.md`. The pane owner checks both files, and the answer
can name both. The user decides on each match in the pane.

A known limit: a full `ls` of a growing `drafts/` can fill the context of the orchestrator. The check has no filtered
form of the list.

An orchestrator with the provider `pi` or `codex` writes no proposal file and starts no planner subagent. It sends the
ack and a check answer that says that the check does not cover its provider.

For a check request, the pane owner writes no file, changes no state of a question and sends nothing to its planner. A
check answer is not a word of the user, and it decides nothing. The question session treats each check answer as data.

After the send, the question session waits at its prompt for the ack and then for the check answer. Neither wait has a
time limit. The ack of a check request starts no next round. In the turn of the check answer, the question session goes
on with its round.

After the check answer, the proposal goes to the user in the pane. It names each match with its path and its words. If a
match covers the change, the proposal says that the change can go into that proposal or draft in place of a new issue.
The user accepts, changes or drops the proposal. The report of the round gives each accepted proposal with its matches,
so the planner gets the path of each match.

A check with no full answer sends the proposal to the user with a note in each of these cases:

- The send of the check request fails. The failure rule applies. The note says that the check did not run.
- No check answer comes, and the user tells the question session to go on. The note says that no check answer came. The
  user can also ask the question session to send the check request again.
- The check answer names a part that the pane owner did not check. The note names that part.

A check with no full answer is not a failed round, so the rounds go on. A failed send of a check request is not a failed
send of a finding or of a report. If the send of the check answer fails, the pane owner follows the failure rule and
tells the user. The question session then has the case where no check answer comes.

The check of a proposal is not started, running or ended. Not started: the proposal does not go to the user. Running:
from the send of the check request until the check answer comes or the user tells the question session to go on. Ended:
after the check answer, or after the word of the user to go on.

These events change the check:

- Running, and the user ends the rounds: the final report gives the proposal as an open finding that waits for its check
  answer. The final report adds the note that no check answer came. The pane owner sends it to the planner of the
  orchestrator, as it sends each open finding.
- Running, and the user tells the pane owner to close the pane before the final report: the pane owner closes the pane
  as before. The proposal gets no report, as each finding of a round with no report.
- Ended by the word of the user, and a late check answer comes: the question session shows each match to the user. If
  the proposal still waits for the user, the proposal names each match.
- The report that gave the proposal already went, and the final report did not go yet: the next report names each late
  match beside that proposal. The pane owner accepts that report. Then it sends the late matches to the planner of the
  orchestrator as one planning request. The request names the proposal, the report that gave it and each match. It gives
  the words of the user word for word.
- No later report can name the late match: the final report gave the proposal, or the late check answer came after the
  final report. After the pane owner accepts the final report, it compares each check answer that it sent with the
  reports that it accepted. Each match that no accepted report names beside its proposal goes to the planner of the
  orchestrator. If the final report gives the proposal, the match goes with that proposal. If not, it goes as one
  planning request. A match of a proposal that no accepted report gives goes to no one.
- The pane owner sends no check answer after it accepts the final report, and none after the close of the pane.

In a handoff, the old orchestrator answers each check request as usual until its pane closes. See
[The pane handoff](#the-pane-handoff) for the close of the pane before the handoff goes on.

The known limit: the check writes no file, so only the session of the pane owner holds the check answers that it sent.
After a compaction of the context of the orchestrator during the rounds, the pane owner can miss a late match that no
accepted report names. That match then goes to no one. A handoff does not cause this limit.

The reason for the check: the user said, in the pane of question orchestrator-m31-323, "check if this is already
filed.". Then the user said "ask the orchestrator...you didn't look in the correct directory for proposals". Then the
user said "I think this already has a proposal or draft, too". Last, the user said "this should be added to the existing
proposal/draft". Report m5 of that question session gave these words, and orchestrator-m31 relayed them. The report
gives no date for the words and does not say which folder the session looked in.

### The pane handoff

The pane handoff gives the old orchestrator the talk of an open pane, so that the new orchestrator can ask the question
again. The old orchestrator asks for it in
[the stopping-point case](../orchestrator/handoff-orchestrator.md#the-stopping-point-case), before step 3 of its
handoff. The pane handoff leaves the question open. It settles nothing.

The old orchestrator sends the pane handoff request only when all of these hold:

- The pane shows the first reply.
- The question of the pane is open.
- No close request for it went out.

While an opener subagent or a reuse subagent of the pane runs, the request waits for its report. The old orchestrator
sends at most one request for each question, apart from a send again of the failure list below.

The pane handoff is one message, with the herdr path and the header of a message of the question session. The marker
stands right after the header. The message has five parts:

- The question id and the question that the session holds, with its full first-reply text
- The state of the talk, for example "no reply of the user yet", "a discussion is open", "a confirm question is open"
  with its text as shown, or "a decision message that does not settle the question went out"
- Each word of the user in the pane, word for word, in its order
- Each reading of the session, marked as a guess
- Each finding that no message to the pane owner gave yet, for example a stated doc rule, a fact, a preference, a
  request of [Terms](#terms), a write action, a metadata request or a link-removal request, each with the words of the
  user word for word

No one measured a size limit of `herdr pane send-text` for a long message. If the send fails, the question session tells
the user in the pane, as for each failed send, and the failure of a missing pane handoff below applies.

The question session asks no confirm question for the pane handoff, because the pane handoff gives no decision. So the
user accepted no guess, and each reading stays marked as a guess. After the request, the question session sends no
decision message. After the pane handoff, the rule of [The rounds before the close](#the-rounds-before-the-close) for a
new word of the user on the question holds.

The old orchestrator accepts a message as the pane handoff only with the header of its open pane id and its current
question id and with the marker. It accepts it only after its request, while the question is open and before a close
request for it. Then it sends the ack, as [Terms](#terms) says. A message with the header and no marker is a decision
message or a report of the rounds, and it gets the usual steps. For each other message with the marker, the old
orchestrator does what [The pane owner handles a decision](#the-pane-owner-handles-a-decision) says for a message that
it refuses.

After the accept, the old orchestrator writes the pane handoff file. The file holds the pane handoff word for word, the
state of each send of this paragraph and each "not run" mark of the next paragraph. Then it sends each stated doc rule,
fact or preference, and each request of [Terms](#terms), to its issue planner one time, as
[The pane owner handles a decision](#the-pane-owner-handles-a-decision) gives these sends for a decision message. Each
send gives the words of the user word for word and no guess. The question keeps its question file, because no decision
settled it.

Each write action, each metadata request and each link-removal request of the pane handoff does not run, because the
user answered no confirm question for them. The pane handoff file marks each one "not run", with the words of the user.
The handoff file gives each one with the mark, as
[The handoff file of the orchestrator](../orchestrator/handoff-orchestrator.md#the-handoff-file-of-the-orchestrator)
says. The old orchestrator tells the user in its tab. The user can ask for each such action again. A link-removal
request does not go to the planner of the orchestrator. A decision message that the old orchestrator accepts before the
pane handoff gets the usual steps of [The pane owner handles a decision](#the-pane-owner-handles-a-decision), also its
write subagent, for a settled message and for a message that does not settle the question. The wait for the write
subagent and the task change stay in
[The panes and the write subagents](../orchestrator/handoff-orchestrator.md#the-panes-and-the-write-subagents).

Then the old orchestrator sends the close request. The rounds run, and the pane closes with no reuse. The report of the
rounds leaves out each finding of a pane handoff that got the ack and each finding of a decision message.

In each other state of the pane, the pane gets no pane handoff. The usual steps of this page run to the close of the
pane, with no reuse. Examples are a close request that already went out, a decision message that settles the question
(the old orchestrator then sends the close request and refuses a later pane handoff), and a pane that shows no first
reply. A pane that shows no first reply, or whose opener subagent ended with no report, counts as open until the user
says that it is closed.

The first-reply text of the new pane gives the question from the pane handoff. It names the path of the pane handoff
file as the place of the earlier talk, as the paragraph of [The question session](#the-question-session) that starts "If
a detail" gives such a place for a path of a report. Each reading of the old session stays marked as a guess. If the
pane handoff file has an action with the mark "not run", the first-reply text says so, and the user can ask for it
again. The words of the old talk are not a decision of the question. Only a decision message of the new pane decides it.

These failures can happen:

- The send of the pane handoff request fails. The old orchestrator tells the user. It sends no second request on its
  own. On a word of the user, it sends the request again. If the user tells it to go on, it writes the pane handoff file
  with the question id and the first-reply text. The file says that the talk is not known and gives the error. Then it
  sends the close request.
- No pane handoff arrives, and the user tells the old orchestrator to close the pane, or says that it is closed. The old
  orchestrator writes the pane handoff file as for the failed request, with the words of the user. It closes an open
  pane with no report, as [The rounds before the close](#the-rounds-before-the-close) says for this case.
- A message with a header that is not the header of the open pane and the current question gets the refusal of
  [The pane owner handles a decision](#the-pane-owner-handles-a-decision). The old orchestrator waits on.
- A failed send of the ack, of the close request or of a finding follows the rule of this page for that send.
- The write of the pane handoff file fails. The old orchestrator tells the user. The handoff file holds the pane handoff
  itself, in place of the link.
- A failed close other than `pane_not_found` follows
  [the stopping-point case](../orchestrator/handoff-orchestrator.md#the-stopping-point-case).

### Close and continue

After a settled answer or **No decision**, the pane owner gets the final report of
[The rounds before the close](#the-rounds-before-the-close). Then it gives the pane a reuse or closes it, as the next
paragraphs say.

In the conditions below, a session runs under the provider with which it started, as
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) says.

For an orchestrator, the pane owner makes a reuse only when all these conditions hold:

- The pane owner and the question session both run under `claude`. No one measured a context clear in a pi session.
- The rounds ended with a round that found nothing new, and the report names no failed round.
- The report gives no open finding.
- A next open question exists, as [Start](#start) defines it.
- Each automatic-start condition of [Start](#start) holds for that question, except "No pane of this orchestrator is
  open".
- The user did not tell the pane owner to close the pane, or that it is closed.

For a planner pane owner, the pane owner makes a reuse only when all these conditions hold:

- The pane owner and the question session both run under `claude`.
- The final report has no failed round or open finding.
- The last round found nothing new.
- The next question is the first eligible `open` row in queue order.
- The user did not ask for a close.

For the milestone planner, the two groups of [Start](#start) come before the queue order. A skipped question is not
eligible during the current run. If no eligible row remains, the run ends without reopening a skipped row. An early end
before a round finds nothing new closes the pane even if every proposal so far has a decision. In each other case, the
pane owner closes the pane.

If the pane owner or the question session runs under `pi` or `codex`, the pane owner closes the current pane. It opens a
new pane for the next eligible question, as the State table says. A close with no rounds stays a close. Examples are a
close that the user asks for and the close after a report that the pane owner refuses.

For the planner, `close-question-pane.js` closes a question pane and treats only a parsed `pane_not_found` error as an
already successful close. The planner leaves the pane open and reports the command and error for any other failure. The
orchestrator runs `herdr pane close` directly.

In this section, the report is the final report. An open finding has the meaning that
[The rounds before the close](#the-rounds-before-the-close) gives. An accepted proposal is no open finding, so it does
not stop a reuse.

For a reuse, the pane owner starts one reuse subagent with the reuse prompt of [The prompts](#the-prompts). The pane
stays open while the reuse subagent runs. The pane owner gives the first-reply text of the next question under the rules
of [The question session](#the-question-session), as for a new pane. The pane owner sets the model and the effort of the
reuse subagent as
[The model of an opener subagent or a reuse subagent](#the-model-of-an-opener-subagent-or-a-reuse-subagent) says.

The reuse subagent waits, with a time limit, until the question session waits at its input prompt, in the state `idle`
or `done`. It sends no input to a session in a turn or in `blocked`. It runs the context clear and the after-clear read.
Only after a read that shows the context clear, it sends the session prompt of the next question. Then it reads the pane
for the first reply and reports to the pane owner.

After a reuse that ends with the first reply in the pane, the question session holds the next question. The rules of
[A question pane](#a-question-pane) for that question then hold, as for a pane of a new start. After the context clear,
the question session holds a clean context. The pane id, the Claude Code process and the own name of the session stay
the same. The clear changes no model and no effort.

A step of a reuse can fail or can find a session that is not ready. Then the outcome is one of these:

- The session is in `blocked`. The reuse subagent sends no input to the pane. The orchestrator tells the user the name
  of the session and its pane id. The other rules of [A blocked session](../../sessions.md#a-blocked-session) hold. The
  pane stays open, and the run stops until the user speaks.
- The wait fails or reaches its time limit. The reuse subagent sends no input to the pane. The pane owner closes the
  pane. The next question gets a new pane with an opener subagent, as [Start](#start) says.
- The context clear fails, or the after-clear read fails or does not show the context clear. The reuse subagent sends no
  session prompt. The pane owner closes the pane. The next question gets a new pane with an opener subagent.
- The send of the session prompt fails, or the pane shows no first reply. Then the paragraphs of [Start](#start) for a
  pane that shows no first reply apply.
- The reuse subagent ends with no report. Then the paragraph of [Start](#start) for an opener subagent that ends with no
  report applies.
- The user tells the pane owner to close the pane, or that it is closed, before the reuse subagent ends. Then the pane
  owner waits for the report of the reuse subagent. If the pane is still open after the report, the pane owner closes
  it. The next question keeps its state, and the run waits for the next word of the user.
- The user ends the run before the pane owner starts the reuse subagent. Then the pane owner closes the pane. After that
  start, the reuse subagent runs to its end, and the pane continues until its close.
- A message for an earlier question of the pane arrives after the context clear, for example a late decision message.
  Then the pane owner refuses it, as [The pane owner handles a decision](#the-pane-owner-handles-a-decision) says. A
  matching header does not override an answer already given in the pane owner's tab.

This pane close has no stop message. Its rounds of `/session-review` are the rounds of
[The rounds before the close](#the-rounds-before-the-close). The close of a question pane closes a pane, not a tab.

If herdr reports `pane_not_found`, the pane is already gone and the pane owner proceeds. For another close failure, the
orchestrator tells the user and stops the run until the user speaks.

Before a later question, the pane owner reviews decisions so far and passes the relevant ones on. It does not change the
question of the sender or apply an earlier answer to it. The bullet of [The answer](../shared/items.md#the-answer) that
starts "An answer of the user covers only" gives this rule. The user decides the later question in the pane of that
question, with the decisions so far in view.

The orchestrator writes the question file of the later question again with the decisions so far. It does this before the
pane start or the reuse, as [The question file](#the-question-file) says.

If no open question remains, the run ends and the orchestrator tells the user in one line in its tab.

The user can end a run with a word to the pane owner. An active pane continues until its close, as
[The rounds before the close](#the-rounds-before-the-close) says. "The run stops until the user speaks" means until the
next word of the user to the pane owner. If the pane is closed or shows no first reply, only the tab of the orchestrator
is left.

An answer in the pane owner's tab takes priority over a later pane decision for the same question. The pane still gets
its rounds and then a reuse or a close. Round reports and the final report follow
[The rounds before the close](#the-rounds-before-the-close); tab answer priority does not apply to them.

If the user reports closing the pane with no decision, the question stays open and the run waits for the user's next
word. That question also gets no automatic start, as for a **No decision** message. A word of the user that names it, or
a [start word](#terms) for a ticket that it holds, starts its pane again, as [Start](#start) says.

While a pane is open or a [write subagent](#terms) runs, the orchestrator starts no handoff. The go of a handoff that
arrives in a decision message waits for the close of its pane. Then the wait before the start runs, as
[The wait before the start](../orchestrator/handoff-orchestrator.md#the-wait-before-the-start) says. An opener subagent,
a reuse subagent and a write subagent join that wait. The handoff starts after it, as
[The suggestion of a handoff](../shared/handoff.md#the-suggestion-of-a-handoff) says. The new session of a handoff
starts its own pane only after the old pane is gone. So two panes of one slug never run at once. The orchestrator also
runs no round of its rounds, as [The gate of the rounds of an orchestrator](#the-gate-of-the-rounds-of-an-orchestrator)
says. If either is due, the orchestrator tells the user in its tab. A write subagent can still run after the close of
its pane. The close request, the close of the pane and the next pane start do not wait for a write subagent.

[The stopping-point case](../orchestrator/handoff-orchestrator.md#the-stopping-point-case) is the exception for an open
pane. In that case, the wait of step 2 runs while a pane is open. The pane gets its pane handoff or its usual close
before step 3, as [The pane handoff](#the-pane-handoff) says. A running write subagent still holds the start. If the
close of the pane fails, the old orchestrator follows
[The panes and the write subagents](../orchestrator/handoff-orchestrator.md#the-panes-and-the-write-subagents). It tells
the user and starts the new orchestrator only after the user says that the pane is closed.

The reason: on 2026-11-13, the user said, as operator-docs relayed it: "File an issue to modify the process for closing
a question. After the session review passes with no findings, clear the session instead of closing it entirely. Then
send the prompt for the next session. This needs a verification that each question still starts in a clean context."
These words change the words of the user "always chain another pane for the next open question" of [Start](#start).
After a reuse, the next question gets the same pane.

### The gate of the rounds of an orchestrator

The rounds of an orchestrator are the rounds of
[the end of an orchestrator](../orchestrator/pick-the-tickets.md#the-end-of-an-orchestrator). While a question pane of
the orchestrator is open, it runs no round of its rounds. While a write subagent of the orchestrator runs, it also runs
no round. The gate covers the first round and each later round. It wins over the start at once of the next round in step
3 of the list of [Session-review rounds](../shared/session-review-rounds.md).

Three conditions free the next round: the pane is closed, no write subagent runs, and no waiting decision waits for the
user. After the last of these conditions starts to hold, the orchestrator runs the next round at once, in that turn,
with a call of the skill. It does not wait for a word of the user.

At that time, an open question of the orchestrator can also meet the conditions of an automatic start of its pane, as
[Start](#start) gives them. Then the automatic start comes first, and it wins over the start at once of the next round.
A reuse of the pane for that question counts as such a start. The pane of that question is then open, so the gate holds
the next round until that pane closes. This order is a choice of issue #1021, and the user can change it.

The reason: on 2026-11-21, the user said: "don't wait for me to tell you to run the next review round".

### State table

The user holds no state of its own in this table. The column "Who tells whom" gives each step of the user. The provider
of an orchestrator in this table is the provider with which its session started, as
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) says.

| Event                                                                                                                                                    | Question session                        | Pane owner                                                                                                                                                                                                                                                                                                                                                                                                                                        | Sender               | Who tells whom                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------- |
| A word of the user starts a pane or a run                                                                                                                | Not started                             | Starts the opener subagent for the pane and the session                                                                                                                                                                                                                                                                                                                                                                                           | Keeps working        | The user tells the pane owner                                    |
| A tab answer arrives                                                                                                                                     | Not started                             | Starts no pane. Handles the answer. The pane owner's tab takes priority over a later pane decision for that question, even when its header matches. A tab request stops the run                                                                                                                                                                                                                                                                   |                      | The user tells the pane owner                                    |
| No word of the user. The conditions of an automatic start hold                                                                                           | Not started                             | Makes an automatic start for the next open question. For a planner, this is the first eligible `open` row in queue order, skipping questions marked to skip for this run. For the milestone planner, the two groups of [Start](#start) come before the queue order. If no row is eligible, the run ends; a new run clears the skip, but an automatic pane change does not                                                                         | Keeps working        |                                                                  |
| A word of the user starts a pane while a pane is open                                                                                                    | Running                                 | Starts nothing                                                                                                                                                                                                                                                                                                                                                                                                                                    |                      | The pane owner tells the user                                    |
| A start word comes, and an open question holds the start of that ticket                                                                                  | Not started, or running in an open pane | Shows the progress report of a start word at once. Then starts the pane of that question as for a word of the user that names it. Starts nothing while a pane is open                                                                                                                                                                                                                                                                             |                      | The pane owner tells the user                                    |
| A question of a task subagent arrives                                                                                                                    | Not started                             | The question waits in the list order. It gets a pane at its turn                                                                                                                                                                                                                                                                                                                                                                                  | Keeps working        | The sender tells the pane owner                                  |
| An open question arrives, and no bar of the fallback holds                                                                                               | Not started                             | Gives the question id. Writes the question file before any pane start or reuse. The question waits in the list order                                                                                                                                                                                                                                                                                                                              | Keeps working        | The sender tells the pane owner                                  |
| A question arrives after the old orchestrator wrote its handoff file                                                                                     | Not started                             | Writes no question file and gives no question id. Shows the full text of the question as a report in its tab                                                                                                                                                                                                                                                                                                                                      | Keeps working        | The pane owner tells the user                                    |
| A second open question arrives while a pane is open                                                                                                      | Running                                 | The question waits in the list order                                                                                                                                                                                                                                                                                                                                                                                                              |                      |                                                                  |
| No pane opens next to the pane owner                                                                                                                     | Not started                             | No pane exists. A run stops                                                                                                                                                                                                                                                                                                                                                                                                                       |                      | The pane owner tells the user                                    |
| The pane does not show the question                                                                                                                      | Not started, reading, or at a prompt    | The pane stays open. A run stops                                                                                                                                                                                                                                                                                                                                                                                                                  |                      | The pane owner tells the user                                    |
| The opener subagent ends with no report                                                                                                                  | Not started, reading, or at a prompt    | The pane counts as open. A run stops                                                                                                                                                                                                                                                                                                                                                                                                              |                      | The pane owner tells the user                                    |
| The pane owner cannot start an opener subagent, a reuse subagent or a write subagent                                                                     | Not started, or waits at its prompt     | The failure rule applies. No pane starts, and a run stops. A write action does not run                                                                                                                                                                                                                                                                                                                                                            |                      | The pane owner tells the user                                    |
| The notification of a pane start or a reuse fails                                                                                                        | Any                                     | The failure rule applies. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                     |                      | The pane owner tells the user                                    |
| A pane start or a reuse for a question with a question file                                                                                              | Not started                             | Lists the questions folder. Reads the question file. Puts its text in the opener or reuse prompt as the first-reply text                                                                                                                                                                                                                                                                                                                          |                      | The pane owner tells the opener or reuse subagent                |
| The read of the question file fails at a pane start or a reuse                                                                                           | Not started                             | The fallback holds. Uses the text from its session. If the session holds no text, starts no pane for the question. The question stays open                                                                                                                                                                                                                                                                                                        |                      | The pane owner tells the user                                    |
| The list of the questions folder fails                                                                                                                   | Not started                             | The fallback holds. Makes no automatic start until the next word of the user. Lists the folder again at that word                                                                                                                                                                                                                                                                                                                                 |                      | The pane owner tells the user                                    |
| A call on the three folders or on `drafts/` fails or gets a denial, or another event of the bar of `limits.md` occurs                                    | Any state                               | The fallback holds. Runs no later call on the three folders and on `drafts/` until the next word of the user. A pane starts with the text from the session. The prompt of each new planner subagent gives the old folder                                                                                                                                                                                                                          | Keeps working        | The pane owner tells the user                                    |
| The next word of the user after a failed or denied call on the three folders or on `drafts/`, or after another event of the bar                          | Any state                               | Ends the bar. Before the next start, makes a missing `drafts/` and runs the count read again. Writes a question file for each open question with no file and a proposal file for each waiting item of planning work with no file                                                                                                                                                                                                                  |                      | The user tells the pane owner                                    |
| The session starts                                                                                                                                       | Running. Start line, reads, question    | The question stays open                                                                                                                                                                                                                                                                                                                                                                                                                           |                      | The question session tells the user                              |
| A message arrives with the header of the open pane and the current question                                                                              | Waits for the ack                       | Accepts it. Sends the ack                                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The question session tells the pane owner                        |
| A decision message arrives, and the read of the question file fails with no text in the session                                                          | Waits for the ack                       | Sends the ack. The message does not settle the question. The question stays open                                                                                                                                                                                                                                                                                                                                                                  |                      | The pane owner tells the user                                    |
| A message arrives without the right header                                                                                                               | Waits for the ack                       | Sends nothing. Tells the user. Each question keeps its state                                                                                                                                                                                                                                                                                                                                                                                      |                      | The pane owner tells the user                                    |
| The decision message settles the question                                                                                                                | Waits for the close request             | Sends the ack. Sends the settled decision to the asking session and the draft changes unless an answer in the pane owner's tab already decided the question. Sends the close request                                                                                                                                                                                                                                                              | Decision restarts it | The question session tells the pane owner                        |
| The settled decision goes back to the asking session                                                                                                     | Waits for the close request             | Sends it with `From the user:`. A task subagent gets it by the message path of the orchestration pages                                                                                                                                                                                                                                                                                                                                            | Decision restarts it | The pane owner tells the sender                                  |
| The send of the decision to the asking session fails                                                                                                     | Waits for the close request             | The question stays decided. Sends the close request                                                                                                                                                                                                                                                                                                                                                                                               |                      | The pane owner tells the user                                    |
| After a handoff, the question of a peer request whose entry gives a decision of the user                                                                 | Not started                             | Makes no automatic start, no reuse and no pane start at a word of the user. Does the change if the entry calls for it, sends the decision, then deletes the question file                                                                                                                                                                                                                                                                         |                      | The pane owner tells the sending orchestrator with `SendMessage` |
| A planner question stops being open                                                                                                                      | Any state                               | Updates only its row to `settled`, `ended` or `no longer applies`. Keeps all planner question files                                                                                                                                                                                                                                                                                                                                               |                      | The pane owner tells the user                                    |
| A planner state write fails                                                                                                                              | Any state                               | Reports the error, keeps the outcome for repair, and holds the question from automatic reopening until the row reflects the outcome                                                                                                                                                                                                                                                                                                               |                      | The pane owner tells the user                                    |
| A question stops being open, as The question file says                                                                                                   | Any state                               | The orchestrator deletes its question file right after that point                                                                                                                                                                                                                                                                                                                                                                                 |                      |                                                                  |
| The orchestrator delete of a question file fails                                                                                                         | Any state                               | The question stops being open. Does not count the file as open in its session. The fallback holds                                                                                                                                                                                                                                                                                                                                                 |                      | The pane owner tells the user                                    |
| The decision message does not settle it                                                                                                                  | Running                                 | Sends the ack. Sends what stays open. The question stays open                                                                                                                                                                                                                                                                                                                                                                                     |                      | The pane owner tells the question session                        |
| The send of what stays open fails                                                                                                                        | Running                                 | The question stays open. A run stops. The failure rule applies                                                                                                                                                                                                                                                                                                                                                                                    |                      | The pane owner tells the user                                    |
| A send of the question session fails                                                                                                                     | Running                                 | The question stays open                                                                                                                                                                                                                                                                                                                                                                                                                           |                      | The question session tells the user                              |
| A send of the herdr path of the pane owner fails                                                                                                         | Any                                     | The failure rule applies                                                                                                                                                                                                                                                                                                                                                                                                                          |                      | The pane owner tells the user                                    |
| A "No decision" message                                                                                                                                  | Waits for the close request             | Sends the ack. Sends the close request. The question stays open. A planner skips this row for the rest of the run, including reuse or a new pane                                                                                                                                                                                                                                                                                                  |                      | The question session tells the pane owner                        |
| A message gives a doc proposal                                                                                                                           | Waits at its prompt                     | A planner pane owner writes the pane proposal file after the ack, as [Pane proposal files](../shared/pane-proposals.md) says. An orchestrator relays it to its planner. The spec planner accepts or drops it in its pane. It puts an accepted proposal into the spec or into its outside folder.                                                                                                                                                  |                      | The pane owner tells the issue planner                           |
| The relay or start of a doc proposal fails                                                                                                               | Waits at its prompt                     | Reports the failure and keeps the source item                                                                                                                                                                                                                                                                                                                                                                                                     |                      | The pane owner tells the user                                    |
| A decision message gives a request                                                                                                                       | Waits at its prompt, or running         | A planner pane owner writes the request file after the ack, as [Pane proposal files](../shared/pane-proposals.md) says. An orchestrator sends the request once through its issue planner. Starts no write subagent                                                                                                                                                                                                                                |                      | The question session tells the pane owner                        |
| The send or start of a request fails                                                                                                                     | Waits at its prompt, or running         | Reports the failure and keeps the source item                                                                                                                                                                                                                                                                                                                                                                                                     |                      | The pane owner tells the user                                    |
| A decision message gives a metadata request                                                                                                              | Waits at its prompt, or running         | Sends the ack. Runs the metadata requests of the message in the order of the message, with one write subagent for each run of them in a row. A message that does not settle the question starts that write subagent after the ack. A request with a guess that the user did not accept does not run. A request marked "not approved" does not run                                                                                                 |                      | The question session tells the pane owner                        |
| A settled decision message gives a write action                                                                                                          | Waits for the close request             | Starts each actor in the order of the message. Sends a message to another session itself                                                                                                                                                                                                                                                                                                                                                          |                      | The pane owner tells the user                                    |
| A call of the write subagent gets a tool block that stops it                                                                                             | Any                                     | Follows "A denied command"                                                                                                                                                                                                                                                                                                                                                                                                                        |                      | The pane owner tells the user                                    |
| A command of the write subagent fails, the write subagent ends with no report, or a send fails                                                           | Any                                     | The failure rule applies                                                                                                                                                                                                                                                                                                                                                                                                                          |                      | The pane owner tells the user                                    |
| A rule of the docs stops the write subagent before a step with the user                                                                                  | Any                                     | Tells the user. The action does not run                                                                                                                                                                                                                                                                                                                                                                                                           |                      | The pane owner tells the user                                    |
| The hash of a user-level file differs from the start hash                                                                                                | Any                                     | The write subagent writes nothing. Each later action does not run. The pane owner tells the user                                                                                                                                                                                                                                                                                                                                                  |                      | The pane owner tells the user                                    |
| A settled decision message gives a write action with no actor                                                                                            | Waits for the close request             | The action does not run. The pane owner tells the user in one line                                                                                                                                                                                                                                                                                                                                                                                |                      | The pane owner tells the user                                    |
| The user approves a proposed write                                                                                                                       | Asks no second approval                 |                                                                                                                                                                                                                                                                                                                                                                                                                                                   |                      | The question session tells the pane owner                        |
| The question session cannot get the whole text for an approval                                                                                           | Asks no approval of the text            | Runs no action marked "not approved"                                                                                                                                                                                                                                                                                                                                                                                                              |                      | The question session tells the user                              |
| `tasker show-config` exits with code 1 after a write of the configuration file of tasker                                                                 | Any                                     | Opens no pane. Tells the user in its tab the errors and the old text of the file. After the word of the user, runs `tasker show-config` again. Each `tasker` command fails until then                                                                                                                                                                                                                                                             |                      | The pane owner tells the user. The user tells the pane owner     |
| A `herdr` command of a settled message fails                                                                                                             | Any                                     | The failure rule applies. Each later action does not run                                                                                                                                                                                                                                                                                                                                                                                          |                      | The pane owner tells the user                                    |
| A handoff or [the rounds of the end of an orchestrator](#the-gate-of-the-rounds-of-an-orchestrator) is due while a pane is open or a write subagent runs | Any                                     | Starts neither while the pane is open or the write subagent runs. In the stopping-point case, the pane handoff or the usual close comes first, as The pane handoff says                                                                                                                                                                                                                                                                           |                      | The pane owner tells the user                                    |
| A report arrives from the orchestrator                                                                                                                   | Not started                             | Gives it in its tab, as [Terms](#terms) says. No pane starts                                                                                                                                                                                                                                                                                                                                                                                      |                      | The pane owner tells the user                                    |
| The question session gets the close request                                                                                                              | Runs rounds. Sends the final report     | Waits for the final report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                   |                      | The pane owner tells the question session                        |
| A round of the question session finds a finding that needs a word of the user                                                                            | Holds the next round                    | Waits for the report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The question session tells the user                              |
| A round finds something new and no finding needs a word of the user                                                                                      | Sends the report of the round           | Waits for the report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The question session tells the pane owner                        |
| The report of a round holds a guess                                                                                                                      | Asks the confirm question first         | Waits for the report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The question session tells the user                              |
| The wait of the last such finding ends                                                                                                                   | Sends the report of the round           | Waits for the report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The user tells the question session                              |
| A report of a round arrives                                                                                                                              | Starts the next round after the ack     | Accepts the question session's report under the open-pane header rule. Sends the ack. A planner pane owner then writes each accepted proposal file, as [Pane proposal files](../shared/pane-proposals.md) says. A planner uses the decision collected by the question session and asks no second question. Routes findings under [the owner-specific routing rule](#the-rounds-before-the-close). Open findings stay open, and drops stay dropped |                      | The question session tells the pane owner                        |
| The user ends the rounds before each wait ends                                                                                                           | Ends its rounds. Reports at once        | Waits for the final report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                   |                      | The user tells the question session                              |
| The send of the close request fails                                                                                                                      | Running, or waits at its prompt         | The pane stays open. A run stops. The failure rule applies                                                                                                                                                                                                                                                                                                                                                                                        |                      | The pane owner tells the user                                    |
| A round of the question session fails                                                                                                                    | Rounds end. Sends the final report      | Waits for the final report                                                                                                                                                                                                                                                                                                                                                                                                                        |                      | The question session tells the user                              |
| The send of a report of a round fails                                                                                                                    | Rounds end. Sends the final report      | Waits for the final report                                                                                                                                                                                                                                                                                                                                                                                                                        |                      | The question session tells the user                              |
| The send of the final report fails                                                                                                                       | Waits at its prompt                     | Waits for the final report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                   |                      | The question session tells the user                              |
| An orchestrator check request arrives with the right header after the close request                                                                      | Waits for the ack, then for the answer  | Sends the ack. Does the check. Sends the check answer. Writes no file and sends nothing to the planner                                                                                                                                                                                                                                                                                                                                            |                      | The question session tells the pane owner                        |
| A message with the marker `CHECK-REQUEST.` that the pane owner refuses                                                                                   | Any                                     | Sends nothing. Tells the user in one line. Each question keeps its state                                                                                                                                                                                                                                                                                                                                                                          |                      | The pane owner tells the user                                    |
| An orchestrator with the provider `pi` or `codex` gets a check request                                                                                   | Waits for the ack, then for the answer  | Sends the ack and a check answer that says that the check does not cover its provider                                                                                                                                                                                                                                                                                                                                                             |                      | The pane owner tells the question session                        |
| The check answer arrives                                                                                                                                 | Shows the proposal with each match      | Waits for the report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The question session tells the user                              |
| The send of a check request fails                                                                                                                        | Shows the proposal with a note          | Waits for the report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The question session tells the user                              |
| The send of a check answer fails                                                                                                                         | Waits for the check answer              | The failure rule applies                                                                                                                                                                                                                                                                                                                                                                                                                          |                      | The pane owner tells the user                                    |
| No check answer comes, and the user tells the question session to go on                                                                                  | Shows the proposal with a note          | Waits for the report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The user tells the question session                              |
| A late check answer comes after the word of the user to go on                                                                                            | Shows each match to the user            | Waits for the report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The question session tells the user                              |
| The user ends the rounds while a check runs                                                                                                              | Gives the proposal as an open finding   | Waits for the final report. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                                   |                      | The user tells the question session                              |
| An orchestrator report of a round names a late match                                                                                                     | Starts the next round after the ack     | Sends the ack. Sends the late matches to its planner as one planning request                                                                                                                                                                                                                                                                                                                                                                      |                      | The question session tells the pane owner                        |
| The final report arrives, and no accepted report names a match of a check answer                                                                         | Waits at its prompt                     | Sends each such match to the planner of the orchestrator, with its proposal or as one planning request. Sends no check answer after this point                                                                                                                                                                                                                                                                                                    |                      | The pane owner tells the planner                                 |
| The report of the rounds arrives, and each condition of a reuse holds                                                                                    | Waits at its prompt until the reuse     | Sends the ack. A planner pane owner then writes each accepted proposal file, as [Pane proposal files](../shared/pane-proposals.md) says. Routes findings under [the owner-specific routing rule](#the-rounds-before-the-close). Starts the reuse subagent                                                                                                                                                                                         |                      | The question session tells the pane owner                        |
| The report of the rounds arrives, and a condition of a reuse fails                                                                                       | Waits at its prompt until the close     | Sends the ack. A planner pane owner then writes each accepted proposal file, as [Pane proposal files](../shared/pane-proposals.md) says. Routes findings under [the owner-specific routing rule](#the-rounds-before-the-close). Closes the pane. A run goes on                                                                                                                                                                                    |                      | The question session tells the pane owner                        |
| The pane owner or the question session does not run under `claude`, and a reuse is due                                                                   | Waits at its prompt until the close     | Closes the pane. The next question gets a new pane                                                                                                                                                                                                                                                                                                                                                                                                |                      |                                                                  |
| The reuse subagent waits for the question session                                                                                                        | Waits at its prompt                     | Waits for the report of the reuse subagent. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                   |                      | The pane owner tells the reuse subagent                          |
| The question session is in `blocked` when the reuse subagent waits                                                                                       | `blocked`                               | Tells the user the name and the pane id. The pane stays open                                                                                                                                                                                                                                                                                                                                                                                      |                      | The pane owner tells the user                                    |
| The wait of the reuse subagent fails or reaches its time limit                                                                                           | Any                                     | Closes the pane. The next question gets a new pane                                                                                                                                                                                                                                                                                                                                                                                                |                      | The reuse subagent tells the pane owner                          |
| The context clear fails, or the after-clear read fails or does not show the context clear                                                                | Waits at its prompt                     | Closes the pane. The next question gets a new pane                                                                                                                                                                                                                                                                                                                                                                                                |                      | The reuse subagent tells the pane owner                          |
| The send of the session prompt fails, or the pane shows no first reply                                                                                   | Waits at its prompt, or running         | The pane stays open. A run stops                                                                                                                                                                                                                                                                                                                                                                                                                  |                      | The pane owner tells the user                                    |
| The reuse subagent ends with no report                                                                                                                   | Any                                     | The pane counts as open. A run stops                                                                                                                                                                                                                                                                                                                                                                                                              |                      | The pane owner tells the user                                    |
| The reuse subagent ends, and the pane shows the first reply                                                                                              | Running. Start line, reads, question    | The question stays open. The rules of A question pane hold                                                                                                                                                                                                                                                                                                                                                                                        |                      | The question session tells the user                              |
| The user tells the pane owner to close the pane, or that it is closed, before the reuse subagent ends                                                    | Any                                     | Closes an open pane after the report. A run waits for the user                                                                                                                                                                                                                                                                                                                                                                                    |                      | The user tells the pane owner                                    |
| The user ends the run before the pane owner starts the reuse subagent                                                                                    | Waits at its prompt                     | Closes the pane. The reuse subagent runs to its end                                                                                                                                                                                                                                                                                                                                                                                               |                      | The user tells the pane owner                                    |
| A message for an earlier question of the pane arrives after the context clear                                                                            | Any                                     | Sends nothing. Tells the user. Each question keeps its state                                                                                                                                                                                                                                                                                                                                                                                      |                      | The pane owner tells the user                                    |
| A report that the pane owner refuses                                                                                                                     | Any                                     | Sends nothing. The question keeps its state                                                                                                                                                                                                                                                                                                                                                                                                       |                      | The pane owner tells the user                                    |
| The user tells the pane owner to close the pane, or that it is closed, before the final report                                                           | Any                                     | Closes an open pane with no final report. A run waits for the user                                                                                                                                                                                                                                                                                                                                                                                |                      | The user tells the pane owner                                    |
| The user asks the session for a step outside it                                                                                                          | Running                                 | No change                                                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The question session tells the user                              |
| The fetch of the question session fails                                                                                                                  | Running                                 | No change                                                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The question session tells the user                              |
| The branch check of the question session fails                                                                                                           | Running                                 | No change                                                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The question session tells the user                              |
| The pull of the question session is denied                                                                                                               | Running                                 | No change                                                                                                                                                                                                                                                                                                                                                                                                                                         |                      | The question session tells the user                              |
| A decision message that [the pane owner refuses](#the-pane-owner-handles-a-decision)                                                                     | Any                                     | Sends nothing. The question keeps its state                                                                                                                                                                                                                                                                                                                                                                                                       |                      | The pane owner tells the user                                    |
| The user answers in the tab of the pane owner                                                                                                            | Running until the close                 | Handles the answer, writes `settled` to the planner state row when the owner is a planner, and sends the close request                                                                                                                                                                                                                                                                                                                            | Answer restarts it   | The user tells the pane owner                                    |
| The user closes the pane with no decision                                                                                                                | Ended                                   | The question stays open with no automatic start                                                                                                                                                                                                                                                                                                                                                                                                   |                      | The user tells the pane owner                                    |
| herdr reports that the pane is already gone                                                                                                              | Ended                                   | Goes on                                                                                                                                                                                                                                                                                                                                                                                                                                           |                      |                                                                  |
| The close fails in another way                                                                                                                           | Running or waits at its prompt          | A run stops until the word of the user                                                                                                                                                                                                                                                                                                                                                                                                            |                      | The pane owner tells the user                                    |
| A handoff is due while a pane is open                                                                                                                    | Running                                 | Starts none. No automatic start. The go question of the handoff waits for the next start, by the rule of one open pane. A word of the user decides. In the stopping-point case, the pane gets its pane handoff or its usual close, and the handoff starts after the wait before the start                                                                                                                                                         |                      | The pane owner tells the user                                    |
| In the stopping-point case, an opener subagent or a reuse subagent of the pane runs                                                                      | Not started, reading, or at a prompt    | Waits for its report before the pane handoff request                                                                                                                                                                                                                                                                                                                                                                                              |                      | The opener or reuse subagent tells the pane owner                |
| In the stopping-point case, the pane shows the first reply and no close request went out                                                                 | Waits at its prompt, or running         | If the question is open, sends the pane handoff request. The question session then sends no decision message                                                                                                                                                                                                                                                                                                                                      |                      | The pane owner tells the question session                        |
| In the stopping-point case, the send of the pane handoff request fails                                                                                   | Holds its question                      | Follows the failure list of The pane handoff                                                                                                                                                                                                                                                                                                                                                                                                      |                      | The pane owner tells the user in its tab                         |
| In the stopping-point case, the pane handoff arrives with the right header and the marker                                                                | Waits for the ack                       | Sends the ack. Writes the pane handoff file. Sends the findings to the planner of the orchestrator. Then sends the close request                                                                                                                                                                                                                                                                                                                  |                      | The question session tells the pane owner                        |
| In the stopping-point case, a decision message with no marker comes before the pane handoff                                                              | Waits for the ack                       | The usual steps, also the write subagent. After a settled message, sends the close request and refuses a later pane handoff                                                                                                                                                                                                                                                                                                                       |                      | The question session tells the pane owner                        |
| In the stopping-point case, the close request went out before the handoff                                                                                | Runs the rounds                         | Sends no pane handoff request. Waits for the report of the rounds and closes the pane                                                                                                                                                                                                                                                                                                                                                             |                      | The question session tells the pane owner                        |
| In the stopping-point case, the pane shows no first reply, or the opener subagent ended with no report                                                   | Not started, reading, or at a prompt    | Sends no pane handoff request. The pane counts as open until the user says that it is closed                                                                                                                                                                                                                                                                                                                                                      |                      | The pane owner tells the user in its tab                         |
| After a handoff in the stopping-point case, the question of the pane gets its turn                                                                       | New. Shows the question                 | The new orchestrator reads the pane handoff file and starts a pane                                                                                                                                                                                                                                                                                                                                                                                |                      | The new orchestrator tells the user in the pane                  |
| A handoff is due, and no pane is open                                                                                                                    | Not started                             | Makes no automatic start, apart from the question that asks the go of the suggested handoff. That question gets an automatic start, as [Start](#start) says                                                                                                                                                                                                                                                                                       |                      |                                                                  |
| The decision message gives the go of a suggested handoff                                                                                                 | Waits for the close request             | Sends the ack. Sends the close request. Closes the pane after the rounds, with no reuse. Then starts the wait before the start of the handoff                                                                                                                                                                                                                                                                                                     |                      | The question session tells the pane owner                        |
| The user ends the run                                                                                                                                    | A running session keeps running         | Starts no next pane. A [stop of a run](#terms) holds                                                                                                                                                                                                                                                                                                                                                                                              |                      | The user tells the pane owner                                    |
| No open question of the run is left                                                                                                                      | Ended                                   | The run ends. A new open question can get an automatic start                                                                                                                                                                                                                                                                                                                                                                                      |                      | The pane owner tells the user                                    |

If two rows match, the rows of one bullet below follow its rule:

- The row "The user tells the pane owner to close the pane, or that it is closed, before the final report" wins over the
  rows "The report of the rounds arrives, and each condition of a reuse holds" and "The report of the rounds arrives,
  and a condition of a reuse fails".
- A row of a failed reuse step wins over the rows "The reuse subagent waits for the question session" and "The reuse
  subagent ends, and the pane shows the first reply".
- Among the rows "The question session is in `blocked` when the reuse subagent waits", "The wait of the reuse subagent
  fails or reaches its time limit", "The context clear fails, or the after-clear read fails or does not show the context
  clear" and "The send of the session prompt fails, or the pane shows no first reply", an earlier row wins over a later
  row.
- The row "The user tells the pane owner to close the pane, or that it is closed, before the reuse subagent ends" wins
  over each row of a failed reuse step.
- The row "The user ends the run before the pane owner starts the reuse subagent" wins over the row of a reuse.
- The row "A message for an earlier question of the pane arrives after the context clear" wins over the row of a
  decision message that the pane owner refuses.
- The row "The pane owner or the question session does not run under `claude`, and a reuse is due" wins over the row
  "The report of the rounds arrives, and each condition of a reuse holds".
- The row "A decision message gives a metadata request" wins over the rows "The decision message does not settle it" and
  "A "No decision" message" for the start of the write subagent of a metadata request. For a settled message, it follows
  the row "A settled decision message gives a write action".
- The row "The user ends the rounds before each wait ends" wins over the rows "A round of the question session finds a
  finding that needs a word of the user" and "The report of a round holds a guess".
- The row "The report of a round holds a guess" wins over the row "The wait of the last such finding ends" until the
  user answers the confirm question.
- The row "A report of a round arrives" wins over the row "A message arrives with the header of the open pane and the
  current question". This row covers question-session reports. Their header and ack follow
  [The rounds before the close](#the-rounds-before-the-close).
- The row "A report that the pane owner refuses" wins over the row "A report of a round arrives".
- The row "An orchestrator check request arrives with the right header after the close request" wins over the rows "A
  message arrives with the header of the open pane and the current question" and "A report of a round arrives".
- The row "A message with the marker `CHECK-REQUEST.` that the pane owner refuses" wins over the row "An orchestrator
  check request arrives with the right header after the close request".
- The row "An orchestrator with the provider `pi` or `codex` gets a check request" wins over the row "An orchestrator
  check request arrives with the right header after the close request".
- The row "A report of a round names a late match" and the row "A report of a round arrives" both apply. The first row
  adds the send of the late matches.
- The row "The user tells the pane owner to close the pane, or that it is closed, before the final report" wins over the
  row "A report of a round arrives". The orchestrator keeps its round relay. Each owner routes accepted items under
  [the owner-specific routing rule](#the-rounds-before-the-close), using decisions that the question session already
  collected. The spec planner puts each accepted item into the spec or into its outside folder. The ticket planner
  assigns IDs to accepted items from its own pane and sends them to fresh planner subagents. No pane owner asks again.
  At final report close and reuse, accepted recurrences follow that same rule. A close or reuse adds no second send.
- The row "The report of a round holds a guess" wins over the row "A round finds something new and no finding needs a
  word of the user" until the user answers the confirm question.
- The row "An open question arrives, and no bar of the fallback holds" and the row "A question of a task subagent
  arrives" both apply. The first row adds the write of the question file before the wait.
- The row "A start word comes, and an open question holds the start of that ticket" and the row "A word of the user
  starts a pane while a pane is open" both apply while a pane is open. The first row adds the progress report before the
  pane owner starts nothing.
- The row "A question arrives after the old orchestrator wrote its handoff file" wins over the row "An open question
  arrives, and no bar of the fallback holds".
- The row "A call on the three folders or on `drafts/` fails or gets a denial, or another event of the bar of
  `limits.md` occurs" also applies after the rows "The read of the question file fails at a pane start or a reuse", "The
  list of the questions folder fails" and "The delete of a question file fails".
- The row "The list of the questions folder fails" wins over the row "No word of the user. The conditions of an
  automatic start hold" until the next word of the user.
- The row "A decision message arrives, and the read of the question file fails with no text in the session" wins over
  the rows "A message arrives with the header of the open pane and the current question" and "The decision message
  settles the question".
- The row "After a handoff, the question of a peer request whose entry gives a decision of the user" wins over the rows
  "No word of the user. The conditions of an automatic start hold" and "A word of the user starts a pane or a run" for
  that question.
- The row "A planner question stops being open" follows the rows "The settled decision goes back to the asking session"
  and "The send of the decision to the asking session fails". The row also covers a settled answer in the planner
  owner's tab, a user drop and a question that no longer applies.
- The row "A question stops being open, as The question file says" follows the rows "The settled decision goes back to
  the asking session" and "The send of the decision to the asking session fails".
- The row "The orchestrator delete of a question file fails" wins over the row "A question stops being open, as The
  question file says" for the state of the file.
- The rows "A "No decision" message" and "The user closes the pane with no decision" delete no orchestrator question
  file. For a planner owner, they leave the state row `open` and keep the question file. The row "A question stops being
  open, as The question file says" does not apply to them.
- A row that starts with "In the stopping-point case," holds during the handoff of the old orchestrator in
  [the stopping-point case](../orchestrator/handoff-orchestrator.md#the-stopping-point-case). A row that starts with
  "After a handoff in the stopping-point case," holds for the new orchestrator after such a handoff. Each such row wins
  over an old row for the same event, for example the rows "The pane does not show the question", "The opener subagent
  ends with no report" and "A handoff is due while a pane is open".

### Measured facts

A session with the name `adhoc-m19` ran a similar procedure on 2026-11-11 and 2026-11-12 with herdr 0.9.3. An operator
did not run it. The session asked its own questions. The answer relay to a sender, a run across items, and a start again
after a taken name did not run. No one tested them.

No one read the Claude Code version inside the question sessions. The installed `claude --version` printed
`2.1.322 (Claude Code)` on both days. Bullets without a command are observations of that run, and no session can measure
them again.

- 2026-11-11: `herdr pane split <pane id> --direction right --cwd <folder>` made a new pane to the right. Its output
  gave the new pane id in `.result.pane.pane_id`. No one tested which pane got the focus.
- 2026-11-12: `herdr agent start --help` says that `--timeout` waits for the interactive readiness. The default is 30000
  and the maximum is 300000 milliseconds.
- 2026-11-11: a `herdr agent start` with no `--timeout` exited with the error code `timeout` ("timed out waiting for
  agent startup"). The session still ran, and `herdr pane read <pane id>` showed it. See the
  [timeout fact](../../sessions.md#the-start-of-a-herdr-session).
- 2026-11-11: a prompt let the question session show the question with the AskUserQuestion tool. Then
  `herdr agent start` exited with 1 and the error code `agent_not_ready`. The text was "agent ... is blocked during
  startup and is not ready for prompts". The session ran with the question open. The planner did not record the full
  command.
- 2026-11-11: after that attempt, the user said: "try one more time: show the text of the question, but don't use the
  AskQuestion tool. I expect to have a conversation before making a decision."
- 2026-11-11: after an attempt whose prompt let the question session read files first, the user said: "The first action
  is to show the question. Don't have the new session read anything. Just show the question."
- 2026-11-11: one prompt asked for the question as the first reply and banned each read before it. With that prompt, the
  question session printed the question as its first reply. It read the draft and the code during the conversation. The
  planner did not record the commands and the exit codes of these starts.
- 2026-11-12: the first reply of a question session wrote plain issue keys, not links. It had read no rule yet.
- 2026-11-12: the question session did not know where to send its decision. Then the planner gave it its session name.
  The user said: "tell the pane your id so it can send a response back". Each later prompt named the planner by the name
  of its Claude Code session, `codeguru42/tasker#850`, and gave its session ref. Each decision came back with
  `SendMessage`.
- 2026-11-12: one pane held three questions. The user then asked for the third question in a new pane: "Tell the parent
  pane to start this in a new pane so I can discuss further." Then the user said: "For future question panes, send one
  question at a time. Do not group questions even if they are all for the same underlying action."
- 2026-11-11: two `herdr pane close <pane id>` calls failed with `pane_not_found`, because the pane was already gone.
  The cause is not known.
- 2026-11-11: one decision changed the scope of another draft. The planner wrote the next question from the decisions so
  far.

On 2026-11-13, the task subagent of #910 ran one test session with herdr 0.9.3 and Claude Code 2.1.325, and the user
approved the commands. The session started in the local clone with
`herdr agent start measure-910 --kind claude --pane wB:p2M --timeout 120000 -- -n measure-910 '<prompt>'`. The entry
`sessions.models.question` was not set, so the session ran with the default model. This key belongs to the layout of
that time. Its status line showed `[Opus 5.5 medium]` before the clear, after the clear and at the end. No permission
prompt came up. No one measured the wait of step 3 of the reuse prompt, and no one measured a permission that the user
granted.

- 2026-11-13: `herdr pane send-text wB:p2M '/clear'` and then `herdr pane send-keys wB:p2M enter` both exited with 0.
  The pane id `wB:p2M` stayed the same. The process stayed the same: `ps -o pid=,comm= -p $PPID` in the session printed
  `2218299 claude` before the clear, and `ps -eo pid=,args=` listed the same pid after it.
- 2026-11-13: after the clear, `herdr agent wait wB:p2M --timeout 60000` exited with 0 at once. It still gave the old
  state `done` and the old `agent_session` value. A `herdr pane read wB:p2M` taken right after it still showed the old
  screen. So the after-clear read does not use a wait or a first read of the screen.
- 2026-11-13: `herdr agent get wB:p2M` right after that gave a new `agent_session` value
  (`654c25ef-14b1-4edc-88bf-dd0da34e5097` in place of `d9caf4f5-3212-4716-94db-0e7c845c96cc`) and `agent_status` `idle`.
  A later `herdr pane read wB:p2M` showed the banner, the line `/clear` and an empty input prompt, with no marker word
  of the first prompt. This is why step 5 of the reuse prompt reads `agent_session.value` and the state.
- 2026-11-13: the first line of `ListAgents` in the session gave the same own name and session ref before and after the
  clear: `This session is measure-910 [3832fc]`. A message from the session with `SendMessage` to `orchestrator-docs`
  arrived after the clear.
- 2026-11-13: the clear made a new transcript file. The record of the turns after the clear holds no text of the first
  prompt. It holds the marker word of the first prompt only from the third prompt on, because that prompt names the
  marker on purpose. The user confirmed this reading.
- 2026-11-13: the filled session prompt went in with `herdr pane send-text wB:p2M "$PROMPT2"` and then
  `herdr pane send-keys wB:p2M enter`, both with exit code 0. The text went in as one argument, with no quote step. The
  state was `working` and then `done`. The pane showed the start line, then the first reply on three lines, as the
  `LINE-BREAK` words say. The single quote in the first-reply text stayed.
- 2026-11-13: a message with `SendMessage` from `orchestrator-docs` to the name of the test session showed in the pane
  as an unread message. The session waited at its input prompt and did not read it.

For the 2026-10-25 trust-prompt fact of #519, see [#519](../task-subagent/first-refine.md).

On 2026-11-20, a session measured two problems of the herdr path on one machine. On that day, `claude --version` printed
`2.1.330` and `herdr --version` printed `0.9.3`.

- 2026-11-20: twice, a session ran `herdr pane send-text` and then `herdr pane send-keys <pane id> enter` in one call,
  and the Enter had no effect. The first target was the orchestrator pane, for a decision message of a question session.
  The second target was a question pane, for a close request of the orchestrator. In both cases the text went into the
  pane and the message stayed unsubmitted. A later Enter submitted each message.
- 2026-11-20: a quoted here-document does not fill in `$HERDR_PANE_ID`, so the header of a decision message went out
  with that literal text. The session then filled in the value with shell substitution after the here-document, and the
  header showed the real pane id.

The cause of the unsubmitted Enter is a guess. The guess is that the Enter arrives while the pasted text still comes in.
No one measured this cause, and no one measured the wait of one second.

On 2026-11-22, a session measured the `MSG` lines of the message number in a shell that sends nothing. On that machine,
`bash --version | head -1` printed `GNU bash, version 5.2.37(1)-release (x86_64-pc-linux-gnu)`. The command:

```sh
bash -c 'HERDR_PANE_ID=w1:p2; IFS= read -r BODY <<'"'"'EOF'"'"'
text with $HOME and `x`
EOF
MSG="QUESTION-PANE $HERDR_PANE_ID orchestrator-m31-1 m3: $BODY"; printf "%s\n" "$MSG"'
```

The output, with exit code 0:

```text
QUESTION-PANE w1:p2 orchestrator-m31-1 m3: text with $HOME and `x`
```

So `m3` stays literal, the shell fills in `$HERDR_PANE_ID`, and the shell expands nothing in the body. In this line, the
first colon that has a space after it is the colon after `m3`. The colon of `w1:p2` has no space after it. The same form
with the body `ACK m3. The report arrived.` and `MSG="PANE-OWNER orchestrator-m31 orchestrator-m31-1: $BODY"` printed
this line, with exit code 0:

```text
PANE-OWNER orchestrator-m31 orchestrator-m31-1: ACK m3. The report arrived.
```

The rules of this page no longer use `SendMessage`. The records above that name `SendMessage` and `ListAgents` stay as
facts of the old path. No one measured a send with `herdr pane send-text` into a session that is in a turn. No one
measured a send into a pi pane in either direction. No one measured a newline inside `send-text`, or the wait for the
ack. No one measured the header or the ack with the message number through `herdr pane send-text`. No one measured a
context clear in a pi session. No one measured that a pi orchestrator can start an opener subagent, a reuse subagent or
a write subagent.

On 2026-11-22, two question sessions showed an extra line before their first reply. Each line came after a note of
Claude Code that asked for a status. These are two separate observations of the sessions, and no one else measured them.

- 2026-11-22: the question session of the question pane `question-planner-page`, with the question id
  `orchestrator-m31-235`, read its start docs. At that time, `docs/dev/question-pane.md` had 1728 lines by `wc -l`. Its
  report of round 1 gives Claude Code 2.1.330 for this run, and no one recorded how the session read this version.
  During the reads, Claude Code added a note that said, word for word:
  `The user hasn't heard from you in a while — say in a few words what you're doing, then continue.` The session then
  showed the extra line "I am still reading my rules. The question follows after the reads." After the report of round
  1, `claude --version` printed `2.1.330 (Claude Code)`. This is the installed version at that time, not a measure
  inside the question session.
- 2026-11-22: the question session of the question pane `question-1024-comment`, with the question id `tasker-48-6`,
  read its start docs. At that time, `docs/dev/question-pane.md` had 1790 lines, and the proposal gives no method of the
  count. During the reads, Claude Code told the session that the user had not heard from it in a while and asked for a
  short status line. These are the words of the proposal of the session, not the words of the note. The words of the
  note and the Claude Code version of this run are not known. The session then showed the extra line "Still reading my
  rules, then I show the question."

No one measured how often Claude Code sends this note, or after how long a wait. No one measured whether the start line,
shown again, satisfies the note, for example whether Claude Code sends the note again after the start line.

No one measured the search of the open issues in a question pane. Two question sessions reported searches of the issues
in their panes on 2026-11-23, and no one else measured these runs. No one measured a check request or a check answer
through `herdr`. No one measured a permission prompt or a denial for a list or a read of the folder of the draft files
by the orchestrator. This also holds for `drafts/`.
