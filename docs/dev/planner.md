---
name: planner
description: Load this document when you start or work as a ticket planner.
---

# Planner

This page gives the rules of the ticket planner. The ticket planner is the assistant session that plans tickets and
brings them to GitHub as issues. [The ticket planner](#the-ticket-planner) gives the role and its two kinds. The
[user](shared/GLOSSARY.md) works with the planner. The readers of this page are the planner and its user. A session that
[Before a post](shared/issues.md#before-a-post) of issues.md sends to
[The blocked-by links](issue-subagents.md#the-blocked-by-links) of issue-subagents.md also reads that section. A session
with no role that drafts an issue reads [The drafts of a session with no role](#the-drafts-of-a-session-with-no-role).

The page does not cover the work of the orchestrator and of the task subagents of the tickets.
[The orchestration pages](../orchestrator.md) hold that work, and [orchestrator.md](../orchestrator.md) defines
"orchestrator" and "ticket". [GLOSSARY.md](shared/GLOSSARY.md) defines the terms "task subagent", "issue-draft
subagent", "issue-review subagent" and "issue-post subagent".

[issues.md](shared/issues.md) gives the steps and the GitHub facts to file issues, blocked-by links and milestones, and
the facts of the project board.

The planner is not the orchestrator. It is also not one of the sessions that tasker starts for plan, execute and review.

For pane work, the ticket planner starts a planner subagent. That planner subagent handles the issue draft and starts
issue helpers. The issue-post subagent writes to GitHub. The ticket planner handles user questions and relays the
result.

### The ticket planner

The ticket planner is the role `ticket-planner`. It turns an approved spec or one request of the user into tickets on
GitHub. It asks the user its questions in its question pane. Its planner subagents handle the drafts, the reviews and
the posts of the issues.

The role has two kinds:

- The milestone planner plans the tickets of one milestone from an approved spec. The user or a spec planner starts it
  with `tasker ticket-planner start <initial name>`.
- The ticket set planner has no milestone and works out one request of the user. The user starts it with
  `tasker ticket-planner start`.

The command `tasker ticket-planner end <name>` ends both kinds. The kinds differ only in these points and in what
follows from them:

| Difference                  | Milestone planner                                                                                                    | Ticket set planner                         |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| The input                   | The approved spec and its handoff note                                                                               | The request that the user types in its tab |
| The approval of the tickets | For the first spec, the yes of the user to the ticket list. For a later spec, the approval of that spec by the user. | The yes of the user to the ticket list     |
| The milestone               | Each ticket of the list gets the milestone.                                                                          | The tickets of the list get no milestone.  |

A rule that needs a spec, a spec planner or a milestone holds only for a milestone planner. Each other rule of the
ticket planner holds for both kinds. [The yes to the list](#the-yes-to-the-list), [the reconcile](#the-reconcile) and
[The yes in a new run](#the-yes-in-a-new-run) give the rules for the approval of the tickets.

The milestone planner plans one milestone from the approved `spec.md` and its handoff note. The field `milestone_title`
of the start prompt gives the exact milestone title. After a handoff, the handoff file gives the title, as
[The handoff of the ticket planner](#the-handoff-of-the-ticket-planner) says. The session reads `AGENTS.md` and
`docs/planner.md` as a planner. Then it reads the approved spec with `tasker spec-planner show-spec` and the handoff
note with `tasker spec-planner show-handoff`. It takes only the milestone folder from `final_path`. The field
`run_folder` of the start prompt gives the absolute path of the run folder. The run folder is
`<milestone folder>/ticket-planner/<n>/`, and `<n>` is the run number.

The milestone planner gets three things from a spec planner: the spec, the handoff note and the outside link to the
proposals. It uses no separate gaps file. The folder `decisions/` of the spec planner is a background record.

A forced end is a `tasker spec-planner end` with `--force`. A forced end abandons the spec of the spec planner. The
session accepts no further work from this spec planner and none of its proposals.
[The states of the outside proposals](shared/pane-proposals.md#the-states-of-the-outside-proposals) gives the rule for
the state `dropped`. If the session waited for this spec planner, it asks the user how to settle the gap.

Before its first planner subagent, the ticket planner follows [The ticket list](#the-ticket-list). The blockers and the
file map of the list are the needs and likely-files table of
[The blocked-by links](issue-subagents.md#the-blocked-by-links). The session makes no second table.

Each worker gets one ticket and its blocker issue numbers. All blockers for each ticket are posted before its worker
starts. If an approved drop leaves a blocker unposted, dependent tickets are waiting for a user decision. The queue
cannot supply a missing blocker number or change the approved plan. The session chooses each worker name as
[The name](planner-subagent/planner-subagent.md#the-name) says.
[The count of planner subagents](planner-subagent/planner-subagent.md#the-count-of-planner-subagents) gives the highest
count of workers that run at the same time.

If [the reconcile](#the-reconcile) drops a ticket, each ticket that depends on it follows the new spec. Such a ticket
waits for no decision of the user.

The ticket planner sends one ticket to each fresh planner subagent with `starter_role: ticket-planner`. It passes the
ticket identity, source, scope, doc paths, model inputs, match states and absolute draft folder. Workers write drafts in
`<milestone folder>/ticket-planner/<n>/drafts/`. They handle issue drafts, comments and edits, and start issue-draft,
issue-review and issue-post subagents as needed. The ticket planner starts none of those issue subagents and makes no
issue post itself.

The milestone planner passes the exact milestone title from `milestone_title` in `scope`, the existing field, for every
worker. After a handoff, it passes the title of the handoff file. It keeps that title on continuations and replacements.
The planner subagent uses the title for the `MILESTONE` input to the issue-draft prompt and the issue-review prompt,
even when the approved `spec.md` omits it.

When the user approves a reviewed draft as written, send it to a fresh planner subagent for the post. Pass the same
draft path, work item, exact approval and source. The planner subagent follows
[The post of a draft](#the-post-of-a-draft). Approval as written needs no new draft or review.

When the user requests a change to an existing draft, the session sends the item to a fresh planner subagent. It passes
the existing draft path, the work item, the requested change and its source. It passes any existing approval with its
scope. The planner subagent makes the next draft and follows its review and approval steps. The ticket planner starts no
issue-draft subagent for this change.

Some planner procedures call for an issue-draft subagent after an answer or a late report. Examples are
[The state of the user](#the-state-of-the-user), [The wait for a report](#the-wait-for-a-report) and
[The escape hatch](#the-escape-hatch). The session gives each such start to a fresh planner subagent. It passes the work
item, the draft file, the answer or the report file, its source and each approval. If the user approved an outside-tool
measure, the session also passes the exact command and the undo step. If the user ran the measure, the session also
passes the result.

Only the ticket planner decides whether to drop a milestone ticket. The user's word is required to drop a milestone
ticket. This includes full cover and a true duplicate, even when a closed issue's whole change landed. The worker
returns a question and posts nothing. The ticket planner asks in its pane and follows the usual approval and review
rules after the answer. For a pane proposal file,
[No drop with no word of the user](shared/pane-proposals.md#no-drop-with-no-word-of-the-user) wins.

A drop of a milestone ticket by the new approved spec needs no word of the user. [The reconcile](#the-reconcile) gives
the steps.

The ticket planner gives each post or drop report in its tab. It includes the issue link or drop, draft path and report
parts in The post of a draft section, [The post of a draft](#the-post-of-a-draft). It asks worker questions in its pane.
It sends recurrence comment recommendations to the pane. During review rounds, it sends summaries with a waiting
decision or new open question to the pane. It gives other summaries and the round report in its tab. In the rounds
before a handoff, each summary goes in the tab, as
[The rounds before a handoff](shared/session-review-rounds.md#the-rounds-before-a-handoff) says.

The milestone planner picks its next question from two groups. [Start](question-pane/question-pane.md#start) gives the
groups and their order.

The ticket planner makes each report in its tab with its report command, as
[A report of a covered role](shared/working-with-the-user.md#a-report-of-a-covered-role) says.
[The kinds of report](shared/working-with-the-user.md#the-kinds-of-report) gives the rules for a draft that waits and
for a post or a drop.

For accepted pane proposals and approved review findings, it writes one pane proposal file per item, as
[Pane proposal files](shared/pane-proposals.md) says. It applies the existing busy-path comparison to each start. After
a failed start, ask the user in its pane. Wait before starting any more workers. Include the error and keep the approved
source and pending item.

The folder `writer/` of the ticket planner holds the input files of the write actions that the user approved.
[The input-file definition](question-pane/question-pane.md#write-input-file) gives the place of each file. In the opener
prompt and the reuse prompt, the session gives the writer folder as
[The prompts](question-pane/question-pane.md#the-prompts) says. [The artifact rule](shared/limits.md#the-artifact-rule)
covers each file in the folder.

At the result of the planner subagent of a pane proposal file or a work record, the session records the state `ended`.
The work record of an outside proposal is an exception.
[The work on an outside proposal](shared/pane-proposals.md#the-work-on-an-outside-proposal) says when it ends, and that
rule wins. The user can also drop a ticket before a planner subagent of its work record starts. Then the session records
the state `ended` at the drop, as [A gap in the approved spec](#a-gap-in-the-approved-spec) says.
[The proposal state file](planner-subagent/planner-subagent.md#the-proposal-state-file) gives the rule.

The milestone planner also takes the outside proposals of each spec planner, as
[The outside proposals](shared/pane-proposals.md#the-outside-proposals) says. The rule for the milestone title in
`scope` does not hold for an outside proposal.
[The work on an outside proposal](shared/pane-proposals.md#the-work-on-an-outside-proposal) gives its `scope`, and that
rule wins.

Right after the acknowledgment step, also when it sends no acknowledgment, the session lists the pane proposal files of
its queue folder. [The list at each start](shared/pane-proposals.md#the-list-at-each-start) gives the rule and the order
of the next steps. After a handoff, the list comes first. Then it follows
[A start after a handoff](shared/pane-proposals.md#a-start-after-a-handoff).

Issue-subagent denials return through the actor that received them: an issue subagent tells its planner subagent, then
the ticket planner; a planner subagent reports its denial to the ticket planner. A subagent of the ticket list reports
its denial to the ticket planner. The session offers the existing denied-command choices in its pane and relays the
user's word through the same chain. Only the actor that received the denial runs the authorized form once. The session
reads the existing planner subagent command list and passes it only to its planner subagents.

A blocked-by link is the GitHub link that says that one issue waits for another issue.

### The handoff of the ticket planner

In a handoff, the old session gives its work to a new session with the same own name.

When the ticket planner judges that a handoff is due, it starts the handoff at once. The judgment is open on purpose.
The ticket planner does not only recommend the handoff. It asks the user no question about the handoff and waits for no
word of the user about it. The reason: an idle wait can leave tokens of the quota unused.

These limits hold:

- The ticket planner hands off only while no spec planner of its milestone is open and no
  [hold of the planned tickets](#the-hold-of-the-planned-tickets) runs. It can hand off before it starts a follow up
  spec planner.
- A word of the user that says no handoff wins.
  [The suggestion of a handoff](shared/handoff.md#the-suggestion-of-a-handoff) gives this rule and the rule for the
  close of a milestone.
- The present waits stay, for example the wait for an open question pane.
  [The wait and the item before a handoff](shared/pane-proposals.md#the-wait-and-the-item-before-a-handoff) gives the
  wait for the pane proposal files.

The old session takes the repo key from its start prompt. The milestone planner also takes the initial name from its
start prompt. For a ticket set planner, the initial name is the argument of `tasker ticket-planner name`. After a
handoff, the field `initial_name` of the start prompt gives it.

The old session does these steps in this order. It quotes the initial name as one shell argument.

1. Do the present waits, as the limits above say.
2. Run the rounds of `/session-review` until a round finds nothing new.
   [The rounds before a handoff](shared/session-review-rounds.md#the-rounds-before-a-handoff) gives the rules.
3. Do the steps of [The states of the outside proposals](shared/pane-proposals.md#the-states-of-the-outside-proposals).
   A ticket set planner skips these steps. Then write the handoff file, as
   [The handoff file](shared/handoff.md#the-handoff-file) and
   [The items of a handoff file](shared/handoff.md#the-items-of-a-handoff-file) say.
4. Run the start in the folder where the session must work. Give the command an override option only if the user asked
   for this override. [The override options](../../skills/tasker/references/ticket-planner.md#the-override-options)
   gives the options.

   ```sh
   tasker ticket-planner handoff <initial name> <file> --repo <repo key> --report-to "$HERDR_PANE_ID"
   ```

5. Wait for the ack of the new session.
6. Right after the accepted ack, run this command as the last step. Ask the user no question about it.

   ```sh
   tasker ticket-planner close-tab <initial name> --repo <repo key>
   ```

The command reference gives the errors of
[the handoff](../../skills/tasker/references/ticket-planner.md#tasker-ticket-planner-handoff) and of
[the close](../../skills/tasker/references/ticket-planner.md#tasker-ticket-planner-close-tab). The old session waits for
the ack after a good start. It also waits after each start error that keeps the new session in the role database, for
example `timeout`. Then it does not run the start again. The wait has no time limit. After each other error, the old
session reports the command and the error in its tab and waits for no ack.

The old session accepts only an ack with the milestone slug, the own name and the pane ID that the start printed. The
ack of a ticket set planner has no milestone slug. The old session accepts this ack by the own name and the pane ID.
[Approval and handoff](spec-planner/spec-planner.md#approval-and-handoff) gives these checks. Without an accepted ack,
do not run `close-tab`. After the start error `timeout`, the command itself still permits the close. So only this rule
keeps the tab open.

If `close-tab` fails, the old session reports the command and the error in its tab. The tab stays open, and the user
closes it.

The new session takes the first free item id from the handoff file. Only the milestone planner also takes the exact
milestone title from this file. [Terms](question-pane/question-pane.md#terms) says how the count of the question ids
goes on.

### The start after a handoff

This section gives the start steps of the new session of a handoff. The steps hold for both kinds of ticket planner. The
[start prompt of a handoff](../../prompt-templates/start/ticket-planner-handoff.md) gives the fields that this section
names. If `milestone_slug` is `null`, the session is a ticket set planner. If `milestone_slug` has a value, the session
is a milestone planner.

The session does these steps in this order:

1. Do the start reads. [The role index](../planner.md) names the start docs. Then do
   [The check of the handoff folder](shared/handoff.md#the-check-of-the-handoff-folder).
2. Take the own name from the field `own_name`. If the field `name_command` is not `null`, do
   [the name step](../sessions.md#the-name-step-of-a-codex-session). Then send the ack. The rules for the ack stand
   below.
3. List the pane proposal files of `proposals/` in the run folder. If the session sends no ack, it also lists them.
   Right after the list, read the handoff file. Then do the other steps of
   [The list at each start](shared/pane-proposals.md#the-list-at-each-start) and
   [A start after a handoff](shared/pane-proposals.md#a-start-after-a-handoff). Start no planner subagent yet.
4. If `decisions/` or `questions/question-states.md` is missing in the run folder, report the missing path in the tab.
   Do not make it.
5. For a milestone planner, do [The reads of a new run](#the-reads-of-a-new-run). Then read the approved spec and its
   handoff note. After both reads succeed, do the steps of
   [The states of the outside proposals](shared/pane-proposals.md#the-states-of-the-outside-proposals).
6. Sort the kept findings, as [The kept findings](#the-kept-findings) says.
7. Go on with the work. Only now can the session start a planner subagent, a ticket list subagent or a ticket list
   review subagent. This limit also holds for the planner subagent of a waiting pane proposal file. The limit does not
   hold for the subagents of a question pane: the opener subagent, the reuse subagent and the write subagent.
   [Terms](question-pane/question-pane.md#terms) defines them.

The handoff file gives the work. The session does no step again that the file gives as done. The handoff note of the
spec is another file.

The session quotes the initial name as one shell argument, also with a single quote in it. It writes each inner single
quote as `'\''`.

The session runs `tasker show-config --repo <repo key>`. The configuration gives `remote`, the limits and `question`.
The start values give the subagents. [The overrides of a start](../sessions.md#the-overrides-of-a-start) gives the rules
for the field `subagent_overrides`.

These rules hold for the ack:

- If `name_command` is not `null`, the name step comes before the ack.
- A milestone planner fills the template
  [`prompt-templates/planner/ticket-planner-ack.md`](../../prompt-templates/planner/ticket-planner-ack.md).
- A ticket set planner fills the template
  [`prompt-templates/planner/ticket-planner-no-milestone-ack.md`](../../prompt-templates/planner/ticket-planner-no-milestone-ack.md).
- The value of `sender_pane_id` comes from `HERDR_PANE_ID` of the shell. The other values come from the start prompt.
- The session sends the ack to the pane of `report_pane_id` with `<scripts_dir>/send-pane-message.js`.
- The session replaces each newline of the ack with the word `LINE-BREAK` with one space on each side.
- If `report_pane_id` is `null`, the session sends no ack and goes on with the next step.
- If `HERDR_PANE_ID` is empty, the session reports this in its tab, sends no ack and goes on with the next step.
- If the send fails, the session reports the command and the error in its tab. Then it goes on with the next step.

#### The reads of a milestone planner after a handoff

The milestone planner reads the approved spec and the handoff note with these commands:

```sh
tasker spec-planner show-spec <initial name> --repo <repo key>
tasker spec-planner show-handoff <initial name> --repo <repo key>
```

An exit code other than 0 is a failed read. If a tool call cuts an output, the session reads the rest in parts. The
session reports a failed read with its command and its error. A failed read blocks the ticket work. A later approval can
change the output of the commands. The session does not read `spec.md` or `handoff.md` in the folder of `final_path`.

For the field `older_run_folders`, [A new run after a forced end](#a-new-run-after-a-forced-end) gives the rules.

[The ticket list](#the-ticket-list) gives the steps of the work. If the session has an older run,
[The yes in a new run](#the-yes-in-a-new-run) gives the rules for the yes. A milestone planner goes on at the first step
that is not done. The handoff file names the done steps.

#### The work of a ticket set planner after a handoff

The name is stored, so the session does not run `tasker ticket-planner name`. The old session has the request, so the
session does not wait for a request of the user. If `request.md` is in the run folder, it holds the worked-out request,
as [The request](#the-request) says.

These steps are the work on the request. A ticket set planner goes on at the first of these steps that is not done. The
handoff file names this step. Before each step, read the linked part.

1. Work out the request with the user in your question pane, as [The request](#the-request) says.
2. Write the worked-out request to `request.md` in your run folder, as the same part says.
3. Let subagents make and review the ticket list, as [The ticket list](#the-ticket-list) says.
4. Follow [The number of the tickets](#the-number-of-the-tickets). It says whether you go on.
5. Ask the user for the yes to the list, as [The yes and the posts](#the-yes-and-the-posts) says.
6. After the yes, start the planner subagents, as the same part says.
7. After the posts, do the steps of [The end of the work](#the-end-of-the-work).

If the user aborts the work, follow [The abort of the work](#the-abort-of-the-work).

### The kept findings

This section holds for both kinds of ticket planner. A kept finding is a finding of the rounds before a handoff that the
old session did not settle. The handoff file gives the kept findings, as
[The items of a handoff file](shared/handoff.md#the-items-of-a-handoff-file) says.

The new session sorts the kept findings into two groups. The first group holds each finding that can change a planned
ticket. The second group holds the other findings. This judgment is open on purpose. The session asks the user no
question at the sort. [The start after a handoff](#the-start-after-a-handoff) gives the place of the sort and the
subagents that wait for it.

To settle a kept finding, the session asks the user in its own question pane. For an approved finding, it writes a pane
proposal file, as [Pane proposal files](shared/pane-proposals.md) says. The text after the list gives the time of this
write. The groups have these times:

- The session settles the first group before it gives the ticket list to the user for the yes.
- If the list already has a valid yes, the session settles the first group right after the sort.
- The second group waits until the end of the work, as [The end of the ticket planner](#the-end-of-the-ticket-planner)
  says. A stop or an abort of a ticket set planner with no posted ticket is an exception, as the text below says.

For an approved finding of the first group, the session does these steps in this order:

1. Make the change. Before the yes, a new ticket list subagent puts the change in the ticket list.
   [The yes to the list](#the-yes-to-the-list) gives the steps for a change that the user asks for. For a ticket set
   planner, [The request](#the-request) says what goes in `request.md` first. After a valid yes, do the steps of
   [A gap in the approved spec](#a-gap-in-the-approved-spec) for the answer. These steps write a work record, or they
   drop a ticket. That section also says which steps hold for a ticket set planner.
2. Right after the change, write the pane proposal file and record the state `ended` for it at once.

No planner subagent starts for this file. Before the session writes the file, the finding still waits as a kept finding.
If a handoff comes first, the next handoff file gives the finding with the answer of the user. The new session then does
not ask again. It goes on at the first step that is not done.

For an approved finding of the second group, the session writes the file right after the answer. The file waits for a
planner subagent.

A ticket set planner can stop at [The number of the tickets](#the-number-of-the-tickets), and the user can abort its
work, as [The abort of the work](#the-abort-of-the-work) says. If no ticket is posted at such a stop or abort, these
rules hold for each kept finding that still waits, of either group:

- The session does not settle the finding and asks the user no question about it.
- The session tells the user in its own tab which kept findings still wait. It gives the path of the handoff file that
  holds them.
- At an abort, this report comes before the forced end, because the forced end is the last call.

The reason: no planner subagent works on an approved finding before the yes to the ticket list. That yes does not come
after the stop or the abort.

### The end of the ticket planner

The end steps of each kind of ticket planner need these four conditions:

- No planner subagent runs.
- No ticket and no proposal file waits for a planner subagent.
- No question is open.
- No kept finding waits.

When only the last condition is not true, the ticket planner settles the second group of
[the kept findings](#the-kept-findings). An approved finding then brings a new pane proposal file, and the second
condition holds for this file. Then the end steps start with their own rounds.

During [the hold of the planned tickets](#the-hold-of-the-planned-tickets), the planned tickets wait, so the second
condition is not true.

When the ticket planner meets the four conditions, it starts its end steps at once. It asks the user no question about
the end and waits for no word of the user about it. A recommendation of a handoff does not hold this start. The reason:
an idle wait can leave tokens of the quota unused before a reset of the quota. On 2026-12-25, the user said: "you must
automatically start the end process. Don't need to wait for me".

The ticket planner does these steps in this order. It takes the initial name and the repo key from its start prompt, and
it quotes the initial name as one shell argument.

1. Do the steps of [The states of the outside proposals](shared/pane-proposals.md#the-states-of-the-outside-proposals).
   [Session-review rounds](shared/session-review-rounds.md) gives the rule for this step.
2. Run the rounds of `/session-review` until a round finds nothing new. The same page gives the hold rule of the ticket
   planner.
3. Before the start of the orchestrator, make sure that no question pane of the session is open. The session closes its
   question pane as [Close and continue](question-pane/question-pane.md#close-and-continue) says. After the last answer,
   a question pane can still run its own rounds. Its final report can bring new proposal files. The end command also
   refuses a tab with another pane. If the rounds ended and the four conditions hold again, run the start in the top
   folder of the local clone:

   ```sh
   tasker orchestrator start <initial name> --repo <repo key> --report-to "$HERDR_PANE_ID"
   ```

4. Wait for the ack of the orchestrator. [The ack of the start](../orchestrator.md#the-ack-of-the-start) gives its text.
5. After the accepted ack, give the final report. Then run this command as the last call:

   ```sh
   tasker ticket-planner end <initial name> --repo <repo key>
   ```

The ticket planner accepts only an ack with the pane ID that the start printed. After a start error, the ticket planner
reports the command and the error in its tab. It does not run the start again at once. It accepts a later ack with that
pane ID. Without an accepted ack, do not run the end command. The ticket planner then stays open, because no ack can
reach a closed pane.

If the end command fails, the ticket planner reports the command and the error in its tab and stays open. It can run the
end command again. It starts no second orchestrator.
[The command reference](../../skills/tasker/references/ticket-planner.md#tasker-ticket-planner-end) gives the checks and
the errors of the command.

The option `--force` is for a ticket planner whose session does not continue the work, for example after the user stops
the work. The command then runs no check. This also holds for a ticket planner that posted tickets, because a new run
can continue its work. For the files of a spec planner that the user gave up, follow
[The end of the work of the ticket planner](shared/pane-proposals.md#the-end-of-the-work-of-the-ticket-planner).

For a ticket set planner, [The end of the work](#the-end-of-the-work) gives the changed start of the orchestrator.
[The abort of the work](#the-abort-of-the-work) gives its last call after an abort of the user.

### A new run after a forced end

This section is for a milestone planner that has an older run. Here, a forced end is a `tasker ticket-planner end` with
`--force`. After it, `tasker ticket-planner start` makes a new run, as
[The run of a ticket planner](../../skills/tasker/references/ticket-planner.md#the-run-of-a-ticket-planner) says. An
older run is a run of the same milestone with a lower number. A run with no milestone is no older run.

The field `older_run_folders` of the start prompt gives the folder of each older run, one on each line and the newest
first. The first one is the folder of the run before. If the field is `null`, no older run exists, and this section does
not hold.

The answers of the user from the older runs stay valid. The session and its planner subagents work only in the own run
folder. They change nothing in the folder of an older run.

#### The reads of a new run

The session does these reads before it starts a planner subagent. It first reads these files in the folder of the run
before:

- The ticket list `ticket-list.md` and the record of the yes `list-yes.md`
- The question states and the question files in `questions/`, and the decisions in `decisions/`
- The file `proposal-states.md` and the files in `proposals/`

Then it reads the same files of each other older run, down to the oldest one. If several runs give the state of one
item, the newest run wins. A line `Older item:` or `Older question:` says that a file is about an older item.

A missing file is no failed read. If another read fails, the session tells the user the command and the error in its
tab. It starts no work that needs this read. After a handoff, the handoff file says which steps of this section are
done. After a restart in the same run, the session does the steps of this section again. It makes no second copy of an
item.

After the reads, the session does these steps:

1. Take the ticket list, as [The list of a new run](#the-list-of-a-new-run) says.
2. Write a file for each own proposal that waits, as
   [The proposals of an older run](shared/pane-proposals.md#the-proposals-of-an-older-run) says.
3. Ask each open question again, as
   [A question of an older run](question-pane/question-pane.md#a-question-of-an-older-run) says.

#### The list of a new run

If the own run folder has no `ticket-list.md`, the session copies the file from the newest older run that has this file.
It copies `list-yes.md` only from the same run folder. If the own run folder and each older run have no ticket list, the
session makes a new list and asks for the yes. [The ticket list](#the-ticket-list) gives the steps.

#### The yes in a new run

These rules hold until the first planner subagent of the new run starts. In these rules, the list is the file
`ticket-list.md` in the own run folder. [The record of the yes](#the-record-of-the-yes) gives the rule for a valid yes.

- If the list has a valid yes, the session asks for no yes.
- If the list has no valid yes, the session goes on from the reviews. The count of the reviews starts at 1 in the new
  run. Then the session asks for the yes.
- If the new run changes the content of the list, the session asks the user for the yes again.
- For a change by [the reconcile](#the-reconcile), the approval of the new spec counts as the yes. This also holds for a
  list that an older run changed in this way.

The first planner subagent starts only after each yes that these rules ask for.

If the list has a valid yes, the session writes a work record for each ticket that has none in any run. It does this
before it starts a planner subagent. An older run can hold a work record with the state `ended` for a posted ticket. The
session writes no second work record for that ticket. If the list changed such a ticket, the change goes where
[A gap in the approved spec](#a-gap-in-the-approved-spec) puts an answer that changes a ticket.

An older run can hold an open question that asks for the yes to the list. The session does not ask such a question again
as an open question. If these rules ask for a yes, the new question for the yes takes its place. It has a line
`Older question:` for the old question. If these rules ask for no yes, the old question needs no new question.

### The ticket set planner

A ticket set planner works on one request of the user. [The ticket planner](#the-ticket-planner) gives the rules that
hold for both kinds. The rules for a pane proposal file stay as they are. The request has no approved spec and no
milestone. The user starts the session with `tasker ticket-planner start` and no initial name.
[The start prompt](../../prompt-templates/start/ticket-planner-no-milestone.md) gives its start steps. The field
`own_name` of this prompt gives the own name until the session has its final name. If the field `name_command` is not
`null`, the session does [the name step](../sessions.md#the-name-step-of-a-codex-session) before its ack.

After the first prompt of the user, the session chooses the name of the request. If the user gives a name, the session
uses it. If the user gives no name, the session picks a short name. Then it runs `tasker ticket-planner name` in its own
pane. The session takes the value of `--start-values` from its start prompt. Each run of `tasker ticket-planner name`
before the name is stored uses the same `--start-values` argument, also after a refused name. After the name is stored,
the session does not run the command again.
[The command reference](../../skills/tasker/references/ticket-planner.md#tasker-ticket-planner-name) gives the steps and
the errors.

With the provider `codex`, `tasker ticket-planner name` also names the session in Codex. If this rename fails, the
session runs `tasker name-codex-session <final name>` one time.
[The name step of a Codex session](../sessions.md#the-name-step-of-a-codex-session) gives the rules for this run and for
a block by the sandbox. After exit code 0, the session starts the work on the request. If the run fails, the session
does no work on the request. It reports the command and the error in its tab and waits for the user.

A milestone or a folder can already have a name that the user gave. Then the session shows the error in its tab, asks
the user for another name and waits. Only a name that the session picked itself changes without a question.

[The handoff of the ticket planner](#the-handoff-of-the-ticket-planner) also holds for this session.
[The start after a handoff](#the-start-after-a-handoff) gives the start steps of the new session.

The output of `tasker ticket-planner name` gives the run folder. After a handoff, the field `run_folder` of the start
prompt gives it. This folder takes the place of `<milestone folder>/ticket-planner/<n>/` for the files of the session.

#### The request

The session works out the request with the user in its question pane. If a ticket needs a point that the request does
not give, the session asks the user there. No session and no subagent fills such a point with a guess.

The session writes the worked-out request to `request.md` in its run folder. Only the session writes this file. The file
holds these parts:

- The words of the user
- Each answer of the user with its question id
- The requirements of the request

After the session writes the file, a ticket list subagent makes the ticket list. Then a ticket list review subagent
reviews it. [The ticket list](#the-ticket-list) gives the rules for the list and its reviews. If the result of one of
these subagents names a missing point, the session asks the user. If an answer changes a requirement, the session writes
the answer to the file before the next ticket list subagent starts.

#### The number of the tickets

After the reviews of the list end, the number of tickets in the list decides the next step:

- If the list has 1 to 3 tickets, the session goes on. The work needs no spec and no milestone.
- If the list has 4 tickets, the session asks the user in its question pane whether to go on or to start a spec planner.
  If the user wants to go on, the session goes on. If the user wants a spec planner, the session stops.
- If the list has 5 or more tickets, the session stops.

To go on, the session asks for the yes to the list. If the list changes before the yes, the new number of tickets
decides.

At the stop, the session posts nothing. It tells the user to start a spec planner with another name. If kept findings
still wait, [The kept findings](#the-kept-findings) gives the report about them. The row of the session keeps the old
name, so a milestone planner cannot start with that name. Only a forced end clears the name, as
[The end with no check](../../skills/tasker/references/ticket-planner.md#the-end-with-no-check) says.

#### The yes and the posts

The session shows the list to the user in its question pane. The session starts a planner subagent for a ticket of the
list only after the yes of the user to the list. [The yes to the list](#the-yes-to-the-list) gives the wait for the yes.
It also gives the rule that each reviewed issue draft posts with no more approval.

The yes to the list also answers the question about the kinds of GitHub objects. The yes changes no other rule for a
post. [The escape hatch](#the-escape-hatch) stays. The approval of a comment also stays, as
[The rules for the user alone](#the-rules-for-the-user-alone) says.

Each new issue of the list gets no milestone. The session passes no milestone title to the planner subagent.
[The milestone of a ticket with no milestone](planner-subagent/planner-subagent.md#the-milestone-of-a-ticket-with-no-milestone)
gives the `scope` of such a ticket and the rule for its issue.

#### The end of the work

The steps of [The end of the ticket planner](#the-end-of-the-ticket-planner) hold, with one change in step 3. They start
only after the posts of the tickets of the list. If no ticket is posted, they do not start. The four conditions also
hold for this session, so it settles each kept finding first. As [The ticket planner](#the-ticket-planner) says, step 1
does not hold, because it needs a spec planner. In step 3, the session runs this command:

```sh
tasker orchestrator start <name> --issues <key> <key> --repo <repo key> --report-to "$HERDR_PANE_ID"
```

`<name>` is the name that the session gave to `tasker ticket-planner name`, as one quoted shell argument. After a
handoff, the field `initial_name` of the start prompt gives this name. `--issues` gets the key of each posted ticket.
`<name>` stands before `--issues`, because `--issues` takes each word after it up to the next option. For example:

```sh
tasker orchestrator start "Fix Login" --issues codeguru42/tasker#2001 codeguru42/tasker#2002 --repo codeguru42/tasker --report-to "$HERDR_PANE_ID"
```

The yes to the list is also the word of the user for this set of issues.

In step 5, the last call has the same `<name>`:

```sh
tasker ticket-planner end <name> --repo <repo key>
```

#### The abort of the work

If the user aborts the work and no ticket is posted, the session starts no orchestrator. If kept findings still wait,
[The kept findings](#the-kept-findings) gives the report that comes before the last call. The session runs this command
as its last call:

```sh
tasker ticket-planner end <name> --repo <repo key> --force
```

The user can also run this command from another terminal.

### The ticket list

This section gives the work of the ticket planner between its start and its first planner subagent. These terms hold in
this section:

- The ticket list is the list of the planned tickets of one milestone.
- The first spec is the approved spec that the first milestone planner of a milestone starts with.
- A guess is a requirement in the ticket list that the approved spec does not state.

For a ticket set planner, this section holds with these differences:

- The worked-out request takes the place of the approved spec and its handoff note.
- A requirement that the request file or a decision of the user gives is no guess.
- The group of tickets takes the place of the milestone.
- The heading `## Requirements of the request` takes the place of `## Requirements of the spec`.
- The words `out of the group` take the place of `out of the milestone`.
- The order of the steps for the first spec does not hold. [The request](#the-request) gives the first steps.

For the first spec, the session does these steps in this order:

1. If `report_pane_id` of the start prompt is not `null`, send the acknowledgment. Then list the pane proposal files of
   the queue folder, as [The list at each start](shared/pane-proposals.md#the-list-at-each-start) says.
2. Read the approved spec with `tasker spec-planner show-spec` and the handoff note with
   `tasker spec-planner show-handoff`.
3. Start a ticket list subagent. It makes the ticket list.
4. Run the reviews of [The reviews of the list](#the-reviews-of-the-list).
5. Show the list to the user in the own question pane, as [The yes to the list](#the-yes-to-the-list) says.
6. Start the planner subagents only after the yes of the user to the list.

While a [follow up spec planner](shared/GLOSSARY.md) that the session started runs, this order does not hold. After the
user approves the spec of that spec planner, the order does not hold either. This page gives no rule for the ticket list
at these times. [A new run after a forced end](#a-new-run-after-a-forced-end) gives the rules for the list of an older
run. [The hold of the planned tickets](#the-hold-of-the-planned-tickets) gives the rule for the start of the planner
subagents at these times.

#### The file of the list

The ticket list is the file `ticket-list.md` in the folder of the ticket planner,
`<milestone folder>/ticket-planner/<n>/`. Its sources are the approved spec with its handoff note, `origin/main` and the
open issues of the repo. The command `tasker ticket-planner start` makes the folder. Only a ticket list subagent writes
the file. A new run can copy the file, as [The list of a new run](#the-list-of-a-new-run) says.

The file is Markdown with these sections:

- `## Tickets`: one heading `### T<number>: <title>` for each ticket. Below it stand the requirements, the blockers with
  their reasons and the open issues that overlap the ticket.
- `## Requirements of the spec`: a table with the columns `Requirement`, `Ticket` and `Reason`. Each requirement of the
  spec has one row. The row names exactly one ticket, or it says `out of the milestone` and gives the reason.
- `## File map`: a table with the columns `Ticket`, `Likely files` and `Can run in parallel with`.

These rules hold for the list:

- One ticket is one change that a task can finish and land alone.
- Each guess starts with `Guess:`. If the user gave the point, the guess also gives the question id.
- Each ticket names each open issue that overlaps it, or it says `none`.
- The file map finds the blockers and the tickets that can run in parallel.
  [The blocked-by links](issue-subagents.md#the-blocked-by-links) decides each blocker. As it says, no ticket blocks
  another ticket only because both change one file.
- The file map stays internal. No work record, no prompt of a planner subagent and no ticket holds a part of it.

#### The subagents of the list

The session starts two kinds of subagents for the list, one subagent at a time:

| Kind                            | Prompt                                                                          | Name                         |
| ------------------------------- | ------------------------------------------------------------------------------- | ---------------------------- |
| The ticket list subagent        | [`ticket-list.md`](../../prompt-templates/planner/ticket-list.md)               | `ticket-list-<count>`        |
| The ticket list review subagent | [`ticket-list-review.md`](../../prompt-templates/planner/ticket-list-review.md) | `ticket-list-review-<count>` |

`<count>` counts the starts of the kind in the session, from 1. The steps of
[The start](planner-subagent/planner-subagent.md#the-start) hold for each start, with these differences:

- The session reads only the entry of the key of the kind. [The configuration](../config.md#sessions) gives the key of
  each kind. The entries stand at `sessions.ticket-planner.subagents.ticket-list` and
  `sessions.ticket-planner.subagents.ticket-list-review`.
  [The overrides of a start](../sessions.md#the-overrides-of-a-start) win over the entry, also after a failed read.
  After a handoff of a ticket planner, the stored entries win over the configuration, as
  [The overrides of a start](../sessions.md#the-overrides-of-a-start) says.
- The prompt gives no fact about the three issue keys. The prompt gives the initial name and no path of the spec or of
  the handoff note. The subagent reads both with the two commands of [The ticket planner](#the-ticket-planner).
- For a ticket set planner, the prompt gives the path of `request.md` in `request_path`. It gives the name of the
  request in `initial_name` and `null` in `milestone`. The subagent reads the request file and runs none of the two
  commands. For a milestone planner, `request_path` is `null`.
- The session passes the `effort` of that entry and the `model` of
  [The model of the start](planner-subagent/planner-subagent.md#the-model-of-the-start).
- The name and the prompt are those of the table above.

All other parts of these steps stay. Examples are the type `general-purpose` and the failure rule after a failed read of
the configuration.

These subagents are no planner subagents and no issue subagents. They hold no place in
[The count of planner subagents](planner-subagent/planner-subagent.md#the-count-of-planner-subagents). They get no
command list. If a result gives a denial, the session follows the denial steps of
[The ticket planner](#the-ticket-planner).

[The wait for a report](#the-wait-for-a-report) gives the wait. If a subagent of the list ends with no report, the
session starts one new subagent of the same kind for the same step.

These cases are a failed start:

- The read of the entry works and gives no entry.
- The start call fails.
- The second subagent for one step also ends with no report.
- The result gives a failed read or a failed write.

After a failed start, the session asks the user in its own question pane and gives the error. It starts no other
subagent before the answer.

#### The reviews of the list

The list gets at most three reviews. A review counts only with a report. A review with a failed or denied read is no
review, and it does not count. A new finding is a finding that no earlier review of the list gave. A remaining finding
is each finding of the last review, also a finding that an earlier review gave. For an issue draft,
[The issue subagents](planner-subagent/planner-subagent.md#the-issue-subagents) defines the remaining findings.

- A review with no new finding ends the reviews.
- After review 1 or 2 with a new finding, the session starts a new ticket list subagent with all findings of that
  review. That subagent changes the list or dismisses a finding with a reason. If an earlier subagent dismissed one of
  these findings, the session gives it with the reason of the dismissal. The new subagent changes the list, or it
  dismisses the finding again with a reason. Then the next review runs.
- Review 3 ends the reviews.

The user gets the remaining findings with the list. A dismissed finding that the last review gives again is also a
remaining finding, and the question gives it with the reason of the dismissal.

The count never starts again, also not after a change that the user asks for. So no fourth review starts. Only a new run
after a forced end has its own count.

#### The yes to the list

After a handoff, the session first settles the first group of [the kept findings](#the-kept-findings). The session asks
for the yes with a question in its own question pane. The question gives the list without the file map and the path of
the file. It also gives each remaining finding, and each dismissed finding with its reason.

The wait for the yes has these states:

- Not started: the user did not see the list. The session starts no planner subagent.
- Running: the question is open. The session starts no planner subagent.
- Ended: the user said yes. The session records the yes, as [The record of the yes](#the-record-of-the-yes) says. The
  session writes the work record of each ticket in `proposals/` of its folder. In a new run,
  [The yes in a new run](#the-yes-in-a-new-run) limits these work records. Then it starts the planner subagents under
  their own start rules.

The wait covers each planner subagent, whatever its item is.
[The wait for the ticket list](shared/pane-proposals.md#the-wait-for-the-ticket-list) gives the rule for a pane proposal
file.

Each other answer keeps the wait:

- The user asks for a change. A drop of a ticket is a change of the list. The session gives the words of the user with
  the question id to a new ticket list subagent. If fewer than three reviews ran, that subagent also gets each remaining
  finding, and the next review follows. If no review follows a change of the user, each remaining finding stays in the
  question, unless the session judges that the change solves it. Then the session shows the changed list and asks again.
- The user says no and names no change. No planner subagent starts. The session asks in its own question pane what must
  change.
- The answer is partial. The session asks again.

After a handoff, the yes is a decision of the user in the handoff file, as
[The items of a handoff file](shared/handoff.md#the-items-of-a-handoff-file) says. If the file gives no yes, the wait
goes on.

The yes starts the work. It changes no rule for a post. Each reviewed issue draft still posts with no more approval, as
[The post of a draft](#the-post-of-a-draft) says. [The escape hatch](#the-escape-hatch) and the approval of a comment
stay. The comment of [the close of a dropped ticket](#the-close-of-a-dropped-ticket) needs no approval of its own.

#### The record of the yes

The file `list-yes.md` stands next to `ticket-list.md` in the run folder. The session writes it right after the yes of
the user. It has two lines:

```text
List hash: <sha256>
Yes: run 2, tp-2.1
```

`<sha256>` is the hash that `sha256sum` gives for `ticket-list.md`. The second line names the run and the question id of
the yes. If the reconcile changed the list, the second line names the approval, for example
`Yes: the approval of spec planner 2`. The session writes the file again after each change of the list that needs no new
yes. For an answer of the user, the second line then names the question of this answer. If the file is missing or gives
another hash, the list has no valid yes.

### A gap in the approved spec

The milestone planner never edits the spec.

For a ticket set planner, the rule above does not hold. The stop of the planning, the three steps at a gap and the
follow up spec planner also do not hold. [The request](#the-request) gives its steps for a missing point. After a valid
yes, these rules of this section hold for a ticket set planner:

- For an approved [kept finding](#the-kept-findings) that changes a ticket, the rules for an answer after the yes. They
  give the work record for the words of the user.
- For the item of such an answer, the rules for its start, its matches and its state.
- For a ticket that the user drops, the rules for the drop.
- For a change of the list from such an answer or drop, the rule that it needs no new review and no new yes.

A gap is a point that a ticket needs and that the approved spec lacks. If a task cannot finish the ticket without the
point, the point is a gap. The judgment is open on purpose. No session and no subagent fills a gap with its own guess.

The session, the user or a result of a subagent of the session can name a gap. Then the session does these steps:

1. Stop the planning. Start no new subagent of the ticket list and no new planner subagent. A subagent that runs goes
   on.
2. Tell the user the gap in the own question pane. Give the ticket, the missing point and a recommendation.
3. Wait for the answer.

If one message of the user names the gap and gives the decision, that message is the answer of step 3. The date of the
message then takes the place of the question id.

The answer has one of these outcomes:

- The user decides that the spec must change. Then the session first writes the points file of
  [The hold of the planned tickets](#the-hold-of-the-planned-tickets). It then starts a follow up spec planner for the
  milestone, as [The start of the follow up spec planner](#the-start-of-the-follow-up-spec-planner) says. The stop of
  this section ends at that start.
- The user decides that the spec stays and gives the missing point. The next subagent gets the words of the user with
  the question id, as the text below says.
- The user drops the ticket or the requirement. A new ticket list subagent changes the list. The table then gives each
  dropped requirement as `out of the milestone`, and the reason names the question id.
- The answer is partial. The stop goes on, and the session asks again.

If the spec stays, the stop ends at the answer that decides the point. The yes to the list decides which subagent gets
the missing point:

- Before the yes, a new ticket list subagent gets the words of the user. It changes the list before the next review and
  before the user sees the list. The spec does not state the point, so the list marks it as a guess and gives the
  question id.
- After the yes, an answer can change a ticket. The drop of a requirement is such a change. The session writes the words
  of the user with the question id into the work record of that ticket. It does this before the planner subagent of that
  record starts, so that planner subagent gets the words. If that planner subagent already started, the answer is its
  own item with its own work record in `proposals/`. The record names the ticket and gives the words of the user with
  the question id.

The item of such an answer starts under the same start rules as each other item. Its work record also names each earlier
work record of the ticket as a match. Then
[The wait for a busy path](planner-subagent/planner-subagent.md#the-wait-for-a-busy-path) holds for it, and
[The count of planner subagents](planner-subagent/planner-subagent.md#the-count-of-planner-subagents) gives the limit.
[The proposal state file](planner-subagent/planner-subagent.md#the-proposal-state-file) gives the rule for the file of
an answer.

The user can drop a ticket after the yes. If no planner subagent of its work record started, the session records the
state `ended` for that record. Then no planner subagent starts for it. If that planner subagent still runs, it goes on,
and it can still post the ticket. At its result, or at a drop after its result, the session tells the user about the
drop with the link of each posted issue.
[The proposal state file](planner-subagent/planner-subagent.md#the-proposal-state-file) gives the rule for the state.

The drop of a ticket makes no new item. If the ticket has more than one work record, these rules hold for each of them.

After the yes, a change of the list from such an answer needs no new review and no new yes. In a new run after a forced
end, this rule holds only after the first planner subagent of the run started. Before that,
[The yes in a new run](#the-yes-in-a-new-run) holds.

#### The start of the follow up spec planner

The milestone planner runs this command in its own pane, after it writes the points file:

```sh
tasker spec-planner start <initial name> --repo <repo key> --points <points file> --new-tab --report-to "$HERDR_PANE_ID"
```

It quotes the initial name and the absolute path of the points file as one shell argument each. If `HERDR_PANE_ID` is
empty, the milestone planner reports this in its tab and does not run the command.

After a start error, do not run the command again at once. First do the check before a retry that
[Start in a new tab](../../skills/tasker/references/spec-planner.md#start-in-a-new-tab) gives.

The milestone planner keeps its own session open. The ack of the follow up spec planner starts with `SPEC-PLANNER: ACK.`
and gives its own name and its pane ID. The ack proves the start, also after a start error of the command. The ack is
not the final report. So the milestone planner does not read the spec and the handoff note again at the ack.

In the final report, the milestone planner restores each newline from the word `LINE-BREAK` with one space on each side.
[The final report of a follow up spec planner](#the-final-report-of-a-follow-up-spec-planner) gives the steps at this
report. If the read of the spec or of the handoff note fails after that report, the ticket work waits from that read.

### The ack of a final report

The ack of a final report is one message from the milestone planner to a follow up spec planner. It is one line with
this text:

```text
TICKET-PLANNER: ACK. The final report arrived. Own name: <own name>. Pane ID: <own pane id>.
```

Right after the final report of a follow up spec planner arrives, the session sends this line with
`<scripts_dir>/send-pane-message.js`. It sends the line before it reads the spec again.

The target is the pane ID of the `SPEC-PLANNER: ACK.` line of that spec planner. If no such ack arrived, the target is
the pane ID of the `pane:` line of the start.

If the send fails, the session reports the command and the error in its tab. The ack proves only that the report
arrived.

### The hold of the planned tickets

These terms hold in this section:

- A planned ticket is a ticket of the milestone that comes from the approved spec, posted or not.
- An own pane proposal is a pane proposal file that the ticket planner wrote in `ticket-planner/<n>/proposals/`.
- [The reconcile](#the-reconcile) is the comparison of the planned tickets and the waiting proposal files with the new
  approved spec.
- The hold is the time in which the planned tickets wait.

The hold has these states:

- Not started: no follow up spec planner runs, and nothing holds. A failed start of a spec planner starts no hold.
- Running: a follow up spec planner started, and the reconcile is not done.
- Ended: the reconcile is done, or the follow up spec planner got a forced end before the approval of its spec.

Each planned ticket holds, not only the affected ticket. The hold covers no outside proposal and no own pane proposal.

During the hold, the ticket planner starts no planner subagent for a planned ticket. Each post for a planned ticket
waits for the reconcile, also a change of a posted issue.

Before the start of a follow up spec planner, the ticket planner writes the points file
`ticket-planner/<n>/points-<number>.md` in the milestone folder. The file holds each point that the spec planner must
add to the spec. The number is 1 above the highest number of the points files in the folder. The first number is 1. If
the write fails, no spec planner starts. The ticket planner then tells the user the command and the error.

At the start of the hold, the ticket planner sends this message with `SendMessage` to each running planner subagent of a
planned ticket:

```text
HOLD: a follow up spec planner runs. Finish your draft and its reviews. Post nothing, also not after the hold ended. Return the reviewed draft in your result.
```

If the send fails, the ticket planner tells the user the command and the error.

The planner subagent returns the draft with no post. A returned draft then takes these steps, also a draft that arrives
after the hold:

1. After [the reconcile](#the-reconcile), compare the draft with the new spec.
2. If the draft fits, start a fresh planner subagent with a new item. The item gives the facts of
   [The result](planner-subagent/planner-subagent.md#the-result) for the later post. It also says that the reviewed
   draft fits the approved spec. That planner subagent starts one issue-post subagent and runs no new review.
3. If the draft does not fit, start a fresh planner subagent with the change. The item also gives the facts of
   [The result](planner-subagent/planner-subagent.md#the-result). The planner subagent then changes the reviewed draft.
   New reviews follow.

A returned draft with an open question or a remaining finding is not approved. It follows
[A draft that needs the user](planner-subagent/planner-subagent.md#a-draft-that-needs-the-user). If the new spec changes
the ticket, the item with the answer also gives this change.

A follow up spec planner can stop with `tasker spec-planner end --force` before the approval of its spec. This is a
forced end, as [The ticket planner](#the-ticket-planner) says. Then the approved spec did not change. The hold ends, and
no reconcile runs. No final report arrives. The ticket planner learns of the forced end from the user.

The gap is still open, so the ticket planner asks the user how to settle the gap. The ticket planner judges which
tickets the gap affects, and this judgment is open on purpose. Each planned ticket that the gap affects waits for the
answer, as [A gap in the approved spec](#a-gap-in-the-approved-spec) says. A returned draft of such a ticket also waits.

Each other planned ticket starts again with its present text. Its returned draft posts as step 2 says, with no compare.
The other start rules hold, for example the wait for [the yes to the list](#the-yes-to-the-list).

The order of the questions in [Start](question-pane/question-pane.md#start) switches back. The next question is then
about a planned ticket. If no such question waits, the next question comes from the other group.

### The final report of a follow up spec planner

At the final report of a follow up spec planner, the ticket planner does these steps in this order:

1. Send the ack of the final report to the pane of that spec planner.
   [The ack of a final report](#the-ack-of-a-final-report) gives the rules of this ack. The ack does not wait for the
   reconcile. If the send fails, go on with the next step.
2. Read the approved spec with `tasker spec-planner show-spec` and the handoff note with
   `tasker spec-planner show-handoff`, as [The ticket planner](#the-ticket-planner) says. If one read fails, do no
   reconcile. The [hold](#the-hold-of-the-planned-tickets) stays. Tell the user the command and the error.
3. Do [the reconcile](#the-reconcile).

### The close of a dropped ticket

This section covers a planned ticket that the new approved spec drops. The issue of the ticket is open, and no task of
the issue started. [The reconcile](#the-reconcile) finds such a ticket. The ticket planner then lets an issue-post
subagent close the issue with a comment.

The approval of the new spec by the user covers the comment and the close. No draft, no review and no question follow.

The comment is one of these two texts. It names no file of the data root.

- Another ticket takes the work: `Superseded by #N.` In this text, `N` is the issue number of that ticket. The ticket
  planner starts the close item only after that ticket has an issue number. Each other open planned ticket with a
  blocked-by link to the dropped ticket must then also have a blocked-by link to `#N`.
- No ticket takes the work: `The updated spec no longer has this work.`

The ticket planner gives each close as one item to a fresh planner subagent. The item gives the issue key and the exact
comment. The planner subagent starts one issue-post subagent, which follows
[the steps of the close](issue-post.md#the-close-of-a-dropped-ticket).
[The prompt of an issue subagent](planner-subagent/planner-subagent.md#the-prompt-of-an-issue-subagent) gives the facts
of the prompt.

### The reconcile

The ticket planner does the reconcile at
[the final report of a follow up spec planner](#the-final-report-of-a-follow-up-spec-planner), after both reads succeed.
It does these steps in this order:

1. Compare each planned ticket and its blocked-by links with the new spec. A new or changed link is a change of the
   ticket, also with the same text.
2. Do the steps of [The states of the outside proposals](shared/pane-proposals.md#the-states-of-the-outside-proposals).
   Compare each own pane proposal with the new spec in the same way.
3. Write the state `in spec` for each waiting proposal file that the new spec covers. The text below says which files
   wait.
4. Run `tasker task status`. Read the issue state of each posted ticket that needs a change or a close.
5. Write a work record in `ticket-planner/<n>/proposals/` for each ticket to add, change or close. If no planner
   subagent of the ticket started, write the change into its present work record.
6. Report each add, change and close in the own tab. Ask no question about them.
7. End the hold. Start the planner subagents of the planned tickets and of the waiting proposal files at once. Let at
   most `sessions.ticket-planner.maxPlannerSubagents` of them run at the same time.

If the reconcile changes the ticket list, the session writes [the record of the yes](#the-record-of-the-yes) again.

The start of step 7 needs no go of the user. The other start rules hold, for example
[The wait for a busy path](planner-subagent/planner-subagent.md#the-wait-for-a-busy-path).

The approval of the new spec by the user covers each add, change and close of a planned ticket. A new ticket goes to a
fresh planner subagent. For each other ticket, the state of its issue gives the work:

| State of the issue        | The new spec changes the ticket                                                                                             | The new spec drops the ticket                                                   |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| No posted issue           | A fresh planner subagent gets the new text.                                                                                 | The work record gets the state `ended`, and nothing posts.                      |
| An open issue, no task    | A planner subagent changes the body after its reviews.                                                                      | [The close of a dropped ticket](#the-close-of-a-dropped-ticket) gives the work. |
| An open issue with a task | The issue stays. A follow-on ticket gets a change of the title or the body. A new blocked-by link goes on the issue itself. | The issue stays open. A follow-on ticket removes the work.                      |
| A closed issue            | [The order of the work](#the-order-of-the-work) gives the work.                                                             | The same rule gives the work.                                                   |
| Not known, a read failed  | Nothing posts. The user gets the command and the error.                                                                     | Nothing closes. The user gets the command and the error.                        |

The new spec can change a ticket with a returned draft. The steps for a returned draft in
[The hold of the planned tickets](#the-hold-of-the-planned-tickets) then give its one start. The table gives the kind of
work but starts no second planner subagent, also for a draft that arrives after the hold.

If `tasker task status` lists a task for the full key of an issue, the issue has a task. The ticket planner never
changes the title or the body of such an issue, and it never closes the issue. The follow-on ticket has a blocked-by
link to it. Such an issue can still get a new blocked-by link itself, as
[The reads before the write](shared/issues.md#the-reads-before-the-write) says.

This rule also covers a task that starts after the reconcile and before the write. The issue-post subagent then skips
the write, and its result says that the issue is in flight. The ticket planner makes the follow-on ticket with no
question.

A ticket that depends on a dropped ticket follows the new spec. It waits for no word of the user. A returned draft of a
dropped ticket gets no post.

For step 3, a waiting proposal file has the state `waiting` or no row. It also has no draft, no issue and no running
planner subagent. An own pane proposal with the state `in spec` needs no word of the user. No later start gives it a
planner subagent.

If the read of a proposal file fails, no planner subagent starts for it. The ticket planner tells the user the command
and the error.

The new spec can also cover or affect a proposal with a draft, an issue or a running planner subagent. The ticket
planner reviews each such proposal. It then decides what action to take. This judgment is open on purpose. The rules for
the action stay, for example the word of the user for a drop.

## The order of the work

- The user decides when a milestone starts. This rule has one exception. At the end of its work, the ticket planner
  starts the orchestrator of its milestone with no word of the user.
  [The end of the ticket planner](#the-end-of-the-ticket-planner) gives the steps. A ticket set planner starts the
  orchestrator of its posted tickets, as [The end of the work](#the-end-of-the-work) says. The planner plans one
  milestone at a time. If the user asks, the planner writes the issues of the next milestone before the current
  milestone ends.
- If the request does not say which kinds of GitHub objects to make (milestones, issues, project items), the planner
  asks the user before a post. The reason: a request such as "post everything" can mean milestones only. For a ticket
  set planner, the yes to the list answers this question, as [The yes and the posts](#the-yes-and-the-posts) says.
- If a ticket that landed needs a change, the planner writes a new follow-up issue. It does not edit the body of a
  closed issue. If a closed issue has wrong text but right landed work, each session, not only the planner, adds a
  comment to the issue. The comment names the wrong text and gives the right fact under
  [the shared rules for issue and comment text](issue-text.md). The session does not edit the body. For this comment,
  the session also follows the first bullet of [Before a post](shared/issues.md#before-a-post) of issues.md, so it shows
  the draft to the user first. A Summary can still name a review that the user removed from the requirements, so a
  comment records the fix (#160).

### Wrong text of an open issue

Wrong text is text in the body of an issue that states a wrong fact, rule or requirement, when the planner knows the
right fact. An open issue has no task when `tasker task status` lists no task for the full key of the issue. With no
option, `tasker task status` lists only the active tasks. These are the tasks that are not `finished` and not
`cancelled`. In this subsection, "the planner" includes the planner subagent of an orchestrator.

If an open issue has wrong text and no task, the planner changes the body of the issue. The planner drafts the changed
body and runs [The review loop of a draft](#the-review-loop-of-a-draft). Then it posts the reviewed body under
[The post of a draft](#the-post-of-a-draft). The planner adds no comment about the wrong text. A blocked-by link is no
condition of the rule. A blocked issue and an issue with no blocker get the same rule.

The body is the text that a later task reads. The plan session of a task reads only the issue body and the repo, as
[The change-of-scope comment](task-subagent/plan-review.md#the-change-of-scope-comment) says. The task subagent copies
no comment that starts with a heading other than `## Change of scope` or `## Design gap`. As a result, a comment with a
correction does not reach the plan of a later task.

The rule adds no read and no command. Its test is the `tasker task status` read and the read of the issue state of
[The reads before the write](shared/issues.md#the-reads-before-the-write). Each change of a body already runs these
reads right before its write. The actor of the reads is the actor of the write. The issue-post subagent of the post runs
the reads, in step 3 of [The steps of a post](issue-post.md#the-steps-of-a-post), for a planner subagent. For a session
with no role, the ad hoc post subagent runs them.

The change passes each gate of a change of the body of an open issue:

- The start read and the start hash of [Before a post](shared/issues.md#before-a-post).
- [A change of an open issue](issue-draft.md#a-change-of-an-open-issue).
- [The reads before the write](shared/issues.md#the-reads-before-the-write), with the write alone in a plain call.
- The post with no approval of the user, under [The post of a draft](#the-post-of-a-draft).
- [The escape hatch](#the-escape-hatch). For example, a change of a behavior that a user sees waits for a decision of
  the user, unless the source of the change holds the behavior.
- The lists of the issue-post subagent and of the planner subagent in
  [allowed-commands.md](orchestrator/allowed-commands.md) and their rows in
  [permissions.md](orchestrator/permissions.md).

The rule adds no item to a list of allowed commands.

The rule gives a different result in each state of the issue:

- Not started: the issue is open, and `tasker task status` lists no task for it. The rule applies.
- Running: the issue is open, and `tasker task status` lists a task for it, so the issue is in flight. The reads skip
  the write, and the planner tells the user. The rule does not apply. The bullet for an issue in flight of
  [land-the-work.md](orchestrator/land-the-work.md) and the case "A change of scope of an issue in flight" of the escape
  hatch stay. A change of a planned ticket by [the reconcile](#the-reconcile) needs no such decision of the user.
- Ended and closed: the reads skip the write, and the planner tells the user. The rule does not apply. The bullet of
  [The order of the work](#the-order-of-the-work) that starts "If a ticket that landed needs a change" applies: a
  comment with the approval of the user, and no change of the body.
- Ended and open, with a `finished` or `cancelled` task: `tasker task status` lists no such task, so the test gives "no
  task". The test alone cannot tell this state from "Not started". This is a known limit of the test.

An open issue can have a `finished` task. If `issueTracker.updateOnFinish` is not `true`, `tasker task finish` does not
mark the issue done. If the write to the tracker fails, the task still goes to `finished`. A task can also go to
`cancelled` after `landed`, because `landed` is not terminal, as [docs/statemachine.md](../statemachine.md) shows. The
bullet of [The order of the work](#the-order-of-the-work) that starts "If a ticket that landed needs a change" wins over
the rule. If the planner knows that the work landed, it writes a new follow-up issue and does not change the body. It
knows this from the source of the change or from a read that it already has. The rule adds no read for this case. The
test does not use `tasker task status --state finished` or `--state cancelled`, because the proposal that the user
accepted gives the test with `tasker task status`.

The reads run right before the write. A task that starts, or an issue that closes, before the reads gives its state of
the list above. If the reads skip the write, the planner posts no comment under this rule, and the rule of the new state
applies. If a read fails, the write does not run, the planner tells the user, and the planner posts no comment. A failed
read gives no answer, so it never counts as "no task". A task can still start between the last read and the write, and
[The reads before the write](shared/issues.md#the-reads-before-the-write) already accepts this race.

These rules stay for their own cases:

- The open-question note of [The change-of-scope comment](task-subagent/plan-review.md#the-change-of-scope-comment). It
  asks an open question and gives no known right fact, so the note rule wins for its case.
- The recurrence comment of [A recurrence](shared/issues.md#a-recurrence). It records a new case, not wrong text.
- The bullet "A comment on an issue" of [The rules for the user alone](#the-rules-for-the-user-alone). The rule makes no
  comment, so this limit does not stop the change of the body.
- The paragraph of [question-pane/question-pane.md](question-pane/question-pane.md) that starts "For a title or body
  request". A request of the user in a question pane keeps that path.
- The bullet of [What goes in a ticket](#what-goes-in-a-ticket) that starts "If the user states a design fact".
- Item 2 of the missed-finding rule of [review-findings.md](task-subagent/review-findings.md). The orchestrator is not a
  planner, so it keeps this rule.

The planner judges whether a text is wrong text or a new requirement. The judgment is open on purpose. A new requirement
keeps the rules for a change of an open issue. A new design fact or rule of the user also keeps the bullet "If the user
states a design fact".

On 2026-11-22, the user said, word for word: "edit the body of 10123 since no task has started it yet and it is
currently blocked." In this quote, "10123" names #1023. The same day, the user confirmed with "yes" a proposal with this
rule: "when an open issue with wrong text has no task in `tasker status`, a planner changes its body with its review
loops and posts the reviewed body, and does not add a comment." The user accepted two guesses about the quote, and they
stay guesses:

- Guess 1: the words give a general rule for each open issue, not a choice for #1023 only.
- Guess 2: the condition is "no task exists for the issue", and "it is currently blocked" gives a reason for the case of
  #1023, not a second condition.

### The read of the milestones

To read the milestones, the planner runs
`gh api --paginate 'repos/codeguru42/tasker/milestones?state=all&per_page=100'`.

## The issue subagents of a planner

Issue-draft, issue-review and issue-post subagents do the work on each draft, as [GLOSSARY.md](shared/GLOSSARY.md)
defines them. The ticket planner starts no issue subagent. It gives each ticket to a planner subagent. A planner that is
a pane owner gives each pane proposal to a planner subagent. See [Pane proposal files](shared/pane-proposals.md). The
planner subagent starts the issue subagents for its item, as
[The issue subagents](planner-subagent/planner-subagent.md#the-issue-subagents) of planner-subagent.md says.
[The drafts of a session with no role](#the-drafts-of-a-session-with-no-role) gives the rules for such a session.

Each starter gives the issue subagent the list of its kind from [allowed-commands.md](orchestrator/allowed-commands.md).
It fills `RULE_DOCS` from [The read rule](issue-subagents.md#the-read-rule). A planner subagent fills the other prompt
fields as [The prompt of an issue subagent](planner-subagent/planner-subagent.md#the-prompt-of-an-issue-subagent) says.
The main session of an ad hoc draft uses the same rule and the placeholders of the prompt.

Before a planner subagent starts the first issue-draft subagent for a lesson or a proposed issue, it decides on a drop,
as [The post of a draft](#the-post-of-a-draft) permits. First, it reads the docs for the rule that the lesson or the
proposed issue asks for. Then it judges whether a case with a cost is on record, for example a stop or a change of
scope. If neither such a case nor a real gap of the docs exists, the planner subagent can drop the lesson or the
proposed issue. The judgment is open on purpose, and the planner subagent makes it. For a pane proposal file,
[No drop with no word of the user](shared/pane-proposals.md#no-drop-with-no-word-of-the-user) wins.

The reason: each review costs at least one issue-review subagent.

The planner then does each step after the reviews. Examples are a question to the user, the post and the report of the
post. Before the post, the planner gives each blocked-by link of the draft to the issue-post subagent, as
[The prompt of an issue subagent](planner-subagent/planner-subagent.md#the-prompt-of-an-issue-subagent) says. The
issue-post subagent adds the links. Links between drafts that are not posted yet stay with the planner, from its table
of the needs and the likely files.

Before the planner sends a question of a report to the user, it applies the paragraph of
[The findings and the edge cases](issue-draft.md#the-findings-and-the-edge-cases) of issue-draft.md that starts "The
report gives a question for the user". A question about an edge case that is not a security gap or a bug in the core
path does not go to the user. The planner decides it as "later" and adds it to the list of the edge cases of the report.
The planner gives that list in each place where it gives the findings that it dismissed. Examples are the report of a
post and a question of the escape hatch.

A change of the draft after a report starts a new issue-draft subagent. An example is a change from an answer of the
user. Another example is the change of the draft into a change of an open issue after the duplicate search. A change
that comes while an issue subagent of the draft runs waits for its report. The planner gives the new issue-draft
subagent the draft file and the change. The count of reviews of
[The count of reviews](planner-subagent/planner-subagent.md#the-count-of-reviews) starts again.

For a change of an open issue, the report of the issue-draft subagent gives the start hash of
[Before a post](shared/issues.md#before-a-post). The planner gives that start hash to each later issue-draft subagent of
the same change, with the draft file. After the post of the change, the planner drops the start hash. If
[the reads before the write](shared/issues.md#the-reads-before-the-write) skip the post because the hash changed, the
planner also drops the start hash. After such a skip, it starts a new issue-draft subagent with the same change and no
start hash.

If an issue-draft subagent of a change of an open issue with no start hash cannot read the issue, its report says so, as
[A change of an open issue](issue-draft.md#a-change-of-an-open-issue) says. Then the planner tells the user.

If an issue subagent ends with no report, the planner follows
[The wait for an issue subagent](planner-subagent/planner-subagent.md#the-wait-for-an-issue-subagent).

The fact of the first sentence of the bullet that starts "The list of the options of the Agent tool" in
[The prompt of a task subagent](orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) also holds for the Agent
tool of a subagent of a planner. The prompt of an issue subagent gives the rule to pass `name` and says that the tool
accepts `name` but does not list it. The report of such a subagent can come as a message from that name.

The fact of that bullet also holds for the Agent tool of the planner. If that list shows no `name`, the planner still
passes the name of each issue subagent with the `name` option.

The planner gives each draft file a name of at most 24 characters, of lowercase letters, digits and `-`. The Agent tool
refuses a name of more than 64 characters, and other names, as
[The prompt of a task subagent](orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) says. If the Agent tool
refuses a name, the planner gives the draft file a shorter name. A subagent is not a session of a role, so its name
gives no role and no slug in the sense of [docs/dev/shared/GLOSSARY.md](shared/GLOSSARY.md).

### The state of the user

[The state of the user](task-subagent/plan-review.md#the-state-of-the-user) of plan-review.md gives the term, the ban,
the form of the question and the approval. The ban also holds for each issue subagent, and each issue subagent makes
each scratch folder under `/tmp`.

An issue-review subagent gives a measure that needs a change of the state of the user as a finding with its command. If
the draft needs the measure, the issue-draft subagent makes the question an open question of its report. The bullet of
[The body of an issue](issue-subagents.md#the-body-of-an-issue) of issue-subagents.md that starts "Before the post, the
planner tests each outside-tool fact it writes" gives the words that no one tested the fact. This subsection wins over
that bullet and over the bullet that starts "An issue can name a read of an outside tool".

The ticket planner asks the user in its question pane. A session with no role asks in its chat. A planner subagent gives
the question in its result, as [The result](planner-subagent/planner-subagent.md#the-result) says. The draft waits for
the answer, as a draft of [the escape hatch](#the-escape-hatch) does. Paragraphs 5 and 6 of the subsection of
plan-review.md also hold for the planner when it handles the answer. The answer of the user has one of these outcomes:

- The user approves the command. Then the planner starts a new issue-draft subagent with the draft file, the approved
  command and its undo step, word for word. That subagent first runs them, as
  [The state of the user](task-subagent/plan-review.md#the-state-of-the-user) of plan-review.md says. Then it changes
  the draft with the result. The reviews of
  [The count of reviews](planner-subagent/planner-subagent.md#the-count-of-reviews) follow. After a failed run, the
  issue-draft subagent ends, and the planner tells the user the state that stays.
- The user runs the command and gives the result. Then the planner starts a new issue-draft subagent with the draft file
  and the result. That subagent changes the draft with the result. The reviews of
  [The count of reviews](planner-subagent/planner-subagent.md#the-count-of-reviews) follow.
- The user declines the measure. Then the draft keeps the words that no one tested the fact, and the measure is no
  longer an open question. For each planner, the bullet of the escape hatch that starts "If the answer accepts the draft
  with no change" then applies.
- The user rejects or drops the draft. Then the planner drops the draft, as the escape hatch says.

### The wait for a report

In this subsection, the starter is one of these sessions:

- A planner subagent for its issue subagents
- The main session of an ad hoc draft for its issue subagents
- The orchestrator for a planner subagent
- The ticket planner for a planner subagent and for a subagent of the ticket list

The agent is the subagent that the starter started with the Agent tool. A harness notification is a
`<task-notification>` block that Claude Code sends to the starter of an agent. Among other fields, it has the fields
`<task-id>`, `<status>`, `<summary>`, `<note>` and `<result>`. The `<task-id>` of the harness notification of an agent
is the agent id that the Agent tool gave at the start.

A harness notification of an agent is of one of two kinds:

- A wait notification has a `<summary>` that ends with "is waiting on its own background work". Its `<note>` starts with
  "This agent stopped with background work of its own still running". The agent still runs, and it can report later.
- An end notification is each harness notification of an agent that is not a wait notification. The agent has ended.

Both kinds have the `<status>` `completed`. As a result, the starter never judges the end of an agent by the `<status>`
alone. An agent can send more than one harness notification. A wait notification can also come after the report.

A harness notification of a background command says nothing about the agent.

The report of an agent is the text of its `SubagentHandback` call. Claude Code delivers it to the starter as a message
that starts with `[Subagent hand-back]`. The message comes from the name of the agent. If the agent has no name, the
message comes from its agent id. The `<result>` of a harness notification that comes after the report says that the
report "was delivered to you as a message". The report of an agent ends the wait for that agent, and the starter ignores
each later harness notification of that agent.

An agent ended with no report when its end notification arrived and no report of the agent arrived. An end notification
whose `<result>` says "was delivered to you as a message" is not an end with no report.

No one tested an agent that ends with no `SubagentHandback` call. If an end notification holds the text of a report in
its `<result>`, the starter takes that text as the report. If the Agent call fails, no agent runs. The failure counts as
an end with no report.

The starter never reads the output file of an agent to judge whether the agent runs. The output file is the transcript
of the agent, and its last record does not show an end. The result of the Agent tool also says not to read the file.

After the starter starts an agent, it does these steps:

1. Keep the agent id and the name of the agent.
2. If the starter has no other step to do while the agent runs, end the turn with no other tool call.
3. If the report of the agent arrives, use it. If a wait notification arrives, end the turn again. If an end
   notification arrives with no report, follow
   [The wait for an issue subagent](planner-subagent/planner-subagent.md#the-wait-for-an-issue-subagent) for an issue
   subagent. For a planner subagent, follow
   [The life of a planner subagent](planner-subagent/planner-subagent.md#the-life-of-a-planner-subagent). For a subagent
   of the ticket list, follow [The subagents of the list](#the-subagents-of-the-list).

The starter starts no background `sleep` for the wait, and it reads no clock. The wait has no time limit. The harness
starts the starter again with the report and with each harness notification.

A late report is a report of an issue subagent that arrives after its starter ended the work on that step, or after the
result of a planner subagent. A late report can start an ended planner subagent again, with its context.

For a late report, the planner uses the first bullet of this list that matches:

- If an issue subagent of the draft runs, the late report waits for its report. Then the planner uses this list again
  for the late report.
- If the draft waits for a decision of the user, the late report waits for that answer. This includes a question in the
  result of a planner subagent. It also includes a question in the question pane of the ticket planner or in the chat of
  a session with no role. Then the planner uses this list again for the late report. An approval as written follows the
  applicable post path. The ticket planner follows [The ticket planner](#the-ticket-planner) for an approval as written.
  It follows [The escape hatch](#the-escape-hatch) for its late report.
- If the planner dropped the draft, the planner drops the late report too.
- If the planner did not post the draft, the planner starts a new issue-draft subagent with the draft file and the
  report file. The findings of the late report are findings of the last review. The reviews of
  [The count of reviews](planner-subagent/planner-subagent.md#the-count-of-reviews) follow.
- If the planner posted the draft and the issue is open, the planner starts a new issue-draft subagent with the report
  file. That subagent turns the findings into a change of the open issue. [The escape hatch](#the-escape-hatch) still
  applies, for example to a change of scope of an issue in flight. A change of a planned ticket by
  [the reconcile](#the-reconcile) needs no such decision of the user.
- If the planner posted the draft and the issue is closed, the planner starts a new issue-draft subagent with the report
  file. That subagent writes a follow-up issue from the findings, as [The order of the work](#the-order-of-the-work)
  says.

### The drafts of a session with no role

This subsection holds for a session with no role that drafts an issue for the user. Its main session starts the
issue-draft subagent and the issue-review subagent of each draft. The ad hoc post subagent makes each post, as
[The tools of a session](shared/working-with-the-user.md#the-tools-of-a-session) says. That section and
[A recurrence](shared/issues.md#a-recurrence) give the rules for a recurrence comment.

For each draft, the main session follows [The review loop of a draft](#the-review-loop-of-a-draft),
[Before a post](shared/issues.md#before-a-post), [The post of a draft](#the-post-of-a-draft) and
[The escape hatch](#the-escape-hatch). In the rules for a draft on this page, "the planner" and "each planner" also name
the main session. For the work on one draft, it follows
[The issue subagents](planner-subagent/planner-subagent.md#the-issue-subagents) of planner-subagent.md and its
subsections. There, "the planner subagent" names the main session.

The reason: on 2026-11-21, the user moved the work on each draft of a planner session to the issue subagents.

A `pi` session has no rule here. No one measured a `pi` session that starts a subagent. The measured `pi` sessions had
only the tool `bash`. No one measured the default tool set of `pi`.

The main session uses an ad hoc name in two places: in the path of each draft file and in the name of each issue
subagent. The reason: a session that starts with `/tasker start <issue>` can get the issue key as its own name. Such a
name has no slug, and the Agent tool refuses a name that holds `/` or `#`.

If the own name is a GitHub issue key of the form `<owner>/<repo>#<number>`, the ad hoc name is `adhoc-<number>`. An
example is `adhoc-857`. For each other own name, the main session picks an ad hoc name of the form `adhoc-<word>`. The
choice of the word is open on purpose, and the main session makes it. Each ad hoc name has at most 12 characters, of
lowercase letters, digits and `-`. With this limit, each name of an issue subagent has at most 64 characters, as the
Agent tool requires.

The issue-draft subagent writes each draft to `/tmp/tasker/<ad hoc name>/drafts/<file>.md`.

The reason for the folder: the drafts go in `/tmp`, so they do not fill the `Documents` folder of the user, and the
system deletes them. The limit: a reboot deletes the open drafts, and the planner then starts a new issue-draft subagent
for each of them.

The main session names each issue subagent `<ad hoc name>-<kind>-<file>-<count>`, with the `name` option of the Agent
tool. [The start of an issue subagent](planner-subagent/planner-subagent.md#the-start-of-an-issue-subagent) gives the
rest of the name.

The main session runs `tasker show-config --repo <key>` and reads the entries
`sessions.<role>.subagents.issue-planner.subagents.issue-draft` and
`sessions.<role>.subagents.issue-planner.subagents.issue-review`. `<role>` is `orchestrator` or `ticket-planner`. It
maps each entry as [The model of the start](planner-subagent/planner-subagent.md#the-model-of-the-start) says. If the
start prompt of the main session has the field `subagent_overrides`,
[The overrides of a start](../sessions.md#the-overrides-of-a-start) win over the entry, also after a failed read.

If the read works and gives no entry, do not start the subagent. Name the missing path, for example
`repos.<key>.sessions.orchestrator.subagents.issue-planner.subagents.issue-draft`. This is a failed start.
[The wait for a report](#the-wait-for-a-report) gives the steps after a failed start.

These rules of the planner subagent do not hold for the main session:
[The result](planner-subagent/planner-subagent.md#the-result),
[No metadata](planner-subagent/planner-subagent.md#no-metadata) and the six kinds of
[A draft that needs the user](planner-subagent/planner-subagent.md#a-draft-that-needs-the-user). The main session keeps
the list of [The escape hatch](#the-escape-hatch). Where a rule of the planner subagent puts a question or a report in
its result, the main session asks or tells the user in its chat. Each other rule of the session stays, for example its
chat, its metadata changes, its own comments and its rounds of `/session-review`.

The remaining findings of [The count of reviews](planner-subagent/planner-subagent.md#the-count-of-reviews) hold for the
main session. After a review 3 with a new finding, the main session asks the question of the remaining findings. The
question has the content of the paragraph that starts "The remaining findings are the term" and the form of the
paragraph that starts "The form of the result" of
[A draft that needs the user](planner-subagent/planner-subagent.md#a-draft-that-needs-the-user). The main session posts
nothing for that draft before the answer.

The rule of a planner subagent across drafts does not hold for the main session. That rule is the paragraph of
[The start of an issue subagent](planner-subagent/planner-subagent.md#the-start-of-an-issue-subagent) that starts "One
planner subagent runs at most one subagent of the three kinds at a time", with its reasons and its cost. For one draft,
at most one subagent of the three kinds runs at a time, as
[The order of the work on a draft](planner-subagent/planner-subagent.md#the-order-of-the-work-on-a-draft) says.

## The review loop of a draft

These terms apply in this section:

- A draft is the text of a new issue, or the changed title or body of an open issue.
- A comment on an issue is not a draft of this section. A comment still needs the approval of the user, as
  [Before a post](shared/issues.md#before-a-post) says. The comment of
  [the close of a dropped ticket](#the-close-of-a-dropped-ticket) needs no approval of its own.

Each issue subagent and each planner follow [Text as data](issue-subagents.md#text-as-data) of issue-subagents.md.

Each planner runs the reviews of a draft as
[The order of the work on a draft](planner-subagent/planner-subagent.md#the-order-of-the-work-on-a-draft),
[The count of reviews](planner-subagent/planner-subagent.md#the-count-of-reviews),
[The new-finding rule](planner-subagent/planner-subagent.md#the-new-finding-rule) and
[The record file](planner-subagent/planner-subagent.md#the-record-file) of planner-subagent.md say.

### The post of a draft

Only after reviews approve the draft under
[The count of reviews](planner-subagent/planner-subagent.md#the-count-of-reviews) does the planner subagent start the
issue-post subagent. Under the same condition, a session with no role starts its ad hoc post subagent. An open review
finding waits under the issue-draft and review rules.

A planner subagent starts the issue-post subagent for each draft of the ticket planner, and also for each draft of the
orchestrator. The ticket planner starts no issue-post subagent. For a session with no role, one ad hoc post subagent
makes each post. The post of a draft needs no approval of the user. It follows [docs/dev/issue-post.md](issue-post.md),
with [The steps of a post](issue-post.md#the-steps-of-a-post).

The ticket planner delegates an approval as written to a planner subagent under
[The ticket planner](#the-ticket-planner). It passes the same draft path, work item, exact approval and source. That
planner subagent follows the issue-post path below.

On 2026-11-12, the user gave this reason for the post with no approval of the user: "Have the planner run the review
cycles defined in its rules. Then post the final result."

If the duplicate search right before the post finds an open issue that covers the change, a planner subagent or a
session with no role starts a new issue-draft subagent. That subagent turns the draft into a change of that issue, and
its reviews follow. Then the planner posts the change with no approval of the user. The escape hatch still applies to
the change, for example for a change of scope of an issue in flight. A change of a planned ticket by
[the reconcile](#the-reconcile) needs no such decision of the user.

If the match right before the post is a closed issue, each planner compares the draft with what the closed issue landed:

- If the draft is a true duplicate, because the change already landed, the planner drops the draft and reports the
  match. For a pane proposal file,
  [No drop with no word of the user](shared/pane-proposals.md#no-drop-with-no-word-of-the-user) wins.
- If the draft asks for more than the closed issue landed, the planner posts a new follow-up issue that names the closed
  issue, with no approval of the user. The escape hatch still applies.
- If the planner cannot tell which case applies, the draft waits for a decision of the user. A planner subagent gives
  the question in its result. The ticket planner asks in its question pane. A session with no role asks in its chat. The
  planner posts nothing for that draft.

A planner subagent can also drop a lesson or a proposed issue with no approval of the user. A drop needs no review. For
a pane proposal file, [No drop with no word of the user](shared/pane-proposals.md#no-drop-with-no-word-of-the-user)
wins.

After each post or drop, each planner tells the user in a short report. The report gives the link or the drop, the
source, and each finding that the planner dismissed, with its reason. It gives each blocked-by link with its reason and
the list of edge cases of [The findings and the edge cases](issue-draft.md#the-findings-and-the-edge-cases) of
issue-draft.md. It also gives the command and result of each test of a fact about an outside tool, as
[The body of an issue](issue-subagents.md#the-body-of-an-issue) says.

A planner subagent gives this report in its result. The ticket planner gives it in its tab. A session with no role gives
it in its chat.

### A recurrence comment

For each recurrence comment, the planner subagent or the session with no role gives one recommendation with the draft:
no change, a priority, another milestone, or new blocked-by links. The ticket planner relays the recommendation of its
planner subagent. The user decides. A recommendation does not give the poster authority to set a priority. See
[A recurrence](shared/issues.md#a-recurrence).

For a recurrence on an open issue in `codeguru42/tasker`, the planner subagent or the session with no role follows
[A recurrence](shared/issues.md#a-recurrence) and previews the marked-comment count and current priority before asking
for approval. It shows the exact count and outcome with the draft and in the approval question. If no count is
available, it carries `none`. The planner preserves that shown value through the approval handoff and does not replace
it with a fresh read. It reports a failed preview with the command, error and unknown value. A session with no role gets
these GitHub reads through its existing read subagent path. For another repo, it skips the recurrence preview and
priority work and reports the repo as the reason.

After approval, the ticket planner sends the approved item to a planner subagent, which starts the issue-post subagent.
A session with no role uses its ad hoc post subagent. Each poster follows [A recurrence](shared/issues.md#a-recurrence)
for the priority step. For posting, follow [The post of a draft](#the-post-of-a-draft). The poster checks the approved
text and handles any priority set under [A recurrence](shared/issues.md#a-recurrence). The planner relays the confirmed
comment and priority result separately, including count and old and new priority when known.

A user choice of “no change” leaves the automatic rule in effect. A priority choice received after the post follows the
existing priority request path and starts no new count or raise. The follow-up issue rule for a problem that recurs
after the original issue closes remains in [The order of the work](#the-order-of-the-work).

### The escape hatch

When a draft needs one of these decisions, each planner asks the user before the post, as
[A decision of the user](shared/working-with-the-user.md#a-decision-of-the-user) says:

- A new feature, or a change of a behavior that a user sees, for example the text of an output or an exit code. If the
  feature or the behavior change is in the source of the draft, the draft needs no such decision. The source is a
  request of the user or the description of a milestone that the user approved.

  A request that another session passes on with the words of the user is a request of the user. A lesson or proposed
  issue from another session, without those words, does not supply such a request.

- A choice between two or more designs, where each one has a real cost. A choice of the place or words of a doc change
  is a choice of the implementation. The ticket plan makes it.
- A change of scope of an issue in flight. A change of a planned ticket by [the reconcile](#the-reconcile) needs no such
  decision of the user.
- A security gap.
- A measure that needs a change of [the state of the user](task-subagent/plan-review.md#the-state-of-the-user).
- A finding of one of these kinds that the reviews leave open.

An edge case that an issue-draft subagent decided as "later" needs none of these decisions, as
[The findings and the edge cases](issue-draft.md#the-findings-and-the-edge-cases) of issue-draft.md says.

For a draft that waits for such a decision, each planner posts nothing. A planner subagent gives the draft, its
questions and each finding that it dismissed in its result, as
[A draft that needs the user](planner-subagent/planner-subagent.md#a-draft-that-needs-the-user) says. The answer is the
decision of the user. The ticket planner asks in its question pane, with each finding that the planner subagent
dismissed. A session with no role asks in its chat. The draft waits, and a planner posts nothing for it until each
question has an answer.

- If the answer rejects the draft or says to drop it, the planner drops the draft and reports the drop, as
  [The post of a draft](#the-post-of-a-draft) says. A [partial answer](shared/items.md#the-terms-of-the-questions) that
  rejects the draft or says to drop it also ends the draft.
- If the answer accepts the draft with no change, the ticket planner follows [The ticket planner](#the-ticket-planner)
  to send the approval as written to a fresh planner subagent. It passes the same draft path, work item, exact approval
  and source. A session with no role has the draft posted by its ad hoc post subagent. The escape hatch still applies.
- If the answer changes the draft, the ticket planner follows [The ticket planner](#the-ticket-planner). It sends the
  change to a fresh planner subagent. The ticket planner starts no issue-draft subagent. That planner subagent or the
  session with no role starts a new issue-draft subagent with the change. Its reviews follow
  [The count of reviews](planner-subagent/planner-subagent.md#the-count-of-reviews). Then the planner posts it with no
  approval of the user. The escape hatch still applies to the changed draft.
- The user can say that the sender decides the open part of a question, as [The answer](shared/items.md#the-answer)
  says. Then the planner decides the open part by its recommendation. If that decision changes the draft, the bullet "If
  the answer changes the draft" applies. Otherwise the bullet "If the answer accepts the draft" applies. If the words of
  the user say to reject or drop the draft, the first bullet of this list applies.

Each planner goes on with the other drafts.

### The rules for the user alone

The post of a draft by each planner with no approval of the user does not cover these rules:

- The close of a milestone, in [Milestones](shared/issues.md#milestones). The start of
  [The start and the authority](orchestrator/milestone-close.md#the-start-and-the-authority) gives the authority for the
  GitHub milestone closure. The escape hatch does not cover it.
- The start of a milestone and the question about the kinds of GitHub objects, in
  [The order of the work](#the-order-of-the-work). The escape hatch does not cover them. They stay with the user. The
  start of a milestone has one exception. At the end of its work, the ticket planner starts the orchestrator of its
  milestone, as [The end of the ticket planner](#the-end-of-the-ticket-planner) says. For a ticket set planner, the yes
  of the user to the list answers the question about the kinds of GitHub objects.
  [The yes and the posts](#the-yes-and-the-posts) gives this rule.
- A comment on an issue. It is not a draft of this section, so it still needs the approval of the user. Include the kind
  established from the draft source in the approval question, and carry it with the user's answer. For a recurrence,
  include the shown preview count too, including `none` when unavailable. Follow
  [The comment kind handoff](planner-subagent/planner-subagent.md#the-comment-kind-handoff) for a missing kind and the
  post handoff. The comment of [the close of a dropped ticket](#the-close-of-a-dropped-ticket) needs no approval of its
  own.
- A change of scope and a security gap. The escape hatch covers both. A change of a planned ticket by
  [the reconcile](#the-reconcile) needs no such decision of the user.
- The approval of a measure that changes [the state of the user](task-subagent/plan-review.md#the-state-of-the-user).
  The escape hatch covers the wait of the draft, but only the user approves the measure.

## What goes in a ticket

- A milestone can need manual steps of the user before its work, for example an install or a login. Then the ticket
  planner plans a manual-steps issue for them. Whether a step needs this issue is a judgment. The judgment is open on
  purpose, and the ticket planner makes it. A planner subagent drafts and posts the issue, as for each other ticket.

  The body of a manual-steps issue says that the user does it and that no assistant session runs it. It gives each step
  and the test of each step. A root issue is an issue with no open blocker in its milestone. The manual-steps issue is a
  root issue, and it blocks each other root issue of its milestone. The reason: an assistant session cannot do these
  steps, so a step inside another ticket stops that ticket at its start.
  [Pick the tickets](orchestrator/pick-the-tickets.md#pick-the-tickets) says what the orchestrator does with the issue.

- If the user states a design fact or a rule, the planner puts it in a doc of the repo. This doc change follows
  [the tracked-change rule](shared/rules.md#changes) of rules.md. The change goes in the plan of a ticket in progress,
  before `tasker task approve` when possible. It can also go in the body of a ticket that has not started, or in a new
  issue.
- The work on this repo must continue on any machine. Each new rule, fact or preference goes to a doc of the repo, as
  the bullet before this one says. This includes the preferences of the user about how to work. No rule, fact or
  preference goes to memory, as [the memory rule](shared/rules.md#docs) of rules.md says.

## Working with the user

- Before the user decides something, the planner follows
  [A decision of the user](shared/working-with-the-user.md#a-decision-of-the-user) of working-with-the-user.md.
- If the planner shows the list of milestones, it uses one table with the columns `#`, `Milestone` and `Description`,
  one row for each milestone, and "Future" last. The description in each row is the description of the milestone on
  GitHub. Notes go below the table.
- The name of a session is a noun for its role, not a verb. Examples are `orchestrator-<slug>` and
  `ticket-planner-<milestone slug>`. The name tells the user which session is the planner and which session is an
  orchestrator. For example, on 2026-10-15, the user confused a planner with the orchestrator.
  [The notice rule](shared/doc-reads.md#the-notice-rule) says which sessions get a notice.
