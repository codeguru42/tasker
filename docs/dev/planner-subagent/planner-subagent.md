# Planner subagent

This page gives the rules for a [planner subagent](../shared/GLOSSARY.md). The readers are the orchestrator of the kind
`claude` and each planner subagent.

A planner subagent turns one item of planning work into issues. For this work, it starts an
[issue-draft subagent](../shared/GLOSSARY.md), an [issue-review subagent](../shared/GLOSSARY.md) and an
[issue-post subagent](../shared/GLOSSARY.md), as the work needs. An issue subagent on this page is one of these
subagents.

## Terms

- A planning request is one send of work to the planner of the orchestrator.
  [The planning requests](#the-planning-requests) gives the sends.
- An item of planning work has the meaning in [the glossary](../shared/GLOSSARY.md). [The start](#the-start) gives how
  requests split into items.
- The result of a planner subagent is the text of its `SubagentHandback` call.
- Issue metadata means its milestone, labels, state, board column, and priority. A blocked-by link is not metadata.
- A settled question is answered by a doc rule or a fact of the code on `origin/main`. A settled answer gives a reason
  and never counts as the user's word.
- An item with a match names an existing draft or issue. [An item with a match](#an-item-with-a-match) gives its rules.

## The rules of this page

This page gives the planner subagent's own steps. [Draft work](../shared/draft-work.md) gives shared draft rules. Links
point to a whole document, a complete section that applies as written, or a source of a reason or record. Each shared
rule has one home below its readers.

On 2026-11-21, the user said:

> `planner-subagent.md` must be complete and self-contained. It can point to shared documents, but not pick pieces of
> documents.

On 2026-11-22, about a link to one whole section, the user said:

> Yes, but these should be limited.

On 2026-11-22, the user said:

> "self contained" isn't entirely accurate. Docs can link to other docs, but it should be a tree, not a web.

## The kind of the orchestrator

Only an orchestrator of the kind `claude` starts a planner subagent. For the kind `pi`, the reason is that the measured
pi sessions had only the tool `bash`. See [The seam of an agent kind](../../config.md#the-seam-of-an-agent-kind). A
Codex orchestrator has native subagent tools, but no one measured its start of a planner subagent.

## The planning requests

The planner subagent receives planning requests from task work, quota reports, handoffs and question panes.

- Task work sends final-report lessons, session-review findings, recurrences and proposed issues under
  [The prompt of a task subagent](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent). Each lesson
  includes its ticket, date, document and section. The source of each fact follows
  [The source of a planning request](../orchestrator/pick-the-tickets.md#the-source-of-a-planning-request).
- Quota work sends a capture under
  [The capture and the next step](../orchestrator/quota.md#the-capture-and-the-next-step).
- A handoff sends planning items under [The items of a handoff file](../shared/handoff.md#the-items-of-a-handoff-file).
- A question pane sends relays, requests, open findings, accepted proposals, recurrences and late matches under
  [The question session](../question-pane/question-pane.md#the-question-session) and
  [The check of the pane owner](../question-pane/question-pane.md#the-check-of-the-pane-owner).

For each item of planning work of a planning request, the orchestrator of the kind `claude` starts a planner subagent,
as [The start](#the-start) says.

The orchestrator joins a planning request of late matches with the item of its proposal, as
[A joined item](#a-joined-item) says. The request names the proposal and the report that gave it.

## The start

Only the orchestrator starts a planner subagent. A task subagent, a question session, a planner and a planner subagent
start none.

At the arrival of a planning request, the orchestrator splits it into its items of planning work. It judges which parts
form one item of planning work. The split never splits the answers of
[A draft that needs the user](#a-draft-that-needs-the-user). The orchestrator starts a new planner subagent for each
item of planning work. It sends no item of planning work to a planner subagent that runs or that ended. The reason: a
message to an ended subagent starts it again, as [the answer-wait rule](../shared/limits.md#the-answer-wait-rule) says.
A new start gives each item of planning work a new context.

[The count of planner subagents](#the-count-of-planner-subagents) gives how many planner subagents run at the same time.

The orchestrator does these steps for each start:

1. Run `tasker show-config --repo <key>` and read the entries `sessions.models.planner`, `sessions.models.issue-draft`,
   `sessions.models.issue-review` and `sessions.models.issue-post`. See [`sessions`](../../config.md#sessions).
2. If the read fails, follow [the failure rule](../shared/limits.md#the-failure-rule). Then pass no `model` and no
   `effort`. The prompt gives `none` for each of the three issue keys.
3. If the read gives no entry for `sessions.models.planner`, pass no `model` and no `effort`. If it gives no entry for
   one of the three issue keys, the prompt gives `none` for that key.
4. If the read gives an entry, pass the `effort` of the entry. Pass the `model` of
   [The model of the start](#the-model-of-the-start).
5. Pass the subagent type `general-purpose`. Never pass the type `fork`.
6. Pass the name of [The name](#the-name) with the `name` option of the Agent tool.
7. Pass the prompt of [The prompt](#the-prompt).

A subagent of the type `fork` gets the context of the orchestrator. On 2026-11-19, with Claude Code 2.1.329, the list of
the subagent types gave "Tools: \*" for `general-purpose`. So its tool list holds the Agent tool.

If the Agent call fails, the start failed. A refused Agent call is also a failed start. The orchestrator asks in its
question pane whether to start a new planner subagent for the same item or drop the item. The question gives the full
item text. A progress report starts no step, so it cannot carry the item. The question keeps the item until the user
answers. The planner subagent wait follows [The life of a planner subagent](#the-life-of-a-planner-subagent).

### The count of planner subagents

At most `maxPlannerSubagents` planner subagents of an orchestrator run at the same time. The count is the key
`sessions.maxPlannerSubagents` of the repo, a whole number above 0 with the default 3. Only an orchestrator of the kind
`claude` starts a planner subagent, so the key has no effect for another kind.

Before each decision whether a waiting item of planning work starts, the orchestrator reads the count. It runs
`tasker show-config --repo <key>` and takes `.sessions.maxPlannerSubagents` from the output. One run can also serve step
1 of [The start](#the-start). A read fails when the exit code is not 0 or when the output is not JSON. It also fails
when the output gives a value of `.sessions.maxPlannerSubagents` that is not a whole number above 0. After a failed
read, [the failure rule](../shared/limits.md#the-failure-rule) applies. Then the count for that decision is 3. A tasker
that is older than the key prints no such value. A missing value is no failed read, and the count is 3.

A lower count stops no planner subagent that runs. The orchestrator starts no new one until the count of the running
ones is under the new count. The default 3 is the count that the orchestrator used before the key existed, and no doc
gives a tested limit of Claude Code.

The count covers each planner subagent that the orchestrator started and that runs. A new planner subagent after an end
with no report, as [The life of a planner subagent](#the-life-of-a-planner-subagent) says, counts. A late report that
starts an ended planner subagent again is not a start of the orchestrator, so that planner subagent does not count. A
planner subagent whose wait a word of the user ended holds no place in the count, as
[The wait before a handoff](#the-wait-before-a-handoff) says. The known limits of
[The wait before a handoff](#the-wait-before-a-handoff) give the result. Such a planner subagent makes no path busy, as
[The wait for a busy path](#the-wait-for-a-busy-path) says.

Before each start of a planner subagent, the orchestrator follows [The wait for a busy path](#the-wait-for-a-busy-path).

In one session of the orchestrator, two planner subagents never give two drafts one file name in the folder of
[The prompt](#the-prompt), with one exception. The known limit about a compaction in this section is that exception.
This also covers the draft of an ended planner subagent that waits for a decision of the user. Each new draft file name
of a planner subagent starts with its own name and `-`, for example `plan-4-terms.md`. The limit of 24 characters still
holds. The planner subagent chooses each draft file path in a prompt, so this needs no read and no new command.

The cost: up to `maxPlannerSubagents` planner subagents and as many subagents of the three kinds run in the session of
the orchestrator, with its task subagents. Each planner subagent that a late report starts again adds one to each count.
No record of the docs gives a tested limit for these counts. More pulls of the local clone can start at the same moment.
[Step 1: pull the local clone](../shared/doc-reads.md#step-1-pull-the-local-clone) gives the failures of such pulls and
their recovery.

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
  rule that each name is new in the session of the orchestrator, as
  [The count of planner subagents](#the-count-of-planner-subagents) says. No one measured what the Agent tool does with
  a repeated name.

### The wait for a busy path

Two planner subagents never work on one draft or one match at the same time. Before the start of a planner subagent for
an item, the orchestrator compares the paths of the item with the busy paths. If a path of the item is busy, the
orchestrator starts no planner subagent for that item. The item keeps its proposal file and waits for the result of the
planner subagent that makes the path busy. The orchestrator then takes the next item that waits. The reason: two planner
subagents on one draft file overwrite the draft file and the record file of each other.

These terms hold for this wait:

- A running planner subagent is a planner subagent that holds a place in
  [The count of planner subagents](#the-count-of-planner-subagents).
- The paths of an item are each path that the words of the item give as a match, and the proposal file of the item. For
  an item of an answer of the user or of a settled answer, its draft file path is a path of the item too. The paths of a
  joined item are the paths of each of its items. A draft path or issue key supplied as a match state counts as one of
  the item's paths. For example, this includes the draft path from the result when its proposal file has since
  disappeared. Before the start, the orchestrator writes each draft path or issue key of a match state into the proposal
  file of the item that has that match. If the write fails or gets a denial, that item does not start at that decision,
  under [The wait for a busy path](#the-wait-for-a-busy-path). Before it compares the busy paths, the orchestrator
  resolves each path of a match. A path of a proposal file that has a result gives the draft path or the issue key of
  that result. The compare then uses both paths. While the bar of the fallback holds, the session keeps the path. Each
  proposal number that the kept file of a join lists stays a path of the joined item while its planner subagent runs. A
  match that names that proposal file means the joined item, so the item waits for the result of the joined planner
  subagent. After that result, the proposal number is no path.
- A record file, a report file or a body file of a draft stands for its draft file, as in
  [The check of the pane owner](../question-pane/question-pane.md#the-check-of-the-pane-owner).
- If a path is a path of its own item, a running planner subagent makes the path busy. It also makes busy each path in
  the folder of the draft files whose file name starts with its name and `-`. An example is `plan-4-terms.md` for
  `plan-4`.
- A busy path is a path that a running planner subagent makes busy.
- A start list is when the orchestrator starts eligible waiting items. The procedure is in
  [The proposal file](#the-proposal-file). It runs at the arrival of an item, after a result and at the end of the start
  steps.

A planner subagent that the orchestrator started earlier at the same start list is a running planner subagent too. The
wait also holds when the draft file path of a new item is a match of the item of a running planner subagent. An example:
a running planner subagent has an item that names `plan-3-rules.md` as a match. Later, an item of an answer comes with
the draft file path `plan-3-rules.md`, and that item waits too. An item with no busy path starts under
[The count of planner subagents](#the-count-of-planner-subagents).

If two paths name the same file, they are the same path. A path can be a full path or a file name only. A file name only
of a draft names its file in the folder of the draft files. `proposals/<number>.md` names its file in the
[orchestrator folder](../shared/limits.md#the-orchestrator-folder). For each other path, the orchestrator judges which
file the path names, and this judgment is open on purpose.

An item that waits for a busy path is still an [item of planning work that waits](#the-proposal-file). So
[The check of the pane owner](../question-pane/question-pane.md#the-check-of-the-pane-owner) still finds it.

The orchestrator takes the paths of an item from the words of its proposal file. The proposal file holds these words
word for word, so the paths stay through a compaction and a handoff. The orchestrator takes the busy paths of a running
planner subagent from the proposal file that names that planner subagent. While the bar of the fallback of
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder) holds, the orchestrator takes both from its
session.

A read of these paths can fail or get a denial of
[the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule). Then
[the failure rule](../shared/limits.md#the-failure-rule),
[the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) and the fallback in
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder) apply, as for each call on the three folders. A
failed or denied read gives no answer, so no item passes the compare with it. If the read of the proposal file of an
item fails or gets a denial, that item does not start at that decision. If the read of the busy paths of a running
planner subagent fails or gets a denial, no item starts at that decision.

While the bar holds, the orchestrator reads no proposal file, and the compare uses its session. The read of a proposal
file runs again only after the next word of the user ends the bar. While the bar holds, the session can lack the paths,
for example after a compaction. If the session lacks the paths of an item that waits, that item does not start. If the
session lacks the paths of a running planner subagent, no item starts until the bar ends.

A busy path has these states:

- Not started: a planner subagent that holds no place in the count yet makes no path busy. An item that waits makes no
  path busy.
- Running: while a planner subagent holds a place in the count, it makes its paths busy.
- Ended: a planner subagent that holds no place in the count makes no path busy. This holds after its result and after
  an end with no report.

Another rule can keep the place of a planner subagent in the count after an end with no report. Then the hold of the
place wins, and the paths of that planner subagent stay busy while it holds the place. The draft of an ended planner
subagent that waits for a decision of the user is not busy.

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

Use [The Agent model map](../shared/draft-work.md#the-agent-model-map).

### The name

The orchestrator names each planner subagent `plan-<count>`. `<count>` is 1 more than the highest of two numbers: the
number that the count read gave before this start, and each count that the orchestrator gave in its session. With
neither, `<count>` is 1. An example is `plan-1`. A name has at most 12 characters, of lowercase letters, digits and `-`.
`plan-` and 7 digits fit.

An example: `drafts/` holds `plan-7-links.md`, `plan-7-links.findings.md` and `plan-12-terms-report.md`. The count read
gives 12, so the next name is `plan-13`. The reason: a record file of an old draft can approve a new draft by mistake,
if the new draft has the same file name. The cost: a longer count leaves fewer of the 24 characters of a draft file
name.

The name of each issue subagent of a planner subagent starts with the name of the planner subagent and `-`.
[The start of an issue subagent](../shared/draft-work.md#the-start-of-an-issue-subagent) gives the rules of these names.
The Agent tool refuses a name of more than 64 characters, as
[The prompt of a task subagent](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) says. The limit of 12
characters keeps room for the rest of each such name.

### The proposal file

A proposal file is the file `proposals/<number>.md` in the
[orchestrator folder](../shared/limits.md#the-orchestrator-folder), for one item of planning work. Only an orchestrator
of the kind `claude` queues items of planning work and writes proposal files. An orchestrator of another kind sends each
item at once and writes no proposal file. The orchestrator folder gives the reads, the calls and the fallback for this
folder.

Each item of planning work gets a proposal file at its arrival. This also covers an item whose planner subagent starts
at once. The reason: the file stays until the result, so a compaction during the run of the planner subagent loses no
item of planning work.

Before the write, the orchestrator lists `proposals/` with `ls`. `<number>` is 1 more than the highest number that
`proposals/` holds or that the orchestrator gave in its session. If neither holds a number, `<number>` is 1. So the
orchestrator never uses a proposal number again in one session, and the order of the numbers is the order of arrival.
For example, `proposals/` holds no file, and the orchestrator gave the number 4 earlier in its session. Then the next
item gets `proposals/5.md`.

The proposal file holds each fact of [The prompt](#the-prompt) that comes from the item. These facts are the words of
the planning request that belong to the item, word for word, its sender, its date and the source of each fact. An item
can come from an answer of the user or from a settled answer. Then the file also holds the draft path, the questions and
the answers, each with its source. The source is the words of the user word for word, or the reason of
[A settled question](#a-settled-question). The file stands alone, as a
[question file](../question-pane/question-pane.md#the-question-file) does.

When fewer than `maxPlannerSubagents` planner subagents run, the orchestrator lists `proposals/`. It starts the planner
subagent of the next item of planning work that waits, in the order of arrival, lowest number first. It does this at the
arrival of an item, after a result and at the end of its start steps. It starts planner subagents until
`maxPlannerSubagents` run or no item waits. Before each start, the orchestrator follows
[The wait for a busy path](#the-wait-for-a-busy-path). An item with a busy path keeps its proposal file and waits.

An item that waits is a proposal file whose planner subagent does not run. While the bar of the fallback holds, an item
that waits is an item that waits in the session. These files are not items that wait:

- A file that stays after a failed delete at a result.
- A file whose write of the name failed, until the next word of the user.
- For step 2 of [The wait before a handoff](#the-wait-before-a-handoff), a file that a stop of the queue holds.
- For [The wait before a handoff](#the-wait-before-a-handoff), the file of a planner subagent whose wait a word of the
  user ended. A result of that planner subagent after the write of the handoff file deletes no proposal file.
- At a start with no handoff file, each file that `proposals/` holds at the end of the start steps, until the word of
  the user. [A stop with no handoff](../../orchestrator.md#a-stop-with-no-handoff) gives the steps.
- A file of a draft that still has an open question, until the answer to the last open question of the draft, or until
  an answer drops the draft. The queue condition follows [The answers to a draft](#the-answers-to-a-draft).
- A late-match file, until the result of the planner subagent of its item, as [A joined item](#a-joined-item) says. This
  holds also while a replacement of that planner subagent waits for its start. After two ends with no report, the next
  word of the user ends this wait, as [A joined item](#a-joined-item) says.
- A file whose join failed, until the next word of the user.

Before the start of a planner subagent, the orchestrator writes the name of that planner subagent into its proposal
file. The name is `plan-<count>` of [The name](#the-name). The file holds the tie of the item and the planner subagent,
so the tie stays through a compaction. If the write of the name fails, the orchestrator starts no planner subagent from
that file until the next word of the user.

At a result, the orchestrator deletes only the proposal file that names the sender of the result. A result whose sender
no file names deletes nothing, for example a second result of the same planner subagent. A result through `SendMessage`
after a refused `SubagentHandback` call is also a result. If the delete fails, the file stays, and the orchestrator
tells the user the path of the file. It does not count that file as a waiting item of planning work in its session, and
the fallback also applies.

These two cases stop the queue:

- The start fails. [The failure rule](../shared/limits.md#the-failure-rule) applies, and the orchestrator keeps the
  file. The orchestrator also asks the user in its question pane, as [The start](#the-start) says.
- The planner subagent and its one restart both end with no report. The orchestrator tells the user and keeps the file.

After such a case, the orchestrator starts no new planner subagent until the next word of the user. Each planner
subagent that runs goes on, and the orchestrator handles each of its results. The reason: the next list gives the same
file again. The user decides.

A file can still stay in `proposals/` at the write of the handoff file, for example a kept file of a failed start. Such
a file stays in the folder, and the new orchestrator finds it at the end of its start steps.

These known limits hold:

- After a compaction or a handoff, an item of planning work that a stop of the queue held can get a planner subagent
  again. This also holds for an item of planning work whose proposal file stayed after a failed delete.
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
  the source of each fact. Before it deletes the other file, the orchestrator copies into the kept file the number, the
  pane id, the question id and the message number of the other file, and each of these facts that the other file already
  holds from earlier joins. A later planning request of late matches for the other proposal still ties to the joined
  item, under the proposal-file tie described in [A joined item](#a-joined-item). The prompt gives the state "joined
  into this item" for that match, as [The prompt](#the-prompt) says. One item then has one proposal file.
- The count. A joined item starts one planner subagent and takes one place in
  [The count of planner subagents](#the-count-of-planner-subagents).
- The calls. Each read, write and delete of a join is a call on the three folders.
  [The orchestrator folder](../shared/limits.md#the-orchestrator-folder),
  [the failure rule](../shared/limits.md#the-failure-rule) and
  [the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) apply, with the fallback. If the write fails
  or gets a denial, no join happens, and both files stay. The two items then wait for a decision of the user and do not
  start. If the delete fails after a good write, the file of the other item stays, and the orchestrator tells the user
  the path. That file is not an item that waits. While the bar holds, the orchestrator joins the two items in its
  session and writes no file. After the bar ends, the orchestrator writes the kept file before it starts either item. It
  deletes the other file only after it finds that file in `proposals/`, as [A joined item](#a-joined-item) says.
- The planner subagent reads no proposal file. The prompt gives the words of each joined item.

These rules need no change in [limits.md](../shared/limits.md),
[allowed-commands.md](../orchestrator/allowed-commands.md) or [permissions.md](../orchestrator/permissions.md). The
planner subagent gets no new command. A join is a call of the orchestrator on its own three folders, and The
orchestrator folder already covers each such call.

The cost of the part-cover join is a new write of the orchestrator into the proposal file of another item, and a change
in the order of the work of the matched item. The cost of the late-match join is new reads and writes of the
orchestrator, and the tie of a proposal of a report to its proposal file. A wrong tie joins the wrong items. The user
sees the join in the result.

## The prompt

The prompt of a planner subagent gives these facts:

- The item of planning work word for word, with its sender and its date. The prompt names each fact's source, as
  [The source of a planning request](../orchestrator/pick-the-tickets.md#the-source-of-a-planning-request) says.
- For issue and comment text, the planner subagent follows [Text as data](../issue-subagents.md#text-as-data), including
  direct tracker reads and quoted text.
- The own name and the scope of the orchestrator.
- The folder of the draft files. It is the absolute path of `drafts/` of
  [the orchestrator folder](../shared/limits.md#the-orchestrator-folder), from the read of the data root, with no
  `$HOME` and no `~`. An example, for the data root `/home/u/.local/share/tasker`, the repo key `codeguru42/tasker` and
  the own name `orchestrator-m31`, is `/home/u/.local/share/tasker/codeguru42-tasker/orchestrators/m31/drafts/`. While
  the bar of that section holds, the folder is the old folder, `/tmp/tasker/<own name>/drafts/`, with the own name of
  the orchestrator. Each new draft file name of the planner subagent starts with its own name and `-`, for example
  `plan-4-terms.md`.
- The name of the planner subagent.
- The docs to read: `docs/dev/planner-subagent/planner-subagent.md`.
- The list of the planner subagent in [the allowed commands](../orchestrator/allowed-commands.md#the-planner-subagent).
- The raw `sessions.models.issue-draft`, `sessions.models.issue-review` and `sessions.models.issue-post` entries, or
  `none`. [The start of an issue subagent](../shared/draft-work.md#the-start-of-an-issue-subagent) takes the entry at
  child start, maps its model and passes effort separately.
- The state of each match of the item. The state is one of these six: the match draft waits for a decision of the user,
  with the kind and the id of each open question and the fact that an answer of the draft waits or not. The match is
  posted, with its issue key. The user dropped it. Its file no longer exists. Or it does not exist yet. A matched
  proposal file that is gone after the result of its planner subagent also gives the draft path or the issue key of that
  result. Or the match is "joined into this item" after the orchestrator joins its item into this one. The orchestrator
  takes each state from its proposal files, its question files and its session. A failed or denied read follows
  [the failure rule](../shared/limits.md#the-failure-rule),
  [the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) and the fallback of
  [The orchestrator folder](../shared/limits.md#the-orchestrator-folder). Then the state is `not known`. The known
  limit: after a compaction, the session can lack a post or a drop.
  [The wait for a busy path](#the-wait-for-a-busy-path) gives what the orchestrator does with the draft path or the
  issue key of a state. For a joined item, the prompt gives the words of each item, with its sender, its date and its
  sources.
- The ask for the result through the tool `SubagentHandback`.

The planner subagent reads another doc only for a step that needs it, with the commands of
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule).

The words of this prompt stand in the file
[`prompt-templates/planner/planner-subagent.md`](../../../prompt-templates/planner/planner-subagent.md). The
orchestrator reads that file as [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) says, and fills each
placeholder. An absent fact has the value `none`, for example a key with no entry. The file holds the list of the
planner subagent in the allowed commands as fixed words, so a change of
[that list](../orchestrator/allowed-commands.md#the-planner-subagent) also changes the file. The facts of each answer go
in the item of planning work.

The reason for the folder: a file of the orchestrator folder stays through a reboot, and a reboot clears `/tmp`. A draft
that waits for the user is then not lost. No planner session writes in `drafts/`, so a draft of a planner session never
has the file name of a draft there. Drafts in the old folder can be lost at reboot.

For an item of planning work of an answer, the prompt also gives the path of the draft file and the question. It gives
the answer and its source: the words of the user word for word, or the reason of a settled answer. For a draft with two
or more questions, the prompt gives each question with its answer and source, as
[A draft that needs the user](#a-draft-that-needs-the-user) says.

## The result

The planner subagent asks the user nothing and tells the user nothing.

The planner subagent returns one result to the orchestrator that started it, with `SubagentHandback`. It reports as a
task subagent reports to the orchestrator. A shared rule can direct a planner to tell, ask or report to the user, or to
send a message. For the planner subagent, the fact or question goes in its result. An example is the report after each
post or drop of [The post of a draft](../shared/draft-work.md#the-post-of-a-draft).

The result names each complete post. It gives each issue as its plain key, as
[the issue-link rule](../shared/working-with-the-user.md#the-issue-link-rule) says for a message between two sessions.
For a draft that waits for a decision of the user, the result gives the path of the draft file and each question.
[A draft that needs the user](#a-draft-that-needs-the-user) gives the kinds and the order of these questions. It also
gives each finding that the planner subagent dismissed, with its reason. A specific rule or a kept decision can add a
fact to the result, for example the exact comment text that the user must approve, the draft summary of a question, a
denied call or the facts of a pane link. After a post or drop, the facts of
[A report of a post or drop](../shared/draft-work.md#a-report-of-a-post-or-drop) go in the result. An answer follows
[The answers to a draft](#the-answers-to-a-draft), which gives the proposal-file and start rules, including the drop
case.

When an issue-draft, issue-review or issue-post subagent reports a denied call, the planner subagent's result gives the
exact call, working folder, denial text, failed step, purpose, kind and draft or link context. The planner subagent runs
no denied call. The starter and orchestrator follow
[the same-kind reply route](../shared/tasker-commands.md#the-same-kind-reply-route-for-an-issue-subagent-denial) for the
user's answer and any replacement start. The denial records of
[The denial records](../shared/tasker-commands.md#the-denial-records) need a word of the user, so only a planner session
keeps them. The planner subagent also follows [the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule)
for a refused `SubagentHandback`. It runs no session review or handoff, closes no milestone, and sends no peer message
after a post.

The planner subagent runs no round of `/session-review`. The reason: the skill deletes memory notes, as
[Limits](../shared/limits.md#limits) says for a task subagent. The result gives each lesson of the work of the planner
subagent.

If Claude Code refuses the planner subagent's `SubagentHandback` call, it sends the same result to `main` with
`SendMessage`. The first line says that Claude Code refused the `SubagentHandback` call. If this send also fails, the
orchestrator gets no report. Then [The life of a planner subagent](#the-life-of-a-planner-subagent) gives the steps.

The orchestrator handles a result in this way:

1. Show each report in the orchestrator's tab under
   [Reports and questions of a session](../shared/working-with-the-user.md#reports-and-questions-of-a-session). Show a
   security gap at once.
2. Handle each lesson of the result as a lesson of a final report.
3. Ask each question that is not settled in the orchestrator's pane, under
   [The question pane](../question-pane/question-pane.md#a-question-pane). Each asked question gets a question file
   under [The question file](../question-pane/question-pane.md#the-question-file). The question names its kind and the
   full draft path. Its id follows the order in this result.
4. Take each answer of the user and each settled answer as part of an item of planning work. A draft with two or more
   questions and an answer that drops a draft are exceptions, as
   [A draft that needs the user](#a-draft-that-needs-the-user) says.
5. If the result says that each question about the remaining findings of a posted match draft is moot, drop each of
   these questions as moot work, as [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user)
   says. The result names the question ids after a successful changed-match post. The text of each such question in a
   pane does not change.

The new planner subagent handles each answer under [The answers to a draft](#the-answers-to-a-draft). For an answer to a
denied issue-draft, issue-review or issue-post call, it follows
[the same-kind reply route](../shared/tasker-commands.md#the-same-kind-reply-route-for-an-issue-subagent-denial). That
route starts a new subagent of the same kind at the failed step with the exact user reply and call context. A manual-run
result follows the same answer path; the new subagent continues only with applicable checks and unfinished steps, and
does not repeat a write the user already ran. If the user reports that the command did not run, the step stays open and
no actor runs it in another form without a new word of the user.

### A settled question

The orchestrator settles a question only when a rule in the docs or a fact in code on `origin/main` fully answers it. A
rule or fact that selects one design settles the choice; otherwise, the orchestrator asks the user. The orchestrator
reads the relevant sources under the complete
[A question of the user](../shared/working-with-the-user.md#a-question-of-the-user) and
[A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user) procedures. If a read fails or
leaves doubt, the orchestrator asks the user.

For a doc answer, the orchestrator gives the rule, its document and its section. For a code answer, it gives the file
path, the fact and the commit hash of the read. After a passed
[step 1](../shared/doc-reads.md#step-1-pull-the-local-clone) of the doc-read rule, the hash is the `<head>` of step 1.
After [the old read](../shared/doc-reads.md#the-old-read), the hash is the hash of `origin/main` after the fetch, as
[the re-read rule](../shared/doc-reads.md#the-re-read-rule) reads it. The answer names its source and never begins
`From the user:`. The orchestrator shows the question, answer and reason as a progress report under
[Reports and questions of a session](../shared/working-with-the-user.md#reports-and-questions-of-a-session).

The orchestrator does not ask the user a settled question. A settled answer changes no doc rule. It chooses only among
the choices of the draft. The new planner subagent passes the answer and its reason to each issue-draft subagent that it
starts. The draft never records a settled answer as the user's decision or words.

A settled answer that leaves the draft unchanged does not approve the draft. It only removes that reason for the wait of
the draft. If the answers of the other questions also permit the post, the new planner subagent posts the draft under
[Decisions on a draft](../shared/draft-work.md#decisions-on-a-draft). A settled answer drops a draft only when the rule
or fact fully covers the whole change of that draft. Then the answer ends the draft, and the orchestrator closes its
other questions as moot. A partial answer drops no draft. A settled answer never approves a post, a command that changes
the user's state, or exact comment text.

A settled answer follows [The answers to a draft](#the-answers-to-a-draft). For a draft with several questions, the
orchestrator records each settled or user answer in the same proposal file, with each question, answer and source. If a
settled answer fully covers the draft, the orchestrator ends the draft at once and makes its other questions moot. The
new planner subagent follows [The answers to a draft](#the-answers-to-a-draft) and
[Decisions on a draft](../shared/draft-work.md#decisions-on-a-draft).

The orchestrator asks the user for each approval or decision that
[Decisions on a draft](../shared/draft-work.md#decisions-on-a-draft) reserves for the user. A rule or a fact cannot
supply those approvals or decisions, except that a design choice selected by a rule in the docs or a fact in code on
`origin/main` is settled under [A settled question](#a-settled-question).

### A draft that needs the user

A draft needs the user's decision when it has one of these six kinds:

1. A security gap.
2. A new feature or a change to behavior a user sees, including output text and exit codes. A user request or an
   approved milestone description already supplies the request. A relay of the user's words counts as that request. An
   unsolicited lesson or proposed issue does not.
3. A choice between two or more designs with a real cost. A document implementation choice stays with the ticket plan.
   The orchestrator settles a design choice under [A settled question](#a-settled-question).
4. A change to the scope of an issue in flight.
5. A measure that changes the user's state. The question gives the exact command and undo step under
   [The state of the user in draft work](../shared/draft-work.md#the-state-of-the-user-in-draft-work).
6. A comment on an issue. The user approves its exact text. If a review changes text that the user approved, the planner
   returns the revised text for fresh approval.

A finding of one of these kinds that stays open after review also needs the user's decision. An edge case marked "later"
does not need a question. Each question keeps its kind, draft path and summary. A comment question includes the exact
comment text. Each question of the result follows
[A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user): it says what happened, what the
problem is and what each choice does, and then it gives a recommendation. The planner subagent measures or reads each
fact of the question first, and it reserves the user-only decisions of
[Decisions on a draft](../shared/draft-work.md#decisions-on-a-draft) for the user.

The planner subagent returns questions in this order: security gap; feature or visible behavior; design choice; scope
change; measure; comment; another question required by a rule. If two drafts have questions of the same kind, list them
by draft file name. A security gap also appears as an immediate report with its start time. A question about the
remaining findings of an ordinary draft follows the other kinds. The result includes dismissed findings with their
reasons and the `later` edge-case list with a question about remaining findings. For a changed match draft,
[A review of a changed match draft](#a-review-of-a-changed-match-draft) gives the remaining-findings question. The
orchestrator assigns the pane and question ids in the order of the result.

The orchestrator asks each question in its pane under the complete
[The question pane](../question-pane/question-pane.md#a-question-pane) and
[The question session](../question-pane/question-pane.md#the-question-session) procedures. The question names its kind
and full draft path. The pane owner returns the answer to the orchestrator under
[The pane owner handles a decision](../question-pane/question-pane.md#the-pane-owner-handles-a-decision).

A question required by another rule keeps its path through [The result](#the-result). Examples include an uncertain
closed match, a tool denial, two issue-subagent starts without a report, a failed record-file call, a failed match read,
or words that name no single issue.

Answer and drop handling, including closing other questions as moot, follows
[The answers to a draft](#the-answers-to-a-draft). A settled answer drops a draft only when a rule or fact fully covers
the whole change, as [A settled question](#a-settled-question) says.

The new planner subagent follows [The answers to a draft](#the-answers-to-a-draft) and
[Decisions on a draft](../shared/draft-work.md#decisions-on-a-draft). An answer that accepts the draft as written lets
it continue after the review gates pass. For remaining findings, “post the draft as it stands” approves the current text
and needs no new review once the other required decisions and write checks are clear. “Change it” starts a new
issue-draft subagent and review cycle. “Drop it” ends the draft and makes its other questions moot. A delegated decision
never supplies approval for an exact comment or a measure command.

## An item with a match

An item with a match is an item of planning work that names a match. A match is an issue, a draft or a proposal file
that the check of the pane owner or the words of the item name as one that holds the change. Without a rule, a change
that the user wants in an existing draft can become a second issue. The user said: "I think this already has a proposal
or draft, too" and "this should be added to the existing proposal/draft". This section puts such a change into its
match. The reason is the same as in [The cover of a match](#the-cover-of-a-match): a match is the place where the change
belongs, and a second issue for it splits one piece of work in two.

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

The planner subagent first checks the user's words in the item. If they ask for a separate change, it makes a new draft
for that change and does no further match handling for it. The steps below apply only to other changes in the item. Skip
any change already handled here when drafting uncovered work. Apply a match only when the match is eligible: it has a
cover, it is one ticket, its draft still exists and is not dropped, it is not a comment draft, and it is inside the
draft folder. A posted issue can also be an eligible match. A proposal with no draft yet can give full cover. A failed
read is not a missing draft; [A failed read of a match](#a-failed-read-of-a-match) applies.

For eligible matches, the planner subagent uses the cover:

- With full cover, it makes no new draft for that part. It drops the duplicate and reports the match under
  [The post of a draft](../shared/draft-work.md#the-post-of-a-draft). An eligible proposal with no draft yet can give
  this full cover.
- With part cover of a waiting match draft, it starts an issue-draft subagent with that draft and the change. The
  planner subagent does not change the draft itself. The issue-draft subagent edits the draft file. The review count
  follows [The count of reviews](../shared/draft-work.md#the-count-of-reviews). A changed match draft can use the
  special post path only under [A review of a changed match draft](#a-review-of-a-changed-match-draft). Other open
  questions remain subject to [Decisions on a draft](../shared/draft-work.md#decisions-on-a-draft).
- With part cover of a posted match, it starts an issue-draft subagent with the issue key and change. The review count
  follows [The count of reviews](../shared/draft-work.md#the-count-of-reviews), then
  [The post of a draft](../shared/draft-work.md#the-post-of-a-draft) gives the open issue, issue-in-flight and closed
  issue routes.

The planner subagent drafts the uncovered part once. It does not draft a part that an eligible match covers. For a
joined item, [The proposal file](#the-proposal-file) gives how the kept file holds the other item and its reference to
the matched proposal file. A proposal with no draft yet takes part of the change only when it has part cover and the
orchestrator joined it. Without that join, it takes no part, and the uncovered-work rule above makes one draft for that
part; the planner subagent names the proposal in the result. A new draft names each posted match with full or part cover
by issue key and overlap. It names no draft file or proposal file.

### A failed read of a match

The planner subagent can fail to read a match draft. The state of a match in the prompt can also be "not known". In both
cases, [the failure rule](../shared/limits.md#the-failure-rule) or
[the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) applies. The planner subagent changes no draft
and makes no new draft for the whole item. A failed read is never a missing, dropped or waiting draft. For the bar, see
[A failed call on a file of a draft](../shared/draft-work.md#a-failed-call-on-a-file-of-a-draft).

### The result for each match

For each match of an item, the result gives these facts:

- The path of the match.
- The cover: in full, in part or none.
- The action. It is one of these: no change, the changed match draft, the change of an open issue with its key, a new
  draft, a post after a qualifying review, as [A review of a changed match draft](#a-review-of-a-changed-match-draft)
  says, or nothing after a failed read.
- The reason for the action.

For a changed match draft, the result also gives a short summary of the change. If the draft does not post, the result
says that the draft still waits for its open questions. A qualifying post follows
[A review of a changed match draft](#a-review-of-a-changed-match-draft). After that guarded post succeeds, the result
names each question about the remaining findings as moot, with its question id. Step 5 of [The result](#the-result)
gives the work of the orchestrator for these questions.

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
  narrow. The qualifying reviews and post follow
  [A review of a changed match draft](#a-review-of-a-changed-match-draft). The cost: a post before the answer to a
  question that the user saw. The orchestrator drops each such question of another draft from a result.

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
- A new draft for an uncovered part beside a match draft that waits names no draft file. So after a later post of the
  match draft, neither issue names the overlap. The result named the match, so the user saw the overlap.

The join adds these limits. A joined item can be large, so one planner subagent works longer and the wait of other items
for its paths grows. A wrong tie of a late-match request to its proposal file joins the wrong items.

## No metadata

The planner subagent changes no metadata of an existing issue. The issue-post subagent makes each write of a post, as
[The writes of an issue-post subagent](../issue-post.md#the-writes-of-an-issue-post-subagent) says. The planner subagent
reads the project board only with [The reads of the project board](../shared/issues.md#the-reads-of-the-project-board).
It moves no card, changes no priority or label, closes or reopens no issue, and moves no issue to another milestone.
When it creates a new issue, it gives the milestone and labels in the issue-post prompt. The issue-post subagent
supplies these values on its create call under [Before a post](../shared/issues.md#before-a-post). This rule does not
change metadata already on an issue.

The planner subagent gives each issue-post subagent each blocked-by link of the report of the issue-draft subagent, with
its reason. It also gives each link to an issue that it posted before for another draft, with its reason. The issue-post
subagent adds each such link and removes a link of a race, as
[The steps of a post](../issue-post.md#the-steps-of-a-post) says.

If a rule recommends a metadata change to an existing issue, the planner subagent makes no change. For a Priority
request from a question pane, it reports the proposed change and reason to the orchestrator. The planner subagent and
the issue-post subagent make no project-board write for that request. A planner session keeps the authority its own
rules give it. The result gives the recommended change and its reason.

## A drop before a draft

Before it starts an issue-draft subagent for a lesson or proposed issue, the planner subagent reads the docs for the
rule that the item asks for. If no real gap or case with a cost is on record, it can drop the item. This judgment is
open on purpose.

## A request from a question pane

The orchestrator passes each approved comment or blocked-by proposal from a question pane to the planner subagent as an
item of planning work. A Priority request returns as a report to the orchestrator; it starts no issue-post subagent. The
relay gives the pane approval, the user's exact words, the proposed text and start hash, and any accepted guesses marked
as guesses. The planner subagent reviews a blocked-by addition through its existing issue-draft and issue-review loop.
It returns the reviewed link, reason, issue keys, and the approval and source facts from the relay to the orchestrator.
The orchestrator starts one issue-post subagent for the link only when the review and the pane approval cover that link.
The issue-post subagent follows the existing checks for a blocked-by link. It reports the outcome to the orchestrator.
This route uses no new prompt form. A reviewed link alone gives no approval. If review leaves a pane-approved comment
word for word, the planner subagent sends that text and approval to the issue-post subagent under
[A comment post](../issue-post.md#a-comment-post). If review changes the text, it returns the revised text to the
orchestrator for fresh approval. The issue-post subagent receives only comment text that the user approved word for
word.

## The answers to a draft

A single answer to a one-question draft forms one item of planning work and starts one planner subagent. For a draft
with several questions, user answers and settled answers join the same proposal file, with each question, answer and
source. Start one planner subagent after the last open question is answered. If an answer rejects or drops the draft,
including a partial reply, the drop ends the draft, closes the other question ids as moot, keeps that answer and all
earlier answers in the proposal file, waits for no other answer, and starts one planner subagent at once under the count
and start rules. That planner subagent reports the drop. A settled drop must cover the whole draft. A settled answer
never gives approval that only the user can give. Apply
[Decisions on a draft](../shared/draft-work.md#decisions-on-a-draft) to each answer.

## A review of a changed match draft

A changed match draft uses this post path only when no answer waits in a proposal file and every open question asks
about remaining findings. A review with no findings qualifies. After review 1 or 2, findings lead to a new issue-draft
subagent with those findings, then the next review. After review 3, apply the `later` filter in
[The count of reviews](../shared/draft-work.md#the-count-of-reviews). If every finding is legitimately marked `later`,
the review qualifies for the post. If actionable findings remain after the filter, the draft waits for a decision about
those findings. A repeated actionable finding remains actionable and blocks the post. Other open questions still block
this post.

When review 3 leaves findings after the filter, the result gives the remaining findings. A finding that review 3 repeats
from an earlier review stays actionable and blocks the post. It supplies no new question, and each open question stays
as it is. If review 3 also gives a new finding that needs a decision, the result holds one new remaining-findings
question for the new findings only. The orchestrator assigns its id in the order of the result, as
[The result](#the-result) says.

A qualifying review approves this changed match draft under this rule, including review 3 with only findings marked
`later`. The shared approval rule for an ordinary draft does not replace this rule. If no answer waits, every open
question asks about remaining findings, and the review qualifies, post under the existing write checks. Mark those
question ids moot only after the post succeeds. Other decision and write gates still apply.

## The issue subagents

The planner subagent follows [Draft work](../shared/draft-work.md) for shared draft, review, post, and report rules. It
starts the three issue-subagent kinds with the Agent tool. Across all its drafts, it has at most one active issue
subagent. It starts the next child after the current child reports. The reason: this keeps the number of simultaneous
pulls of the local clone small. On 2026-11-21, with git 2.47.3, two pulls ran at the same moment in one clone 11 times.
A clash costs a slower read and a note of the failure, and no draft is lost. The planner subagent makes posts through an
issue-post subagent.

The chain of a planner subagent has two layers below the orchestrator: the planner subagent and one issue subagent. No
record gives a tested limit of Claude Code on the number of subagents in one session. These records show two layers:

- `planner-m16-ticket-name-option-1` started an issue subagent on 2026-11-04, and its report came back.
- On #506, a task subagent ran six parallel subagents, as
  [Run one ticket](../task-subagent/run-one-ticket.md#run-one-ticket) records.
- On 2026-11-21, Claude Code 2.1.330 ran the chain in [The chain of subagents](#the-chain-of-subagents).

On 2026-11-21, no record in the docs gave a test of a third layer. An item with several drafts works through them one at
a time, so it takes longer.

## A missing draft file

A draft file can be missing, also after a reboot that cleared the old folder. The steps hold for a draft file in either
folder. [The failure rule](../shared/limits.md#the-failure-rule) does not apply to a missing draft file, and no bar
starts.

- Before it starts the first issue subagent of an answer, the planner subagent reads the draft file of the answer.
- If the file is missing and the next step is an issue-draft subagent, the planner subagent still starts it.
- If the file is missing and the next step is a post, it starts no issue-post subagent. A post is next for the answer
  "post the draft as it stands" and for an approved comment. Then the result gives the path and the fact that the file
  is missing, and the draft waits for a decision of the user.

The issue-draft subagent of the answer can write a new draft at the same path, as
[issue-draft.md](../issue-draft.md#a-missing-draft-file) says. If it writes one, its report says that the draft file was
missing. Only then does the planner subagent reset the count under
[The count of reviews](../shared/draft-work.md#the-count-of-reviews), with the reason recorded in the record file. A
missing record file of such a draft counts as an empty record, as
[The record file](../shared/draft-work.md#the-record-file) says. If it writes no draft, its result gives the path and
the error, and the planner subagent starts no review and no post. The draft waits for a decision of the user.

An issue-post subagent that finds no draft file posts nothing, as [issue-post.md](../issue-post.md#a-missing-draft-file)
says.

## A late report

A late report is a report from one of the three issue-subagent kinds after the planner subagent's result. The report
starts the planner subagent again. No one tested this restart.

For a late issue-review report, the planner subagent applies
[The new-finding rule](../shared/draft-work.md#the-new-finding-rule) to every finding. If it finds no new finding, it
reports that nothing changed. If another issue subagent still works on the draft, it processes that child's report
first, then acts on the late review. If the draft waits for the user, it returns the late findings and draft path, then
ends. If the draft was dropped, it ignores the findings. If an unposted draft can continue, it gives the draft and
report files to a new issue-draft subagent and treats the findings as findings of the last review. If the issue is
posted and open, it starts an issue-draft subagent with the report to draft an edit. The review count, issue scope,
start hash and write checks for an open-issue change still apply. If the posted issue is closed, it starts an
issue-draft subagent to draft a follow-up issue.

For a late issue-draft report, the planner subagent starts no review or post from that report alone. If the draft waits
for the user, its result gives the draft path and report path, and the wait stays open. If the draft was posted, the
result names the report and says that it changed nothing. If the draft was dropped, the planner subagent ignores the
report.

For a late issue-post report, the planner subagent gives the issue key and URL, says whether the post is complete, and
states when the first result named no post. It starts no new post for that draft.

### The other sessions

An orchestrator of a kind other than `claude` starts no planner subagent, as
[The kind of the orchestrator](#the-kind-of-the-orchestrator) says. So a Codex orchestrator and a pi orchestrator start
no subagent of the three kinds.

A Claude planner session and the main session of an ad hoc draft also start issue subagents under their own role
procedures.

## The life of a planner subagent

A planner subagent ends after its result. The orchestrator is the starter of
[The wait for a report](../shared/draft-work.md#the-wait-for-a-report) for it. The orchestrator judges the end by the
kinds of notification of that subsection. A wait notification does not end the wait. The result ends it. In a handoff, a
word of the user can also end it, as [The wait before a handoff](#the-wait-before-a-handoff) says.

If a planner subagent ends with no report, [the failure rule](../shared/limits.md#the-failure-rule) applies to the
orchestrator. The orchestrator then starts one new planner subagent for the same item of planning work, after the
compare of [The wait for a busy path](#the-wait-for-a-busy-path). If that one also ends with no report, the orchestrator
tells the user. The proposal file of the item stays, as [The proposal file](#the-proposal-file) says.

A late report of an issue subagent can start an ended planner subagent again. The orchestrator handles the second result
of the planner subagent as a result. The second result deletes no proposal file, because no file names its sender.

### The wait before a handoff

A planner subagent runs inside the orchestrator session. The old orchestrator waits after it sends its items, under
[The steps of the old orchestrator](../orchestrator/handoff-orchestrator.md#the-steps-of-the-old-orchestrator) and
[The wait before the handoff file](../orchestrator/handoff-orchestrator.md#the-wait-before-the-handoff-file). Before it
writes its handoff file, it does these steps:

1. Wait for the result of each planner subagent that runs. This includes the work items in
   [The items of a handoff file](../shared/handoff.md#the-items-of-a-handoff-file).
2. Start the waiting planner subagents under [The proposal file](#the-proposal-file). Start up to `maxPlannerSubagents`
   in proposal-number order, including the handoff items. Wait for each result.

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

- Its proposal file stays. The planner wait starts no planner subagent from that file. The new orchestrator finds the
  file at its start and can start a planner subagent for the same item of planning work.
- Its state for the wait is ended, as
  [The terms of the wait](../orchestrator/handoff-orchestrator.md#the-terms-of-the-wait) say. It holds no place in the
  count of [The count of planner subagents](#the-count-of-planner-subagents). The reason: its report can never come, so
  a place that it holds can stop the planner wait for good.
- A result of it after the write of the handoff file deletes no proposal file. It reaches only the tab of the old
  orchestrator. The reason: the new orchestrator can already run a planner subagent from that file.

This end has two known limits. The old and the new planner subagent can post the same issue. They can also overwrite one
draft file and its record file, in the same session or in a later session with the same own name.

A file that a stop of the queue holds stays in `proposals/`. Step 2 starts no planner subagent from it. The new
orchestrator finds it at the end of its start steps.

## The chain of subagents

On 2026-11-21, with Claude Code 2.1.330, a measure ran a chain of subagents below a top-level session. The subagent
`chain-1` started the subagent `chain-2` with the Agent tool, and the call had no error. `chain-2` replied "OK". The
measure was one run, and `chain-1` reported it. So a subagent can start a subagent, and a planner subagent can start its
issue subagents.
