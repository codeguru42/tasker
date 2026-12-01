# Draft work

This page gives the shared rules for issue drafts, reviews, decisions, and posts. The initial planner, planner subagent,
and main session of an ad hoc draft follow the rules that apply to their role.

## The terms of draft work

The three kinds are the issue-draft subagent, the issue-review subagent and the issue-post subagent. A review is one
report of an issue-review subagent on one draft. A finding gives a place in the draft, the rule or fact behind it, and a
recommendation. A dismissal keeps the draft as it is for one finding and gives a one-line reason. The record file is
defined in [The record file](#the-record-file). The count of reviews is at
[The count of reviews](#the-count-of-reviews). Remaining findings are the new findings of review 3 that the planner did
not mark `later`. A repeated finding can still block a changed-match post, as
[A review of a changed match draft](../planner-subagent/planner-subagent.md#a-review-of-a-changed-match-draft) says, but
it is not a new remaining finding and creates no new question.

## The starter of an issue subagent

A planner subagent and a Claude planner session start the three issue-subagent kinds. The main session of an ad hoc
draft starts the issue-draft and issue-review subagents. The ad hoc post subagent posts a reviewed ad hoc draft. The
orchestrator also starts one issue-post subagent for a pane-approved blocked-by link after the planner subagent returns
the reviewed link and its reason, as
[The result](../planner-subagent/planner-subagent.md#a-request-from-a-question-pane) says. It passes the issue keys,
link reason, and approval and source facts from the relay. Each starter follows the procedure below. A task subagent,
question session and write subagent start none.

The main session of an ad hoc draft starts the ad hoc post subagent for a reviewed draft. This actor is not an
issue-post subagent. [The post of a draft](#the-post-of-a-draft) gives its post procedure.

An issue-post subagent writes each issue and blocked-by link for a planner session or planner subagent. It also posts
each approved comment for a planner subagent and adds an approved pane link when the orchestrator starts it for that
link. The planner subagent writes nothing to GitHub. A planner session follows its own comment procedure and posts its
approved comment itself. The main session of an ad hoc draft gives its approved comment to its regular subagent. The
actors and approval rule are in [Decisions on a draft](#decisions-on-a-draft). The row of the planner subagent in
[the permission table](../orchestrator/permissions.md#the-table) gives it no `gh` write.

The reason: among the three issue-subagent kinds, only an issue-post subagent writes to GitHub, as
[The bans of a subagent](../issue-subagents.md#the-bans-of-a-subagent) says.

The list of the planner subagent in [allowed-commands.md](../orchestrator/allowed-commands.md#the-planner-subagent)
gives the commands that it can run.

## The draft file and the subagent name

A draft file name has at most 24 characters. It contains lowercase letters, digits and `-`. An issue subagent name has
the form `<planner name>-<kind>-<file>-<count>`. The Agent tool name has at most 64 characters. If the Agent tool
refuses a name, the starter shortens the draft file part and starts the subagent again. A shorter file part cannot fix
`/` or `#` in a planner name.

For each new planner-subagent draft, use the folder in the planner subagent's prompt. The orchestrator supplies
persistent `drafts/` during normal operation and the old folder while the bar in
[The orchestrator folder](limits.md#the-orchestrator-folder) holds. Put the draft, report, record and body files beside
each other. An existing draft keeps its path when it gets a revision or an answer.

For an ad hoc draft, use a prefix of at most 12 lowercase letters, digits and hyphens. From `<owner>/<repo>#<number>`,
use `adhoc-<number>`. From another own name, choose `adhoc-<word>`. Use that prefix as the slug and the name prefix
where the ad hoc procedure needs them. Use `/tmp/tasker/<slug>/drafts/<file>.md` for the draft. The ad hoc planner and
the main session with no role use this folder. Other planner-session drafts use the session slug. The planner subagent
that works on an ad hoc draft keeps its supplied folder.

## The rules before a draft and a post

Before a draft and before a post, the planner follows these rules. In this section, the planner includes a planner
subagent.

- Choose the milestone of an issue under [The milestone of an issue](../issue-subagents.md#the-milestone-of-an-issue).
- Decide the scope of a ticket under [The scope of a ticket](../issue-subagents.md#the-scope-of-a-ticket). Also follow
  [Core features first](working-with-the-user.md#core-features-first), including its rules beyond an edge case,
  [Fix the root cause](working-with-the-user.md#fix-the-root-cause) and
  [Simplify over special rules](working-with-the-user.md#simplify-over-special-rules). The tools of the planner follow
  [The tools of a session](working-with-the-user.md#the-tools-of-a-session).
- Decide each blocked-by link under [The blocked-by links](../issue-subagents.md#the-blocked-by-links). The commands of
  a link are in [The blocked-by links](issues.md#the-blocked-by-links) of issues.md. The table of the needs and the
  likely files gives the candidates. The rules of issue-subagents.md decide the real need, the case of one file, the
  exceptions and the reason of each link. A planner subagent gives each link and its reason in its result. A planner
  session gives them in its chat.
- Read the project board only with [The reads of the project board](issues.md#the-reads-of-the-project-board).
- If the user states a lasting design fact or rule, the planner puts it in a doc of the repo. This doc change follows
  [the tracked-change rule](rules.md#changes). The change goes in the plan of a ticket in progress, before
  `tasker approve` when possible. It can also go in the body of a ticket that has not started, or in a new issue. A
  planner subagent gives the fact in its result.
- The work on this repo must continue on any machine. Each new lasting preference of the user about how to work goes to
  a doc of the repo: in the plan of a ticket in progress, before `tasker approve` when possible; in the body of a ticket
  that has not started; or in a new issue. No rule, fact or preference goes to memory, as
  [the memory rule](rules.md#docs) says.
- A user decision that ends soon and makes an exception to a rule is a short exception. Keep it in the message to the
  user, the user's words or the open issue it concerns. A handoff file carries it while it still applies, as
  [the short-exception rule](rules.md#docs) says. This rule applies to facts, rules and preferences that would otherwise
  go in a doc.

## The order of the work on a draft

For one draft, the starter and planner do these steps:

1. Start an issue-draft subagent. It writes the draft file and its report. If it cannot read the open issue for a change
   with no start hash, follow [A change of an open issue](../issue-draft.md#a-change-of-an-open-issue). The subagent
   reports the read error. The starter gives the report through its role's result or chat and stops before review or
   post.
2. Start an issue-review subagent for the draft. The issue-review subagent does step 1 of
   [the doc-read rule](doc-reads.md#the-doc-read-rule) itself, as [The read rule](../issue-subagents.md#the-read-rule)
   says. So the planner subagent runs no `git fetch origin` before this start.
3. The planner or its record subagent judges each finding under [The new-finding rule](#the-new-finding-rule), then
   updates the record file. For an ad hoc draft, the main session delegates this step to a regular subagent under
   [The record file](#the-record-file).
4. Follow [The count of reviews](#the-count-of-reviews) for the next step: approval, another issue-draft subagent with
   the findings, or a question for the user.
5. After approval of an issue draft, the planner starts an issue-post subagent. The main session of an ad hoc draft
   starts its ad hoc post subagent. A comment draft waits for exact-text user approval under
   [Decisions on a draft](#decisions-on-a-draft). A new planner subagent that handles that answer starts an issue-post
   subagent with `APPROVAL` and `APPROVED_TEXT`, as [The prompt of an issue subagent](#the-prompt-of-an-issue-subagent)
   says.

For one draft, at most one issue subagent runs at a time. The next issue subagent starts after the current one reports.
Each step reads the draft file that the step before it wrote. For a part cover of a waiting match draft, the issue-draft
subagent edits that same file before the next review reads it.

Before a planner subagent starts an issue-post subagent, it decides each blocked-by link. It uses its table of the needs
and likely files to find links between drafts that are not posted yet.

For an ordinary post, the planner subagent starts no issue-post subagent for a draft that is not approved or that waits
for a decision of the user. A qualifying changed match can use its own post path while a question about remaining
findings is still open. The planner subagent's guide gives the conditions for that path. Other required decisions and
write checks still apply.

## The count of reviews

A draft gets at most three reported reviews. The first report is review 1. A retry for the same review adds no count.

A review with no new finding approves the draft. After review 3, an answer from the user to post the draft as it stands
also approves the current text. That text can proceed without another review when the other required decisions and write
checks are clear. A settled answer never approves a draft. A settled answer that leaves the draft unchanged only removes
its own reason for the wait. A draft of a comment also needs the user's exact-text approval.

A new finding in review 1 or 2 starts a new issue-draft subagent with the findings. The next review follows its report.
This also holds when the issue-draft subagent dismisses every finding and changes nothing.

After review 3 with a new finding, before asking a question about remaining findings, the planner judges each finding
under [The findings and the edge cases](../issue-draft.md#the-findings-and-the-edge-cases). It marks an edge case
outside the security-gap and core-path-bug exceptions as `later`, records it in the edge-case list, and includes that
list with reports that give dismissed findings. A finding marked `later` stays out of the user question. A visible
change outside the main use does not become a question for that reason alone. For an ordinary draft, the planner applies
the no-new-finding approval rule after it marks findings `later`. A review whose only findings the planner marks `later`
approves the draft. The planner asks no question in that case. If actionable findings remain, the planner asks one
question about them. The initial planner and the ad hoc planner ask it in chat, and they show each finding that they
dismissed with its reason and the list of the edge cases marked `later` along with the question. A planner subagent
gives the same facts in its result. The question gives the draft summary and full path. For each finding, it gives the
place, the rule or fact, and the reviewer's recommendation. It gives the choices to post the draft as it stands, change
it, or drop it, with the planner's recommendation and the cost of each choice. The planner starts no issue-draft or
issue-post subagent for the draft until the user answers. The answer to post as it stands approves the current text and
starts no new review. Change it starts a new issue-draft subagent and review cycle. Drop it ends the draft and makes its
other questions moot. A settled answer can clear its own reason for waiting but cannot answer this question. A changed
match draft follows
[A review of a changed match draft](../planner-subagent/planner-subagent.md#a-review-of-a-changed-match-draft).

The count starts at 1 again after a revision from a user answer or a settled answer, when a duplicate becomes an edit of
an open issue, when a changed start hash makes the draft start again, when a match draft changes for an item with a
match, when an issue-post subagent reports a consistency finding, or when an issue-draft subagent recreates a missing
draft file. The planner records `Count starts again: <reason>` in the record file. For an ad hoc draft, the main session
passes the reason to the delegated record subagent. That subagent writes the line and keeps the earlier entries, and the
main session continues from its report. Earlier findings and dismissals stay in that file. The start hash stays with the
draft until the existing post or changed-hash rules discard it; see [A change after a report](#a-change-after-a-report).

## A change after a report

A change that arrives while an issue subagent runs waits for its report. Each revision starts a new issue-draft subagent
and review cycle. Carry the start hash through each draft revision. If the pre-write read finds a changed hash, skip
that write, discard the old hash, and start the draft again from the fresh issue title and body. The new draft starts a
new review count; earlier findings and dismissals stay in the record file. After the post of the change, the planner
drops the start hash. The issue-in-flight case follows the scope and task rules. A closed issue follows
[A closed issue](#a-closed-issue). A failed read holds the write. A skipped write for another reason reports that reason
and follows the result for that case. After a failed comparison following a write, follow the recovery in
[Before a post](issues.md#before-a-post). The review count otherwise follows
[The count of reviews](#the-count-of-reviews).

The issue-draft subagent changes the draft or dismisses each finding of its prompt with a one-line reason, as
[The findings and the edge cases](../issue-draft.md#the-findings-and-the-edge-cases) says. Its result through
`SubagentHandback` gives each dismissal with its reason. The planner records each dismissal under
[The record file](#the-record-file).

## The new-finding rule

A finding is not new in two cases. An earlier review of the same draft reported it. Or the planner or an issue-draft
subagent of the same draft dismissed it earlier, with a reason. Each other finding is new.

The planner that handles the draft judges whether two findings are the same. This judgment is open on purpose. For an ad
hoc draft, the main session delegates this judgment to the regular subagent that handles the record file. An
issue-review subagent writes no file, as
[The bans of an issue-review subagent](../issue-review.md#the-bans-of-an-issue-review-subagent) says. Its report comes
to the starter through `SubagentHandback`; the ad hoc record subagent uses that report and the earlier record to judge
the findings. An issue-review subagent does not judge whether a finding is new, and its prompt gives no earlier finding.

After a revision, each earlier review and dismissal stays in the record file. The planner, or the ad hoc record
subagent, uses that record when judging later findings. The reason: the user already saw each dismissal in the planner's
result.

## The record file

The planner subagent and planner session keep a record of each finding of each review. The main session of an ad hoc
draft delegates the record step to a regular subagent of the main session. It gives that subagent the review report,
draft path, and any issue-draft report with dismissals that are not yet recorded. The subagent reads the earlier record,
applies [The new-finding rule](#the-new-finding-rule), writes the updated record and returns the result to the main
session. The record includes each dismissal with its reason, including each dismissal in the result of an issue-draft
subagent. The record file is next to the draft file, in the folder of the prompt or in the old folder.

The name is `<file>.findings.md` next to the draft file `<file>.md`. The name of a record file is never the name of a
draft file. The reason: a draft file name has only lowercase letters, digits and `-`, as
[The draft file and the subagent name](#the-draft-file-and-the-subagent-name) says. So no draft file name holds a `.`
before `.md`.

The record file has one Markdown list item for each finding. Each item gives these facts:

- The number of the review.
- The place in the draft.
- The text of the finding.
- The judgment: `new`, `not new: <earlier item>` or `dismissed by <actor>: <one-line reason>`.

A line `Count starts again: <reason>` marks a start again of the count. The earlier items stay.

The planner subagent and planner session read the record file before their first judgment of a finding. Examples are a
planner subagent handling a user answer or late report. For an ad hoc draft, the regular record subagent reads it before
judging the findings in the report. Before the first review of a draft, a missing record file counts as an empty record,
not as a failed read. A failed read of an existing record stops judgment of new findings.

The reason: a new planner subagent starts with no context of an earlier planner subagent, as
[The start](../planner-subagent/planner-subagent.md#the-start) says. A new issue-draft subagent starts without its
starter's context because its Agent start is not a `fork`, as
[The start of an issue subagent](#the-start-of-an-issue-subagent) says.

If a read or a write of the record file fails, [the failure rule](limits.md#the-failure-rule) applies. The planner
subagent, planner session or main session of an ad hoc draft stops work on that draft and starts no further review or
post for it. The planner subagent gives the failure in its result, the planner session reports it in chat, and the ad
hoc record subagent returns the command, path and error to the main session, which reports the failure to the user. The
draft waits for the user's decision.

## A failed call on a file of a draft

A call on a file of a draft can fail or get a denial. The files are the draft file, the report file, the record file and
the body file. The result of each issue subagent gives the command, the path and the error. After a denial, the result
keeps the exact call and the exact text of [the tool-block rule](tasker-commands.md#the-tool-block-rule). For an
issue-draft, issue-review or issue-post subagent, the result also gives the failed step, purpose, kind and draft or link
context. The starter follows
[the same-kind reply route](tasker-commands.md#the-same-kind-reply-route-for-an-issue-subagent-denial) for the user's
answer and any replacement start.

After an ordinary failed call, the planner stops work on that draft and starts no other subagent for it. After a denied
call by one of the three issue subagents, the starter waits for the user's decision and follows the same-kind reply
route. The planner subagent gives the report in its result, the planner session gives it in chat, and the main session
of an ad hoc draft gives the report for its issue-draft or issue-review subagent to the user through its existing answer
route. A failed call on a file of `drafts/` also starts the bar of
[the orchestrator folder](limits.md#the-orchestrator-folder), when it reaches the orchestrator.

Two cases are exceptions. A missing draft file follows [A missing draft file](../issue-draft.md#a-missing-draft-file)
for an issue-draft subagent and [A missing draft file](../issue-post.md#a-missing-draft-file) for an issue-post
subagent. A failed size count follows its own rule in [issue-draft.md](../issue-draft.md) and
[issue-post.md](../issue-post.md), and starts no bar.

## The start of an issue subagent

The planner subagent and the planner session start each subagent with the Agent tool. The type is not `fork`, because a
fork gets the context of its parent.

The type holds the tools of the kind: the Write tool for an issue-draft subagent and an issue-post subagent, and Bash
and the Read tool for each kind. Step 2 of [the doc-read rule](doc-reads.md#the-doc-read-rule) reads each doc with the
Read tool. The type is `general-purpose`. On 2026-11-19, with Claude Code 2.1.329, the list of the subagent types gave
"Tools: \*" for `general-purpose`.

The starter gives each issue subagent a name with the Agent tool's `name` option. Each name has at most 64 characters.
Its form is `<planner name>-<kind>-<file>-<count>`. `<kind>` is `draft`, `review` or `post`. `<file>` is the draft file
name without `.md`. `<count>` counts starts of that kind for that draft, from 1. The planner subagent keeps names new
within its orchestrator session, except for the compaction limit in its role guide.

With a count below 100, a name has at most 47 characters. A planner subagent name has at most 12 characters, as
[The name](../planner-subagent/planner-subagent.md#the-name) says. A draft file name has at most 24 characters, as
[The draft file and the subagent name](#the-draft-file-and-the-subagent-name) says.

Before each issue-subagent start, the starter takes the raw model entry for its kind. The orchestrator gives the planner
subagent the raw `sessions.models.issue-draft`, `sessions.models.issue-review` and `sessions.models.issue-post` entries,
or `none`. At child start, the planner subagent takes the raw entry, maps its model under
[The Agent model map](#the-agent-model-map), and passes effort separately. For example, `claude-opus-5-5` and `high`
give `opus` and `high`. An absent entry supplies neither value. An unmapped entry can still supply effort.

The starter follows [The order of the work on a draft](#the-order-of-the-work-on-a-draft) for the limit of one active
issue subagent per draft.

## The prompt of an issue subagent

Each prompt gives these facts:

1. The paths listed by [The read rule](../issue-subagents.md#the-read-rule). For issue-draft and issue-review, this
   includes [issue-text.md](../issue-text.md). For issue-post, it does not.
2. The path of the draft file, in the folder of the prompt.
3. The name of the subagent.
4. The ask for the result through `SubagentHandback`.
5. The facts of a start prompt, as [The start prompts](doc-reads.md#the-start-prompts) says.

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
  record file, and the issue-draft subagent does not judge whether a finding is new. In the changed-match route, the
  prompt gives every finding from the current review that the issue-draft subagent must address, including a repeated
  finding.
- The simple-english skill, for the self-check of the document of its kind.

The prompt of an issue-review subagent also gives the source of the draft word for word. For a comment, it also gives
the repo key, the issue key and the kind of the draft, in the placeholders `DRAFT_KIND`, `REPO_KEY` and `ISSUE_KEY`. It
gives no opinion of the planner subagent about the draft, no earlier finding and no dismissal.

The prompt of an issue-post subagent also gives these facts:

- The repo key and the kind of the post. The kind is a new issue, a new title or body of an open issue, the end of the
  post of an existing issue, or a comment.
- For a new issue, its milestone and each label.
- For a change of an open issue, the issue key and the start hash.
- Each blocked-by link of the draft, with the blocked issue, the blocker and the reason.
- For the end of the post of an existing issue, the key of that issue.
- For a comment post, the prompt also gives the issue key, the approval of the user and the approved text, in the
  placeholders `APPROVAL` and `APPROVED_TEXT`. The milestone, the labels and the links are `none`.

The words of these prompts stand in three files: [`issue-draft.md`](../../../prompt-templates/planner/issue-draft.md),
[`issue-review.md`](../../../prompt-templates/planner/issue-review.md) and
[`issue-post.md`](../../../prompt-templates/planner/issue-post.md), in `prompt-templates/planner/`. The planner subagent
reads each file as [the doc-read rule](doc-reads.md#the-doc-read-rule) says, and fills each placeholder. The placeholder
`RULE_DOCS` holds the paths of item 1. A template file is not a rule document. For a comment, the key goes in the issue
key. For `REVIEW_BANS`, the starter puts the full text of
[The bans of an issue-review subagent](../issue-review.md#the-bans-of-an-issue-review-subagent), word for word, after
its heading line and up to the next heading. An absent fact has the value `none`.

The raw entries or `none` go in the planner subagent prompt. The mapped model and effort go in the Agent call, not in
the issue-subagent prompt.

## The wait for an issue subagent

The planner session and planner subagent start the three issue-subagent kinds. The main session of an ad hoc draft
starts issue-draft and issue-review subagents, as [The wait for a report](#the-wait-for-a-report) defines a starter.
Each judges the end by the kinds of notification in that section. If an issue subagent ends with no report, including a
refused Agent call, the starter follows [the failure rule](limits.md#the-failure-rule) and retries once with the same
kind and step. If the retry also ends with no report, the draft waits. The planner subagent posts nothing and gives the
kind and step in its result. The planner session gives the kind, step and full draft path in chat. The main session of
an ad hoc draft tells the user which kind and step failed and gives the full draft path. A starter ends its turn during
the wait under [The wait for a report](#the-wait-for-a-report).

After a possible post ends without a report, the starter retries the same post step once. The issue-post subagent or ad
hoc post subagent that writes the retry runs the existing duplicate search. If the search finds the same body as the
draft, the starter treats it as the first post, keeps the draft, and has the appropriate writer run only the existing
completion step for that issue's comparison and links. For a planner post, that step uses an issue-post subagent. For an
ad hoc draft, the main session uses its ad hoc post subagent. The planner session reports the result in chat. The
planner subagent reports it in its result. The main session of an ad hoc draft reports it to the user. If the comparison
fails, follow [The post of a draft](#the-post-of-a-draft).

A second issue-post subagent runs the duplicate search before its post, as [issue-post.md](../issue-post.md) says. For
an ordinary duplicate match, it posts nothing, and its result follows item 2 of
[The result of an issue-post subagent](../issue-post.md#the-result-of-an-issue-post-subagent).

For a match of a comment post, the planner subagent gives the match in its own result, with the `url` that the
issue-post subagent gave. It starts no new comment post, because the same comment is already on the issue.

An extra report is a report of the first issue-review subagent of a review after the start of the second one. Its
findings join that review, and they add no review to the count. An extra report can come after the judgment of the
findings of its review. Its findings then go to the next judgment of the draft, with the findings of the next review. If
no next review of the draft runs, the planner subagent judges its findings before its result.

## The wait for a report

In this subsection, the starter is the planner session, the planner subagent, the main session of an ad hoc draft, or
the orchestrator for a planner subagent. The agent is the subagent that the starter started with the Agent tool. A
harness notification is a `<task-notification>` block that Claude Code sends to the starter of an agent. Among other
fields, it has the fields `<task-id>`, `<status>`, `<summary>`, `<note>` and `<result>`. The `<task-id>` of the harness
notification of an agent is the agent id that the Agent tool gave at the start.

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
of the agent, and its last record does not show an end. The result of the Agent tool also says not to read the file. On
2026-11-04, a subagent of planner-m16 read the transcript of a subagent that it started, 16 seconds after the start. It
took the last record, an API request, as an end, and handed back with no report. The started subagent reported about 5
minutes after its start.

After the starter starts an agent, it does these steps:

1. Keep the agent id and the name of the agent.
2. If the starter has no other step to do while the agent runs, end the turn with no other tool call.
3. If the report of the agent arrives, use it. If a wait notification arrives, end the turn again. If an end
   notification arrives with no report, follow [The wait for an issue subagent](#the-wait-for-an-issue-subagent) for an
   issue subagent. The planner subagent's guide gives its end and late-report steps.

The starter starts no background `sleep` for the wait, and it reads no clock. The wait has no time limit. The harness
starts the starter again with the report and with each harness notification.

On 2026-11-04, planner-m16-ticket-pi-extensions-1 ended its turn while the subagents that it started ran, and it got
each report.

## The state of the user in draft work

An issue-review subagent reports a measure that changes the user's state as a finding with its exact command. The
issue-draft subagent makes a needed measure an open question. The planner session asks in chat. The planner subagent
returns the question in its result. Both give the exact command and its undo step. The starter follows the complete
[state-of-the-user rule](../task-subagent/plan-review.md#the-state-of-the-user).

If the user approves the measure, the starter gives a new issue-draft subagent the draft file, approved command and undo
step word for word. That issue-draft subagent runs them under
[The state of the user](../task-subagent/plan-review.md#the-state-of-the-user). It adds the measured result to the
draft, then the draft goes through review. If the measure fails, the issue-draft subagent ends after the failed run. The
planner reports the state that stays: a planner session in its chat, and a planner subagent in its result.

If the user supplies a result, a new issue-draft subagent uses that result and the draft goes through review. If the
user declines the measure, the draft keeps the words that no one tested the fact, and the measure is no longer an open
question. The accepted-with-no-change rule of [Decisions on a draft](#decisions-on-a-draft) then applies. The other
approval and write gates stay. If the user rejects or drops the draft, the planner drops it. A delegated decision never
supplies approval for the command or its undo step.

## Decisions on a draft

The planner asks the user before a post for each open decision that this section names. These are the decisions:

- A new feature or a change to behavior that a user sees, including output text and exit codes. This decision is not
  needed when a user request or an approved milestone description already asks for the change. A relay of the user's
  words keeps that request. An unsolicited lesson or proposed issue does not.
- A choice between two or more designs with a real cost. A choice about how to implement a document change stays with
  the ticket plan. For a planner subagent, a rule in the docs or a fact in code on `origin/main` that fully selects a
  design settles the choice under [A settled question](../planner-subagent/planner-subagent.md#a-settled-question).
- A change to the scope of an issue in flight.
- A security gap.
- A measure that changes the state of the user, under
  [The state of the user](../task-subagent/plan-review.md#the-state-of-the-user).
- A finding of one of these kinds that remains open after review.
- A comment on an issue. The user approves the exact text. The issue-post subagent posts only that text word for word.

The actor depends on the planner. A planner session posts its own approved comment. A planner subagent returns the exact
comment text for user approval; a new planner subagent handles the answer and starts an issue-post subagent with the
approved text. The main session of an ad hoc draft gives the approved comment to its regular subagent. If review changes
text the user approved, the planner gets fresh approval of the revised text before posting it.

An edge case marked "later" is not a question. A settled answer can drop a draft only when a doc rule or code fact fully
covers the whole change of that draft. A settled answer never supplies approval that only the user can give. A delegated
choice does not approve a response to a security gap, a measure that changes the user's state, exact comment text, or a
change of scope. Those choices remain with the user.

The planner waits for each required answer before an ordinary post. The changed-match path has the limited exception
above. A rejection or drop ends the draft, including a partial answer that rejects or drops it. An answer that accepts
the draft as written lets the planner continue after all review gates pass. An answer that changes the draft starts a
new issue-draft subagent and review cycle. If the user delegates a choice that does not require the user's own decision,
the planner decides that question and follows the same revision or acceptance rules. The planner continues work on other
drafts while one draft waits.

## The post of a draft

After review and decision gates pass, the issue-post subagent writes an issue or its blocked-by links for a planner
session or planner subagent. The planner gives it the draft, source, dismissed findings, blocked-by links and reasons.
The ad hoc post subagent writes a reviewed ad hoc draft. Before any post, the writer follows
[Before a post](issues.md#before-a-post) and [The reads before the write](issues.md#the-reads-before-the-write).

For a blocked-by addition approved in a question pane, the planner subagent reviews the link through its issue-draft and
issue-review loop, then returns the reviewed link and reason. The orchestrator starts the issue-post subagent after the
review and the pane approval cover the link. The issue-post subagent applies the checks for a blocked-by link in
[Before a post](issues.md#before-a-post), [The reads before the write](issues.md#the-reads-before-the-write), and
[The blocked-by links](issues.md#the-blocked-by-links). The relay supplies the issue keys and approval and source facts.
This route uses no new prompt form. A changed comment needs fresh approval of its exact text.

If an issue-post subagent ended without a report after a possible post, follow
[The wait for an issue subagent](#the-wait-for-an-issue-subagent) before handling an ordinary duplicate.

If a comparison of a match fails, including because a duplicate match body cannot be read, the planner posts nothing,
holds the draft for the user, and starts no edit or follow-up from that search hit. The planner session reports the hold
in chat, the planner subagent reports it in its result, and the main session of an ad hoc draft reports it to the user.
This rule applies before the ordinary open-issue and closed-issue routes below.

If the duplicate search finds an open issue that covers the draft, the planner prepares a draft to change that issue,
then runs the review and decision gates again. If it finds a closed issue, compare the draft with the work that landed
under [A closed issue](#a-closed-issue). If a comment already exists, do not post a second copy.

## A report of a post or drop

After a post or drop, the responsible planner reports the result, source, dismissed findings and reasons, blocked-by
links and reasons, edge cases, and outside-tool fact tests. A planner subagent gives these facts in its result. The
planner session reports in its chat.

## Wrong text of an open issue

Wrong text is a wrong fact, rule or requirement in an issue body when the planner knows the right fact. In this section,
the planner includes a planner subagent. An open issue has no active task when `tasker status` lists no task for its
full key. Without an option, that command lists only tasks that are not `finished` or `cancelled`.

When the issue is open, `tasker status` shows no active task for its full key, the planner knows the right fact, and the
planner does not know that the work landed, the planner drafts a body edit. It follows
[The order of the work on a draft](#the-order-of-the-work-on-a-draft), then posts the reviewed body under
[The post of a draft](#the-post-of-a-draft). It adds no comment. A blocked-by link does not change this rule.

If `tasker status` lists an active task, the issue is in flight. The planner makes no body change and tells the user. If
the reads show that the issue closed, the planner follows [A closed issue](#a-closed-issue). If the planner knows that
the work landed, it writes a follow-up issue instead of editing the body, even if the issue still appears open. An open
issue with a finished or cancelled task can look like one with no task. The planner uses any known landed state and
otherwise applies the no-active-task rule.

The writer runs the start-hash and pre-write reads right before its write: the issue-post subagent for either planner
role, and the ad hoc post subagent for a main session with no role. If a read fails, the write does not run. The planner
tells the user, and a failed read never counts as "no task". If a task starts or the issue closes before the reads, the
planner follows that state. A task can still start between the last read and the write. The pre-write rule accepts this
race. A changed start hash skips the write under [Before a post](issues.md#before-a-post).

The planner decides whether text is wrong or states a new requirement. A new requirement follows the usual rules for a
change of an open issue. A new design fact or rule of the user follows the design-fact rule of
[The rules before a draft and a post](#the-rules-before-a-draft-and-a-post).

On 2026-11-22, the user said, word for word: "edit the body of 10123 since no task has started it yet and it is
currently blocked." In this quote, "10123" names #1023. The same day, the user confirmed with "yes" a proposal with this
rule: "when an open issue with wrong text has no task in `tasker status`, a planner changes its body with its review
loops and posts the reviewed body, and does not add a comment." The user accepted two guesses about the quote, and they
stay guesses:

- Guess 1: the words give a general rule for each open issue, not a choice for #1023 only.
- Guess 2: the condition is "no task exists for the issue", and "it is currently blocked" gives a reason for the case of
  #1023, not a second condition.

## A recurrence comment

This section gives the part of a planner subagent in [A recurrence](issues.md#a-recurrence). The common comment actors
and approval rule are in [Decisions on a draft](#decisions-on-a-draft). An issue-draft subagent drafts the comment with
the ticket, the date and the facts of the new case. An issue-review subagent reviews it. The planner subagent returns
the exact text for approval, with one recommendation and its reason: no change, a priority, another milestone or new
blocked-by links. The recommendation alone authorizes no write. After approval, a new planner subagent starts an
issue-post subagent with the approved text word for word, as [A comment post](../issue-post.md#a-comment-post) says. If
review changes text that the user approved, the planner subagent returns the revised text for fresh approval. The
planner subagent makes no metadata change, so a priority or milestone change stays a report. An approved blocked-by link
goes to an issue-post subagent in the same post round, under the checks for a link. If a question pane approved and
review passed the link, the orchestrator starts that issue-post subagent, as
[A request from a question pane](../planner-subagent/planner-subagent.md#a-request-from-a-question-pane) says.

## A closed issue

Compare a closed match with the work that landed. If the landed work fully covers the draft, drop the duplicate and
report the match. If the draft asks for more than the landed work, prepare a follow-up issue that names the closed
issue, apply the normal review and decision gates, then post it when ready. If the planner cannot tell which case
applies, it asks through its normal channel and holds the post. A planner session asks in chat. A planner subagent gives
the question in its result.

When work has landed and needs a change, write a follow-up issue that names the issue. Do not edit its body, even if the
tracker still shows it as open. Apply the normal review and decision gates before posting the follow-up.

When the closed issue's landed work is right but its text is wrong, the planner drafts a correction comment under
[Decisions on a draft](#decisions-on-a-draft). The comment names the wrong text and gives the right fact under
[the shared rules for issue and comment text](../issue-text.md). A planner session drafts the comment itself, shows the
exact text to the user, receives exact-text approval, then posts that text itself. For a planner subagent, an
issue-draft subagent drafts it and an issue-review subagent reviews it. The planner subagent returns the exact reviewed
text for approval to the orchestrator. A new planner subagent handles the answer and starts an issue-post subagent with
`APPROVAL` and verbatim `APPROVED_TEXT`. The issue-post subagent posts no text that differs from the approved text. A
main session with no role shows the correction comment for exact-text approval, then delegates the approved comment to a
regular subagent under [The tools of a session](working-with-the-user.md#the-tools-of-a-session). That subagent follows
[Before a post](issues.md#before-a-post) and reports to the main session. A reviewed ad hoc issue draft uses the
separate ad hoc post subagent.

On #160, the Summary still named the latest review after the user removed the review from the requirements, and a
comment recorded the fix.

## The Agent model map

On 2026-11-19, with Claude Code 2.1.329, the parameter `model` of the Agent tool accepted only `sonnet`, `opus`, `haiku`
and `fable`. If the `model` of the entry is one of these values, pass that value as the `model`.

For each other value, first drop a suffix `[1m]`. Then map the value to a family word:

- `claude-opus-*` gives `opus`.
- `claude-sonnet-*` gives `sonnet`.
- `claude-haiku-*` gives `haiku`.

If no entry matches, pass no `model`. Pass the configured effort separately, even when no model matches. For example,
`{ "model": "claude-opus-5-5", "effort": "high" }` gives `model: "opus"` and `effort: "high"`. A family word can name
another version than the full id. No one measured which version the Agent tool selects.
