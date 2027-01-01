---
name: planner-subagent-rules
description: Load this document when you start, prompt, or work as a planner subagent.
---

# Planner subagent

This page gives the rules for a [planner subagent](../shared/GLOSSARY.md). The readers are the orchestrator, the ticket
planner and each planner subagent. The main session of an ad hoc draft also reads
[The issue subagents](#the-issue-subagents).

A planner subagent turns one item of planning work into issues. For this work, it starts an
[issue-draft subagent](../shared/GLOSSARY.md), an [issue-review subagent](../shared/GLOSSARY.md) and an
[issue-post subagent](../shared/GLOSSARY.md), as the work needs. An issue subagent on this page is one of these
subagents.

[The ticket planner](../planner.md#the-ticket-planner) says which rules of this page hold for each kind of the ticket
planner.

## Terms

- A planning request is one send of work to an issue planner. [The planning requests](#the-planning-requests) gives the
  sends. A planning request holds one or more items of planning work.
- An item of planning work has the meaning that [the glossary](../shared/GLOSSARY.md) gives. [The start](#the-start)
  gives how a planning request splits into items of planning work.
- The result of a planner subagent is the text of its `SubagentHandback` call.
- The metadata of an issue is its milestone, its labels, its state, its board column and its priority. A blocked-by link
  is not metadata on this page.
- A settled question is a question of a result that a rule of the docs or a fact of the code on `origin/main` answers.
  [A settled question](#a-settled-question) gives the rules. A settled answer is its answer, with its reason. On this
  page, a settled answer comes from a rule of the docs or a fact of the code. It is never a word of the user. In
  [question-pane/question-pane.md](../question-pane/question-pane.md) and
  [handoff-orchestrator.md](../orchestrator/handoff-orchestrator.md), the term "settled answer" means an answer of the
  user that the pane owner accepted. This page does not change those uses.
- A kept rule is a rule of the docs that the planner subagent follows. [The kept rules](#the-kept-rules) gives them.
- On this page, keep N is item N of The kept rules. Change N is item N of [The changed rules](#the-changed-rules). Drop
  N is item N of [The dropped rules](#the-dropped-rules).
- An item with a match is an item that names a match. [The terms of a match](#the-terms-of-a-match) gives the terms.

## The provider of the orchestrator

On this page, the provider is the provider with which the orchestrator or the ticket planner started, as
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) says.

Only an orchestrator with the provider `claude` starts a planner subagent through its current Agent path. The ticket
planner uses the planner subagent start path of its provider. It does not use a new tool or change
`maxPlannerSubagents`. See [The seam of a provider](../../config.md#the-seam-of-a-provider).

## The planning requests

Each send of the docs to an issue planner is a planning request. These rules give such a send:

- The planner bullet of
  [The prompt of a task subagent](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent), and each rule that
  sends work to the planner as that bullet says.
- [The capture and the next step](../orchestrator/quota.md#the-capture-and-the-next-step) of quota.md.
- The paragraph of [The items of a handoff file](../shared/handoff.md#the-items-of-a-handoff-file) about an old
  orchestrator.
- Each relay, request, open finding, accepted proposal and recurrence that an orchestrator
  [question pane](../question-pane/question-pane.md#a-question-pane) sends to its planner.
- The planning request of late matches that
  [The check of the pane owner](../question-pane/question-pane.md#the-check-of-the-pane-owner) gives.

For each item of planning work, an orchestrator with the provider `claude` follows [The start](#the-start). An
orchestrator with another provider starts no planner subagent. The ticket planner sends each ticket and each pane
proposal to a fresh planner subagent.

The orchestrator joins a planning request of late matches with the item of its proposal, as
[A joined item](#a-joined-item) says. The request names the proposal and the report that gave it.

## The start

The orchestrator and the ticket planner start planner subagents under their own rules. A task subagent, a question
session and a planner subagent start none.

At the arrival of a planning request, the starter splits it into its items of planning work. It judges which parts form
one item of planning work. The split never divides one [pane proposal](../shared/pane-proposals.md) into two items. The
split never splits the answers of [A draft that needs the user](#a-draft-that-needs-the-user). The starter starts a
fresh planner subagent for each item of planning work. It sends no item to a planner subagent that runs or that ended.
The reason: a message to an ended subagent starts it again, as
[the answer-wait rule](../shared/limits.md#the-answer-wait-rule) says. A new start gives each item of planning work a
new context.

The ticket planner can send the `HOLD:` message of
[The hold of the planned tickets](../planner.md#the-hold-of-the-planned-tickets) to a planner subagent that runs. This
message is no item of planning work.

For an orchestrator and for the ticket planner, [The count of planner subagents](#the-count-of-planner-subagents) gives
the running limit.

The starter uses the subagent start path of the provider with which its session started, as
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) says. Both starters do these steps for each
planner subagent start:

1. Run `tasker show-config --repo <key>` and read the entry `sessions.<role>.subagents.issue-planner`. Read also its
   three nested entries `sessions.<role>.subagents.issue-planner.subagents.issue-draft`,
   `sessions.<role>.subagents.issue-planner.subagents.issue-review` and
   `sessions.<role>.subagents.issue-planner.subagents.issue-post`. `<role>` is the role of the starter, `orchestrator`
   or `ticket-planner`. The three issue keys are `issue-draft`, `issue-review` and `issue-post`. See
   [`sessions`](../../config.md#sessions).
2. If the read fails, follow [the failure rule](../shared/limits.md#the-failure-rule). Then pass no `model` and no
   `effort`. The fields `model_issue_draft`, `model_issue_review` and `model_issue_post` of the prompt are then `null`,
   if the overrides give no value.
3. If the read works and gives no entry, do not start the subagent. Name the missing path, for example
   `repos.<key>.sessions.orchestrator.subagents.issue-planner`. This is a failed start. This step also applies to a
   missing entry of one of the three issue keys. The paragraph "If the configured start call fails, the start failed" of
   [The start](#the-start) gives the next steps.
4. If the read gives an entry, pass the `effort` of the entry. Pass the `model` of
   [The model of the start](#the-model-of-the-start).
5. Pass the subagent type `general-purpose`. Never pass the type `fork`.
6. Pass the name of [The name](#the-name) with the `name` option of the Agent tool.
7. Pass the prompt of [The prompt](#the-prompt).

These steps read the entries `issue-planner`, `issue-draft`, `issue-review` and `issue-post`.
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) win over the entry, also after a failed read. The
three fields of the prompt hold the values after the overrides. After a handoff of a ticket planner or of an
orchestrator, the stored entries win over the configuration, as
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) says.

A subagent of the type `fork` gets the context of the orchestrator. The type `general-purpose` holds the Agent tool.

If the configured start call fails, the start failed. A refused Agent call and a missing entry of step 3 are also failed
starts. After an orchestrator start fails, the orchestrator asks the user in its question pane, as the planner bullet of
[The prompt of a task subagent](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) says. After a start
of the ticket planner fails, [The ticket planner](../planner.md#the-ticket-planner) gives the steps.

### The count of planner subagents

A counted starter is an orchestrator or a ticket planner. At most `maxPlannerSubagents` planner subagents of one counted
starter run at the same time. The count is the key `maxPlannerSubagents` in the entry of the role of the counted
starter, a whole number above 0. The key has no default. A read that gives no value counts as a failed read.

For the worker numbers of a ticket planner, follow [The name](#the-name).

Before each decision whether a waiting item of planning work starts, the counted starter reads the count. It runs
`tasker show-config --repo <key>` and takes the count from the output. The path is
`.sessions.orchestrator.maxPlannerSubagents` for an orchestrator and `.sessions["ticket-planner"].maxPlannerSubagents`
for a ticket planner. One run can also serve step 1 of [The start](#the-start). A read fails when the exit code is not 0
or when the output is not JSON. It also fails when the output gives a value of this path that is not a whole number
above 0. After a failed read, [the failure rule](../shared/limits.md#the-failure-rule) applies. Then the count for that
decision is 3.

A lower count stops no planner subagent that runs. The counted starter starts no new one until the count of the running
ones is under the new count. 3 is the count that the orchestrator used before the key existed. No doc gives a tested
limit of Claude Code for this count.

The count covers each planner subagent that the counted starter started and that runs, whatever its item is. For the
ticket planner, the item can be a ticket, a pane proposal or an answer of the user. All these planner subagents share
one limit.

A new planner subagent after an end with no report, as [The life of a planner subagent](#the-life-of-a-planner-subagent)
says, counts. A late report that starts an ended planner subagent again is not a start of the counted starter, so that
planner subagent does not count.

A planner subagent whose wait a word of the user ended holds no place in the count, as
[The wait before a handoff](#the-wait-before-a-handoff) says. For the ticket planner, this rule holds for each planner
subagent, whatever its item is. If such a planner subagent sends no report and gets no end notification, a word of the
user ends the wait for it.
[The wait and the item before a handoff](../shared/pane-proposals.md#the-wait-and-the-item-before-a-handoff) gives the
wait in a handoff, and it covers only pane proposal files. The known limits of
[The wait before a handoff](#the-wait-before-a-handoff) give the result. Such a planner subagent makes no path busy, as
[The wait for a busy path](#the-wait-for-a-busy-path) says.

In the ticket planner, an item over the limit waits. It keeps its pane proposal file or its work record. When the count
of the running planner subagents falls below the limit, a waiting item can start. Each other start rule still holds, as
[The wait for a busy path](#the-wait-for-a-busy-path) and [The ticket planner](../planner.md#the-ticket-planner) say.
The limit sets no order for these waiting items.

For the first spec of a milestone, no item starts before the yes of the user to
[the ticket list](../planner.md#the-ticket-list). That section also gives the times at which this order does not hold.
For a ticket set planner, no item starts before the yes to its ticket list.

Before each start of a planner subagent, the counted starter follows
[The wait for a busy path](#the-wait-for-a-busy-path).

In one session of the orchestrator, two planner subagents never give two drafts one file name in the folder of
[The prompt](#the-prompt), with one exception. The known limit about a compaction in this section is that exception.
This also covers the draft of an ended planner subagent that waits for a decision of the user. Each new draft file name
of a planner subagent starts with its own name and `-`, for example `plan-4-terms.md`. The limit of 24 characters still
holds. The planner subagent chooses each draft file path in a prompt, so this needs no read and no new command.

The cost: up to `maxPlannerSubagents` planner subagents and as many subagents of the three kinds run in the session of
the counted starter. Only the session of an orchestrator also has task subagents. Each planner subagent that a late
report starts again adds one to each count. No doc gives a tested limit for these counts. More pulls of the local clone
can start at the same moment. [Step 1: pull the local clone](../shared/doc-reads.md#step-1-pull-the-local-clone) gives
the failures of such pulls and their recovery.

The orchestrator runs the count read of [the orchestrator folder](../shared/limits.md#the-orchestrator-folder) before
each start of a planner subagent. [The name](#the-name) gives the count that follows from it.

These known limits hold:

- Each planner subagent makes its table of the needs and the likely files only from its own drafts. So two planner
  subagents that post at about the same time can miss a blocked-by link between their two issues.
- The duplicate search right before a post can miss an issue that another planner subagent posts at the same moment.
- A late report can start an ended planner subagent again. That planner subagent does not count, and it makes no path
  busy, as [The wait for a busy path](#the-wait-for-a-busy-path) says. It judges the findings of the report and writes
  the record file of its draft. At the same moment, a planner subagent of an answer of the user can run on the same
  draft. Then the two write one record file and can write one draft file. The orchestrator sees the start again only at
  the second result.
- While the bar of [the orchestrator folder](../shared/limits.md#the-orchestrator-folder) holds, the orchestrator runs
  no count read. A new draft goes to the old folder, so it can get the file name of an older draft there. The new draft
  and its record file then overwrite the old ones.
- After a compaction of the context, the orchestrator can lose the counts that it gave in its session. Then it can give
  a name again. Two planner subagents of one session can then have one name, and their files can clash. This breaks the
  rule that each name is new in the session of the orchestrator, as the paragraph that starts "In one session of the
  orchestrator" gives it. No one measured what the Agent tool does with a repeated name.

### The wait for a busy path

Two planner subagents never work on one draft or one match at the same time. Before each start, the starter compares
resolved draft and match paths with the busy paths. If a path of the item is busy, the starter starts no planner
subagent for that item. The item keeps its proposal file and waits for the result of the planner subagent that makes the
path busy. The starter then tries the next item that waits. The reason: two planner subagents on one draft file
overwrite the draft file and the record file of each other. For a pane owner of the
[pane proposal files](../shared/pane-proposals.md), a running planner subagent is each planner subagent that the pane
owner started and that still runs.

These terms hold for this wait:

- A running planner subagent has started and has not yet given a result or ended. For an orchestrator and for the ticket
  planner, the count also includes each running planner subagent, as
  [The count of planner subagents](#the-count-of-planner-subagents) says.
- The paths of an item are each path that the words of the item give as a match, and the proposal file of the item. For
  an item of an answer of the user or of a settled answer, its draft file path is a path of the item too. The paths of a
  joined item are the paths of each of its items. A draft path or issue key supplied as a match state counts as one of
  the item's paths. For example, this includes the draft path from the result when its proposal file has the state
  `ended` of [The proposal state file](#the-proposal-state-file). Before the start, the starter writes each draft path
  or issue key of a match state into the proposal file of the item that has that match. If the write fails or gets a
  denial, that item does not start at that decision, as the paragraph that starts "A read of these paths can fail" says
  for a read. Before it compares the busy paths, the starter resolves each path of a match. A path of a proposal file
  that has a result gives the draft path or the issue key of that result. The compare then uses both paths. While the
  bar of the fallback holds, the session keeps the path. Each proposal number that the kept file of a join lists stays a
  path of the joined item while its planner subagent runs. A match that names that proposal file means the joined item,
  so the item waits for the result of the joined planner subagent. After that result, the proposal number is no path.
- A record file, a report file or a body file of a draft stands for its draft file, as in
  [The check of the pane owner](../question-pane/question-pane.md#the-check-of-the-pane-owner).
- If a path is a path of its own item, a running planner subagent makes the path busy. It also makes busy each path in
  the folder of the draft files whose file name starts with its name and `-`. An example is `plan-4-terms.md` for
  `plan-4`.
- A busy path is a path that a running planner subagent makes busy.
- An orchestrator start list is the step of [The proposal file](#the-proposal-file) that starts its waiting items. It
  runs at the arrival of an item, after a result and at the end of the start steps. The ticket planner tries its waiting
  items when an item arrives, when a path becomes free and when its count falls below the limit. It also tries them at
  the yes of the user to [the ticket list](../planner.md#the-ticket-list). If the spec stays, it also tries them at the
  end of the stop of [A gap in the approved spec](../planner.md#a-gap-in-the-approved-spec). It also tries them at the
  end of [the reconcile](../planner.md#the-reconcile).

A planner subagent that its starter started earlier at the same start list is a running planner subagent too. The wait
also holds when the draft file path of a new item is a match of the item of a running planner subagent. An example: a
running planner subagent has an item that names `plan-3-rules.md` as a match. Later, an item of an answer comes with the
draft file path `plan-3-rules.md`, and that item waits too. An item with no busy path starts under the count limit of
its orchestrator or ticket planner.

If two paths name the same file, they are the same path. A path can be a full path or a file name only. A file name only
of a draft names its file in the folder of the draft files. `proposals/<number>.md` names its file in the starter's
proposal folder. For each other path, the starter judges which file the path names, and this judgment is open on
purpose.

An orchestrator item that waits for a busy path is still an [item of planning work that waits](#the-proposal-file). So
[The check of the pane owner](../question-pane/question-pane.md#the-check-of-the-pane-owner) still finds it.

The orchestrator takes item paths and busy paths from its proposal files. The ticket planner takes them from its
proposal files, its work records and its session. The proposal files hold the item text word for word, so the paths stay
through a compaction. A proposal file with the state `ended` makes no path busy. While the bar of the fallback of
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder) holds, the orchestrator takes both from its
session.

For an outside proposal, the work record holds each draft path and each issue key of a match. The milestone planner
never writes them into the outside proposal file. The paths of the item are the outside proposal file, the work record
and each path or key in that record. An outside proposal with a state other than `waiting` makes no path busy.
[The work on an outside proposal](../shared/pane-proposals.md#the-work-on-an-outside-proposal) gives the work record.
For an outside proposal, this paragraph wins over the other rules of this section.

A read of these paths can fail or get a denial of
[the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule). Then
[the failure rule](../shared/limits.md#the-failure-rule), the tool-block rule and the fallback of The orchestrator
folder apply for the orchestrator. A failed read of one item or its proposal and match paths blocks only that item at
that decision. A failed read of the busy paths of a running planner subagent blocks all comparisons for that decision.
The ticket planner reports a failed or denied read in its tab. It starts no item whose paths it cannot compare. It keeps
that item and its proposal record.

While the bar holds, the orchestrator reads no proposal file, and the compare uses its session. The read of a proposal
file runs again only after the next word of the user ends the bar. While the bar holds, the session can lack the paths,
for example after a compaction. If the session lacks the paths of an item that waits, that item does not start. If the
session lacks the paths of a running planner subagent, no item starts until the bar ends.

A busy path has these states:

- Not started: a planner subagent that has not started makes no path busy. An item that waits makes no path busy.
- Running: after a planner subagent starts and before it gives a result or ends, it makes its paths busy.
- Ended: after a planner subagent gives a result or ends, it makes no path busy.

Another rule can keep its place in the count after an end with no report. Then the hold of the place wins, and the paths
of that planner subagent stay busy while it holds the place. The draft of an ended planner subagent that waits for a
decision of the user is not busy.

After an end with no report, the orchestrator starts one new planner subagent for the same item, as
[The life of a planner subagent](#the-life-of-a-planner-subagent) says. That start also gets the compare of this wait.
If a path of the item is busy, the item waits, and its later start is still the one new planner subagent. An end with no
report adds no start list. An item that waited for a path of the ended planner subagent starts at the next start list.

These known limits hold:

- A planner subagent that a late report starts again holds no place in the count, so it makes no path busy.
- A planner subagent whose wait a word of the user ended in a handoff holds no place in the count, as
  [The wait before a handoff](#the-wait-before-a-handoff) says. So it makes no path busy.
- The name of a file of another draft can start with the name of a running planner subagent and `-`. An example is a
  draft of an earlier session. An item that names such a file waits with no clash. The cost is a longer wait only.
- The wait lasts as long as the planner subagent of the busy path runs, with its review loops. No time limit ends it.
- An item A can wait for a busy path, and a later item B can name the proposal file of A as a match with full cover.
  Then B can start before A, against the order of arrival. The paths of B then make the proposal file of A busy, so A
  waits for the result of B. The cost: B works on a match whose planner subagent did not run yet, and A starts later.
  For part cover, B joins A instead, as [A joined item](#a-joined-item) says, if A still waits. The limit still holds
  when A already runs.
- After an end with no report, an item that waited for a path of the ended planner subagent waits until the next start
  list. The cost is a longer wait only.

### The model of the start

The parameter `model` of the Agent tool accepts only the four family words `sonnet`, `opus`, `haiku` and `fable`. If the
`model` of the entry is one of these values, the orchestrator passes that value as the `model`.

For each other value, the orchestrator first drops a suffix `[1m]`. Then it maps the value to a family word:

- `claude-opus-*` gives `opus`.
- `claude-sonnet-*` gives `sonnet`.
- `claude-haiku-*` gives `haiku`.

For each value that the map does not name, the orchestrator passes no `model`. An example: the entry
`{ "model": "claude-opus-5-5", "effort": "high" }` gives `model: "opus"` and `effort: "high"`. The cost: a family word
can name another version than the full id. No one measured which version a family word picks.

### The name

The starter names each planner subagent `plan-<count>`. For an orchestrator, `<count>` is 1 above the count read and the
counts it gave in its session. With no prior number, `<count>` is 1. An example is `plan-1`. A name has at most 12
characters, of lowercase letters, digits and `-`. `plan-` and 7 digits fit.

The ticket planner uses the same count form. It chooses the next count above existing draft names and names already
issued, and keeps the ticket or proposal identity with the draft path.

An example: `drafts/` holds `plan-7-links.md`, `plan-7-links.findings.md` and `plan-12-terms-report.md`. The count read
gives 12, so the next name is `plan-13`. The reason: a record file of an old draft can approve a new draft by mistake,
if the new draft has the same file name. The cost: a longer count leaves fewer of the 24 characters of a draft file
name.

The name of each issue subagent of a planner subagent starts with the name of the planner subagent and `-`.
[The start of an issue subagent](#the-start-of-an-issue-subagent) gives the rules of these names. The Agent tool refuses
a name of more than 64 characters, as
[The prompt of a task subagent](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) says. The limit of 12
characters keeps room for the rest of each such name.

### The proposal file

A proposal file holds one item of planning work. The orchestrator uses `proposals/<number>.md` in its orchestrator
folder. The milestone planner uses `ticket-planner/<n>/proposals/<number>.md` for its pane proposal files and its work
records. A ticket set planner uses `proposals/<number>.md` in its run folder for the same files. For a pane owner of the
[pane proposal files](../shared/pane-proposals.md), the file of the item of a pane proposal is the pane proposal file.
The orchestrator folder gives its reads, calls and fallback.

The folder `proposals/` of a role is its one queue. It holds both kinds of file: the pane proposal files and the work
records. The first line of each new proposal file is the field `File kind`.
[The kind of a file](../shared/pane-proposals.md#the-kind-of-a-file) gives the two values. For example, the orchestrator
writes `File kind: pane proposal` for an accepted proposal and `File kind: work record` for a lesson.

Only a `claude` orchestrator queues items of planning work and writes orchestrator proposal files under these rules. An
orchestrator with another provider sends each item at once through its existing path and writes no proposal file.

A Claude orchestrator writes a proposal file for each item at arrival, including an item whose planner subagent starts
at once. The file has the state `waiting` of [The proposal state file](#the-proposal-state-file) until the result, so a
compaction during the run loses no item. The file stays after the result. A failed read of one proposal blocks that item
at that decision. Other items whose paths can be read and compared can start.

Before the write, the orchestrator lists `proposals/` with `ls`. `<number>` is 1 more than the highest number that
`proposals/` holds or that the orchestrator gave in its session. If neither holds a number, `<number>` is 1. So the
orchestrator never uses a proposal number again in one session, and the order of the numbers is the order of arrival.
For example, `4.md` has the state `ended`, and `5.md` has no row in the proposal state file. Then the next item gets
`proposals/6.md`.

The same number rule holds for the pane proposal files and the work records of the ticket planner. The files of both
kinds count. [The folder and the name](../shared/pane-proposals.md#the-folder-and-the-name) gives the rule for its
folder.

The proposal file holds each fact of [The prompt](#the-prompt) that comes from the item. These facts are the words of
the planning request that belong to the item, word for word, its sender, its date and the source of each fact. An item
can come from an answer of the user or from a settled answer. Then the file also holds the draft path, the questions and
the answers, each with its source. The source is the words of the user word for word, or the reason of
[A settled question](#a-settled-question). The file stands alone, as a
[question file](../question-pane/question-pane.md#the-question-file) does.

When fewer than `maxPlannerSubagents` planner subagents run, the orchestrator lists `proposals/` and reads its
[proposal state file](#the-proposal-state-file). It starts the planner subagent of the next item of planning work that
waits, in the order of arrival, lowest number first. It does this at the arrival of an item, after a result and at the
end of its start steps. It starts planner subagents until `maxPlannerSubagents` run or no item waits. Before each start,
the orchestrator follows [The wait for a busy path](#the-wait-for-a-busy-path). An item with a busy path keeps its
proposal file and waits.

An item that waits is a proposal file with the state `waiting` whose planner subagent does not run. While the bar of the
fallback holds, an item that waits is an item that waits in the session. These files are not items that wait:

- A file whose write of the state `ended` failed.
- A file whose write of the name failed, until the next word of the user.
- For step 2 of [The wait before a handoff](#the-wait-before-a-handoff), a file that a stop of the queue holds.
- For [The wait before a handoff](#the-wait-before-a-handoff), the file of a planner subagent whose wait a word of the
  user ended. A result of that planner subagent after the write of the handoff file changes no state.
- At a start with no handoff file, each file that `proposals/` holds at the end of the start steps, until the word of
  the user. [A stop with no handoff](../../orchestrator.md#a-stop-with-no-handoff) gives the steps.
- A file of a draft that still has an open question, until the answer to the last open question of the draft, or until
  an answer drops the draft. See [A settled question](#a-settled-question).
- A late-match file, until the result of the planner subagent of its item, as [A joined item](#a-joined-item) says. This
  holds also while a replacement of that planner subagent waits for its start. After two ends with no report, the next
  word of the user ends this wait, as A joined item says.
- A file whose join failed, until the next word of the user.

Before the start of a planner subagent, the orchestrator writes the name of that planner subagent into its proposal
file. The name is `plan-<count>` of [The name](#the-name). The file holds the tie of the item and the planner subagent,
so the tie stays through a compaction. If the write of the name fails, the orchestrator starts no planner subagent from
that file until the next word of the user.

At a result, the orchestrator records the state `ended` for one proposal file and keeps the file. That file has the
state `waiting` and names the sender of the result as its own planner subagent. A result whose sender no such file names
changes no state, for example a second result of the same planner subagent. A result through `SendMessage` after a
refused `SubagentHandback` call is also a result. If the write of the state `ended` fails,
[The failures of the state file](#the-failures-of-the-state-file) applies.

These two cases stop the queue:

- The start fails. [The failure rule](../shared/limits.md#the-failure-rule) applies, and the orchestrator keeps the
  file. The orchestrator also asks the user in its question pane, as [The start](#the-start) says.
- The planner subagent and its one restart both end with no report. The orchestrator tells the user and keeps the file.

After such a case, the orchestrator starts no new planner subagent until the next word of the user. Each planner
subagent that runs goes on, and the orchestrator handles each of its results. The reason: the next list gives the same
file again. The user decides.

A file can still have the state `waiting` at the write of the handoff file, for example the file of a failed start. The
new orchestrator finds such a file at the end of its start steps.

These known limits hold:

- After a compaction or a handoff, an item of planning work that a stop of the queue held can get a planner subagent
  again. This also holds for an item of planning work whose write of the state `ended` failed.
- A planner subagent that runs again for a kept proposal file can post a duplicate issue on GitHub. Right before each
  post, the search of [Before a post](../shared/issues.md#before-a-post) looks for the same change in all the issues of
  the repo, open and closed. This search lowers the risk.

#### A joined item

A joined item is one item that the orchestrator made from two items before a planner subagent starts. These rules hold
for it.

- The tie. The proposal file of an item from a report of a question pane also holds the report that gave it: the pane
  id, the question id and the message number. The orchestrator ties a proposal of a report to its proposal file by these
  facts and by the words of the proposal. This judgment is open on purpose. The orchestrator can also tie a request by
  its session. If its session holds the result of the proposal, it uses that result. The tie fails only if neither the
  proposal files nor the session give one item.
- The join for part cover. Before the start of a planner subagent for an item A, the orchestrator reads the matches that
  the words of A give. Take a match B that is a proposal file or an item that waits, with the cover "in part" in the
  words of A. If B still waits and names no planner subagent, the orchestrator joins A and B. Full cover gets no join,
  as [The work for each cover](#the-work-for-each-cover) says. If the words of the user in item A keep the change apart
  from match B, the orchestrator makes no join. Item A starts alone, and step 1 of
  [The work for each cover](#the-work-for-each-cover) applies. This judgment is open on purpose. In doubt, the
  orchestrator makes no join.
- The late matches. At the arrival of a planning request of late matches, the orchestrator ties it to the item of its
  proposal. Three cases follow, and a fourth case covers a failed tie.
  - If that item still waits, the orchestrator joins the late matches with it.
  - If its planner subagent runs, the late-match item waits for its result. The late-match file names the item by its
    proposal number and names the planner subagent that runs for the item. If that planner subagent ends with no report,
    the orchestrator starts one new planner subagent for the same item, as
    [The life of a planner subagent](#the-life-of-a-planner-subagent) says. The new planner subagent takes the place of
    the first one, and the orchestrator writes its name into the late-match file. The result of the replacement releases
    the file, as the result of the first planner subagent does. If the write of the new name fails,
    [the failure rule](../shared/limits.md#the-failure-rule),
    [the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) and the fallback of
    [The orchestrator folder](../shared/limits.md#the-orchestrator-folder) apply. Then the late matches wait for a
    decision of the user. After the result, the orchestrator writes the draft path or the issue key of the result into
    the late-match file as one more match. Then the item waits as each other item. If that planner subagent and its
    replacement both end with no report, the queue stops, as [The proposal file](#the-proposal-file) says, and after the
    next word of the user the late-match file is an item that waits, with the state `not known` for that match.
  - If its planner subagent already ended, the orchestrator takes the draft path or the issue key from that result in
    its session and writes it into the late-match file.
  - If the result gives two or more draft paths or issue keys, the orchestrator writes the one that holds the part of
    the proposal that the late match names. If it cannot tell which one, it writes each of them as a match. The planner
    subagent judges the cover of each, as [The cover of a match](#the-cover-of-a-match) says.
  - In either case above, if the result gave no draft and no issue, for example after a drop, the orchestrator writes
    that fact as the state of that match. The item then waits as each other item.
  - If the tie fails, the late matches wait for a decision of the user. The orchestrator asks in its question pane.
- The join itself. The joined item keeps the file with the lower number, so the order of arrival of the earlier item
  holds. The orchestrator appends the words of the other item to that file, word for word, with its sender, its date and
  the source of each fact. It then copies four facts of the other file into the kept file: the number, the pane id, the
  question id and the message number. It also copies each of these facts that the other file already holds from earlier
  joins. After these writes, it records the state `ended` for the other file.

  A later planning request of late matches for the other proposal still ties to the joined item, as The tie says. The
  prompt gives the state "joined into this item" for that match, as [The prompt](#the-prompt) says. One item then has
  one proposal file with the state `waiting`.

- The count. A joined item starts one planner subagent and takes one place in
  [The count of planner subagents](#the-count-of-planner-subagents).
- The calls. Each read and write of a join is a call on the three folders, also the write of a state.
  [The orchestrator folder](../shared/limits.md#the-orchestrator-folder),
  [the failure rule](../shared/limits.md#the-failure-rule) and
  [the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) apply, with the fallback. If the write of the
  kept file fails or gets a denial, no join happens, and both files keep the state `waiting`. The two items then wait
  for a decision of the user and do not start. If only the write of the state `ended` fails,
  [The failures of the state file](#the-failures-of-the-state-file) applies.

  While the bar holds, the orchestrator joins the two items in its session and writes no file. After the bar ends, the
  orchestrator writes the kept file before it starts either item. If `proposals/` holds the other file, the orchestrator
  then records the state `ended` for it, as The join itself says.

- The planner subagent reads no proposal file. The prompt gives the words of each joined item.

These rules need no change in [limits.md](../shared/limits.md),
[allowed-commands.md](../orchestrator/allowed-commands.md) or [permissions.md](../orchestrator/permissions.md). The
planner subagent gets no new command. A join is a call of the orchestrator on its own three folders, and The
orchestrator folder already covers each such call.

The cost of the part-cover join is a new write of the orchestrator into the proposal file of another item, and a change
in the order of the work of the matched item. The cost of the late-match join is new reads and writes of the
orchestrator, and the tie of a proposal of a report to its proposal file. A wrong tie joins the wrong items. The user
sees the join in the result.

### The proposal state file

The proposal state file records the states of the proposal files of one owner. An owner is a session of this table:

| Owner                  | State file                                                      | Folders of its proposal files                                                                        |
| ---------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| The orchestrator       | `proposal-states.md` in its orchestrator folder                 | `proposals/` in the same folder                                                                      |
| The milestone planner  | `ticket-planner/<n>/proposal-states.md` in its milestone folder | `proposals/` in `ticket-planner/<n>/` of the same milestone, and the folder behind each outside link |
| The ticket set planner | `proposal-states.md` in its run folder                          | `proposals/` in the same folder                                                                      |

Each owner writes only its own state file. The spec planner keeps no proposal state file. An orchestrator with a
provider other than `claude` writes no proposal file, so it keeps no state file.

The file is a Markdown table with the columns `Proposal file` and `State`. It has the form of `question-states.md` of
[The question file](../question-pane/question-pane.md#the-question-file). The first column gives the path of the
proposal file from the folder of the state file. An example:

```markdown
| Proposal file  | State |
| -------------- | ----- |
| proposals/4.md | ended |
```

A proposal file has one of these states:

- `waiting`: the item of the file waits or runs. A file with no row has this state, so a new file needs no row. For a
  work record from before the state file existed, a missing row gives no state.
- `ended`: the work of the owner on the file ended.

The state `waiting` is wider than the term "an item that waits" of [The proposal file](#the-proposal-file). That term
names only an item whose planner subagent does not run.

An outside proposal has the states `waiting`, `posted`, `dropped`, `duplicate` and `in spec`.
[The states of the outside proposals](../shared/pane-proposals.md#the-states-of-the-outside-proposals) gives them. For
an outside proposal, that section wins over the rules of this section.

An own pane proposal of the ticket planner can also have the state `in spec`. The new approved spec then covers it.
[The reconcile](../planner.md#the-reconcile) gives this state.

The owner records the state `ended` and keeps the file at each of these points:

- The result of the planner subagent of the file. This also holds for a work record. The work record of an outside
  proposal is an exception.
  [The work on an outside proposal](../shared/pane-proposals.md#the-work-on-an-outside-proposal) says when it ends, and
  that rule wins.
- The join of two items, for the file of the other item, after the write of the kept file.
- The drop of a ticket by the user after the yes to the ticket list, for a work record with no started planner subagent.
  [A gap in the approved spec](../planner.md#a-gap-in-the-approved-spec) gives the rule.
- The drop of a ticket with no posted issue by the new approved spec, for its work record.
  [The reconcile](../planner.md#the-reconcile) gives the rule.
- The write of the pane proposal file of an approved kept finding that changes or drops a planned ticket.
  [The kept findings](../planner.md#the-kept-findings) gives the rule.

The state `ended` does not say that a post exists. A result with a question also ends its file. The answer of the user
comes as its own item with its own file. No session deletes the file, as
[the artifact rule](../shared/limits.md#the-artifact-rule) says.

A rule can use the existence of a proposal file, for example as a sign of open work. For such a rule, a file with the
state `ended` counts as a file that is gone. The states `posted`, `dropped`, `duplicate` and `in spec` count in the same
way. The number of a new proposal file still comes from all files of the folder, also the files with the state `ended`.

#### The read and the write of a state

Before the write of a row, the owner reads the entire state file. The write keeps each other row. If the read fails or
gives only a part of the file, the owner writes nothing.

A planner owner follows the read and write steps of `question-states.md` in
[The question file](../question-pane/question-pane.md#the-question-file), except the rule for a missing file. The
orchestrator uses the forms of a read and a write of
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder).

Before the first row, a missing state file is an empty table and no failure. The owner makes the file at its first row.
After that, a missing state file is a failed read. The owner judges which case applies, and this judgment is open on
purpose.

#### A row with an old path

A layout step of tasker can move a proposal file to a new path. [The steps](../code/data-root.md#the-steps) gives the
step for the old pane proposal files. The step changes no row of a state file, so a row can name an old path.

At each start, the ticket planner looks for such rows right after it reads its state file. It does this before it uses a
state. If the session is sure which file the row names, it changes the path in the row to the new path. The row keeps
its state. If the session is not sure, the row stays as it is. The judgment is open on purpose.

The reason: a wrong change marks another file as `ended`, and the work of that file is lost. If the row stays, the moved
file has the state `waiting`. The cost is a question about an item that can be finished.

Two examples show the rule:

- A row names the old path of `5.md` with the state `ended`. The session is sure that the file is now `proposals/5.md`.
  Then the row gets the path `proposals/5.md` and keeps the state `ended`.
- A row names the old path of `2.md` with the state `ended`. The queue had its own `2.md`, so the step gave the moved
  file the name `6.md`. The session is not sure which file the row names. Then the row stays, and `proposals/6.md` has
  the state `waiting`.

The rows of the outside proposals keep their paths, because the step does not move these files. If the write of the
changed rows fails, the session tells the user the path and the error. The old rows then stay.

#### The failures of the state file

A failed or partial read of the state file follows the rule for a failed list of the folder of the proposal files. It is
never an empty table. For the orchestrator, the fallback of
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder) applies. For a pane owner,
[The failures at a start or a handoff](../shared/pane-proposals.md#the-failures-at-a-start-or-a-handoff) applies.

A failed or partial read right before the write of the state `ended` counts as a failed write of that state. After a
failed write of the state `ended`, the owner tells the user the path of the proposal file. In its session, it does not
count the file as an item that waits. This also holds for the item of a handoff file. There, the owner treats the file
as a file with the state `ended`.

For the orchestrator, the fallback also applies, and a write that the bar stops counts as a failed write. A join at a
time of the bar keeps its own rule of [A joined item](#a-joined-item). For a pane owner, the failure starts no hold of
[The hold after a failed write](../shared/pane-proposals.md#the-hold-after-a-failed-write).

The known limit: after a compaction or a handoff, the item can get a planner subagent again.

## The prompt

Both starters use `prompt-templates/planner/planner-subagent.md`. The prompt has one JSON block with these fields:

- `starter_name`, `starter_role` and `scope` give the starter and the item's scope.
- `draft_folder` gives the absolute draft folder. The orchestrator uses its data-root `drafts/` folder, or
  `/tmp/tasker/<orchestrator own name>/drafts/` while its fallback bar holds. For data root
  `/home/u/.local/share/tasker`, repo key `codeguru42/tasker` and milestone title `M31 — Orchestrator`, the folder is
  `/home/u/.local/share/tasker/codeguru42-tasker/m31-orchestrator/orchestrator/drafts/`. Each new draft file name of the
  planner subagent starts with its own name and `-`, for example `plan-4-terms.md`. The milestone planner gives
  `ticket-planner/<n>/drafts/` of its milestone folder. A ticket set planner gives `drafts/` of its run folder.
- `subagent_name` gives the planner subagent's name.
- `sender` and `date` give the source item details.
- `docs_to_read` gives the paths, one per line, or `null`.
- `model_issue_draft`, `model_issue_review` and `model_issue_post` give the entries after the overrides, or `null`.
- `match_states` gives each match and its state, one per line, or `null`. For a waiting match, list each open question
  with its kind and ID and say whether an answer for that draft waits.

The prompt gives the item and its sources in separate plain text placeholders. The renderer encodes each JSON value
once. Text and line lists use JSON strings. An absent structured value uses `null`.

The normal doc list is `docs/planner-subagent.md`, `docs/dev/planner-subagent/planner-subagent.md` and
`docs/dev/planner.md`. The planner subagent reads each other doc only when a step needs it. It follows
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule). If `docs_to_read` is `null`, it reads no doc and starts
no subagent. It returns a result that says the prompt named no doc to read.

The allowed-command list is the planner subagent list in
[allowed-commands.md](../orchestrator/allowed-commands.md#the-planner-subagent). Both starters pass that list under its
existing rules. The ticket planner reads the list before it starts a planner subagent.

The prompt gives each match state from the starter's records and session. A state can say that the draft waits for a
user decision, is posted, was dropped, no longer has a file, is not made, or was joined into another item. A matching
proposal that has left the queue gives its result path or issue key. The starter gives each waiting match's open
questions with their kind and ID and says whether an answer for that draft waits.

Every posted match includes its issue key. If an issue key cannot be determined, the starter uses the existing
`not known` state. An unknown state blocks draft work. The orchestrator takes each state from its proposal files,
question files and session. A failed or denied read of orchestrator state follows
[the failure rule](../shared/limits.md#the-failure-rule),
[the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) and the fallback of
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder). Then the state is `not known`. After a
compaction, the session can lack a post or a drop.

The fields `model_issue_draft`, `model_issue_review` and `model_issue_post` hold the entries after the overrides, as
strings or `null`. If a field is `null`, the read of the configuration failed and the overrides give no value for this
entry.

The planner subagent uses the supplied entries to set the model and effort when it starts issue subagents. If an entry
is `null`, it passes no model and no effort. After a failed read, an entry can have only a model or only an effort. Then
it passes only this value.

The prompt gives the sender, date and source of each item. For an answer item, it also gives the draft path, each
question, and each answer with its source. A user answer is exact user text. A settled answer gives its reason. A fact
from docs or code is not user text and gives no user-only approval. For joined items, the prompt gives each item's own
sender, date and sources.

The ticket planner uses the same draft path for later answers. For an outside proposal, the item also gives the
milestone of the draft, as
[The work on an outside proposal](../shared/pane-proposals.md#the-work-on-an-outside-proposal) says.

The reason for the folder: the rule holds for the orchestrator's data-root folder. A file of the orchestrator folder
stays through a reboot, and a reboot clears `/tmp`. A draft that waits for the user is then not lost. No session with no
role writes in `drafts/`, so an ad hoc draft never has the file name of a draft there. The reason of
[planner.md](../planner.md) for `/tmp` holds only for a draft in the old folder.

## The result

The planner subagent asks the user nothing and tells the user nothing. It returns its result to its starter. The starter
handles ordinary results, questions and failures under its own role rules.

The planner subagent returns one result to its starter with `SubagentHandback`. It reports as a task subagent reports to
the orchestrator. A kept rule can say that the planner tells, asks or reports to the user, or that it sends a message.
For the planner subagent, the fact or the question goes in its result. An example is the report after each post or drop
of [The post of a draft](../planner.md#the-post-of-a-draft).

The result names each complete post. For a draft that waits for a decision of the user, the result gives the path of the
draft file and each question. [A draft that needs the user](#a-draft-that-needs-the-user) gives the kinds and the order
of these questions. The result also gives each finding that the planner subagent dismissed. The result gives each issue
as its plain key, as [the issue-link rule](../shared/working-with-the-user.md#the-issue-link-rule) says for a message
between two sessions.

For a draft that a [hold](../planner.md#the-hold-of-the-planned-tickets) returned, the result says that nothing posted.
It also gives these facts for the later post:

- The path of the draft file.
- The path of the last report of its issue-draft subagent.
- For a change of an open issue, the issue key and the start hash.
- Each blocked-by link of the draft, with its reason.

The issue-post subagent can skip a write of a planned ticket because a task of the issue started. The result then says
that the issue is in flight, and it asks no question about it. [The reconcile](../planner.md#the-reconcile) gives the
next step of the ticket planner.

The planner subagent runs no round of `/session-review`. The reason: the skill deletes memory notes, as
[Limits](../shared/limits.md#limits) says for a task subagent. The result gives each lesson of the work of the planner
subagent.

After a [refused `SubagentHandback` call](../shared/limits.md#the-answer-wait-rule), the planner subagent sends the same
result to its starter with `SendMessage` and `to: "main"`. The first line of the message says that Claude Code refused
the `SubagentHandback` call. If this send also fails, the starter gets no report. Then
[The life of a planner subagent](#the-life-of-a-planner-subagent) gives the steps of an end with no report.

The starter handles a result under its own role rules. The orchestrator handles its results in this way:

1. Show each report of the result as a progress report in the own tab.
   [The kinds of report](../shared/working-with-the-user.md#the-kinds-of-report) says what the tab gives for a report of
   another session, a draft that waits, and a post or a drop. Show the report of a security gap at once, as
   [A draft that needs the user](#a-draft-that-needs-the-user) says. The intro of
   [orchestrator.md](../../orchestrator.md) gives this form for each report.
2. Handle each lesson of the result as a lesson of a final report.
3. Ask each question of the result that is not settled in the own
   [question pane](../question-pane/question-pane.md#a-question-pane), as an open question of the orchestrator. For each
   other question, follow [A settled question](#a-settled-question). Each asked question gets a
   [question file](../question-pane/question-pane.md#the-question-file). The text of the question names its kind and the
   path of its draft file. The question ids follow the order of the result.
4. Take each answer of the user and each settled answer as part of an item of planning work. A draft with two or more
   questions and an answer that drops a draft are exceptions, as
   [A draft that needs the user](#a-draft-that-needs-the-user) says.
5. If the result says that each question about the remaining findings of a posted match draft is moot, drop each of
   these questions as moot work, as [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user)
   says. The text of each such question in a pane does not change.

The new planner subagent of such an item follows change 6.

An orchestrator of a set scope also reads the board after a result that reports a posted change that an issue of the set
waited for. The orchestrator judges whether an issue waited for the change. This judgment is open on purpose. The read
is an event read, as
[The event reads of a set scope](../orchestrator/pick-the-tickets.md#the-event-reads-of-a-set-scope) says.

### A settled question

The user gets a question only for a choice that the docs and the code do not settle. A rule of the docs or a fact of the
code on `origin/main` can answer a question of a result. Then the orchestrator answers it and does not ask the user.

Before the orchestrator asks a question of a result in its pane, it reads the docs and the code on `origin/main` that
the answer depends on. It reads them as the bullet of
[A question of the user](../shared/working-with-the-user.md#a-question-of-the-user) that starts "Before the session
answers a question" says. The orchestrator chooses the files. The two bullets of
[A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user) that start "A rule of the docs on
`origin/main` can answer a question" and "Before a decision of the user or a recommendation" still hold.

The orchestrator judges if a rule or a fact settles the question. Each limit of the bullet that starts "A rule of the
docs on `origin/main` can answer a question" holds, also for a fact of the code. In doubt, the question is not settled.
For a planner question, the limit on a change of a rule of the docs reads in this way: a settled answer changes no rule
of the docs itself. It only chooses among the choices of a draft. The planner subagent reviews and posts that draft
under its own rules.

The orchestrator does not ask the user a settled question and starts no question pane for it. A settled question is not
an open question of the orchestrator in the meaning of [Terms](../question-pane/question-pane.md#terms) of
question-pane.md.

The settled answer goes to the planner subagent with its reason:

- For a rule of the docs, the reason quotes the rule and names its doc and its section.
- For a fact of the code, the reason names the file path, the fact and the commit hash of the read. After a passed
  [step 1](../shared/doc-reads.md#step-1-pull-the-local-clone) of the doc-read rule, the hash is `<head>` of step 1.
  After [the old read](../shared/doc-reads.md#the-old-read), the hash is the hash of `origin/main` after the fetch, as
  [the re-read rule](../shared/doc-reads.md#the-re-read-rule) reads it.

The text says that the answer comes from a rule of the docs or a fact of the code and not from the user. It does not
start with `From the user:`.

For each settled question, the orchestrator shows a progress report in its own tab. The report gives the question, the
answer and the reason, in the form of step 1 of [The result](#the-result).

A settled answer is part of an item of planning work, as step 4 of The result says for an answer of the user. The start
follows [The start](#the-start). For a draft with two or more questions, the settled answer joins the answers of the
other questions. The new planner subagent starts after the last answer, as
[A draft that needs the user](#a-draft-that-needs-the-user) says. The prompt gives the draft path, the questions and the
answers, each with its source. A draft can still have an open question when its settled answer comes. Then the
orchestrator writes the proposal file of the settled answer at once, as [The proposal file](#the-proposal-file) says for
an item of planning work at its arrival. The file holds the draft path, the questions and each answer so far, each with
its source. The orchestrator starts no planner subagent from that file until the answer to the last open question of the
draft. Each later answer of that draft joins the same file.

A settled answer can drop a draft only if a rule or a fact already holds the whole change of the draft. Keep 4 permits a
drop with no approval of the user. Then the drop bullet of A draft that needs the user holds for the settled answer: the
answer ends the draft, and the orchestrator asks no other question of that draft. The item of planning work of the draft
holds that answer and each earlier answer, in the one proposal file of the draft, and it starts at once. In each other
case, a settled answer drops no draft.

The new planner subagent handles a settled answer with the steps that the planner docs give for an answer of the user to
that question. Examples are the bullets of [The escape hatch](../planner.md#the-escape-hatch) that start "If the
answer", and change 6. It passes the answers and their reasons on to each issue-draft subagent that it starts for the
draft. A draft never records a settled answer as a decision or as a word of the user.

These questions are never settled. The orchestrator still asks each of them in its question pane:

- A question for an approval that a rule keeps for the user, for example the question about the remaining findings and
  the approval of a comment in [Before a post](../shared/issues.md#before-a-post). The comment of
  [the close of a dropped ticket](../planner.md#the-close-of-a-dropped-ticket) needs no approval of its own.
- A question of a kind of choice that still goes to the user first. The bullet of A decision of the user that starts
  "The user can let the session decide" lists these kinds, for example a security gap and a change of scope. A change of
  a planned ticket by [the reconcile](../planner.md#the-reconcile) needs no such decision of the user.
- The approval of a measure that changes [the state of the user](../task-subagent/plan-review.md#the-state-of-the-user).

A question about a choice between two or more designs is settled if a rule of the docs or a fact of the code picks one
design. Otherwise the orchestrator asks the user. A settled answer that leaves the draft unchanged does not approve the
draft. It only removes that reason for the wait of the draft. If the answers of the other questions of the draft also
permit the post, the new planner subagent posts the draft, as keep 4 permits.

An answer that does not come from the user never gives an approval or a choice that a rule keeps for the user. Examples
are [The rules for the user alone](../planner.md#the-rules-for-the-user-alone) and the approval of a comment in Before a
post.

If the read fails, the question is not settled. The orchestrator follows
[the failure rule](../shared/limits.md#the-failure-rule) and then asks the question in its question pane, as before.

A failed start of the new planner subagent follows [The start](#the-start), as for an answer of the user.

For a pane proposal file,
[No drop with no word of the user](../shared/pane-proposals.md#no-drop-with-no-word-of-the-user) wins.

### A draft that needs the user

A draft that needs the user is a draft of a planner subagent that waits for a word of the user before its post. This
also covers the draft of a comment on an issue. The kind of such a draft is the reason for its wait.

For a planner subagent, these six kinds take the place of the list of decisions of
[The escape hatch](../planner.md#the-escape-hatch). Each kind keeps the words of its source.

1. A security gap. The sources are the item "A security gap." of The escape hatch and the paragraph of
   [The findings and the edge cases](../issue-draft.md#the-findings-and-the-edge-cases) that starts "The paragraph
   before this one".
2. A new feature, or a change of a behavior that a user sees. The source is the item of The escape hatch that starts
   with these words, with its second paragraph. The exception for a feature in the source of the draft stays. So a
   request of the user that asks for the feature, for example a decision message of a pane, gives no question of this
   kind.
3. A choice between two or more designs, where each one has a real cost. A choice of the place or the words of a doc
   change stays a choice of the ticket plan.
4. A change of scope of an issue in flight. A change of a planned ticket by [the reconcile](../planner.md#the-reconcile)
   needs no such decision of the user.
5. A comment on an issue. The sources are three places. The first is the term of The review loop of a draft that starts
   "A comment on an issue is not a draft". The second is the bullet of
   [The rules for the user alone](../planner.md#the-rules-for-the-user-alone) that starts "A comment on an issue". The
   third is the first bullet of [Before a post](../shared/issues.md#before-a-post). Change 9 gives its actors.
   [A comment post](../issue-post.md#a-comment-post) of [issue-post.md](../issue-post.md) gives the post of the approved
   comment. The comment of [the close of a dropped ticket](../planner.md#the-close-of-a-dropped-ticket) needs no
   approval of its own.
6. A measure that needs a change of [the state of the user](../task-subagent/plan-review.md#the-state-of-the-user). The
   source is the item of The escape hatch that starts "A measure that needs a change". Keep 3 keeps the measure as an
   open question of the report. Change 2 puts it in the result. Keep 6 leaves its approval to the user. The question
   gives the command of the measure. The reason: the issue can get a tested fact before its post. The cost: each such
   measure takes a turn of the question pane.

Each kept rule that names a kind of The escape hatch names one of these six kinds for a planner subagent. Two examples
follow. The first is the paragraph of [The issue subagents of a planner](../planner.md#the-issue-subagents-of-a-planner)
that starts "Before the planner sends a question of a report to the user". The second is each place of issue-draft.md
that names a kind of The escape hatch, for example its paragraph that starts "The report gives a question for the user".
The reason: the issue-draft subagents of a planner subagent follow issue-draft.md. A session with no role keeps the list
of The escape hatch.

Sometimes the reviews end and a finding of one of the six kinds is still open. Then the draft is a draft of that kind.
The source is the last item of the list of The escape hatch, which starts "A finding of one of these kinds".

A question of another kept rule keeps the path of [The result](#the-result) and is not one of the six kinds. Examples:

- The bullet of [The post of a draft](../planner.md#the-post-of-a-draft) that starts "If the planner cannot tell which
  case applies".
- A tool block.
- An issue subagent that ends twice with no report, as [The wait for an issue subagent](#the-wait-for-an-issue-subagent)
  says.
- A failed read or write of the record file.
- A failed compare of a match.
- Words of the user that name no single issue.

The remaining findings are the term of [The issue subagents](#the-issue-subagents). The result gives one more question
about them, for each draft with remaining findings. For each remaining finding, the question gives its place in the
draft, its rule or fact, and the recommendation of the review. It has three choices: post the draft as it stands, change
it, or drop it. The planner subagent gives its recommendation and the cost of each choice.

The form of the result: for each draft that needs the user, the result gives one question for each kind of the draft. It
gives one more question for the remaining findings of the draft. Each question names its kind, or the words "remaining
findings". Each question follows [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user). It
gives a summary of the draft and the path of the draft file, not the text of the draft. A question about a comment also
gives the exact text of the comment, because the user approves that text word for word. The result also gives each other
fact of such a draft that [The result](#the-result) gives, for example each finding that the planner subagent dismissed.

The result numbers its questions in this order:

1. A security gap.
2. A new feature, or a change of a behavior that a user sees.
3. A choice between two or more designs.
4. A change of scope of an issue in flight.
5. A measure that needs a change of the state of the user.
6. A comment on an issue.
7. A question of another kept rule.
8. The remaining findings.

These numbers are not the numbers of the list of kinds above. A comment is kind 5 and order 6. Two questions of one
number keep the alphabetic order of the names of their draft files. The reasons for the order:

- The report of an issue-draft subagent gives a security gap first. The paragraph of
  [The findings and the edge cases](../issue-draft.md#the-findings-and-the-edge-cases) that starts "The paragraph before
  this one" says so.
- Items 2 to 5 of the order keep the order of the list of The escape hatch. That order starts at its item of a new
  feature and ends at its item of a measure.
- Items 6 to 8 are not on that list, so they come last.

A security gap also goes in the result as a report, with the time that the gap starts.
[Core features first](../shared/working-with-the-user.md#core-features-first) says to tell the user about a security gap
at once. Step 1 of the steps of the orchestrator shows this report at once. The question about the gap still waits for
its place in the list order.

The orchestrator handles the questions of one result in these ways:

- It gives the question ids of one result in the order of the numbers of the result. So key 3 of the list order of
  [Start](../question-pane/question-pane.md#start) orders the questions of one result that tie on keys 1 and 2 by these
  numbers. Keys 1 and 2 still come first.
- The text of each question that it gives to the pane names the kind of the question, or the words "remaining findings",
  and the path of the draft file.
- The path of an answer stays as
  [The pane owner handles a decision](../question-pane/question-pane.md#the-pane-owner-handles-a-decision) gives it in
  its first paragraph. The same holds for two other places. One is the paragraph of
  [The question session](../question-pane/question-pane.md#the-question-session) that starts "A question session starts
  no subagent that plans, drafts, reviews or posts an issue". The other is the sentences that start "A planner subagent
  is never the sender of a question of a pane".
- One answer is one item of planning work, except in the two cases that follow. For a draft with two or more questions,
  all the answers of the draft form one item of planning work. A settled answer of the draft joins them. The item has
  one proposal file, and the prompt gives each question with its answer and source. Its planner subagent starts only
  after the answer to the last open question of the draft. For such a draft, this rule wins over step 4. The reason: the
  sentence of The escape hatch that starts "A planner posts nothing for such a draft" bans each post before the answer
  to each question.
- An answer that rejects or drops a draft ends the draft. A settled answer that drops a draft does the same, as
  [A settled question](#a-settled-question) says. The orchestrator asks no other open question of that draft. It drops
  each such question as moot work, as
  [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user) says. The item of planning work of
  the draft then holds that answer and each earlier answer of the draft, in the one proposal file of the draft. The item
  waits for no other answer of the draft. It starts at once, under
  [the count of planner subagents](#the-count-of-planner-subagents). That planner subagent reports the drop.

The steps with each answer are the steps of change 6. For the remaining findings, the answer "post the draft as it
stands" accepts the draft with no change. The bullet of The escape hatch that starts "If the answer accepts the draft
with no change" gives this rule. That answer approves the draft, as [The count of reviews](#the-count-of-reviews) says,
so the new planner subagent starts the post with no new review. "Change it" is an answer that changes the draft, so a
new issue-draft subagent and new reviews follow.

## An item with a match

An item with a match is an item of planning work that names a match. A match is an issue, a draft or a proposal file
that the check of the pane owner or the words of the item name as one that holds the change. Without a rule, a change
that the user wants in an existing draft can become a second issue. The user said: "I think this already has a proposal
or draft, too" and "this should be added to the existing proposal/draft". This section puts such a change into its
match. The reason is the same as in the cover rule below: a match is the place where the change belongs, and a second
issue for it splits one piece of work in two.

### The terms of a match

- An item with a match is one of three kinds. The first is an accepted proposal or recurrence with its matches. The
  second is an open finding of a final report with its matches. The third is the planning request of late matches that
  [The check of the pane owner](../question-pane/question-pane.md#the-check-of-the-pane-owner) gives.
- The change is the part of the item that a match can hold.
- The match draft is a match that is a draft file. It is in the folder of the draft files that that section defines, or
  it is a draft of the check.
- The cover is how much of the change a match holds. It is "in full", "in part" or none.
- A posted match is a match that is an issue on GitHub.
- A joined item is an item that the orchestrator joined with another item, as [The proposal file](#the-proposal-file)
  says.

### The cover of a match

The planner subagent judges the cover again. This judgment is open on purpose. A match can change after the check, and
the answer of the check decides nothing. For a match that the docs bar the planner subagent from reading, for example a
proposal file, it takes the cover of the item. For two or more matches, it judges which part of the change goes into
which match.

### The work for each cover

Follow these steps in this order.

1. The words of the user in the item win. If they keep the change apart, make a new draft.
2. For each match, this step wins over its cover. If one of these cases holds for a match, make no change for that
   match: it has no cover; the change is not one ticket; its draft is gone, because its state says dropped or its file
   no longer exists, as [A missing draft file](#a-missing-draft-file) gives; it is a draft of a comment; or it is
   outside the folder of the draft files. Follow the steps for their cover for each other match. Take the part of the
   change that no other match takes, as [The cover of a match](#the-cover-of-a-match) says. Make a new draft for that
   part. If no part is left, make no new draft.
3. For full cover, make no new draft and change nothing. This is a drop with no approval of the user, as keep 4 permits.
   A match with no draft yet follows this step too. For a pane proposal file,
   [No drop with no word of the user](../shared/pane-proposals.md#no-drop-with-no-word-of-the-user) wins.
4. For part cover of a match draft that waits, start an issue-draft subagent with the match draft and the change. The
   planner subagent does not change the draft itself. The rule of one ticket is in
   [The scope of a ticket](../issue-subagents.md#the-scope-of-a-ticket). The count of reviews starts again, as
   [The count of reviews](#the-count-of-reviews) says. The planner subagent posts nothing, except that a match draft
   with no other open question posts after a review with no finding at all, as
   [The count of reviews](#the-count-of-reviews) says. A new question goes in the result only after a review that finds
   something. After a review with no finding and a post, no new question follows. A question that the escape hatch
   requires for the draft still goes in the result, for example a choice between two designs or a security gap.
5. For part cover of a posted match, start an issue-draft subagent with the issue key and the change, as for a change of
   an open issue. The reviews of [The count of reviews](#the-count-of-reviews) follow. Then the three cases of
   [The post of a draft](../planner.md#the-post-of-a-draft) apply: an open issue with no task, an issue in flight and a
   closed issue.
6. Read the state of the match for this step, not the words of the item. If the state is "joined into this item", the
   planner subagent works on both items, as [The proposal file](#the-proposal-file) says. The kept file holds the words
   of the other item, with its reference to the matched proposal file. If the match has no draft yet, has part cover,
   and has another state, the join did not happen. Then that match takes no part of the change, and the planner subagent
   names it in its result. Step 6 makes no draft of its own, because the one new draft of step 2 holds the part that no
   match takes.
7. A new draft names each posted match with full or part cover by its issue key and the overlap. It names no draft file
   and no proposal file.

### A failed read of a match

The planner subagent can fail to read a match draft. The state of a match in the prompt can also be "not known". In both
cases, [the failure rule](../shared/limits.md#the-failure-rule) or
[the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) applies. The planner subagent changes no draft
and makes no new draft for the whole item. A failed read is never a missing, dropped or waiting draft. For the bar, see
[A failed call on a file of a draft](#a-failed-call-on-a-file-of-a-draft).

### The result for each match

For each match of an item, the result gives these facts:

- The path of the match.
- The cover: in full, in part or none.
- The action. It is one of these: no change, the changed match draft, the change of an open issue with its key, a new
  draft, a post after a review with no finding, as [The count of reviews](#the-count-of-reviews) says, or nothing after
  a failed read.
- The reason for the action.

For a changed match draft, the result also gives a short summary of the change. If the draft does not post, the result
says that the draft still waits for its open questions. After a post of the case of
[The count of reviews](#the-count-of-reviews), the result says that the draft posted, and it names each question about
the remaining findings of the draft as moot, each with its question id. Step 5 of [The result](#the-result) gives the
work of the orchestrator for these questions.

### The decided choices

The user decided four choices for this section. The source is an answer in a question pane, relayed in the feedback of
plan v1 of #1097. The date is 2026-11-26.

- OD1, the state of a match. The answer is "a". The orchestrator gives the state of each match in the prompt. The cost:
  new reads and new facts in the prompt. After a compaction, the session can lack a post or a drop.
- OD2, part cover of a match with no draft yet. The answer is "b". The orchestrator joins the two items before a start.
  The cost: a new write of the orchestrator into the proposal file of another item, and a change in the order of the
  work of the matched item.
- OD3, the planning request of late matches. The answer is "b". The orchestrator joins the late matches with the item of
  the proposal. The cost: new reads and writes of the orchestrator. The orchestrator must tie a proposal of a report to
  its proposal file.
- OD4, a match draft that waits only for the question about the remaining findings. The answer is "2 b", and it is
  narrow. The planner subagent posts the draft only after a review with no finding at all. A finding from an earlier
  review also stops the post. The cost: a post before the answer to a question that the user saw. The orchestrator drops
  each such question of another draft from a result.

### The known limits of a match

These known limits hold:

- A planner subagent that a late report starts again makes no path busy. A planner subagent whose wait a word of the
  user ended in a handoff also makes no path busy. In either case, two planner subagents can overwrite the draft file
  and the record file of each other.
- The cover is a judgment of the planner subagent, so two planner subagents can judge it in two ways.
- A match can change after the check of the pane owner, and the state in the prompt can be old. After a compaction, the
  session of the orchestrator can lack a post or a drop.
- A failed read of one match stops the whole item, also when the other matches are good.
- The planner subagent reads no proposal file, so it takes the cover of such a match from the item.
- Each question about the remaining findings in a pane keeps its text, also after a post that makes it moot.
- After full cover, the user can later drop the match draft. The change then goes with it. The result named the match,
  so the user saw this before the drop.
- After full cover of a match with no draft yet, the planner subagent of the matched item can later drop or change its
  work. The change then goes with it. The result named the match.
- A new draft of step 2 beside a match draft that waits names no draft file, as step 7 says. So after a later post of
  the match draft, neither issue names the overlap. The result named the match, so the user saw the overlap.

The join adds these limits. A joined item can be large, so one planner subagent works longer and the wait of other items
for its paths grows. A wrong tie of a late-match request to its proposal file joins the wrong items.

## No metadata

The planner subagent changes no metadata of an issue, except that the issue-post subagent sets priority after a
confirmed recurrence comment on an issue in `codeguru42/tasker`, under
[A recurrence](../shared/issues.md#marked-comment-count-and-priority). The issue-post subagent makes the automatic raise
or applies an explicit priority approved by the user for the same post round. It makes at most one set. The planner
subagent makes no priority write. It moves no card, adds or removes no label, closes or reopens no issue, and moves no
issue to another milestone. This rule wins over each other kept rule that asks for such a change. This exception follows
the user's decision on 2026-11-30.

The issue-post subagent makes each write of a post, as
[The writes of an issue-post subagent](../issue-post.md#the-writes-of-an-issue-post-subagent) says. Its create call of a
new issue gives each label and, if the issue has one, the milestone. [Before a post](../shared/issues.md#before-a-post)
gives the call. This create call is an exception to the rule before this one.

[The close of a dropped ticket](../planner.md#the-close-of-a-dropped-ticket) is the other exception. The issue-post
subagent posts its comment and closes the issue. The planner subagent runs no `gh` write for it.

The planner subagent gives each issue-post subagent each blocked-by link of the report of the issue-draft subagent, with
its reason. It also gives each link to an issue that it posted before for another draft, with its reason. The issue-post
subagent adds each such link and removes a link of a race, as
[The steps of a post](../issue-post.md#the-steps-of-a-post) says.

A kept rule can ask for a change of metadata. Examples are the recommendation of
[A recurrence](../shared/issues.md#a-recurrence) and a move of an issue into "Future". The planner subagent then makes
no change. Its result gives the proposed change and its reason.

## The milestone of an outside proposal

If `scope` starts with `outside proposal`, this `scope` holds no milestone title. Then the planner subagent picks the
milestone of each new issue of the item. This rule wins over each other rule that names a milestone for such an issue.
An example is the rule for the milestone "Docs" in
[The milestone of an issue](../issue-subagents.md#the-milestone-of-an-issue).

The user can name a milestone for such an issue, or say that the issue gets no milestone. These words of the user stand
in an answer or in the outside proposal file. The word of the user for no milestone counts as `none`. The value of the
user wins over the pick of each planner subagent. If the user gives more than one value, the newest value wins.

The value `none` of the user needs no read of the open milestones, so a failed read does not stop that post. For each
other value of the user, the planner subagent reads the open milestones and finds the one full title that matches the
value. It does this before the next issue subagent of the draft starts, also before an issue-post subagent. The planner
subagent judges which title matches. This judgment is open on purpose. The planner subagent gives the full title, or
`none`, to each issue subagent of the draft.

If no title matches, or if more than one title matches, the planner subagent posts no new issue of the draft. It also
picks no milestone itself. Its result gives the value of the user and asks for the full title.

An earlier planner subagent can already have a pick for a draft of such an issue. Then the item gives this milestone or
`none`. If the user gives no value, the planner subagent uses this value for the draft and picks no other one. An absent
milestone never counts as `none`. For this milestone, this rule wins over the rule that an absent fact has the value
`none`.

If the item gives no value for a draft, the planner subagent reads the open milestones and picks a value. It does this
before the next issue subagent of the draft starts. This also holds before an issue-post subagent. The read gives the
milestones with their descriptions:

```sh
gh api --paginate 'repos/codeguru42/tasker/milestones?state=open&per_page=100'
```

The planner subagent judges whether one of these milestones fits the issue. This judgment is open on purpose. If a
milestone fits, the planner subagent gives its title to each issue subagent of the draft. If no milestone fits, the
planner subagent gives them the milestone `none`.

The source in each issue-draft prompt and each issue-review prompt of such an issue starts with this line:

```text
The item is an outside proposal, and its milestone follows the rule for outside proposals.
```

For this line, this rule wins over the rule that a prompt gives the source word for word. The prompt of an issue-post
subagent has no source, so it gets no such line.

If the read fails, the planner subagent posts no new issue that needs the read. Its result gives the command and the
error, and the item waits for a decision of the user. A comment or a change of an open issue needs no milestone. So a
failed read does not stop such a post.

The result of the planner subagent names the picked milestone, or `none`, for each draft of a new issue that is not
posted. If the user gave the value, the result names the full title that the read found, or `none`. If the read found no
single full title, the result names the value of the user. Then a later planner subagent does the read again. If a draft
has no value, the result says so and does not give `none`.
[The work on an outside proposal](../shared/pane-proposals.md#the-work-on-an-outside-proposal) says where the milestone
planner keeps the value.

## The milestone of a ticket with no milestone

A [ticket set planner](../planner.md#the-yes-and-the-posts) plans the tickets of its ticket list. For each item about
such a ticket, its `scope` starts with `ticket with no milestone`. The `scope` holds no milestone title.

Each new issue of such an item gets the milestone `none`. This rule wins over each rule that gives such an issue a
milestone. An example is the rule for the milestone "Docs" in
[The milestone of an issue](../issue-subagents.md#the-milestone-of-an-issue).

The planner subagent gives `none` to each issue subagent of the draft. It reads no open milestones for the draft and
picks no milestone.

The source in each issue-draft prompt and each issue-review prompt of such an issue starts with this line:

```text
The item is a ticket with no milestone, so its issue gets the milestone `none`.
```

For this line, this rule wins over the rule that a prompt gives the source word for word. The prompt of an issue-post
subagent has no source, so it gets no such line.

The rule holds only for a new issue of the ticket list. A pane proposal of the same session gets another `scope`, and
its new issue follows [The milestone of an issue](../issue-subagents.md#the-milestone-of-an-issue).

## The kept rules

In each kept rule, "the planner" and "each planner" also name the planner subagent. The lists of this section, of The
changed rules and of The dropped rules win over each rule that they name. If two items name one rule, the drop list
wins, and then the change list. A named section means only its text before its first subsection. Each subsection has its
own item.

The planner subagent keeps these rules:

1. The text of [The issue subagents of a planner](../planner.md#the-issue-subagents-of-a-planner) before its first
   subsection, and the text of [The review loop of a draft](../planner.md#the-review-loop-of-a-draft) before its first
   subsection. The planner subagent leaves out the paragraph that starts "Each starter gives the issue subagent the
   list". So it keeps the paragraphs that start "Issue-draft, issue-review and issue-post subagents do", "Before a
   planner subagent starts the first issue-draft subagent", "The reason: each review costs", "The planner then does each
   step after the reviews", "Before the planner sends a question of a report", "A change of the draft after a report",
   "For a change of an open issue", "If an issue-draft subagent of a change of an open issue", "If an issue subagent
   ends with no report", "The fact of the first sentence of the bullet", "The fact of that bullet also holds" and "The
   planner gives each draft file a name". The bans of an issue-review subagent stand in
   [The bans of an issue-review subagent](../issue-review.md#the-bans-of-an-issue-review-subagent), and
   [The prompt of an issue subagent](#the-prompt-of-an-issue-subagent) gives its prompt. Change 3, change 5, change 6,
   change 7 and drop 7 leave out parts of these rules. Change 8 gives their actors.
   [The count of reviews](#the-count-of-reviews) gives the count of reviews.
2. [The wait for a report](../planner.md#the-wait-for-a-report). The planner subagent is the starter of each of its
   issue subagents. [The wait for an issue subagent](#the-wait-for-an-issue-subagent) gives its steps. Change 4 changes
   one bullet of a late report.
3. The first two paragraphs of [The state of the user](../planner.md#the-state-of-the-user): the ban, and the measure as
   an open question of the report.
4. These parts of [The post of a draft](../planner.md#the-post-of-a-draft): the post with no approval of the user, the
   duplicate search and the match of a closed issue. Also the drop with no approval of the user and the steps of a
   complete post. After a complete post, the planner subagent sends no message to an orchestrator. An orchestrator of
   another scope finds the change at its next read of the board.
5. The list of decisions of [The escape hatch](../planner.md#the-escape-hatch), and its last sentence "Each planner goes
   on with the other drafts". Also its sentence that starts "An edge case that an issue-draft subagent decided as". The
   planner subagent posts nothing for a draft that waits for a decision of the user. For a planner subagent, the six
   kinds of [A draft that needs the user](#a-draft-that-needs-the-user) take the place of the list of decisions.
6. [The rules for the user alone](../planner.md#the-rules-for-the-user-alone), as limits. The planner subagent does none
   of the actions of that list.
7. The bullet of [The order of the work](../planner.md#the-order-of-the-work) that starts "If a ticket that landed needs
   a change": a follow-up issue for a closed issue, and the comment rule. Change 9 gives the actors of its comment.
8. [The body of an issue](../issue-subagents.md#the-body-of-an-issue),
   [The blocked-by links](../issue-subagents.md#the-blocked-by-links) and
   [The milestone of an issue](../issue-subagents.md#the-milestone-of-an-issue) of issue-subagents.md. Also the bullets
   of [The scope of a ticket](../issue-subagents.md#the-scope-of-a-ticket) that start "What goes together in one ticket"
   and "[Core features first]". Also two bullets of [What goes in a ticket](../planner.md#what-goes-in-a-ticket). They
   start "If the user states a design fact" and "The work on this repo must continue on any machine".
9. In issues.md: [Before a post](../shared/issues.md#before-a-post),
   [The reads before the write](../shared/issues.md#the-reads-before-the-write) and the commands of
   [The blocked-by links](../shared/issues.md#the-blocked-by-links). Also the reads of
   [The project board](../shared/issues.md#the-project-board), and [A recurrence](../shared/issues.md#a-recurrence).
   Change 9 gives the actors of the recurrence comment and its priority step. The second paragraph of the first bullet
   of Before a post starts "Each planner posts a reviewed draft". For the planner subagent,
   [The count of reviews](#the-count-of-reviews) gives the approval of a draft.
10. The paragraph of [The drafts of a session with no role](../planner.md#the-drafts-of-a-session-with-no-role) that
    starts "The reason for the folder". Change 7 gives the folder.
11. [The doc-read rule](../shared/doc-reads.md#the-doc-read-rule),
    [the failure rule](../shared/limits.md#the-failure-rule), the rules of [rules.md](../shared/rules.md) and
    [the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule).
12. These sections of working-with-the-user.md:
    [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user),
    [Core features first](../shared/working-with-the-user.md#core-features-first),
    [Fix the root cause](../shared/working-with-the-user.md#fix-the-root-cause),
    [Simplify over special rules](../shared/working-with-the-user.md#simplify-over-special-rules) and
    [The tools of a session](../shared/working-with-the-user.md#the-tools-of-a-session).
13. The first bullet of [Working with the user](../planner.md#working-with-the-user), which links to A decision of the
    user. The question goes in the result, in the form of that section.
14. The terms of the intro of [planner.md](../planner.md): the planner and the blocked-by link.
15. The source bullet of
    [The prompt of a task subagent](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent). The prompt of a
    planner subagent names the source of each fact, as [The prompt](#the-prompt) says.
16. [Wrong text of an open issue](../planner.md#wrong-text-of-an-open-issue): the change of the body of an open issue
    with wrong text and no task. Change 8 gives the actor of the post and of its reads.

## The changed rules

The planner subagent changes these rules:

1. The source of the work. The planner subagent takes only the item of planning work of its prompt.
2. Each report, question and draft for the user goes in the result, as [The result](#the-result) says. One such place is
   the third paragraph of [The state of the user](../planner.md#the-state-of-the-user). Another is the paragraph of
   [The escape hatch](../planner.md#the-escape-hatch) that starts "For a draft that waits for such a decision". Others
   are the report after each post or drop in The post of a draft. The bullets of
   [The blocked-by links](../issue-subagents.md#the-blocked-by-links) that name the chat with the user are also such
   places.
3. The names. The ad hoc name of a session with no role does not hold for the planner subagent.
   [The start of an issue subagent](#the-start-of-an-issue-subagent) gives the names of its issue subagents.
4. In The wait for a report, the bullet of a late report that starts "If the draft waits for a decision of the user".
   The planner subagent does not wait for the answer. It gives the findings of the late report in its result.
5. The planner subagent takes the model entries from its prompt and runs no `tasker show-config`.
   [The prompt of an issue subagent](#the-prompt-of-an-issue-subagent) gives the prompt of each issue subagent. At its
   start, an issue subagent reads only the documents of [The read rule](../issue-subagents.md#the-read-rule).
6. The steps with an answer of the user. They hold for the new planner subagent that gets the answer, as The result
   says. They also hold for a settled answer, as [A settled question](#a-settled-question) says. A settled answer gives
   no approval and no choice that a rule keeps for the user. One such step is in the outcome bullets of The state of the
   user, after "The answer of the user has one of these outcomes". So do the bullets of The escape hatch that start "If
   the answer", and its bullet that starts "The user can say". The paragraph of The issue subagents of a planner that
   starts "A change of the draft after a report" also gives such a step. The post of a comment after the approval of the
   user is such a step too, and change 9 gives its actor.
7. The folder of the draft files is the folder of [The prompt](#the-prompt). The paragraph that starts "The issue-draft
   subagent writes each draft to" gives the folder of a session with no role. That folder does not hold for the planner
   subagent. A draft keeps its folder. The draft file, the report file and the record file stand next to each other, in
   `drafts/` or in the old folder, also for an answer of the user while the bar holds. The folder of the prompt holds
   only the new drafts of the planner subagent. A draft from before this change, or from a time of the bar, stays in the
   old folder with its files. A reboot can still delete such a draft. Then [A missing draft file](#a-missing-draft-file)
   holds.
8. The actors of the work on a draft. The planner subagent starts the issue-draft subagent, the issue-review subagent
   and the issue-post subagent with the Agent tool, as the work needs. Each start of an agent and each wait for a report
   in the kept rules is a step of the planner subagent. [The issue subagents](#the-issue-subagents) gives the start
   rules of the issue subagents and the actor of each other step of the kept rules. No metadata already gives a post and
   each blocked-by link of a post to an issue-post subagent. In each kept rule, a new issue-draft subagent gets the
   reviews of [The count of reviews](#the-count-of-reviews). Examples are The state of the user, The escape hatch and
   the match with an open issue.
9. The actors of a comment on an issue. This change covers the comment of the comment rule of keep 7 and the recurrence
   comment of A recurrence. An issue-draft subagent drafts the comment, and an issue-review subagent reviews it. An
   issue-post subagent posts it after the review passes and the user approves it. For a recurrence, that same issue-post
   subagent confirms the comment and applies the automatic raise or the explicit same-round priority choice. The planner
   subagent posts no comment and makes no priority write itself. This change does not cover the comment of
   [the close of a dropped ticket](../planner.md#the-close-of-a-dropped-ticket). That comment gets no draft and no
   review, and it needs no approval of its own.
10. An item with a match follows [An item with a match](#an-item-with-a-match). That section wins over each kept rule
    that makes a new draft for the change.

For a planner subagent, change 9 wins over two sentences. They are in keep 1 and keep 6. Each says that a comment on an
issue is not a draft of The review loop of a draft. For a planner subagent, these sentences mean only that a comment
needs the approval of the user. The comment of
[the close of a dropped ticket](../planner.md#the-close-of-a-dropped-ticket) needs no approval of its own.

After a tool block, the planner subagent follows
[the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule). The result of an issue-post subagent gives the
exact command, the folder and the exact text of a denial. The planner subagent gives these facts in its own result.

## The dropped rules

The planner subagent drops these rules:

1. [Milestones](../shared/issues.md#milestones).
2. The rule for the name of a session. The bullet of Working with the user that starts "The name of a session is a noun"
   gives it.
3. The table of milestones of Working with the user. In The order of the work, the bullet that starts "The user decides
   when a milestone starts" also goes.
4. The question about the kinds of GitHub objects. The bullet of The order of the work that starts "If the request does
   not say which kinds of GitHub objects to make" gives it. The planner subagent writes only the text of issues, as
   [No metadata](#no-metadata) says.
5. The rounds of `/session-review`, as The result says.
6. The denial records of [planner.md](../../planner.md) and
   [The denial records](../shared/tasker-commands.md#the-denial-records). They need a word of the user.
7. The bullet that starts "A milestone can need manual steps", because the ticket planner makes that judgment. Also each
   rule only for a session with no role, as
   [The drafts of a session with no role](../planner.md#the-drafts-of-a-session-with-no-role) gives them. The paragraph
   of keep 10 is the one part of that subsection that stays.
8. Each change of metadata, as No metadata says.
9. The start docs of [planner.md](../../planner.md). The prompt names the reads, as The prompt says.
10. A wait for an answer of the user. The planner subagent ends with its result. Change 6 gives the steps with the
    answer.

## The issue subagents

These terms apply in this section. The three kinds are the issue-draft subagent, the issue-review subagent and the
issue-post subagent. A review is one report of an issue-review subagent on one draft. A finding is one item of a review.
It gives a place in the draft, the rule or the fact behind it, and a recommendation. A dismissal is a decision to keep
the draft as it is for one finding, with a one-line reason. The record file is the file of
[The record file](#the-record-file). The remaining findings of the draft are the new findings of review 3 of a draft.
[The count of reviews](#the-count-of-reviews) gives their steps.

### The starter of an issue subagent

A planner subagent starts a subagent of the three kinds. The ticket planner starts no issue subagent. It sends each
ticket and each pane proposal to a fresh planner subagent. The main session of an ad hoc draft starts the issue-draft
subagent and the issue-review subagent. The orchestrator, a task subagent, a question session and a write subagent start
none.

The subagent of the main session that posts a reviewed ad hoc draft is the ad hoc post subagent. It is not an issue-post
subagent. Its start in the bullet of [working-with-the-user.md](../shared/working-with-the-user.md) that starts "A
subagent of the main session posts a reviewed ad hoc draft" stays.

The planner subagent runs no write to GitHub. An issue-post subagent runs each write of a post. These are a new issue, a
new title or body of an open issue, each add or removal of a blocked-by link, and each approved comment. The two writes
of [the close of a dropped ticket](../planner.md#the-close-of-a-dropped-ticket) are also writes of a post. The planner
subagent posts no comment and closes no issue itself. For pane work, the ticket planner sends each item to a planner
subagent. That planner subagent follows this rule. For every approved recurrence comment, the planner subagent starts
one issue-post subagent for the comment, in any repo. That poster applies recurrence priority work only for
`codeguru42/tasker`. For another repo, it posts through the usual comment path and omits the recurrence priority
actions. A session with no role uses one ad hoc post subagent for the comment in any repo. No metadata already gives
each write of a post to the issue-post subagent. The row of the planner subagent in
[the table](../orchestrator/permissions.md#the-table) gives it no `gh` write.

The reason: among the three kinds, only an issue-post subagent writes to GitHub, as
[The bans of a subagent](../issue-subagents.md#the-bans-of-a-subagent) says. So the work of the planner subagent has the
same single writer for an issue and its links.

The list of the planner subagent in [allowed-commands.md](../orchestrator/allowed-commands.md#the-planner-subagent)
gives the commands that it can run.

### The order of the work on a draft

The planner subagent makes the drop judgment of keep 1 before it starts the first issue-draft subagent of an item of
planning work.

For one draft, the planner subagent does these steps:

1. Start an issue-draft subagent. It writes the draft file and its report.
2. Start an issue-review subagent for the draft. The issue-review subagent does step 1 of
   [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) itself, as
   [The read rule](../issue-subagents.md#the-read-rule) says. So the planner subagent runs no `git fetch origin` before
   this start.
3. Judge each finding of the review under [The new-finding rule](#the-new-finding-rule), and add it to the record file.
4. Follow [The count of reviews](#the-count-of-reviews) for the next step. The next step is an approval, a new
   issue-draft subagent with the findings, or the user.
5. After approval of a draft of an issue, start one issue-post subagent for the draft. For a comment, first follow
   [The comment kind handoff](#the-comment-kind-handoff), then start the poster only when that rule permits it. Do not
   wait. The draft goes in the result with a question of the kind "a comment on an issue", as
   [The count of reviews](#the-count-of-reviews) says. The new planner subagent that gets the approval of the user as
   its answer, as change 6 says, starts one issue-post subagent with the repository and issue identifiers, approval,
   approved text and recurrence values, as [The prompt of an issue subagent](#the-prompt-of-an-issue-subagent) gives
   them. It fills `APPROVAL` and `APPROVED_TEXT`. It starts this poster for a recurrence in any repo. For another repo,
   the poster uses the ordinary comment path and omits only recurrence priority work. Use `none` for an unavailable
   preview. The comment of [the close of a dropped ticket](../planner.md#the-close-of-a-dropped-ticket) needs no
   approval of its own. For an item with this close, start one issue-post subagent and do no other step of this list.

For one draft, at most one subagent of the three kinds runs at a time. The reason: each step reads the draft file that
the step before it wrote.

A planner subagent runs at most one issue-post subagent at a time. The reason: a later post of one chain needs the issue
key of the earlier post for its blocked-by link.

Before it starts an issue-post subagent, the planner subagent decides each blocked-by link of the draft. The links
between drafts that are not posted yet come from its table of the needs and the likely files, as today.

The planner subagent starts no issue-post subagent for a draft that is not approved or that waits for a decision of the
user.

After the `HOLD:` message of [The hold of the planned tickets](../planner.md#the-hold-of-the-planned-tickets), the
planner subagent finishes the draft and its reviews. It then posts nothing, also not after the end of the hold. It
returns the reviewed draft in its result. This rule wins over step 5.

An item can name a draft file and say that the reviewed draft fits the approved spec. For such an item, the planner
subagent does only step 5. It starts one issue-post subagent for the draft.

### The count of reviews

A draft gets at most 3 reviews. The count starts at 1 for the first review of the draft.

The count starts at 1 again for a change of the draft from an answer of the user or from a settled answer. It also
starts at 1 again for the change of a draft into a change of an open issue after the duplicate search. It also starts at
1 again for the change of a match draft for an item with a match, as [An item with a match](#an-item-with-a-match) says.
The planner subagent adds a line `Count starts again: <reason>` to the record file.

A review counts only with a report. A second issue-review subagent for the same review adds no review to the count.

A review with no new finding approves the draft. An answer of the user that accepts the draft with no change also
approves it, as the bullet of [the escape hatch](../planner.md#the-escape-hatch) that starts "If the answer accepts the
draft with no change" says. A draft of a comment also needs the approval of the user. No other event approves a draft. A
settled answer never approves a draft. A settled answer that leaves the draft unchanged only removes that reason for the
wait. The comment of [the close of a dropped ticket](../planner.md#the-close-of-a-dropped-ticket) has no draft and needs
no approval of its own.

The approval of a draft that a hold returned stays, so its later post needs no new review.
[The hold of the planned tickets](../planner.md#the-hold-of-the-planned-tickets) gives the steps to that post.

A review 1 or 2 with a new finding leads to a new issue-draft subagent. Its prompt gives the new findings of the review.
Then the next review runs. This also holds for an issue-draft subagent that dismissed each new finding and changed
nothing.

The issue-draft subagent changes the draft or dismisses each finding of its prompt with a one-line reason, as
[The findings and the edge cases](../issue-draft.md#the-findings-and-the-edge-cases) says. Its result through
`SubagentHandback` gives each dismissal with its reason. The planner subagent adds each such dismissal to the record
file.

Before an answer of the user, only a review with no new finding approves a draft.

After a review 3 with a new finding, the draft is not approved. The new findings of review 3 are the remaining findings
of the draft. The planner subagent judges the findings of review 3 itself. It starts no issue-draft subagent and no
issue-post subagent after review 3.

Such a draft waits for a decision of the user. The result of the planner subagent gives the path of the draft file and
the remaining findings of the draft, as [The result](#the-result) says. It also gives the question about the remaining
findings, as [A draft that needs the user](#a-draft-that-needs-the-user) says.

A changed match draft can have no open question other than the questions about the remaining findings. Such a question
can be there or not. No answer of the draft waits in a proposal file. The state of the match in the prompt gives these
facts. The count starts again for the change, and one of two cases follows.

- The planner subagent posts the changed match draft only after a review with no finding at all. A finding from an
  earlier review counts as a finding, including a remaining finding. It starts the issue-post subagent. Its result names
  each question about the remaining findings of the draft as moot, each with its question id.
- If a review has a finding, nothing posts. The steps of this section hold: a new issue-draft subagent after review 1 or
  2, and the remaining findings after review 3. The draft keeps its open question. The new findings go in the result as
  a new question, as [A draft that needs the user](#a-draft-that-needs-the-user) says.

For this case, this rule wins over three rules: the sentence "A review with no new finding approves the draft.", the ban
of [The order of the work on a draft](#the-order-of-the-work-on-a-draft) on an issue-post subagent for a draft that
waits for a decision of the user, and the same ban in keep 5. The changed match draft must not post while any review
finding remains.

A finding of one of the six kinds that the next paragraph names still sends the draft to the escape hatch. In each other
case, a changed match draft posts nothing.

The work on the draft can leave a finding of one of the six kinds of
[A draft that needs the user](#a-draft-that-needs-the-user) open. The draft is then a draft of that kind. That finding
still sends the draft to the escape hatch, also for an approved draft. Keep 1 and keep 5 give this step.

A draft of a comment that the reviews approve waits for the approval of the user. The question includes the comment
kind, the exact comment text and, for a recurrence, the exact preview count shown with the draft; use `none` when no
count was available. The result gives the path of its draft file. It also gives a question of the kind "a comment on an
issue". Change 9 and the paragraph after "The changed rules" that starts "For a planner subagent, change 9 wins over two
sentences" give this approval. Follow [The comment kind handoff](#the-comment-kind-handoff) when the new planner
subagent receives the answer. The prompt gives the user's words with date and source, and the approved text, as
[The result](#the-result) says for an answer. Change 6 and change 9 give the post after the approval of the user.

### The comment kind handoff

Use the kind established from the draft source and checked during review. The question and its answer in the item of
planning work carry that kind. The kinds are `the comment rule` and `a recurrence comment`. Carry the exact preview
count with a recurrence approval, including `none` when unavailable. Keep the kind and preview outside the quoted
comment text.

Before starting an issue-post subagent, make sure that the approved comment has one of those two kinds. Copy it into
`COMMENT_KIND`. For a recurrence, also pass the repo key, issue key, approval, approved text, exact preview count from
the question, and same-round priority decision. Do not replace the preview with a fresh count. For an ordinary comment,
pass its repo key, issue key, approval, approved text, and the kind.

If the handoff omits the kind or gives `none`, treat the draft as unclassified. Report the missing kind, start no
poster, and return the draft through issue drafting and review. Establish the kind from the original source, then get
fresh user approval with the kind in the question before a later post. The mark, preview count, repo, issue, and
approval words do not supply a missing kind. Apply this rule to every planner role.

The issue-post subagent checks the approved text against the exact first-line mark rule in
[The steps of a comment post](../issue-post.md#the-steps-of-a-comment-post). If it reports a missing or wrong mark, the
planner subagent returns the draft through the issue-draft and issue-review path in this section, then gets fresh user
approval before another post attempt. The corrected text needs its own approval.

### The new-finding rule

A finding is not new in two cases. An earlier review of the same draft reported it. Or the planner subagent or an
issue-draft subagent of the same draft dismissed it earlier, with a reason. Each other finding is new.

The planner subagent is the judge of this rule. It decides whether two findings are the same. This judgment is open on
purpose. An issue-review subagent writes no file, as
[The bans of an issue-review subagent](../issue-review.md#the-bans-of-an-issue-review-subagent) says. So the report of
each review comes to the planner subagent as the message of its `SubagentHandback` call, and the judgment needs no other
subagent. The cost: the full text of each review and of the record file fills the context of the planner subagent.

An issue-review subagent does not judge whether a finding is new. Its prompt gives no earlier finding.

After a change of the draft from an answer of the user, from a settled answer or from an item with a match, each review
and each dismissal of the draft before the change still counts. The record file keeps them. The reason: the result of
the planner subagent already showed the user each dismissed finding, as The result says. The cost: a finding that the
change of the user makes true again is not new, so no later review stops the post for it. The case of a changed match
draft in [The count of reviews](#the-count-of-reviews) is the exception: there a finding from an earlier review also
stops the post.

### The record file

The planner subagent keeps a record of each finding of each review of a draft. It also records each dismissal with its
reason: its own dismissals and each dismissal of the result of an issue-draft subagent. The record file is next to the
draft file, in the folder of [The prompt](#the-prompt) or in the old folder.

The name is `<file>.findings.md` next to the draft file `<file>.md`. The name of a record file is never the name of a
draft file. The reason: a draft file name has only lowercase letters, digits and `-`, as
[The issue subagents of a planner](../planner.md#the-issue-subagents-of-a-planner) says. So no draft file name holds a
`.` before `.md`.

The record file has one Markdown list item for each finding. Each item gives these facts:

- The number of the review.
- The place in the draft.
- The text of the finding.
- The judgment: `new`, `not new: <earlier item>` or `dismissed by <actor>: <one-line reason>`.

A line `Count starts again: <reason>` marks a start again of the count. The earlier items stay.

The planner subagent reads the record file before its first judgment of a finding of the draft. Examples are the planner
subagent of an answer of the user and the planner subagent of a late report. Before the first review of a draft, a
missing record file counts as an empty record, not as a failed read.

The reason: a new planner subagent starts with no context of an earlier planner subagent, as [The start](#the-start)
says. A new issue-draft subagent also starts with no context.

If a read or a write of the record file fails, the failure rule applies to the planner subagent. It then starts no
review and no issue-post subagent for the draft. Its result says so, and the draft waits for a decision of the user.

### A missing draft file

A draft file can be missing, also after a reboot that cleared the old folder. The steps hold for a draft file in either
folder. The failure rule does not apply to a missing draft file, and no bar starts.

- Before it starts the first issue subagent of an answer, the planner subagent reads the draft file of the answer.
- If the file is missing and the next step is an issue-draft subagent, the planner subagent still starts it.
- If the file is missing and the next step is a post, it starts no issue-post subagent. A post is next for the answer
  "post the draft as it stands" and for an approved comment. Then the result gives the path and the fact that the file
  is missing, and the draft waits for a decision of the user.

The issue-draft subagent of the answer can write a new draft at the same path, as
[issue-draft.md](../issue-draft.md#a-missing-draft-file) says. If it writes one, its report says that the draft file was
missing. Only then does the planner subagent start the count of reviews again, with the line
`Count starts again: draft file missing` in the record file. A missing record file of such a draft counts as an empty
record, as [The record file](#the-record-file) says. If it writes no draft, its result gives the path and the error, and
the planner subagent starts no review and no post. The draft waits for a decision of the user.

An issue-post subagent that finds no draft file posts nothing, as [issue-post.md](../issue-post.md#a-missing-draft-file)
says.

### A failed call on a file of a draft

A call on a file of a draft can fail or get a denial. The files are the draft file, the report file, the record file and
the body file. The result of each issue subagent gives the command, the path and the error. After a denial, the result
keeps the exact call and the exact text of [the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule).

After such a result, the planner subagent starts no other subagent for that draft. Its own result gives the same facts,
and the draft waits for a decision of the user. A failed call on a file of `drafts/` also starts the bar of
[the orchestrator folder](../shared/limits.md#the-orchestrator-folder), when it reaches the orchestrator.

Two cases are exceptions. A missing draft file follows [A missing draft file](#a-missing-draft-file). A failed size
count follows its own rule in [issue-draft.md](../issue-draft.md) and [issue-post.md](../issue-post.md), and starts no
bar.

### The start of an issue subagent

The planner subagent starts each subagent of the three kinds with the Agent tool. The type is not `fork`, because a fork
gets the context of its parent.

The type holds the tools of the kind: the Write tool for an issue-draft subagent and an issue-post subagent, and Bash
and the Read tool for each kind. Step 2 of [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) reads each doc
with the Read tool. The type is `general-purpose`, never `fork`, because a fork gets the context of its parent.

The planner subagent gives each subagent a name with the `name` option of the Agent tool. Each name is new in the
session of the orchestrator, except after a compaction, as the known limits of
[The count of planner subagents](#the-count-of-planner-subagents) say. Each name has at most 64 characters. The form is
`<planner subagent name>-<kind>-<file>-<count>`. `<kind>` is `draft`, `review` or `post`. `<file>` is the draft file
name without `.md`. `<count>` counts the starts of that kind for that draft file in that planner subagent, from 1. An
example is `plan-4-review-plan-4-terms-1`.

With a count below 100, a name has at most 47 characters. A planner subagent name has at most 12 characters, as
[The name](#the-name) says. A draft file name has at most 24, as
[The issue subagents of a planner](../planner.md#the-issue-subagents-of-a-planner) says.

The starter reads the entries `issue-draft`, `issue-review` and `issue-post` of its role in step 1 of
[The start](#the-start). The prompt of the planner subagent gives the three entries.

After a failed read, the starter follows step 2 of The start. Then the three fields of the prompt are `null`, if the
overrides give no value. Before each start, the planner subagent takes the entry of the kind from its prompt. For the
value `null`, it passes no `model` and no `effort`. For an entry, it passes the `effort` of the entry and the `model` of
the map of [The model of the start](#the-model-of-the-start). That map also covers these three keys.

The chain of a planner subagent has two layers below the orchestrator: the planner subagent and one subagent of the
three kinds. No chain needs a third layer. No doc gives a test of a third layer.

One planner subagent runs at most one subagent of the three kinds at a time. The next step of each draft waits for the
result of the subagent that runs. These are the reasons:

- No doc gives a tested limit of Claude Code on the count of subagents in one session.
- With at most `maxPlannerSubagents` planner subagents, as many subagents of the three kinds run in the session of an
  orchestrator or of the ticket planner. Each planner subagent that a late report starts again can add one more. So the
  count stays known and small.
- Each subagent of the three kinds pulls the local clone at its start, as The read rule says. So fewer pulls start at
  the same moment, and fewer reads are slow.

Two pulls can run at the same moment in one clone.
[Step 1: pull the local clone](../shared/doc-reads.md#step-1-pull-the-local-clone) gives the failures of such pulls and
their recovery. A clash costs a slower read and a note of the failure, and no draft is lost.

The cost: an item of planning work with more than one draft works on its drafts one after the other, so the item takes
longer.

### The prompt of an issue subagent

Each prompt gives these facts:

1. The paths listed by [The read rule](../issue-subagents.md#the-read-rule). For issue-draft and issue-review, this
   includes [issue-text.md](../issue-text.md). For issue-post, it does not.
2. The path of the draft file, in the folder of [The prompt](#the-prompt).
3. The name of the subagent.
4. The ask for the result through `SubagentHandback`.
5. The facts of a start prompt, as [The start prompts](../shared/doc-reads.md#the-start-prompts) says.

The prompt of an issue-draft subagent also gives these facts:

- The source of the draft word for word, with its sender, its date and the source of each fact.
- The milestone of the draft and each decision of the user on the draft.
- Each question of the draft and each answer and its source. The source is the words of the user or the reason of a
  settled answer. The draft never records a settled answer as a decision or as a word of the user.
- For a change of an open issue, the issue key and the start hash, or the fact that no start hash exists.
- For a comment, the key of the repo, the key of the issue that gets the comment, the kind of the draft and the kind of
  the comment. Each fact of the comment stands in the source, with its own source. The placeholders are `DRAFT_KIND`,
  `REPO_KEY` and `COMMENT_KIND`.
- For a draft after a review, the new findings of that review. The planner subagent judged them. The prompt names no
  record file, and the issue-draft subagent does not judge whether a finding is new.
- The simple-english skill, for the self-check of the document of its kind.

The prompt of an issue-review subagent also gives the source of the draft word for word. It gives the milestone of the
draft, or `none`, in the placeholder `MILESTONE`. It gives the list of
[The bans of an issue-review subagent](../issue-review.md#the-bans-of-an-issue-review-subagent), word for word, as keep
1 says. For a comment, it also gives the repo key, the issue key and the kind of the draft, in the placeholders
`DRAFT_KIND`, `REPO_KEY` and `ISSUE_KEY`. It gives no opinion of the planner subagent about the draft, no earlier
finding and no dismissal.

The prompt of an issue-post subagent also gives these facts:

- The repo key and the kind of the post. The kind is a new issue, a new title or body of an open issue, the end of the
  post of an existing issue, a comment, or the close of a dropped ticket.
- For a new issue, its milestone and each label.
- For a change of an open issue, the issue key and the start hash.
- Each blocked-by link of the draft, with the blocked issue, the blocker and the reason.
- For the end of the post of an existing issue, the key of that issue.
- For a comment post, the prompt also gives the issue key, the approval of the user and the approved text, in the
  placeholders `APPROVAL` and `APPROVED_TEXT`. The milestone, the labels and the links are `none`. It also gives
  `COMMENT_KIND`, `RECURRENCE_PREVIEW_COUNT` and `SAME_ROUND_PRIORITY` before `APPROVED_TEXT`. An ordinary comment gets
  `the comment rule`, `none` and `none`. A recurrence comment gets `a recurrence comment`, the exact count shown with
  the draft at approval, or `none` if no count was available, and the explicit same-round priority decision with the
  user's words and source, or `none`. A non-comment post gets `none` for all three.
- For [the close of a dropped ticket](../planner.md#the-close-of-a-dropped-ticket), `REPO_KEY` and `ISSUE_KEY` give the
  ticket, and `APPROVED_TEXT` gives the exact comment. `RULE_DOCS` and `SUBAGENT_NAME` stay as for each post. Each other
  fact is `none`, also the draft file and the approval.

The words of these prompts stand in three files: [`issue-draft.md`](../../../prompt-templates/planner/issue-draft.md),
[`issue-review.md`](../../../prompt-templates/planner/issue-review.md) and
[`issue-post.md`](../../../prompt-templates/planner/issue-post.md), in `prompt-templates/planner/`. The planner subagent
reads each file as [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) says, and fills each placeholder. The
placeholder `RULE_DOCS` holds the paths of item 1. A template file is not a rule document. For a comment, the key goes
in the issue key. The planner subagent also reads the section "The bans of an issue-review subagent" and fills the
placeholder `REVIEW_BANS` with all the text of that section, after the heading line and up to the next heading. An
absent fact has the value `none`.

The model and the effort go in the Agent call, not in the prompt.

### The wait for an issue subagent

The planner subagent is the starter of each subagent of the three kinds, as
[The wait for a report](../planner.md#the-wait-for-a-report) defines a starter. It judges the end of each one by the
kinds of notification of that subsection. It ends its turn during the wait as step 2 of The wait for a report says.

If a subagent of the three kinds ends with no report, [the failure rule](../shared/limits.md#the-failure-rule) applies
to the planner subagent. It starts one new subagent of the same kind for the same step. A refused Agent call is an end
with no report. If the second subagent also ends with no report, the planner subagent posts nothing for the draft. Its
result says so, with the kind and the step, and the draft waits for a decision of the user.

A second issue-post subagent runs the duplicate search before its post, as [issue-post.md](../issue-post.md) says. For a
match, it posts nothing, and its result follows item 2 of
[The result of an issue-post subagent](../issue-post.md#the-result-of-an-issue-post-subagent).

The planner subagent judges each match from that result. A match with the same body as the draft is the first post. For
the first post, the planner subagent does no step of a match, and the draft does not change. It starts one issue-post
subagent for the compare and the links of that issue, with the prompt above. The rule for the end of such a post is in
[The steps of a post](../issue-post.md#the-steps-of-a-post). If the compare of a match failed, the planner subagent
posts nothing for the draft. Its result says so, and the draft waits for a decision of the user.

For a match of a comment post, the planner subagent gives the match in its own result, with the `url` that the
issue-post subagent gave. It starts no new comment post, because the same comment is already on the issue. For a
recurrence comment, the issue-post subagent still runs the priority step under
[A recurrence](../shared/issues.md#a-recurrence).

An extra report is a report of the first issue-review subagent of a review after the start of the second one. Its
findings join that review, and they add no review to the count. An extra report can come after the judgment of the
findings of its review. Its findings then go to the next judgment of the draft, with the findings of the next review. If
no next review of the draft runs, the planner subagent judges its findings before its result.

A late report is a report of an issue subagent that arrives after the planner subagent returns its result. For the
ticket planner, a report that arrives after the planner subagent ends without a result is also a late report. A late
report can start the planner subagent again, as [The life of a planner subagent](#the-life-of-a-planner-subagent) says.
No one tested this start for a subagent of the three kinds.

Use `starter_role` to handle a late report:

- If `starter_role` is `ticket-planner`, a late report can wake a worker that ended with no result or after a result.
  Relay only the facts in the report by using the existing result path. Keep the worker's draft, findings and other
  draft records as they are. Start no issue subagent or post.
- If `starter_role` is `orchestrator`, follow the existing late-report steps for each issue-subagent kind, including a
  new review finding.

If a report arrives while the planner subagent still owns its work, handle it under the usual rules for that report's
issue-subagent kind. The planner subagent handles an orchestrator's late report by issue-subagent kind:

- An issue-review subagent: apply [The new-finding rule](#the-new-finding-rule) to each finding. With no new finding,
  change nothing, and the second result says so. For a new finding, the late-report list of "The wait for a report"
  holds, with change 4.
- An issue-draft subagent: start no review and no post for that report. If the draft waits for a decision of the user,
  the second result gives the path of the draft file and the report, and the draft keeps its wait. For a posted draft,
  the second result names the report and changes nothing. For a dropped draft, the planner subagent drops the report
  too.
- An issue-post subagent: the issue of the report exists. The second result gives its key and its URL, and says whether
  the post is complete. For a recurrence comment, it also gives the count and priority outcome. If the first result
  named no post, the second result also says so. The planner subagent starts no new post for the draft and relays both
  facts, including an already-posted or late result.

### The other sessions

An orchestrator with a provider other than `claude` starts no planner subagent, as "The provider of the orchestrator"
says. So a Codex orchestrator and a pi orchestrator start no subagent of the three kinds.

The main session of an ad hoc draft starts issue subagents, as
[The drafts of a session with no role](../planner.md#the-drafts-of-a-session-with-no-role) says. The ticket planner
sends each item to a planner subagent and starts no issue subagent.

## The life of a planner subagent

A planner subagent ends after its result. The orchestrator is the starter of
[The wait for a report](../planner.md#the-wait-for-a-report) for it. The orchestrator judges the end by the kinds of
notification of that subsection. A wait notification does not end the wait. The result ends it. In a handoff, a word of
the user can also end it, as [The wait before a handoff](#the-wait-before-a-handoff) says.

For an orchestrator, a planner subagent that ends with no report follows
[The failure rule](../shared/limits.md#the-failure-rule), [The wait for a report](../planner.md#the-wait-for-a-report)
and [The wait for a busy path](#the-wait-for-a-busy-path). After it confirms that the worker ended without a report, the
orchestrator reports that first failure to the user in its tab. It does this before it starts the first replacement
planner subagent for the same planning item, after the normal path comparison. It reports the first failure even if the
replacement succeeds. If the replacement also ends with no report, the orchestrator tells the user and keeps the
proposal file.

A late report from an issue subagent can restart an ended planner subagent. The orchestrator handles its second result
normally. That second result changes no state of a proposal file.

When an initial or replacement worker of a ticket planner has a failed start, follow its question and wait. See
[The ticket planner](../planner.md#the-ticket-planner). Keep the item pending and start no replacement while that wait
holds. The wait still holds even if a failed Agent call counts as an end without a report. After no such wait holds, a
worker that started and later ended without a report enters the recovery below.

For the ticket planner, a worker that ends with no report enters this recovery under
[the failure rule](../shared/limits.md#the-failure-rule). Use
[The wait for a report](../planner.md#the-wait-for-a-report) to confirm an end: a wait notice is not an end, and an end
notice that says the result was delivered as a message is a report. A refused result call followed by a failed fallback
send enters recovery only when the worker ends. Keep the local proposal and source, report the failure, and use any
known completed outcome. Otherwise start one fresh replacement for the same item after the normal path comparison, with
the same draft path, source and approvals. It runs the existing match and duplicate checks before posting. A late result
before replacement start can complete the item and cancel the start. Once the replacement holds the item, the starter
ignores any later result from the original worker, as a late result with no waiting item. The replacement record stays
in place, and the starter starts no second worker. If the replacement cannot start or also ends without a report, the
ticket planner reports in its own question pane. Keep the item pending for the next authorized attempt. A replacement of
the ticket planner counts, as [The count of planner subagents](#the-count-of-planner-subagents) says. The orchestrator
keeps its own recovery rule. The proposal file stays as [The proposal file](#the-proposal-file) says.

A late report of an issue subagent can start an ended planner subagent again. The orchestrator handles the second result
of the planner subagent as a result. The second result changes no state, because no file with the state `waiting` names
its sender.

### The wait before a handoff

A planner subagent runs inside the session of the orchestrator. This wait is a part of step 4 of
[The steps of the old orchestrator](../orchestrator/handoff-orchestrator.md#the-steps-of-the-old-orchestrator), after
the send, as
[The wait before the handoff file](../orchestrator/handoff-orchestrator.md#the-wait-before-the-handoff-file) says. So an
old orchestrator does these steps before it writes its handoff file:

1. Wait for the result of each planner subagent that runs. This includes the planner subagents of the items of planning
   work of the facts and lessons of [The items of a handoff file](../shared/handoff.md#the-items-of-a-handoff-file).
2. Start the planner subagents of the items of planning work that wait, as [The proposal file](#the-proposal-file) says.
   Up to `maxPlannerSubagents` run at the same time, and they start in the order of their numbers. This includes the
   items of the facts and lessons of [The items of a handoff file](../shared/handoff.md#the-items-of-a-handoff-file).
   Wait for the result of each one.

A planning request can arrive after step 2 started each item of planning work that waited, for example a fact or a
lesson of a late report. Then the wait runs again for the items of that request.

The old orchestrator writes its handoff file only after the result of the last planner subagent. The wait for one
planner subagent can also end in the other ways that
[The end of the wait for one subagent](../orchestrator/handoff-orchestrator.md#the-end-of-the-wait-for-one-subagent)
gives.

If a planner subagent sends no report and gets no end notification, only a word of the user ends the wait for it. The
steps of
[The end of the wait for one subagent](../orchestrator/handoff-orchestrator.md#the-end-of-the-wait-for-one-subagent)
hold. For a planner subagent, these rules also hold:

- Its proposal file keeps the state `waiting`. The planner wait starts no planner subagent from that file. The new
  orchestrator finds the file at its start and can start a planner subagent for the same item of planning work.
- Its state for the wait is ended, as
  [The terms of the wait](../orchestrator/handoff-orchestrator.md#the-terms-of-the-wait) say. It holds no place in the
  count of [The count of planner subagents](#the-count-of-planner-subagents). The reason: its report can never come, so
  a place that it holds can stop the planner wait for good.
- A result of it after the write of the handoff file changes no state of a proposal file. It reaches only the tab of the
  old orchestrator. The reason: the new orchestrator can already run a planner subagent from that file.

This end has two known limits. The old and the new planner subagent can post the same issue. They can also overwrite one
draft file and its record file, in the same session or in a later session with the same own name.

A file that a stop of the queue holds keeps the state `waiting`. Step 2 starts no planner subagent from it. The new
orchestrator finds it at the end of its start steps.

## The chain of subagents

A subagent can start a subagent, and a planner subagent can start its issue subagents.
