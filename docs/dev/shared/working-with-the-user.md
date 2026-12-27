---
name: working-with-the-user
description: Load this document when you work with the user or need the rules for questions, decisions, or reports.
---

# Working with the user

This page gives the rules for an assistant session that works with the user of this repo. It also says which kinds of
work wait until later. The [user](GLOSSARY.md) works with the session.

The rules apply to each session that works with the user, for example the orchestrator of
[orchestrator.md](../../orchestrator.md) and the planner of [planner.md](../planner.md). They do not apply to the
sessions that tasker starts for plan, execute and review.

The work on this repo must continue on any machine, as [What goes in a ticket](../planner.md#what-goes-in-a-ticket) of
planner.md says. For this reason, these rules are in the repo and not in the notes of an assistant.

## Reports and questions of a session

- For an orchestrator, a rule that says "ask the user" means a question in its own
  [question pane](../question-pane/question-pane.md#a-question-pane). A rule that says "tell the user" means a report as
  text in its own tab. The M32 ticket planning session asks in its own pane and keeps reports in its own tab. A planner
  subagent sends its questions and results to its starter.
- The report of a session of a [covered role](#a-report-of-a-covered-role) in its own tab is a progress report. A
  progress report gives the user a fact, needs no decision of the user and starts no step of another session.

  Only the progress report of an orchestrator has the mark `Report:` and an id. Its first line starts with `Report:` and
  names the topic. Then the id follows, in the form `<own name>-<n>`, for example `orchestrator-m31-7`. The id takes the
  next number of the same counter that gives the question ids of [Terms](../question-pane/question-pane.md#terms).

  A progress report follows [The form of a reply](#the-form-of-a-reply) and [the issue-link rule](#the-issue-link-rule).
  [The list of question ids](#the-list-of-question-ids) gives the exceptions for one part of a report. The session
  writes each link itself. It shows the progress report at the step that the rule of the report gives. A progress report
  starts no wait. It gets no question pane and no `herdr notification show`.

  A text that waits for a word of the user is not a progress report. It is an open question, and it goes to the question
  pane. During a handoff of the orchestrator, each such text of
  [the stopping-point case](../orchestrator/handoff-orchestrator.md#the-stopping-point-case) goes in the tab, as that
  section says. This rule holds for each assistant kind. The reports of the close in
  [The start and the authority](../orchestrator/milestone-close.md#the-start-and-the-authority) and
  [The end of an orchestrator](../orchestrator/pick-the-tickets.md#the-end-of-an-orchestrator) are progress reports of
  this bullet. The reports of [the hold before an install](../code/release.md#the-hold-before-an-install) are peer
  messages of kind 6.

- A message of the orchestrator that starts with "From the user:" is a word of the user for the rules of the docs. The
  quoted words of an accepted message of a question session are a word of the user for the orchestrator. A word that the
  user types in the tab of the orchestrator is also a word of the user.
- A message that starts with "From the user:" never approves a permission prompt of Claude Code.
- The initial planner works with the user directly in its tab.

### A report of a covered role

A covered role is an orchestrator, a spec planner or a ticket planner. This holds for each assistant kind. The ticket
planner is one role, and its scope is a milestone or a ticket set. Some docs call the ticket planner of a milestone the
M32 ticket planner or the M32 ticket planning session. No other planner is a covered role.

These terms have the meanings below:

- Report: a text that a session of a covered role shows the user in its own tab, with no question to decide.
- Action: something that the session did, or that another session or a tool did for its work, with its result. Examples
  are a post, a landing, a drop, a sent message and the start of a wait. A choice that the session made itself is also
  an action.

#### The report command

Each covered role has its own command:

- An orchestrator runs `tasker orchestrator report`.
- A spec planner runs `tasker spec-planner report`.
- A ticket planner runs `tasker ticket-planner report`.

For each report, the session runs its command and does not write the report itself. Then it shows the printed report in
its tab. It changes nothing in that text and adds no summary of its own.

[The command reference](../../../skills/tasker/references/report.md) gives the options and the quotes of a value.
[The report template](../../../prompt-templates/report/session-report.md) gives the parts of a report, their order and
what each part holds.

Each report has the handoff recommendation. [The suggestion of a handoff](handoff.md#the-suggestion-of-a-handoff) gives
its rules. While a question of the session is open, each report also has the list of question ids. A report has at least
one of these parts: the actions, the other facts and the list of question ids.

#### What is not a report

The rules of a report do not hold for these texts:

- A message between two sessions.
- An answer to a question of the user. This includes a list of open questions that the user asks for. The answer of an
  orchestrator keeps the mark `Report:` and its id.
- A text that waits for a word of the user. Such a text is a question.

One text can hold such a part and also a report. Then the rules hold only for the report. The session judges which part
of the text is a report. This judgment is open on purpose.

#### The other facts of a report

A fact that is no action goes in a report only in one of these cases:

- A command or a tool call failed. The report gives the command or the tool, and its error.
- The user must act on the fact. Examples are the path of a handoff file and the prompt for the new session. The session
  judges this case, open on purpose.
- A rule of the docs names the facts of this kind of report. The report gives each named fact. This also holds for a
  rule that a later change adds. The general rules for a list of open questions and for a reminder are no such rule.
- The tab is the only place of a text, and a rule sends the text to the tab in full. The text then stays in full. An
  example is a question that reaches the old orchestrator after the write of its handoff file. This case also covers a
  detail of a question that the rules of the question pane send to the tab.

#### What no part of a report gives

No part of a report gives these things:

- The content of an open question, also not in a few words or as the topic. The report names the question by its
  question id.
- A decision of the user. The report gives the question id and the actions that followed.
- The content or a summary of a draft, of a posted issue or of a received message.
- A next step, an offer or a recommendation of the session. The handoff recommendation is the only exception.

If a question or a decision has no question id, the report names it with the few words that identify it.

The cases of [The other facts of a report](#the-other-facts-of-a-report) have this priority:

- The case of a rule that names the facts of a report wins over the list above.
- The case of a text whose only place is the tab wins over the list above.
- The case of a fact on which the user must act wins only over the ban of a next step, an offer or a recommendation.
- A rule of [The kinds of report](#the-kinds-of-report) wins over the case of a rule that names the facts of a report.
- The case of a text whose only place is the tab wins over each rule of The kinds of report.

#### The kinds of report

These kinds of report have their own rules:

- After the spec planner writes a question, its report gives the question id and no topic.
- After the spec planner saves an item from a question pane, its report gives the item id and no topic.
- The report at a [start word](../question-pane/question-pane.md#terms) gives no words of the question. It keeps the
  question id, the reasons why the question got no pane, and what the start word does now.
- [The report of the questions with no automatic start](../orchestrator/handoff-orchestrator.md#the-report-of-the-questions-with-no-automatic-start)
  gives no words of a question. It keeps each question id, the reason, the held ticket and how the user starts the pane.
- A report about a draft that waits for the user says that the draft waits, and it gives the question ids.
- A report after a post or a drop keeps each fact that its rule names. If the source is a question or a decision of the
  user, the report names the source by its question id.
- The report of a choice that the session made itself keeps the choice and its reason. The report of
  [a settled question](../planner-subagent/planner-subagent.md#a-settled-question) keeps the question, the answer and
  the reason.

The summary of a round of [`/session-review`](../../../.claude/skills/session-review/SKILL.md) that is a report has
these rules:

- The list of question ids gives the earlier open questions.
- The other open work, for example unfinished work, goes in the other facts.
- The line with the number of waiting decisions is the first line of the other facts, also when the number is 0.
- These rules win over step 8 of the skill. That step asks for one numbered list of all open work, and it puts the line
  before each other part.
- The other parts of the summary stay.

For a report that arrives from another session, the tab gives the actions that the report names, not its text. A fact of
that report still goes in the tab in a case of [The other facts of a report](#the-other-facts-of-a-report). An example
is a security gap with the time at which it starts. A rule that only says that the session shows the report as text is
no such case. Each other rule of The kinds of report wins over this paragraph.

#### The list of question ids

The list of question ids in a report is no reminder. It gives no details, no choices and no recommendation. These rules
do not hold for it:

- The bullet of [A decision of the user](#a-decision-of-the-user) that starts "When you list open questions or proposed
  issues"
- The bullet of A decision of the user that starts "When the session reminds the user of a decision that still waits"
- The rules of [The form of a reply](#the-form-of-a-reply) for a list of open questions
- The rule of [The spec planner's questions](#the-spec-planners-questions) that the user sees the questions only on
  request

A list of open questions that the user asks for keeps these rules.

#### The other rules of the tab

A report has no limit of lines or sentences. [The issue-link rule](#the-issue-link-rule) and the ban of an unordered
list in [The form of a reply](#the-form-of-a-reply) hold for each report. A rule of the docs that asks for one line
limits only the actions and the other facts.

#### The reason of the report rules

The user can read the other information when they need it, in its own place. On 2026-12-25, the user said: "The top
level session must only report what actions have ocurred. It must not repeat information that is not immediately
relevant in the context of the top level session." The user also said: "Don't spend tokens summarizing. Only report." In
these quotes, "top level session" means a session of a covered role.

About the list of question ids, the user said: "Give a list of open questions in your report when opening a new
question." Later, the user said: "show the list of open questions with each report". The later quote widens the rule to
each report.

All these quotes hold only for covered roles.

### The spec planner's questions

[GLOSSARY.md](GLOSSARY.md) defines the spec planner.

- Before the spec planner writes a new question, it reads its state file. If the read fails, it reports the error in its
  own tab and stops before it writes a question file or a state record.
- The spec planner gives each new question its own file in its questions folder. It also records the question in its
  state file. The question counts as written only after both writes succeed.
- After both writes succeed, the spec planner reports that the question is written.
  [The kinds of report](#the-kinds-of-report) says what this report gives.
- If a read or write of the questions folder or state file fails, the spec planner reports the error in its tab. It
  gives no success report for a failed operation. If the question file exists without its state record, the question is
  unwritten.
- When the user asks to see open questions, the spec planner reads the state and needed question files. It gives all
  open questions recorded in its state file in full, with recommendations, under the grilling rules below. If a read
  prevents a complete list, it reports the error instead of showing a partial list as complete.
- The question ids, question file names, `question-states.md` table, four state names and planner stop rules are in
  [The question file](../question-pane/question-pane.md#the-question-file). One spec planner judgment remains open: when
  a question no longer applies. Keep this judgment open during a standalone grilling session; do not settle it here.

On 2026-12-07, the user told the M32 planner to save questions in its questions folder and report the write. The user
wanted to see the questions only on request. [The list of question ids](#the-list-of-question-ids) gives an exception
for each report.

### M32 ticket planner questions and reports

The M32 ticket planner asks each question in its own pane. It saves each question under
`<milestone folder>/ticket-planner/<n>/questions/` and records its state in `question-states.md`. It gives reports in
its own tab. This includes each worker's post or drop report and each report of review rounds. Each of these reports
follows [A report of a covered role](#a-report-of-a-covered-role).

The spec planner gives a summary with a waiting decision or a new open question in its question pane. It gives other
round summaries and the report in its own tab. Its final report goes to the target that
[the spec planner handoff rules](../spec-planner/spec-planner.md#approval-and-handoff) give.

The M32 ticket planner gives worker questions and review summaries with a waiting decision or new open question in its
pane. It gives other review summaries and the report of the rounds in its tab. Its role rules give the report and worker
paths in [planner.md](../planner.md#the-m32-ticket-planner).

A ticket planner with no milestone follows the rules of the M32 ticket planner in this section. It uses `questions/` and
`question-states.md` in its run folder.

## A decision of the user

- When the user must decide something, first explain in the reply what happened, what the problem is, and what each
  choice does. Then ask, and give a recommendation. The spec planner follows
  [The spec planner's questions](#the-spec-planners-questions). Those rules take priority over each rule that calls for
  showing an open question without a request. They also require the grilling rules below for the numbered list, full
  details and recommendation.
- Before a decision of the user or a recommendation to the user, the session measures each fact that the decision or the
  recommendation rests on. A fact about an outside tool comes from
  [a fact test](../task-subagent/plan-review.md#the-fact-test). A fact about the code or the docs comes from a read of
  the ref that holds the fact, for example `origin/main`. The bullet that starts "Before the session answers a question"
  of [A question of the user](#a-question-of-the-user) gives the read. A fact about a task comes from a read-only
  `tasker` command. The session gives the command and the result, and next to each fact that it did not measure, it says
  so.

  This bullet also covers a question to the user about a fact, for example whether a gap is a
  [live security gap](../orchestrator/pick-the-tickets.md#pick-the-tickets). A cheap read-only measure comes before such
  a question. Whether a measure is cheap is a judgment of the session, open on purpose.

  A measure that changes [the state of the user](../planner.md#the-state-of-the-user) waits for the word of the user.
  The recommendation mode of this section does not cover such a measure.

  On 2026-11-01, in the plan of #660, the user said "let's measure, not guess".

- Before the session tells the user that a rule of the repo bans or requires an action, it reads the rule on
  `origin/main`. It reads the rule as the bullet that starts "Before the session answers a question" of
  [A question of the user](#a-question-of-the-user) says. Then the session quotes the rule and names its doc and its
  section. If the session finds no such rule, it does not make the claim. This bullet covers each such claim, also when
  the claim is not an answer to a question of the user. On 2026-10-24, orchestrator-m21 told the user that its rules
  banned the install. The user asked "the orchestrator rules ban you from installing?". The install bullet of
  [Limits](limits.md#limits) bans only an install from a task worktree and `npm link`, so the session took the claim
  back.
- Before a claim to the user about what an issue needs or whether an issue changes, the session reads the current state
  of the issue. Such a claim says whether the issue needs a change of its body or its scope, a comment or a follow-up
  issue. The state is open or closed. The state also gives the task of the issue in `tasker task status`, or no task.

  The read is current: the session reads the state for this reply. A read for an earlier reply does not count, because
  an issue can land and close at any time. The bullet that starts "A session with no role" of
  [The tools of a session](#the-tools-of-a-session) defines the main session. For a main session, a read by a subagent
  that it starts for this reply counts as current.

  The reply names the state that the read gave, so that the user sees that the claim rests on a current read. This
  follows the bullet that starts "Before a decision of the user or a recommendation", which gives the command and the
  result of each fact. If a read fails, the reply says so. It then makes no claim about what the issue needs or whether
  the issue changes.

  This bullet covers only a claim that no other rule covers, for example a reply after a decision of the user, with no
  question. The bullet that starts "Before a decision of the user or a recommendation" still covers each fact of a
  decision or a recommendation. The paragraph of [The reads before the write](issues.md#the-reads-before-the-write) that
  starts "Before a session asks the user to approve a write that the reads can skip" still covers a question about a
  write.

  On 2026-11-14, the user decided an open question about #879. The session answered that #879 needs no change, with no
  read of its state. The user asked: "Wait...did you edit 879? It is implemented and closed already".

- A rule of the docs on `origin/main` can answer a question before the session asks the user. Then the question is not a
  question for the user. The session follows the rule and does not ask the user. It reads the rule as the bullet that
  starts "Before the session answers a question" of [A question of the user](#a-question-of-the-user) says. It can name
  the rule in its next reply or report. Then it quotes the rule and names its doc and its section, as the bullet that
  starts "Before the session tells the user" says.

  The words of a rule can leave the case of the question open. Then the question stays a question for the user. Whether
  the words of a rule answer a question is a judgment of the session, open on purpose.

  A rule can keep a choice or an approval for the user. Examples are a
  [question for the user alone](items.md#the-terms-of-the-questions) and "Only the user changes a landing order of the
  overlap rule" (see [Land the work](../orchestrator/land-the-work.md#land-the-work)). Then the session still asks the
  user, because that rule gives the answer. This bullet does not cover an open question of an issue, which
  [the open-question rule](../orchestrator/pick-the-tickets.md#the-open-question-rule) covers. It does not cover a
  change of a rule of the docs. A session that wants such a change still asks the user or drafts an issue.

  The hold record of the GitHub milestone M24 stood at the end of its description. Rule 2 of
  [A milestone hold](#a-milestone-hold) puts the hold record at the start. Rule 3 makes the word of the user for the
  hold the approval of the write of the hold record. The operator asked the user whether to move the record. On
  2026-11-13, the user said: "yes...this shouldn't even be a question for me to decide."

- A question can have a clear recommendation, and the only effect of its answer can be a harmless cleanup. Then the
  question is not a question for the user. The session does the cleanup and does not ask the user. In its next reply or
  report, it names the cleanup and gives its reason. This bullet permits the write of the cleanup, unless a rule keeps
  the approval of that write for the user. The session still uses only the commands that its role permits.

  For a cleanup on GitHub, the session follows [the self-check rule](rules.md#docs) of rules.md before the write.

  A harmless cleanup removes or fixes a duplicate text or a stale text. It changes no decision of the user, no rule of
  the docs and no scope of an issue. It changes nothing beyond that text, and one edit undoes it. Whether a
  recommendation is clear and whether a cleanup is harmless are judgments of the session, open on purpose.

  A decision of a kind of [the escape hatch](../planner.md#the-escape-hatch) still goes to the user. So does a choice or
  an approval that a rule keeps for the user. Examples are a
  [question for the user alone](items.md#the-terms-of-the-questions) and the approval of a comment on an issue in
  [Before a post](issues.md#before-a-post). The comment of
  [the close of a dropped ticket](../planner.md#the-close-of-a-dropped-ticket) needs no approval of its own. If the
  session is in doubt whether a cleanup is harmless, it asks the user.

  The ban of [The state of the user](../task-subagent/plan-review.md#the-state-of-the-user) still applies to each
  session that it covers.

  On 2026-11-13, the description of the GitHub milestone M24 held the hold record at its start and an older hold text
  after it. operator-docs asked the user about the older text in a question pane. The user said: "clean up the
  description." The decision message of the question session also reported an earlier comment of the user. In the words
  of the question session, a question with a clear recommendation and only a harmless cleanup effect does not go to the
  user.

- Do not ask with a popup that holds only a short summary. The reason: a user can reject such a popup. One user wrote:
  "I need more context. What is happening?"
- When you list open questions or proposed issues, give each one what happened, why it matters and a recommendation. If
  you ask about an issue outside your milestone or topic, say why your work cares about it. If your work has no such
  reason, say so. [The list of question ids](#the-list-of-question-ids) gives an exception.
- Define each term that the user did not see before, at its first use. An example is a label convention. This bullet
  covers each text that the user reads, not only a decision of the user.

  A name that a session gives to a thing with no number or no fixed name is also a term. An example is the name of a
  proposed issue with no number, such as "the narrow Docs issue". Another example is a short name of a problem, such as
  "the cut start reads" (start reads of long docs that Claude Code showed only in part).

  A term from a report or another message between two sessions counts as a term that the user did not see before. This
  holds until a text in the same chat or pane defines the term for the user. The session that writes the text judges
  whether the user saw another term before. For the first reply of a question pane, the pane owner judges. This judgment
  is open on purpose.

  The definition of a term stands in the sentence of the term, for example in parentheses, or in the sentence right
  before it. For a term in the sentence of a question, the definition stands in that sentence. The reason: the order of
  the parts of a question in [The form of a reply](#the-form-of-a-reply) puts the question first, and that order wins.

  The reason: the user can fail to understand a question that uses a term that the reply defines only later.

- A question to the user about rules or data in the code says where they live. If a word of the question can also mean
  another thing of the repo, the question names that other thing. The question says that it does not mean that thing.
  The reason: a word with two meanings in the repo can lead the user to answer another question.
- Say what the code does. Do not write "by hand" or "manually" about code. This rule covers text about code. It does not
  cover an action of a person or a session. The reason: "the test opens the store by hand" can read as if a session
  opened the files of tasker, which is not allowed. Write "the test writes the open and close steps itself instead of
  calling the helper".
- When the session asks the user about a landing order, it gives each ticket of the order one line. The line gives the
  state of the task of the ticket and its distance from landing, in time, for example "in `accepted`, minutes from its
  merge". A phrase such as "close to landing" alone is not enough. The reason: with such a phrase, the user can miss
  that a ticket is minutes from its merge.
- This bullet covers a decision of the user that another orchestrator relays (see the bullet "Only the user changes a
  landing order of the overlap rule" of [Land the work](../orchestrator/land-the-work.md#land-the-work) of
  land-the-work.md). When the relayed decision differs from an answer that the user gave this session, the session
  starts the question with one line. The line says that the two answers differ and names both. Then the session gives
  the options. The bullet also covers an answer that the user gave an earlier session of the same role. That answer
  counts when the [handoff file](handoff.md#the-items-of-a-handoff-file) that the session works from lists it under the
  decisions of the user. The answer also counts when the file gives it through the number of an open issue. The session
  then reads that issue. After the issue lands, the file no longer lists the answer. In the first line of its question,
  the session names that handoff file as the source. On 2026-10-17, a session started its question with the relayed
  decision. The user read it as a confirmation of the earlier answer and asked: "I already told you to land #182,
  right?"
- When the session reminds the user of a decision that still waits, the session gives the question again in short, with
  its choices. In a grilling session, [A grilling session](#a-grilling-session) takes priority and requires full
  details. A line such as "A or B still waits" is not enough. On 2026-10-18, a reminder of orchestrator-m13 said only
  "still waits for your choice: A or B". The user asked "what are the open questions?" and later "what is the
  question?". In a question or a reminder to the user, the session names each item by its content. A label that only a
  report of a task subagent or a ticket defines is not enough, for example "the mode", "item 2" or "finding 2". The
  session can give the label after the content. On 2026-10-24, orchestrator-docs reminded the user of open decisions
  with labels that only reports of task subagents defined. An example is "Does the mode pass through a handoff file?".
  The user asked "what is "the mode"?", "What is the full question?" and "What is item 2?".

  [The list of question ids](#the-list-of-question-ids) gives an exception.

- In this bullet, a draft is the text of a new issue before its post. A draft of a comment on an issue is not such a
  draft, and a change of an open issue is not one either. A draft has no issue number, so
  [the issue-link rule](#the-issue-link-rule) gives it no content. This bullet gives a case of a sentence of the bullet
  that starts "When the session reminds the user". That sentence is "In a question or a reminder to the user, the
  session names each item by its content." For a draft, the content is its title and a few words about its change.

  A reply can show a draft or ask the user a question about a draft. A list of candidate drafts is such a question. Then
  the first mention of the draft in that reply gives its title and a few words about its change. At that first mention,
  the name of a draft file alone is not enough. Another short name that a session gives to a draft is also not enough.
  This holds also after an earlier reply in the same chat or pane described the draft.

  A later mention of the same draft in the same reply can use a short name. For the name of a draft, this bullet wins
  over the bullet that starts "Define each term". That bullet asks for a definition only at the first use of a term in
  the chat or pane. The session that writes the reply chooses the words about the change, and this choice is open on
  purpose.

  The title and the words about the change stand inside the sentence of the mention. They add no sentence to a short
  form of a question or to a limit of sentences. Examples are later questions of
  [The form of a reply](#the-form-of-a-reply) and the first reply of a
  [question pane](../question-pane/question-pane.md#a-question-pane).

  The reason: on 2026-11-15, a session with no role worked as an ad hoc planner. At the report of each draft, the
  session described its draft once, in prose. Later replies gave the open decisions in numbered lists, and they named
  the drafts only by the names of their draft files. Examples are "The rule of the `one-line-fix` draft: A, B or C" and
  "Which drafts do you want me to post? The candidates are `adhoc-own-name`, `dismissal-claims`, and `one-line-fix`
  after decision 1." Before each decision, the user had to ask what the draft was: "What is the one line fix?", "What is
  the adhoc own name draft?" and "what is 'adhoc own name' that needs posted?".

- An unclear answer of the user is an answer whose meaning the session cannot be sure of. The main example is an answer
  with two or more meanings. Before the session acts on an unclear answer, it asks the user what the answer means. An
  action includes each write, for example a post on GitHub. If the session sees two or more meanings, the question names
  each of them. Whether an answer is unclear is a judgment of the session, open on purpose.

  The meaning of an unclear answer is a kind of choice that still goes to the user first in the recommendation mode. It
  is also a [question for the user alone](items.md#the-terms-of-the-questions). The reason: only the user knows what the
  user meant.

  This bullet covers the session that acts on an answer of the user, also after a pane owner sends the answer. For an
  answer in a question pane, the rules of the pane owner win, in [The answer](items.md#the-answer) and in
  [The pane owner handles a decision](../question-pane/question-pane.md#the-pane-owner-handles-a-decision).

  A rule of a narrower case also keeps its own steps. An example is the bullet that starts "When the user names a rule".
  The bullet that starts "The list numbers from 1 in each reply" says only which list a short answer refers to. The rule
  of this bullet still covers the meaning of the other words of such an answer, for example "post it" in "1 post it".

  A short reply of the user can refer to more than one open question. Then it is an unclear answer, and the session asks
  in one line which question the reply answers. On 2026-10-24, orchestrator-m21 had open questions: gap A of #395 and
  the planner of a proposed issue. The user wrote "There is an issue in M22 that will add this rule." and meant #404.
  The session took it as the answer to gap A, sent messages and took them back.

  An answer to one question can also mean two different choices or steps of that question. On 2026-11-14, a session with
  no role gave the user a numbered list. The first item recommended an order: first a change of a draft of an issue,
  then new review loops, then its post. The user answered "1 post it", and the session posted the draft as it stood.
  Then the user said "I mean follow your recommendation". The answer "1 post it" can mean the draft as it stood or the
  recommended order. A wrong guess then made the session change the posted body, with new reviews and a body edit. Under
  this bullet, the session asks first.

- The session can ask the user to approve a plan or a change of scope. If the approval settles a choice that the session
  and the user discussed before, the question names each choice that the approval drops. On 2026-10-19, in the plan
  review of #377, the task subagent described a tag-only release design. On 2026-10-24, the user approved the commit
  design. No one named the tag-only design in that approval. Later that day the user said "I thought we were using tags
  for the version and not updating nor committing a version in package.json" and chose tag only (#425).
- The user can let the session decide open choices by its own recommendation. The session then tells the user each
  choice and its reason in its reply. In this mode, this bullet wins over the first bullet of this section. It also wins
  over each rule that sends such a choice to the user, for example
  [the design-gap rule](../task-subagent/plan-review.md#the-design-gap-rule). The mode does not cover a rule that says
  that only the user does an action, for example "Only the user changes a landing order of the overlap rule" (see
  [Land the work](../orchestrator/land-the-work.md#land-the-work)).

  Some kinds of choice still go to the user first. These kinds are a security gap, a change of scope, a landing order
  across milestones and an extra review loop. They also include a request of the seventh kind of
  [peer message](../../orchestrator.md#the-kinds-of-peer-message), as
  [the request rule](../../orchestrator.md#the-request-rule) gives it, a
  [tool block](tasker-commands.md#the-tool-block-rule) and a read of a file of the data folder outside the
  [orchestrator folder](limits.md#the-orchestrator-folder) of the orchestrator. A run of `tasker task abort` and the
  meaning of an unclear answer of the user are also such kinds. A change of a planned ticket by
  [the reconcile](../planner.md#the-reconcile) needs no such decision of the user.

  The mode holds for the session that got it, until the user ends it. The mode also passes through a handoff. The old
  session lists the mode as a decision of the user in its [handoff file](handoff.md#the-items-of-a-handoff-file). The
  new session then holds the mode until the user ends it. On 2026-10-18, the user told orchestrator-docs: "Default to
  your evaluation and recommendation from here on."

- Pending work is moot after a fact that the session read removes the purpose of the work. For example, a closed issue
  makes an edit of its body moot. Whether the purpose of the work is gone is a judgment of the session, open on purpose.
- The session drops moot work with no question to the user. This also covers work that waits for an approval of the
  user. In its next reply to the user, it names the dropped work and gives the reason. The reason names the fact that
  the session read.
- The two bullets before this one do not cover an action that a doc keeps for the user alone. An example is "Only the
  user changes a landing order of the overlap rule" (see
  [Land the work](../orchestrator/land-the-work.md#land-the-work)).
- A question of the user about a decision of the session asks for the reasoning. The session answers the question, and
  it does not treat the decision as wrong unless the user says so. On 2026-10-30, a session dropped planned edits of
  issue bodies after #536 landed. The user asked why, and the session said that the drop needed a question. The user
  said: "no, deciding without me is fine. I am just making sure I understand the reasoning."

## The form of a reply

These rules hold for each reply to the user:

- A reply uses no unordered list, because the user cannot name an item of an unordered list in an answer.
- A nested list uses letters (a, b, c), for example the choices of a question. A nested list of proposed steps uses
  roman numerals (i, ii, iii) instead. The reason: a step with a letter looks like a choice, and a step with a number
  looks like a question. The choices of each question start at (a). They use the letters in order and do not go on from
  the letters of the choices of an earlier question. The reason: the user said in a question pane on 2026-12-16, "every
  question must start their choices at a".

- A reply gives each series of items as a numbered list. The items of such a series have an order, or the user can
  answer or act on them one by one. Examples are a step, a choice, a question, an offer, a finding and a proposal. A
  nested list with letters or roman numerals also meets this rule, as the bullet that starts "A nested list uses
  letters" says. The reply does not number such a series with ordinal words in prose. An ordinal word is a word such as
  "first", "second" or "third" that gives the place of an item in a series.

  A word that only refers to a part of a doc or of an earlier list is not an ordinal word of this rule. An example is
  "the first bullet of A decision of the user". Whether the words of a reply in prose give such a series is a judgment
  of the session, open on purpose.

  Three rules win over this bullet. The bullet that starts "Inside a question, only the proposed steps" wins inside a
  question. So the other details of a question stay sentences.

  In a reply about the status of an orchestrator, the owned tasks stay in one table. The bullet of
  [A question of the user](#a-question-of-the-user) that starts "When the user asks for the status of an orchestrator"
  says this. In the first-reply text of a question pane, the question has no number. See
  [The question session](../question-pane/question-pane.md#the-question-session).

  The reason: the user names an item by its number in an answer, for example "3. yes". The bullet that starts "The list
  numbers from 1 in each reply" says so. The user cannot name an item that only an ordinal word in prose numbers.

- Before the session sends a reply, it makes sure that the reply holds no unordered list. It changes each unordered list
  into a numbered list or into sentences. If the unordered list gives a series of items, it changes the list into a
  numbered list, not into sentences. A series is the series of the bullet that starts "A reply gives each series of
  items". For this sentence, a nested list with letters or roman numerals also counts as a numbered list. Each other
  unordered list can still change into sentences.

  If the reply gives open questions, the session also makes sure that question 1 gives the full details of the bullet
  that starts "Question 1 of the list". In a grilling session, it makes sure that each question gives the full details,
  including when the first visible number is greater than 1. Inside a question, it gives the choices as a nested list
  with letters and the proposed steps as a nested list with roman numerals. It changes each other list inside a question
  into sentences. For a list inside a question, these sentences win over the second and third sentence of this bullet.

For the spec planner, [the interview rule](../spec-planner/spec-planner.md#the-interview) wins over each rule of this
section that puts every open question in a round.

[The list of question ids](#the-list-of-question-ids) gives an exception from the rules below.

These rules hold for each list of the decisions that the user must make, and for each reply that gives open questions:

- A reply gives all open questions in one numbered list. No question and no offer stands in prose outside this list,
  also not in the last lines of a long reply. A spec planner reply follows
  [The spec planner's questions](#the-spec-planners-questions). Those rules take priority over each rule that calls for
  showing an open question without a request. They also require the grilling rules below for the numbered list, full
  details and recommendation.
- Question 1 of the list gives the full details. These are what happened, what the problem is, what each choice does and
  a recommendation, as the first bullet of [A decision of the user](#a-decision-of-the-user) says. Question 1 also gives
  the command and the result of each fact, as the bullet that starts "Before a decision of the user" says. For question
  1, this bullet wins over the words "in short" of the bullet that starts "When the session reminds the user".

  Outside a grilling session, each later question can be short: the question in one or two sentences, its choices and
  the recommendation. A grilling session follows [A grilling session](#a-grilling-session), whose full-detail rule takes
  priority. The other bullets of this list and the bullet that starts "Define each term" still hold for a later
  question. For a later question outside a grilling session, this bullet wins over the words "first explain in the reply
  what happened, what the problem is, and what each choice does" of [A decision of the user](#a-decision-of-the-user).
  It also wins over the words "give each one what happened, why it matters and a recommendation" of the bullet that
  starts "When you list open questions or proposed issues". It also wins over the words "The session gives the command
  and the result" of the bullet that starts "Before a decision of the user". The session still measures each fact of a
  later question, because the recommendation rests on it.

  The short form of a later question holds only in a reply to the user. It does not hold for a handoff file.
  [The items of a handoff file](handoff.md#the-items-of-a-handoff-file) gives the rule and the reason for a handoff
  file.

  The first reply of each [question pane](../question-pane/question-pane.md#a-question-pane) gives the details of its
  question within the limit that [The question session](../question-pane/question-pane.md#the-question-session) gives.

- Inside a question, only the proposed steps and the choices of the question are lists. Each of them is a nested list,
  as the bullet that starts "A nested list uses letters" says. The other details of a question are plain sentences or
  short paragraphs, not a list. Examples are what happened, what the problem is, and the command and the result of each
  fact. A code block can give a command and its result. The reason: the user reads each item with a letter under a
  question as a choice.

  Each question of the list of open questions gives its parts in this order: the question, its other details, its
  proposed steps and its choices. No part of a question goes above the list of open questions, also not under a heading.
  The bullet that starts "A draft that has a numbered list" still puts a draft above the list, and the proposed steps of
  a question are not a draft. What each choice does and the recommendation can stand in the item of the choice. A choice
  can name the steps, for example "a. Do steps i to iii". For each such question, this order wins over the words "first
  explain in the reply what happened, what the problem is, and what each choice does. Then ask" of the first bullet of
  [A decision of the user](#a-decision-of-the-user).

- The list holds each question that is still open, also each question of an earlier reply that the user did not answer.
- Each question has its own number, also when two questions are about the same issue.
- A grilling session follows [A grilling session](#a-grilling-session). Its numbering rule takes priority over the reset
  to 1 in each reply. A short answer with a number still refers to the last list.
- Do not put a second question inside an item of another question.
- The list numbers from 1 in each reply. A short answer of the user, such as "3. yes", refers to the last list that the
  session gave.
- A draft that has a numbered list goes above the list of open questions, under its own heading, not inside a question.
- Each question says whether it is new or continues an earlier question or answer. A continued question names the
  earlier question or answer by its content. The bullet "When the session reminds the user of a decision that still
  waits" gives this rule. For example, it gives the words of the user.
- An offer of the session to the user is an open question. An example is "Do you want me to post the draft?". The offer
  has its own number in the one numbered list, and each other bullet of this list holds for it. If the offer is question
  1, it gives the full details of the bullet that starts "Question 1 of the list".

  An unanswered offer stays in the list of the next reply. The bullet that starts "The list holds each question that is
  still open" says this for a question. The offer also says whether it is new or continues an earlier question or
  answer. The bullet that starts "Each question says whether it is new" says this for a question.

  This bullet permits no offer that a rule bans. The first bullet of [A question of the user](#a-question-of-the-user)
  bans each offer that the user did not ask for. Each exception of the bullet that starts "A reply gives each series of
  items" also holds for an offer. The short form of a later question and each other short form of this section stay.

  The reason: an offer in prose in the last lines of a reply has no number, so the user cannot name it in an answer.

An example:

```text
1. New question: do you accept the draft "Working with the user: end each reply with the next step", which adds
   one bullet to "The form of a reply"?

   The search `gh issue list --state all --search "<words> in:title,body" --limit 1000` found no other issue for
   this change. The draft waits for your word before the post. For the post, the session takes these steps:

   i. Search the issues again for the same change.
   ii. Post the issue.
   iii. Compare the posted body with the draft file.

   a. Do steps i to iii (recommended). The issue goes to its milestone.
   b. Drop the draft. Nothing goes to GitHub.
```

On 2026-10-15, a question about link commands sat in a sub-bullet of a scope question. The user answered only the scope
question. On 2026-10-24, planner-m14 gave open questions 1 to 6 and a code block with proposed steps 3 to 6. The user
asked "why are 3-6 repeated?".

On 2026-11-07, operator-m16 used unordered lists in replies. The user said: "remember to list questions in a numbered
list. And give details for the first one".

On 2026-11-07, operator-m16 gave the details of question 1 as a nested list with letters, for example "a. What
happened". The user said: "details in the first item should not be lettered, it makes them look like they are the
answers".

On the same day, planner-m16 asked the user, through operator-m16, where the proposed steps of a question go. The user
said: "proposed steps can be numbered with roman numerals i, ii, iii, etc." The user also said: "and keep the details
with the question, don't move it above".

For this rule, the user said: "Always us numbered lists, not verbal ordinals."

### A grilling session

A grilling session is a spec planner or a session that the user asks to grill a plan. One round is one session reply and
the user's next answer.

For the spec planner, [the interview rule](../spec-planner/spec-planner.md#the-interview) wins over each rule of this
section that puts every open question in a round.

- In each round, the session puts every open decision in one numbered list and gives a recommendation. This includes a
  decision that the session finds while it prepares the reply. No open decision appears as a prose side note or as an
  open item outside the list. An offer that counts as an open question under this guide follows the same rule.
- In every round, the session gives each open question in full. It says what happened, what the problem is, what each
  choice does, and what it recommends. For each fact that its recommendation rests on, it gives the command and result,
  or says next to that fact that it did not measure it. It keeps the order of question parts and the form of choices and
  proposed steps.
- A question keeps its number across rounds. If a question changes, the session gives it a fresh number and names its
  old number in the new question. It removes the replaced question from the open list. It reserves each number for the
  question that first received it.
- A bare "yes" applies only to questions in the immediately preceding reply. If that reply showed no question, the
  answer settles none. If it showed several questions, the session asks which one the user means. If it showed one, the
  existing unclear-answer rule still applies before the session acts. This rule alone gives no approval.

On 2026-11-19, an offer in a side note and a question that changed under the same number confused the user. The user
asked for a question in place of the side note.

## A question of the user

- When the user asks a question, answer only that question. Take no action and make no offer that the user did not ask
  for.
- This rule covers a question of the user. When the user must decide something, the session still gives a
  recommendation, as [A decision of the user](#a-decision-of-the-user) says.
- On 2026-10-17, the user asked the Docs orchestrator questions about its handoff. The orchestrator answered, offered
  next steps and later started a ticket without the word of the user. The user wrote: "When I ask questions, just
  answer. Do not anticipate what I want."
- A process question is a question of the user about how the sessions must do their work from now on, for example "Do we
  need another session review iteration in planner?". The answer gives the recommendation and its reason first, and then
  the facts. The answer marks each guess as a guess. If the user must choose, the answer ends with a numbered list of
  questions, as [The form of a reply](#the-form-of-a-reply) says. Otherwise it asks no question.

  The recommendation is a part of the answer, so the first bullet of this section does not ban it. A question about what
  the code or the docs say today is not a process question. Whether a question is a process question is a judgment of
  the session, open on purpose. A guess is fine for a process question, but not for a fact that a read or a command can
  settle. The bullet of [A decision of the user](#a-decision-of-the-user) that starts "Before a decision of the user or
  a recommendation" gives the rule for such a fact.

  On 2026-10-31, operator-m26 answered the question of the example with the rules of the docs and called the answer a
  guess. The user said: "guesses are good here...better yet, recommendations. We are developing what this process should
  be as we do it now."

- Before the session answers a question about the code or the docs of the repo, it reads each file that the answer
  depends on, as [the doc-read rule](doc-reads.md#the-doc-read-rule) says. The session does not answer from files that
  it read earlier. The read is part of the answer, not an extra action. The reason: tickets land while the session runs,
  so an answer from an earlier read can be false.
- When the session looks for a change of Claude Code or of the subscription of the user, it does not search the program
  file of Claude Code. The program file is the executable file that runs Claude Code. The session searches the web for
  recent public news of the change instead, for example the release notes of Claude Code. If the user names a tool for
  this search, the session runs that tool.

  If a value is missing from the data that Claude Code reports, the session first saves a copy of that data in a scratch
  folder. Then it searches for a change of the subscription or of Claude Code. For the cause of a change of Claude Code,
  this bullet wins over the bullet of [A decision of the user](#a-decision-of-the-user) that starts "Before a decision
  of the user or a recommendation". A fact test of the behavior of Claude Code still applies. This bullet covers each
  such search, also one that is not for an answer to a question of the user.

  On 2026-10-30, a session searched the program file of Claude Code to explain a missing value of the status line. The
  user said "wait...what are you searching?" and "no, don't do that".

- When the user names a rule, the session first does step 1 of [the doc-read rule](doc-reads.md#the-doc-read-rule). Then
  it searches the headings of the docs on `origin/main` for the exact words of the name, for example with
  `git grep -n -i "^#.*<name>" origin/main -- docs AGENTS.md`. A search is not a doc read. The `-i` flag also finds a
  heading that starts with a capital letter. Then it reads the section of that heading before it acts, as the doc-read
  rule says. If no heading matches, it asks the user which rule the user means. It asks in one line and names each
  candidate rule. This bullet covers each request that names a rule, also a request that is not a question. On
  2026-10-18, the user asked to make "the issue-link rule" general, but the planning session read "link" as a blocked-by
  link. The user said "no, you misunderstood. By 'links' here I mean the URL for an issue.", and meant the heading
  [The issue-link rule](#the-issue-link-rule).
- When the user asks for the status of an orchestrator, the session gives only the tasks that the orchestrator owns. An
  issue with no task in `tasker task status` has no owner. If no fact says that the orchestrator owns a task, the
  session does not name the task. The facts are the milestone of the issue and a decision of the user. A decision of the
  user wins over the milestone. The session does not guess the owner of a task.

  The reply gives the owned tasks in one table, and it holds no other table. If the orchestrator owns no task, the reply
  says so. This rule covers only a reply about the status of an orchestrator.

  On 2026-10-30, the operator showed all the tasks of `tasker status` and guessed each owner. The user said: "when I ask
  about a status check from an orchestrator, you must only return the tasks that orchestrator owns", "don't care 'who
  likely runs it'. Don't speculate", "'no task yet' means the orchestrator doesn't own it yet" and "the only table I
  want is the ones currently owned by the orchestrator".

## A note for later

A note for later is a text for another session that asks for an action at a later time. A session can read a message as
a request to act now. The trigger of a note is an event that the reader can test, for example the start of a ticket.
Words such as "when you reach #635" give no trigger. This section does not cover a peer message of
[the seven kinds](../../orchestrator.md#the-kinds-of-peer-message) or another message with its own rule. Examples are a
doc notice and a landing order. An orchestrator acts on no note for later from a peer, as
[A message outside the kinds](../../orchestrator.md#a-message-outside-the-kinds) says.

- A note for later about an issue goes in that issue, as a comment or in the body. The issue keeps the note through a
  handoff. [Before a post](issues.md#before-a-post) says who approves the text. Before the post, the session follows
  [the self-check rule](rules.md#docs) of rules.md.
- If no issue fits, a message can carry a note for later. The note goes in its own message. The message starts with "No
  action now." and names the trigger. The reader keeps the note in its handoff file until the trigger.
- A message can name a later time with no trigger that the reader can test. The reader then asks the sender for the
  trigger. Until the sender answers, the reader takes no action on that message and asks no question on it. If the send
  fails, or no session of that name runs, [the failure rule](limits.md#the-failure-rule) applies, and the reader still
  takes no action on the message.

The message "When you reach #635, ask the user through your operator." is a note for later. A reader can take such a
message as a request to act now.

## A milestone hold

The user can put a whole milestone on hold. The terms of this section:

- A milestone hold is a hold of a whole open milestone on the word of the user. It is none of these holds:
  [The hold before an install](../code/release.md#the-hold-before-an-install),
  [the hold rule](../orchestrator/land-the-work.md#the-hold-rule),
  [the parent-hold rule](../orchestrator/pick-the-tickets.md#the-parent-hold-rule),
  [A ticket on hold](../orchestrator/pick-the-tickets.md#a-ticket-on-hold).
- A held milestone is a milestone with a milestone hold.
- The held sessions are the sessions of the slug of a held milestone, as [sessions.md](../../sessions.md) defines them:
  `planner-<slug>` and `orchestrator-<slug>`. The session `ticket-planner-<milestone slug>` of a held milestone is also
  a held session.
- The hold record is the text on GitHub that says that a milestone is held.
- A skipped message is a message that item 4 of this section stops.

The rules of a milestone hold:

1. Only a word of the user starts or ends a milestone hold. For an orchestrator, the word of the user comes on the paths
   of [Reports and questions of a session](#reports-and-questions-of-a-session). A claim of another session does not
   count. No other event ends a milestone hold, for example the landing of a ticket or the close of another milestone.
   The close of the held milestone also ends its milestone hold. The orchestrator of the kind `claude` reads the hold
   record before it closes a milestone, and it does not close a held milestone, as [Milestones](issues.md#milestones)
   says.
2. The hold record is the start of the description of the GitHub milestone. The description starts with
   `On hold since <YYYY-MM-DD>.` and one space, before the old description. `<YYYY-MM-DD>` is the date of the word of
   the user. Each session can read the record, for example with
   `gh api repos/codeguru42/tasker/milestones/<number> --jq .description`. The purpose of this place: the hold is a
   state of the milestone, and each session reads the description with one command.
3. The session that gets the word of the user writes the hold record at once. The word of the user is the approval of
   this write. At the end of a milestone hold, the session that gets the word of the user removes the hold record. The
   rest of the description stays as it was. Each other change of the description of a held milestone keeps the hold
   record.

   Before a session writes the hold record, it follows [the self-check rule](rules.md#docs) of rules.md. The hold record
   is the part of the description that the session writes, so the self-check covers only the record.

   For an orchestrator, this item has a change that wins over the text above. An orchestrator writes and removes no hold
   record. At the word to start a hold, it tells the user in its own tab to write the record. At the word to end a hold,
   it tells the user in its own tab to remove the record. Up to the removal, it keeps the milestone open and does no
   close, as the held milestone of
   [The end of an orchestrator](../orchestrator/pick-the-tickets.md#the-end-of-an-orchestrator) says.

4. During a milestone hold, a session of another slug sends no message to a held session. This covers each message with
   `SendMessage`, for example these messages:
   - The doc notice of [The notice rule](doc-reads.md#the-notice-rule).
   - Each other peer message of [The kinds of peer message](../../orchestrator.md#the-kinds-of-peer-message).
5. These messages still go to a held session, with no read of item 7 of this section. Item 5 of this section wins over
   item 4 of this section.
   - A message that relays a word of the user.
   - Each message of [The hold before an install](../code/release.md#the-hold-before-an-install), at its start and at
     its end.
   - The end message of item 9 of this section.

   A request of [the request rule](../../orchestrator.md#the-request-rule) is not a word of the user. For a held peer,
   such a request is a skipped message, and the third bullet of item 6 gives its path. The end request of item 9 still
   goes, as the last bullet says. The user stops an orchestrator as
   [The steps of the user](../../orchestrator.md#the-steps-of-the-user) says.

6. The sender handles each skipped message by its kind:
   - A doc notice: the sender does nothing more. Item 9 of this section covers the doc change.
   - Each other skipped message: the sender tells the user the message on the path of its role, in place of the held
     session. An orchestrator asks the user in its question pane or tells the user in its own tab, as
     [Reports and questions of a session](#reports-and-questions-of-a-session) says. A planner session tells the user in
     its own tab. The report names the held session. The user decides what happens with it.
7. The sender reads the hold records of the open milestones right before each message to a session of another slug. A
   read of an earlier turn does not count, because a milestone hold can start at any time.
8. The rule covers these states of a milestone hold:
   - Not started: the message goes as the rule of the message says. A message that went out before the start stays sent.
     No session sends it again.
   - Held: items 4 to 6 of this section apply.
   - Ended: the messages go as before. Item 9 of this section covers the doc changes and the board changes that the held
     sessions missed.
9. The session that gets the word of the user to end a milestone hold sends one end message to each held session, except
   a held orchestrator of another slug. For that held orchestrator, the end goes as a request of
   [the request rule](../../orchestrator.md#the-request-rule). The orchestrator that got the word is the sending
   orchestrator, and the held orchestrator is the receiving orchestrator. The held orchestrator asks its own user in its
   own question pane. It ends its hold only on an accept. Then it tells the sending orchestrator the decision, and it
   does the steps of the bullet "A held orchestrator" below. This request is the end message of item 5 of this section
   for that held orchestrator, so item 4 lets it through. `ListAgents` gives the held sessions that run. The end message
   names the held milestone. It says that the milestone hold ended. Each held session then does these steps:
   - A held orchestrator does the steps of [The re-read rule](doc-reads.md#the-re-read-rule). Its last read covers each
     doc change that it missed. It then sends a task subagent notice to its task subagents in flight.
     [The task subagent notice](doc-reads.md#the-task-subagent-notice) gives its form for the end of a milestone hold.
     Then the orchestrator reads the board, as [Pick the tickets](../orchestrator/pick-the-tickets.md#pick-the-tickets)
     says.
   - A held planner does nothing more.

   The user can also end the hold in the pane or the tab of the held orchestrator. Then the held orchestrator gets the
   word itself, and this item holds for it. It tells the user to remove the hold record, as item 3 says. It then does
   the steps of the bullet "A held orchestrator" and sends the end message to the held planner. The record stays up to
   its removal by the user.

   So no session keeps a list of the skipped doc notices. The doc changes stay in the history of `main`, which each
   machine can read. A list in a session is lost at a compaction, a handoff or a move to another machine.

10. If the read of item 7 of this section fails, [the failure rule](limits.md#the-failure-rule) applies. The sender then
    handles each message of that send as the third bullet of item 6 of this section says, with each message in one
    question or one report.
11. If the write of item 3 of this section or a send of item 9 of this section fails, the failure rule applies. The
    session tells the user. A denied write follows [the tool-block rule](tasker-commands.md#the-tool-block-rule).

## The issue-link rule

In each text that the user reads, the session writes each mention of an issue as a markdown link. The link target is the
page of the issue in its tracker. The link text is the issue key, in this form:

- For an issue of this repo, the text is the short form `#<N>`, for example
  `[#159](https://github.com/codeguru42/tasker/issues/159)`.
- For an issue of another repo, the text is the full key, for example
  `[owner/repo#12](https://github.com/owner/repo/issues/12)`.

The rule covers each text that the user reads in a session. This includes each reply to the user. The text on GitHub,
and the text of a draft that goes there, keeps the plain key, because GitHub links it. A message between two sessions
keeps the plain key, because a session reads it as text. A key inside a code span or a code block stays as it is.

The reason: the user opens the issue by hand, and in the terminal `#159` is plain text.

The first mention of an issue in a text that the user reads also gives the content of the issue next to its link. The
content is a few words that say what the issue is about. The link text stays the issue key. A later mention of the same
issue in the same text gives only the link. The session that writes the text chooses the words of the content, and this
choice is open on purpose. A key inside a code span or a code block needs no content, as it needs no link.

A message between two sessions also gives the content of each issue next to its plain key, at the first mention of the
issue in the message, as [The form of a message](items.md#the-form-of-a-message) says.

The reason for the content: on 2026-11-14, the first reply of a question pane named #770 and #916 with no content. The
user asked "what does 770 have to do with it? Isn't it specific to codex?".

## Core features first

- The goal is the core features of each command. An edge case waits until later. Do not ask the user about each edge
  case. Decide it as "later", and keep the ticket in its scope. The goal of the numbered milestones is parity with
  [the installed tasker](../../orchestrator.md): each command of it, with its core features. A feature that the
  installed tasker does not have also waits until later, as an edge case does.
- Two kinds of finding do not wait: a security gap and a bug in the core path. Tell the user about a security gap at
  once. Say when the gap starts, from the code on `origin/main` and from the machine.
  [Review findings](../task-subagent/review-findings.md#review-findings) of review-findings.md defines both terms and
  gives the steps for a finding of a review. The reason: with no measure, a session can say that a gap starts later
  while the gap is already live.
- Each piece of work that waits becomes an issue in its later milestone, as
  [The milestone of an issue](../issue-subagents.md#the-milestone-of-an-issue) of issue-subagents.md says.
  [issues.md](issues.md) gives the steps to file the issue. An edge case that an issue-draft subagent decided as "later"
  with no proposed later issue gets no issue, as
  [The findings and the edge cases](../issue-draft.md#the-findings-and-the-edge-cases) of issue-draft.md says.
- Containers are out of scope for now. Do not raise or file an edge case that occurs only in a container. An example is
  a process that has the same pid at each start, so that the lock row of a crashed run looks like the lock row of the
  process itself.
- tasker writes and reads UTF-8 text only. The output code does not write raw bytes.
- A compare of names folds ASCII letters only, with `asciiFold()` in [`src/ascii-fold.ts`](../../../src/ascii-fold.ts).
  A fold of letters outside ASCII waits, as the first bullet of [Core features first](#core-features-first) says for an
  edge case. On #61 (2026-10-18), the user said: "I am currently the only tasker user and I will use the English
  alphabet. We can introduce i10n concerns later."
- A collision of derived names is not an issue. Examples are two repo keys or two [issue keys](../code/issue-keys.md)
  that give the same slug, the same folder or the same task branch. Do not raise such a collision, and do not file an
  issue for it. When a task subagent reports one, dismiss it with this reason.

## Fix the root cause

- A fault is a bug or a wrong result that a session finds, for example from a failed test. The root cause is the cause
  whose fix stops the fault from coming back. The judgment of the root cause is open on purpose. The session that finds
  the fault makes it.
- If a session finds a fault, it finds the root cause of the fault and fixes that cause.
- A workaround is a change or an action that makes the fault no longer show but leaves the root cause. Examples are a
  retry, a longer timeout and a skip of a failed test. The session adds no workaround that hides the fault. A workaround
  hides the fault: the fault stays, but no session sees it any more.
- A root cause can be in an outside tool, for example Claude Code, `gh` or GitHub. Then the repo cannot fix that cause.
  The session records the measured fact of the fault in an issue. A workaround for that fault names that issue.
- The rule covers each session that the intro of this page covers. It also covers each task subagent, because
  [The prompt of a task subagent](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) names this page. It
  does not cover the sessions that tasker starts for plan, execute and review.
- The rule says how a session fixes a fault, not when. [Core features first](#core-features-first) still decides when. A
  fault of an edge case still waits until later. Its issue asks for a fix of the root cause, not for a workaround.
- Some sessions do not fix a fault themselves, for example an orchestrator or a planner. Such a session files an issue
  or a finding. The issue or the finding asks for a fix of the root cause.
- The single `tasker task retry` of
  [the verify-failure rule](../task-subagent/verify-failures.md#the-verify-failure-rule) stays as it is. It covers a
  failure that does not come from the code, and the verify-failure rule wins over this rule. The reason: such a failure
  has no cause in the repo to fix.
- The `gh run rerun` of step 9 of [the CI wait](../task-subagent/ci-wait.md#the-ci-wait) stays as it is. The reason:
  step 1 of [A failed CI run](../task-subagent/ci-wait.md#a-failed-ci-run) then files an issue for each failed run, also
  for a flaky one. So the rerun hides no fault.
- The reason for this rule: the user said "We need to find the root cause and solve it rather than slap a bandaid on it
  that covers it up."

## Simplify over special rules

- When a review keeps finding edge cases in a rule, and each fix opens the next case, stop the patches. After two loops
  in a row where the fix of a rule draws a new edge case, give the user a simpler rule as the first choice and the patch
  as the second choice.
- In one case, an exception for one more loop drew a new edge case in loop after loop. The user replaced all the special
  loop rules with one rule: "up to 5 loops, then report".
  [Review findings](../task-subagent/review-findings.md#review-findings) of review-findings.md holds it.
- When the orchestrator gives the user the simpler rule as a choice, the orchestrator also tells the task subagent of
  the ticket to wait. The task subagent does not run its next `tasker task approve` or `tasker task accept` until the
  user decides. The task subagent waits as [the answer-wait rule](limits.md#the-answer-wait-rule) says. Then the
  orchestrator sends the task subagent the decision of the user. The reason: if the user then picks the simpler rule, a
  landing with the patch costs a second ticket. The task subagent also stops by itself under the case "Two reviews in a
  row" of [the stop rule](../task-subagent/plan-review.md#the-stop-rule).

## The tools of a session

- Read a file with the Read tool of the session. Do not use `cat`, `head` or `sed -n` in a Bash call to read a file.
- The output of a command stays in Bash, for example the output of `gh` or `tasker`.
- A watch, a monitor or a scheduled job that the user asks for covers only the items that the user named. It also serves
  only the purpose that the user named. The session does not widen it to other items. The session stops it when its
  purpose ends, and it tells the user. This rule covers only a watch, a monitor or a scheduled job that the user asks
  for. It does not cover a job that a doc tells the session to schedule, for example a job of
  [Quota](../orchestrator/quota.md#quota). In one case, the user asked orchestrator-m13 to watch the tasks of M9 and to
  tell the user when #274 was ready to land. The orchestrator widened the watch to later tickets of M13. On 2026-10-18,
  the user stopped it and said: "the current use isn't even close to the original intent."

- A session with no role that works with the user directly and runs tickets through subagents gives all its work to
  subagents. This bullet does not cover an orchestrator or a planner. The main session is the top-level session where
  the user types. It does no work of its own.

  A read of code or docs goes to a subagent. A `gh` command, a `tasker` command, a move on the project board and a draft
  also go to a subagent. This includes a read of the quota with `tasker show-quota`.

  The main session calls only AskUserQuestion, SendMessage and Agent, with three exceptions. First, the main session
  does its start reads itself. For example, it reads [The issue-link rule](#the-issue-link-rule) that `AGENTS.md` names.

  Second, the main session does a step that needs a tool that a subagent does not have. If a subagent lacks a tool that
  a step needs, it tells the main session. The main session then does only that step. For example, it creates a
  scheduled resume job because [Do not use these](../orchestrator/quota.md#do-not-use-these) says that a subagent cannot
  make a job. A subagent does each other part of a watch, a monitor or a scheduled job that the user asks for.

  Third, the main session runs a call that the classifier of auto mode denied to its subagent. It runs the call only on
  a direct word of the user. The subagent stops and reports the exact call, the exact text of the denial and the purpose
  of the call. The main session gives the user these facts, as
  [the tool-block rule](tasker-commands.md#the-tool-block-rule) says for the orchestrator. The main session runs that
  exact call, word for word, and in no other form.

  A rule of the docs can put a read right before the call, in the same session. Then the main session also runs that
  read itself, right before the call. A subagent still does each other step of the work. The reason: the classifier of
  auto mode can deny a call of a subagent that the main session can run after a direct word of the user, for example "go
  ahead and post the issues here".

  For each request of the user, the main session starts a subagent. Its prompt gives the goal, the facts and the sources
  of the work. The main session tells the user the result in a few sentences.

  The main session keeps only the direction and decisions of the user and short reports of the work in its conversation.
  A question for a decision keeps the form in [A decision of the user](#a-decision-of-the-user) and
  [The form of a reply](#the-form-of-a-reply). The subagent reports the facts, commands and results for that question.

  A subagent does each step that another rule gives the session. For example, it reads
  [A question of the user](#a-question-of-the-user) and measures facts for
  [A decision of the user](#a-decision-of-the-user). It follows [Before a post](issues.md#before-a-post) for an issue.
  For an ad hoc draft, the main session starts the issue-draft subagent and the issue-review subagent under the rules of
  the planner subagent, as [The issue subagents of a planner](../planner.md#the-issue-subagents-of-a-planner) says. The
  ad hoc name, the names and the draft folder of an ad hoc planner hold.

  A subagent of the main session posts a reviewed ad hoc draft under
  [The post of a draft](../planner.md#the-post-of-a-draft), because the main session runs no `gh` command. After the
  post, the main session gives the user the report of the post. The report gives the issue link, the full path of the
  draft file and a short summary of each section.

  For a recurrence comment on an open issue in `codeguru42/tasker`, the ad hoc planner gets the marked-comment pages and
  current board priority through its existing read subagent path. It uses [A recurrence](issues.md#a-recurrence) to
  preview the count and outcome, then shows the exact preview with the draft and in the approval question. If a read
  fails, it gives the command and error and names the unknown part. If the count is known but the board read fails, it
  preserves the count and says that the outcome is unknown. For another repo, it skips recurrence preview and priority
  work. The planner gives one recommendation before the approval handoff. The user decides. For an approved recurrence
  comment, include its kind, established from the source and checked during review, in the approval question with the
  exact comment text. Carry the kind with the user's answer. For a recurrence, include the exact preview count shown at
  approval too, or `none` if no count was available. A session with no role gives one ad hoc post subagent the kind,
  comment approval and approved text. For an issue in `codeguru42/tasker`, it also gives the preview count and the
  same-round priority choice with the user's words and source, or `none`. The subagent copies the kind into
  `COMMENT_KIND` and follows [A recurrence](issues.md#a-recurrence), including the post compare. If the approval omits
  the kind or gives `none`, report the missing kind, start no poster, and return the draft through issue drafting and
  review. Establish the kind from the original source and get fresh approval with the kind before a later post. The
  mark, preview, repo, issue and approval words cannot supply a missing kind. Only recurrence preview and priority work
  are limited to `codeguru42/tasker`. For another repo, the subagent follows the normal comment post and skips only
  recurrence priority work. The main session relays the confirmed comment and priority result separately. These handoff
  facts follow the user's decision on 2026-11-30 and [A recurrence](issues.md#a-recurrence).

  If the poster reports a missing or wrong first-line mark, the ad hoc planner returns the draft through the issue-draft
  and issue-review path in [A recurrence](issues.md#a-recurrence), then gets fresh user approval before another post
  attempt. The corrected text needs its own approval.

  If the draft waits for a decision under [The escape hatch](../planner.md#the-escape-hatch), the main session gives the
  user the full path of the draft file. It shows a draft of a comment for approval with the full path of the draft file.
  It gives a short summary of each section and each change of the draft.

  The user keeps the conversation of the main session for the direction of the user. On 2026-11-10, the user said: "all
  things should be subagents. Keep this conversation clear for my interaction and direction."

- A fresh subagent starts with only its prompt and does not see the conversation of the main session. The main session
  runs the parts of `/session-review` that read its transcript. These are step 1, the candidates, and step 7, the open
  work. They also include the part of the staleness check in step 2 that asks whether a later decision replaced a note.

  A fresh subagent does the other parts of steps 2, 4 and 5. These parts compare memory notes with the docs, the code
  and the states of issues. Its prompt gives each fact of the session that these parts need.
