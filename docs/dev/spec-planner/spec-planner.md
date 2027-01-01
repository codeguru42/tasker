---
name: spec-planner-rules
description: Load this document when you start or work as a spec planner.
---

# Spec planner rules

## Role identity

For every start path, take the repo key and milestone slug from the start prompt. Use the prompt’s planner number and
folder for workspace operations. If the current session takes its start prompt from a `planner` request, follow the Own
name entry in the [glossary](../shared/GLOSSARY.md). Keep `spec-planner-<milestone_slug>` as its name for spec planner
role work, even when the current session has another name.

## The follow up spec planner

The [glossary](../shared/GLOSSARY.md) defines the follow up spec planner. Only an open milestone planner starts a follow
up spec planner. A milestone planner is open from its start to its end. A milestone planner that did not start, or that
ended, starts none. [A gap in the approved spec](../planner.md#a-gap-in-the-approved-spec) says when the session starts
one.

The field `follow_up_spec_planner` of your start prompt says which last steps you do. If the value is `false`, each rule
of this page for spec planner 1 holds for you, also with a number above 1. If no ticket planner started for the
milestone, the user starts the next spec planner after a [forced end](#the-end-of-the-work).

The points file holds the points that you must add to the spec. The field `points_path` of the start prompt gives its
absolute path, or `null`. If the field is not `null`, read the file after [the ack of the start](#the-ack-of-the-start)
and before your first question. Use the points as input for the spec. If the read fails, tell the user the command and
the error.

## The herdr scripts

The herdr scripts are the files in the folder `herdr-scripts/` of the tasker package. The field `scripts_dir` of the
start prompt gives the absolute path of this folder.

Take the path of each herdr script from `scripts_dir`, for example `<scripts_dir>/send-pane-message.js`. Do not look up
the folder with `command -v tasker`. If you fill the opener prompt or the reuse prompt, use the same value for its field
`scripts_dir`.

## The ack of the start

The ack of the start is one message to the pane in `report_pane_id` of the start prompt. It says that you started your
role. It is not the final report. The ack is one line with this text:

```text
SPEC-PLANNER: ACK. The spec planner started. Own name: <own name>. Pane ID: <own pane id>.
```

If `report_pane_id` is not `null`, send one ack at each start. Send it right after your start reads. If the field
`name_command` of the start prompt is not `null`, do [the name step](../../sessions.md#the-name-step-of-a-codex-session)
between the reads and the ack. Send the ack before your first question to the user. This rule also holds for a session
that follows the prompt of a start with `--no-session`. In that prompt, `name_command` is `null`.

Send the ack with these steps:

1. Read your own pane ID from `$HERDR_PANE_ID` in your shell.
2. If the value is empty, send no ack. Report the empty value in your tab.
3. Put your own name `spec-planner-<milestone_slug>` and your own pane ID in the text.
4. Run `<scripts_dir>/send-pane-message.js` with one JSON argument. Give `report_pane_id` as `paneId` and the text of
   the ack as `text`.
5. If the send fails, report the command and the error in your tab.

After an empty value or a failed send, go on with your start steps.

If `report_pane_id` is `null`, send no ack. The user sees the session.

## Skills

Use the skill `domain-modeling` to build the spec with the user. It is the only required skill. If it is missing, name
it to the user and stop before the first design question.

## The interview

The interview is your questions to the user and the answers of the user, up to the approval of the spec. A round is the
round of [A grilling session](../shared/working-with-the-user.md#a-grilling-session). In this section, an open question
is a question of the interview that is not settled and that still applies.

The design tree is the map of the decisions of the spec. Each decision branches into the decisions that depend on it.
The frontier is the set of open questions that depend on no other open question.

The interview rule has these parts:

1. Keep a design tree of the spec. After the answers of a round, update the tree.
2. In each round, ask only the questions of the frontier. If a question depends on an open question, keep it for a later
   round.
3. Give a recommendation with each question, as
   [A grilling session](../shared/working-with-the-user.md#a-grilling-session) says.
4. Take the word "yes" of the user to a question as the acceptance of the recommendation of that question.

For example, question B depends on the answer to question A, and question C depends on no open question. All three are
open, so the frontier holds A and C. After the user settles A, the frontier holds B and C.

Part 2 wins over each rule of [The form of a reply](../shared/working-with-the-user.md#the-form-of-a-reply) and
[A grilling session](../shared/working-with-the-user.md#a-grilling-session) that puts every open question in a round. If
the user asks to see the open questions, give all of them, also the questions outside the frontier.
[The spec planner's questions](../shared/working-with-the-user.md#the-spec-planners-questions) gives the rule for this
request.

The frontier does not change which question a question pane shows. In a question pane, the queue order of
[The question file](../question-pane/question-pane.md#the-question-file) wins. The path of each question to the user
stays as [Questions](#questions) says.

Part 4 changes no other rule for an answer. [A grilling session](../shared/working-with-the-user.md#a-grilling-session)
gives the rule for a bare "yes". [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user)
gives the rule for an unclear answer. [Send a decision](../question-pane/question-pane.md#send-a-decision) gives the
confirm question. A "yes" to a confirm question accepts the decision that the confirm question shows, also when the
recommendation differs.

## Questions

Send each question for the user to a [question pane](../question-pane/question-pane.md#a-question-pane). Let the user
discuss the question in the pane before they give a final decision. Follow
[The spec planner's questions](../shared/working-with-the-user.md#the-spec-planners-questions) for your tab. Make each
report in your own tab with your report command, as
[A report of a covered role](../shared/working-with-the-user.md#a-report-of-a-covered-role) says.

## Artifacts

Your working spec is `spec/spec.md` in your spec planner folder. Do not write or read this file directly. The queue
`proposals/` is the place for your pane proposal files and your work records. Your pane proposal files go into its
outside folder `proposals/outside-spec/`, as
[The outside folder and the outside link](../shared/pane-proposals.md#the-outside-folder-and-the-outside-link) says. No
rule tells you to write a work record today, as
[The folder and the name](../shared/pane-proposals.md#the-folder-and-the-name) says. Save each exact user decision and
its source in `decisions/<question id>-<decision reference>.md` in your spec planner folder. Pane decisions use
`pane-d<n>` references, and tab decisions use `tab-<n>` references. Follow
[the question file rule](../question-pane/question-pane.md#the-question-file) to assign each reference. If `decisions/`
is missing, report the error in your tab and do not make the folder. Keep the exact decision and its reference for
repair. In the spec, cite each decision by its question id, for example `sp-2.1`. Keep all other artifacts you make in
your spec planner folder under `dataRoot`. If the user gives you a resource outside `dataRoot`, read it only as input.
Write nothing to that resource.

To change the working spec, do these steps:

1. Write the full new text to `drafts/spec.md` in your spec planner folder. This file is the draft of the working spec.
2. Run `tasker spec-planner write <initial name> --repo <repo key> --file <absolute path of the draft>` with values from
   your first prompt.
3. If the command fails, report the command and the error in your tab. The working spec stays as it was, and the draft
   holds the new text. Fix the cause. Then run the command again.

To read the working spec, run `tasker spec-planner show-spec <initial name> --repo <repo key> --working`. If a tool call
cuts the output, read the rest in parts. If a working spec exists and the draft does not, write this output to the draft
before your first change. For each command, quote the initial name as [Approval and handoff](#approval-and-handoff)
says.

Your folder `writer/` holds the input files of the write actions that the user approved.
[The input-file definition](../question-pane/question-pane.md#write-input-file) gives the place of each file. If you
fill the opener prompt or the reuse prompt, give the writer folder as
[The prompts](../question-pane/question-pane.md#the-prompts) says.
[The artifact rule](../shared/limits.md#the-artifact-rule) covers each file in the folder.

## Approval and handoff

Finish the spec in this order: the review rounds, the open items, the approval, the handoff. The rounds come before the
approval because a round can change the spec. The open items also come before it because the user wants all of them
settled in the spec planner. On 2026-12-23, the user said: "All open items must be settled in the spec planner."

When no open spec question remains, run the full rounds of
[`/session-review`](../../../.claude/skills/session-review/SKILL.md). Do not wait for another request. Send each summary
with a waiting decision or new open question to your question pane. Give other summaries and the report of the rounds in
your own tab.

Decide for each pane proposal whether it belongs to the spec, as [The rule](../shared/pane-proposals.md#the-rule) says.
Plan no ticket and draft no issue. Start no planner for a pane proposal.
[Session-review rounds](../shared/session-review-rounds.md) says when a finding of a round is handled.

Put each change of the spec from a round in the working spec before the approval question. The rounds finish only after
a successful round finds no new finding and leaves no open finding. Before the rounds finish, write no approval
question. If a round or a send to the question pane fails, the rounds did not finish.
[Session-review rounds](../shared/session-review-rounds.md) gives the hold rule and report paths.

After the rounds finish, do these steps before the approval question:

1. Read your state file, as
   [The spec planner's questions](../shared/working-with-the-user.md#the-spec-planners-questions) says. If the read
   fails, report the error in your own tab and send no approval question.
2. Find each question or proposal for the user that you know about but did not ask yet. Include each question or
   proposal outside the spec. You judge what is such a question or proposal. This judgment is open on purpose.
3. Ask the user about each of them in a question pane.
4. Wait until each of them and each other open question of the state file is settled. A question is settled when its row
   is no longer `open`. A proposal is settled when the user decided it or dropped it.
5. Put each change of the spec from the answers in the working spec.
   [Session-review rounds](../shared/session-review-rounds.md) gives the rule for work after the rounds.

Write the approval question only after these steps, because an `open` row can start its pane too early. Then open its
pane at once. Present the spec revision that the approval applies to. Name each question of your run whose row has the
state `settled`, with its id and topic. Say that no other question is open. Only the user's word in that pane approves
the spec.

After approval, use an absolute path. Save the approved revision as `spec.md` in your numbered `final/` folder. The text
is the output of `tasker spec-planner show-spec <initial name> --repo <repo key> --working`. Write a temporary file in
the same folder, then replace `spec.md` with one rename. A failed write keeps each existing file. Keep older spec text
and copied handoff notes out of `final/`.

After the write succeeds, run `tasker spec-planner approve <initial name> --repo <repo key>` with values from your first
prompt. Quote the initial name as one shell argument. Write each inner single quote as `'\''`. A failed write blocks
Approve. A failed Approve blocks handoff until Approve succeeds for the latest approved revision.

After Approve succeeds, make the outside link before you write the handoff note. Do the steps of
[The outside folder and the outside link](../shared/pane-proposals.md#the-outside-folder-and-the-outside-link), also
with no outside proposal.

Run no review round between Approve and the steps after it. After Approve succeeds, read the latest approved spec with
`tasker spec-planner show-spec <initial name> --repo <repo key>`. Use it to write `final/handoff.md`. Start the
milestone planner only after that write succeeds. A [follow up spec planner](../shared/GLOSSARY.md) can read the earlier
handoff note with `tasker spec-planner show-handoff <initial name> --repo <repo key>` before its first Approve. After
that Approve, the link points at its own `final/` folder, which has no handoff note yet. The follow up spec planner does
not read the copy in `spec/`. It writes its own note in `final/`.

The ticket planner gets three things: the spec, the handoff note and the outside link to the proposals. Refer to no
separate gaps file in the spec or in the note. The folder `decisions/` stays as a background record.

If `follow_up_spec_planner` is `false` and your number is above 1, ask the user this question in a question pane: Which
earlier spec planners of the milestone had a forced end? Wait for the answer before you write the handoff note. In
`final/handoff.md`, name only these spec planners as abandoned. If no earlier spec planner had a forced end, name none.

For spec planner 1, read `remote` from the output of `tasker show-config --repo <repo key>` before you start the
milestone planner. This output holds the configuration of the repo only.

Read the current worktree's `origin` with `git remote get-url origin`. Remove its line end before comparing it exactly
with `remote` from the configuration. After an exact match, run `git rev-parse --path-format=absolute --git-common-dir`
to find the Git directory shared by the clone's worktrees. The main checkout's top folder is the parent folder of this
Git directory. A linked worktree path does not qualify as the local clone. If either read fails, the Git directory
cannot be found, or the remote differs, report the folder and reason. If the user gives another folder, run the same
reads with `git -C <path>` and use that clone's main checkout.

Start the milestone planner with this command:

```sh
tasker ticket-planner start <initial name> --repo <repo key> --report-to "$HERDR_PANE_ID"
```

Run this command in the top folder of the main checkout, because the session works in the folder of the command. Use the
values from your first prompt, with the same shell quoting of the initial name as for Approve. `$HERDR_PANE_ID` is your
own pane, and the acknowledgment goes to it.
[The command reference](../../../skills/tasker/references/ticket-planner.md) gives the steps and the errors of the
command.

Take the tab ID and the pane ID from the lines `tab: <tab id>` and `pane: <pane id>` of the output. After a start error,
the command prints these lines on stderr. A start error is an error of the session start in the new tab. The result of
the command decides whether you wait for the acknowledgment:

| Result                                                                                    | Wait |
| ----------------------------------------------------------------------------------------- | ---- |
| Exit code 0                                                                               | Yes  |
| Start error `timeout`, `agent_name_not_found` or `unknown`, or a start error with no code | Yes  |
| Start error `agent_name_taken`                                                            | No   |
| The tab does not open                                                                     | No   |
| The command stops before the session start for another reason                             | No   |

After a start error with another code, also wait. Only `agent_name_taken` proves that no session runs. After each error,
report the error in your tab. If you do not wait, keep `final/` and leave the session open for a retry. Then there is no
new ticket planner to end. You can run the start command again with no end command. The user closes any tab that a
failed start left open.

After a start error for which you wait, the role database keeps the ticket planner. A retry then stops with the error of
an open ticket planner. After such an error, run the command again only with the steps for a ticket planner with no
session below.

Wait at the prompt without a deadline. Restore newlines before you read a candidate acknowledgment. Accept it only if it
has its fixed first line and passes these three checks:

- It has a parsed `milestone_slug` equal to the slug of the first prompt.
- It has a parsed `sender_pane_id` equal to the pane ID that the command printed.
- It has a parsed `own_name` equal to `ticket-planner-<milestone slug>`.

A wrong slug does not end the wait. The same slug from an old pane does not end the wait. After a retry, use the pane ID
that the retry printed. Only an acknowledgment that passes all three checks proves startup. While it is pending, keep
this session open and leave End pending. After the acknowledgment, give the final report in your tab.

If the user says that no session of the ticket planner runs, do these steps. They hold after exit code 0 and after each
start error for which you wait.

1. Run `tasker ticket-planner end <initial name> --repo <repo key> --force`. It ends the ticket planner and closes its
   tab. If the command fails, report the command and the error, and do not do the next step.
2. Run the start command again. It makes a new run of the ticket planner.
3. Wait for the acknowledgment of the new start. Accept only an acknowledgment with the pane ID that the new start
   printed.

Keep `final/` and leave the session open during these steps.

After the start of the ticket planner, do not change `final/spec.md` or `final/handoff.md`. A change needs a follow up
spec planner.

For a follow up spec planner, send the final report to `report_pane_id` with `send-pane-message.js`. Use
`{paneId, text}` and `LINE-BREAK` between lines. If the target is null, explain that it is missing and give the report
in your tab. Keep `final/` and leave the session open. A missing target or failed send leaves End pending. A follow up
spec planner starts no ticket planner.

After the send, wait for the ack of the final report.
[The ack of a final report](../planner.md#the-ack-of-a-final-report) gives its text. Accept the ack only with the own
name `ticket-planner-<milestone slug>` and a pane ID equal to `report_pane_id`. The wait has no time limit. While the
ack is missing, keep the session open and do not run End.

Before you run End, do these two steps:

1. Make sure that your tab holds no question pane.
   [Close and continue](../question-pane/question-pane.md#close-and-continue) says how to close one.
2. Follow
   [The end of the work of the spec planner](../shared/pane-proposals.md#the-end-of-the-work-of-the-spec-planner).

For spec planner 1, run End after the matching acknowledgment and the final report. For a follow up spec planner, run
End after the accepted ack of the final report. Run `tasker spec-planner end <initial name> --repo <repo key>` with the
first prompt values and the same shell quoting. It is your last tool call, because it closes the stored tab.

If End fails, report the error and keep the session open. Remove each cause that the error gives, then run End again. Do
not close another pane that is not a question pane, because it is a pane of the user. If such a pane stops End, ask the
user to close it or move it to another tab. Then run End again. Do not start or send again.

A failed write, Approve or outside link keeps `final/` and the session open. A failed configuration read, clone read or
End also keeps them open. Each error of `tasker ticket-planner start` does the same, also when you wait for the
acknowledgment. A failed report send of a follow up spec planner does the same. Report the command and error in the tab.
If a required environment value is empty, report it before you fill a template or start the milestone planner. Keep the
script permission and classifier gates. Use absolute data-root paths without changing the working folder to the data
root.

## The end of the work

The work ends at a handoff when no session will continue the work or any part of it after that handoff. Decide at each
handoff whether the work ends.

A [topic handoff](../shared/handoff.md#a-topic-handoff) moves one topic to a new session. The old session keeps its
other work. If any session will continue this work after the handoff, skip End.

Before you run End, follow
[The end of the work of the spec planner](../shared/pane-proposals.md#the-end-of-the-work-of-the-spec-planner).

If no session will continue this work after the handoff, record its end. Read `initial_name` and `repo_key` from your
first prompt. Run this command:

```sh
tasker spec-planner end <initial name> --repo <key>
```

If you record no end, the next start for the milestone stops with an error. It does not resume the spec planner. After
an end, the next start makes a new spec planner, also when the milestone has no approved spec.
[The command reference](../../../skills/tasker/references/spec-planner.md#tasker-spec-planner) gives the error.

End needs a complete handoff.
[The checks of the handoff](../../../skills/tasker/references/spec-planner.md#the-checks-of-the-handoff) gives each
part. For work that the user gives up, the user runs the command with `--force`, or a session runs it on the word of the
user. Such a forced end abandons the spec and the proposals of the spec planner. If a ticket planner runs, the user
tells it about the forced end.

After a crash, the user can resume the agent session with the agent itself. tasker does nothing for such a resume, so
the stored tab ID and pane ID can then be wrong. The end command closes the stored tab, so a resumed session in another
tab keeps its own tab open. [The role database](../code/data-root.md#the-role-database) describes these IDs.

## Milestones

Do not look up, create, or change a milestone. There is one exception for spec planner 1: its handoff command
`tasker ticket-planner start` finds or makes the milestone. Use no other command for this. A follow up spec planner
starts no ticket planner, so it has no exception.
